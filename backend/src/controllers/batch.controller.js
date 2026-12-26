import mongoose from 'mongoose';
import { Batch } from '../models/Batch.js';
import { Student } from '../models/Student.js';
import { User, USER_ROLES } from '../models/User.js';
import { recordAudit } from '../services/audit.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listBatches = asyncHandler(async (req, res) => {
  const { isActive, className, teacherId } = req.query;
  const filter = {};

  if (req.user.role !== USER_ROLES.ADMIN) {
    filter.teacherId = req.user._id;
  } else if (teacherId && mongoose.isValidObjectId(teacherId)) {
    filter.teacherId = teacherId;
  }

  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (className) filter.className = className;

  const batches = await Batch.find(filter)
    .populate('teacherId', 'name email phone role')
    .sort({ startTime: 1, batchName: 1 });

  return sendSuccess(res, {
    message: 'Batches retrieved successfully',
    data: { batches },
  });
});

export const getBatchById = asyncHandler(async (req, res) => {
  const batch = await Batch.findById(req.params.id)
    .populate('teacherId', 'name email phone role')
    .populate('studentIds', 'studentName className parentName parentPhone whatsappNumber isActive');

  if (!batch) throw ApiError.notFound('Batch not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    batch.teacherId._id.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  return sendSuccess(res, {
    message: 'Batch retrieved successfully',
    data: { batch },
  });
});

export const createBatch = asyncHandler(async (req, res) => {
  const { teacherId, studentIds, ...payload } = req.body;

  const teacher = await User.findById(teacherId);
  if (!teacher || !teacher.isActive) {
    throw ApiError.badRequest('Assigned teacher does not exist or is inactive');
  }

  if (studentIds.length > 0) {
    const validStudents = await Student.find({ _id: { $in: studentIds } }).select('_id');
    if (validStudents.length !== studentIds.length) {
      throw ApiError.badRequest('One or more provided studentIds do not exist');
    }
  }

  const batch = await Batch.create({
    ...payload,
    teacherId,
    studentIds,
  });

  if (studentIds.length > 0) {
    await Student.updateMany(
      { _id: { $in: studentIds } },
      { $addToSet: { batchIds: batch._id } }
    );
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_CREATED',
    entityType: 'Batch',
    entityId: batch._id,
    details: { batchName: batch.batchName, teacherId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Batch created successfully',
    data: { batch },
  });
});

export const updateBatch = asyncHandler(async (req, res) => {
  const batch = await Batch.findById(req.params.id);
  if (!batch) throw ApiError.notFound('Batch not found');

  const updates = { ...req.body };

  const effectiveStart = updates.startTime || batch.startTime;
  const effectiveEnd = updates.endTime || batch.endTime;
  if (effectiveEnd <= effectiveStart) {
    throw ApiError.badRequest('endTime must be later than startTime');
  }

  if (updates.teacherId) {
    const teacher = await User.findById(updates.teacherId);
    if (!teacher || !teacher.isActive) {
      throw ApiError.badRequest('Assigned teacher does not exist or is inactive');
    }
  }

  Object.assign(batch, updates);
  await batch.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_UPDATED',
    entityType: 'Batch',
    entityId: batch._id,
    details: { fields: Object.keys(req.body) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Batch updated successfully',
    data: { batch },
  });
});

export const deleteBatch = asyncHandler(async (req, res) => {
  const batch = await Batch.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: false } },
    { new: true }
  );

  if (!batch) throw ApiError.notFound('Batch not found');

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_DEACTIVATED',
    entityType: 'Batch',
    entityId: batch._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Batch deactivated successfully',
    data: { batch },
  });
});

export const assignStudents = asyncHandler(async (req, res) => {
  const batch = await Batch.findById(req.params.id);
  if (!batch) throw ApiError.notFound('Batch not found');

  const uniqueIds = [...new Set(req.body.studentIds)];
  const existingStudents = await Student.find({ _id: { $in: uniqueIds }, isActive: true }).select('_id');
  if (existingStudents.length !== uniqueIds.length) {
    throw ApiError.badRequest('One or more students do not exist or are inactive');
  }

  // $addToSet guarantees no duplicate assignments within the same batch
  const updatedBatch = await Batch.findByIdAndUpdate(
    batch._id,
    { $addToSet: { studentIds: { $each: uniqueIds } } },
    { new: true }
  ).populate('studentIds', 'studentName className parentName parentPhone isActive');

  await Student.updateMany(
    { _id: { $in: uniqueIds } },
    { $addToSet: { batchIds: batch._id } }
  );

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_STUDENTS_ASSIGNED',
    entityType: 'Batch',
    entityId: batch._id,
    details: { studentIds: uniqueIds },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Students assigned to batch successfully',
    data: { batch: updatedBatch },
  });
});

export const removeStudentFromBatch = asyncHandler(async (req, res) => {
  const { id: batchId, studentId } = req.params;

  const batch = await Batch.findByIdAndUpdate(
    batchId,
    { $pull: { studentIds: studentId } },
    { new: true }
  );

  if (!batch) throw ApiError.notFound('Batch not found');

  await Student.findByIdAndUpdate(studentId, { $pull: { batchIds: batchId } });

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_STUDENT_REMOVED',
    entityType: 'Batch',
    entityId: batch._id,
    details: { studentId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Student removed from batch successfully',
    data: { batch },
  });
});
