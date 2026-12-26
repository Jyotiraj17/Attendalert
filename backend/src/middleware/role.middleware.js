import { Batch } from '../models/Batch.js';
import { USER_ROLES } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(ApiError.forbidden('You do not have permission to access this resource'));
    }
    next();
  };
}

/**
 * Verifies the authenticated user can access the batch identified by `paramName`.
 * Admins can access all batches; Teachers can only access batches assigned to them.
 */
export function requireBatchAccess(paramName = 'batchId') {
  return asyncHandler(async (req, _res, next) => {
    const batchId = req.params[paramName] || req.body?.batchId || req.query?.batchId;
    if (!batchId) {
      return next(ApiError.badRequest('batchId is required'));
    }

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(ApiError.notFound('Batch not found'));
    }

    if (
      req.user.role !== USER_ROLES.ADMIN &&
      batch.teacherId.toString() !== req.user._id.toString()
    ) {
      return next(ApiError.forbidden('You are not assigned to this batch'));
    }

    req.batch = batch;
    next();
  });
}

/**
 * Returns the batch ObjectIds assigned to the teacher (or null for ADMIN meaning unrestricted).
 */
export async function getAccessibleBatchIds(user) {
  if (user.role === USER_ROLES.ADMIN) return null;
  const batches = await Batch.find({ teacherId: user._id }).select('_id').lean();
  return batches.map((b) => b._id);
}
