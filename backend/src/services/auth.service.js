import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { PasswordReset } from '../models/PasswordReset.js';
import { ApiError } from '../utils/ApiError.js';
import { generateOpaqueToken, hashToken, signAuthToken } from '../utils/generateToken.js';
import { env } from '../config/env.js';
import { sendPasswordResetEmail } from './email.service.js';
import { recordAudit } from './audit.service.js';

const SALT_ROUNDS = 12;

export const LOGIN_ROLE_LABELS = Object.freeze({
  ADMIN: 'Administration',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
});

export function normalizeLoginRole(role) {
  if (!role || typeof role !== 'string') return null;
  const upper = role.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(LOGIN_ROLE_LABELS, upper) ? upper : null;
}

/**
 * Compares the actual role fetched from MongoDB against the login role selected by the client.
 * Throws HTTP 403 Forbidden on mismatch before any token is generated.
 */
export function assertLoginRoleMatches(actualRole, requestedRole) {
  if (!requestedRole) return;
  const normalizedRequested = normalizeLoginRole(requestedRole);
  if (!normalizedRequested) {
    throw ApiError.badRequest('Invalid login role');
  }
  const normalizedActual = String(actualRole || '').trim().toUpperCase();
  if (normalizedActual !== normalizedRequested) {
    throw ApiError.forbidden(
      `Access denied. This account is not authorized for ${LOGIN_ROLE_LABELS[normalizedRequested]} login.`
    );
  }
}

export async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function loginUser({ email, password, role, ip }) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash +tokenVersion');

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (!user.isActive) {
    throw ApiError.forbidden('Your account is inactive. Please contact an administrator.');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  // Validate selected login role strictly against the role stored in MongoDB.
  // Done AFTER password verification to avoid leaking account roles to unauthenticated callers.
  try {
    assertLoginRoleMatches(user.role, role);
  } catch (err) {
    await recordAudit({
      actorId: user._id,
      action: 'LOGIN_ROLE_MISMATCH',
      entityType: 'User',
      entityId: user._id,
      details: { requestedRole: normalizeLoginRole(role) || role, actualRole: user.role },
      ip,
    });
    throw err;
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signAuthToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return {
    token,
    user: user.toJSON(),
  };
}

export async function changeUserPassword({ userId, currentPassword, newPassword, ip }) {
  const user = await User.findById(userId).select('+passwordHash +tokenVersion');
  if (!user) throw ApiError.notFound('User not found');

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw ApiError.badRequest('Current password is incorrect');
  }

  const isSameAsOld = await bcrypt.compare(newPassword, user.passwordHash);
  if (isSameAsOld) {
    throw ApiError.badRequest('New password must be different from your current password');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  const token = signAuthToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return { token, user: user.toJSON() };
}

export async function requestPasswordReset({ email, ip }) {
  const user = await User.findOne({ email: email.toLowerCase(), isActive: true });

  // Always return a generic success outcome to prevent email enumeration
  const genericMessage =
    'If an active account with that email exists, a password reset link has been sent.';

  if (!user) {
    return { message: genericMessage };
  }

  // Invalidate any previous unused reset tokens for this user
  await PasswordReset.updateMany(
    { userId: user._id, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresMinutes = env.RESET_TOKEN_EXPIRES_MINUTES || 15;
  const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);

  await PasswordReset.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    requestedIp: ip || null,
  });

  const primaryOrigin = env.clientOrigins[0] || 'http://localhost:5173';
  const resetUrl = `${primaryOrigin.replace(/\/$/, '')}/reset-password?token=${rawToken}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      expiresMinutes,
    });
  } catch (err) {
    console.error('[PasswordReset] Failed to send reset email:', err.message);
    // Keep error generic so caller cannot probe account existence
  }

  await recordAudit({
    actorId: user._id,
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return { message: genericMessage };
}

export async function resetUserPassword({ token, newPassword, ip }) {
  const tokenHash = hashToken(token);

  const resetRecord = await PasswordReset.findOne({ tokenHash });
  if (!resetRecord) {
    throw ApiError.badRequest('Invalid or expired password reset token');
  }

  if (resetRecord.usedAt) {
    throw ApiError.badRequest('This password reset link has already been used');
  }

  if (resetRecord.expiresAt.getTime() < Date.now()) {
    throw ApiError.badRequest('This password reset link has expired. Please request a new one.');
  }

  const user = await User.findById(resetRecord.userId).select('+passwordHash +tokenVersion');
  if (!user || !user.isActive) {
    throw ApiError.badRequest('Account is unavailable for password reset');
  }

  // Atomically claim the token so it cannot be reused concurrently
  const claimed = await PasswordReset.findOneAndUpdate(
    { _id: resetRecord._id, usedAt: null },
    { $set: { usedAt: new Date() } },
    { new: true }
  );

  if (!claimed) {
    throw ApiError.badRequest('This password reset link has already been used');
  }

  user.passwordHash = await hashPassword(newPassword);
  // Invalidate every existing JWT session immediately
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  await recordAudit({
    actorId: user._id,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return { message: 'Password reset successfully. Please log in with your new password.' };
}
