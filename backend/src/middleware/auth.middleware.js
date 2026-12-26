import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAuthToken } from '../utils/generateToken.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.token) {
    return req.cookies.token;
  }
  return null;
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw ApiError.unauthorized('Authentication token is missing');
  }

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Session expired. Please log in again.');
    }
    throw ApiError.unauthorized('Invalid authentication token');
  }

  if (!payload.sub || !mongoose.isValidObjectId(payload.sub)) {
    throw ApiError.unauthorized('Invalid authentication token');
  }

  const user = await User.findById(payload.sub).select('+tokenVersion');
  if (!user) {
    throw ApiError.unauthorized('Account not found');
  }

  if (!user.isActive) {
    throw ApiError.forbidden('Your account has been deactivated. Contact an administrator.');
  }

  // Ensures password reset / password change immediately invalidates previously issued JWTs
  if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw ApiError.unauthorized('Session is no longer valid. Please log in again.');
  }

  req.user = user;
  next();
});
