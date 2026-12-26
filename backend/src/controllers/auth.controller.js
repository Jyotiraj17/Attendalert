import {
  changeUserPassword,
  loginUser,
  requestPasswordReset,
  resetUserPassword,
} from '../services/auth.service.js';
import { User } from '../models/User.js';
import { recordAudit } from '../services/audit.service.js';
import { getAuthCookieOptions } from '../utils/generateToken.js';
import { sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const login = asyncHandler(async (req, res) => {
  const { email, password, role } = req.body;
  const { token, user } = await loginUser({ email, password, role, ip: req.ip });

  res.cookie('token', token, getAuthCookieOptions());

  return sendSuccess(res, {
    message: 'Login successful',
    data: { token, user },
  });
});

export const logout = asyncHandler(async (req, res) => {
  if (req.user) {
    // Optionally invalidate all sessions when client sends { allDevices: true }
    if (req.body?.allDevices === true) {
      await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
    }
    await recordAudit({
      actorId: req.user._id,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: req.user._id,
      ip: req.ip,
    });
  }

  res.clearCookie('token', {
    ...getAuthCookieOptions(),
    maxAge: undefined,
  });

  return sendSuccess(res, { message: 'Logged out successfully' });
});

export const me = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Authenticated user retrieved',
    data: { user: req.user.toJSON() },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const { token, user } = await changeUserPassword({
    userId: req.user._id,
    currentPassword,
    newPassword,
    ip: req.ip,
  });

  res.cookie('token', token, getAuthCookieOptions());

  return sendSuccess(res, {
    message: 'Password changed successfully. Previous sessions have been invalidated.',
    data: { token, user },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const result = await requestPasswordReset({ email, ip: req.ip });
  return sendSuccess(res, { message: result.message });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  const result = await resetUserPassword({ token, newPassword, ip: req.ip });
  return sendSuccess(res, { message: result.message });
});
