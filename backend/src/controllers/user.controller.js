import { User } from '../models/User.js';
import { hashPassword } from '../services/auth.service.js';
import { recordAudit } from '../services/audit.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listUsers = asyncHandler(async (req, res) => {
  const { role, isActive, search } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

  const filter = {};
  if (role && ['ADMIN', 'TEACHER'].includes(role)) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (search) {
    const safeRegex = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: safeRegex }, { email: safeRegex }, { phone: safeRegex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Users retrieved successfully',
    data: {
      users,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

export const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');

  return sendSuccess(res, {
    message: 'User retrieved successfully',
    data: { user },
  });
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await hashPassword(password);
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    passwordHash,
    role,
    phone: phone || null,
    isActive: true,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'USER_CREATED',
    entityType: 'User',
    entityId: user._id,
    details: { role: user.role, email: user.email },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `${role === 'ADMIN' ? 'Administrator' : 'Teacher'} account created successfully`,
    data: { user },
  });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) throw ApiError.notFound('User not found');

  const { name, email, phone, role, isActive, password } = req.body;

  if (email && email !== user.email) {
    const conflict = await User.findOne({ email, _id: { $ne: user._id } });
    if (conflict) throw ApiError.conflict('Email is already in use by another account');
    user.email = email;
  }

  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (role !== undefined) user.role = role;
  if (isActive !== undefined) {
    // Prevent admin from accidentally locking themselves out
    if (user._id.toString() === req.user._id.toString() && isActive === false) {
      throw ApiError.badRequest('You cannot deactivate your own account');
    }
    user.isActive = isActive;
    if (isActive === false) user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  }
  if (password) {
    user.passwordHash = await hashPassword(password);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  }

  await user.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'USER_UPDATED',
    entityType: 'User',
    entityId: user._id,
    details: { fields: Object.keys(req.body) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'User updated successfully',
    data: { user: user.toJSON() },
  });
});

export const deactivateUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) {
    throw ApiError.badRequest('You cannot deactivate your own account');
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: false }, $inc: { tokenVersion: 1 } },
    { new: true }
  );

  if (!user) throw ApiError.notFound('User not found');

  await recordAudit({
    actorId: req.user._id,
    action: 'USER_DEACTIVATED',
    entityType: 'User',
    entityId: user._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'User deactivated successfully',
    data: { user },
  });
});
