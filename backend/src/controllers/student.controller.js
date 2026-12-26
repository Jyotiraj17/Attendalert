import { Student } from '../models/Student.js';
import { Batch } from '../models/Batch.js';
import { USER_ROLES } from '../models/User.js';
import { getAccessibleBatchIds } from '../middleware/role.middleware.js';
import { recordAudit } from '../services/audit.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listStudents = asyncHandler(async (req, res) => {
  const { search, className, batchId, isActive, page, limit } = req.query;
  const accessibleBatchIds = await getAccessibleBatchIds(req.user);

  const filter = {};
  if (isActive !== undefined) filter.isActive = isActive;
  if (className) filter.className = className;

  if (batchId) {
    if (
      accessibleBatchIds !== null &&
      !accessibleBatchIds.some((id) => id.toString() === batchId)
    ) {
      throw ApiError.forbidden('You do not have access to this batch');
    }
    filter.batchIds = batchId;
  } else if (accessibleBatchIds !== null) {
    filter.batchIds = { $in: accessibleBatchIds };
  }

  if (search) {
    const safeRegex = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { studentName: safeRegex },
      { parentName: safeRegex },
      { parentPhone: safeRegex },
      { whatsappNumber: safeRegex },
      { className: safeRegex },
    ];
  }

  const [students, total] = await Promise.all([
    Student.find(filter)
      .populate('batchIds', 'batchName subject className startTime endTime teacherId')
      .sort({ studentName: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Student.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Students retrieved successfully',
    data: {
      students,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

export const getStudentById = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id).populate(
    'batchIds',
    'batchName subject className startTime endTime teacherId'
  );

  if (!student) throw ApiError.notFound('Student not found');

  if (req.user.role !== USER_ROLES.ADMIN) {
    const accessibleBatchIds = await getAccessibleBatchIds(req.user);
    const allowedSet = new Set(accessibleBatchIds.map((id) => id.toString()));
    const hasAccess = student.batchIds.some((b) => allowedSet.has((b._id || b).toString()));
    if (!hasAccess) {
      throw ApiError.forbidden('You do not have permission to view this student');
    }
  }

  return sendSuccess(res, {
    message: 'Student retrieved successfully',
    data: { student },
  });
});

export const createStudent = asyncHandler(async (req, res) => {
  const { batchIds, parentConsent, ...payload } = req.body;

  if (batchIds.length > 0) {
    const validBatches = await Batch.find({ _id: { $in: batchIds } }).select('_id');
    if (validBatches.length !== batchIds.length) {
      throw ApiError.badRequest('One or more provided batchIds do not exist');
    }
  }

  const student = await Student.create({
    ...payload,
    batchIds,
    parentConsent,
    consentAt: parentConsent ? new Date() : null,
  });

  if (batchIds.length > 0) {
    await Batch.updateMany(
      { _id: { $in: batchIds } },
      { $addToSet: { studentIds: student._id } }
    );
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'STUDENT_CREATED',
    entityType: 'Student',
    entityId: student._id,
    details: { studentName: student.studentName, batchIds },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Student created successfully',
    data: { student },
  });
});

export const updateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) throw ApiError.notFound('Student not found');

  const updates = { ...req.body };

  if (updates.parentConsent === true && !student.parentConsent) {
    updates.consentAt = new Date();
  } else if (updates.parentConsent === false) {
    updates.consentAt = null;
  }

  // Keep Batch.studentIds synchronized when Student.batchIds changes
  if (Array.isArray(updates.batchIds)) {
    const validBatches = await Batch.find({ _id: { $in: updates.batchIds } }).select('_id');
    if (validBatches.length !== updates.batchIds.length) {
      throw ApiError.badRequest('One or more provided batchIds do not exist');
    }

    const oldSet = new Set(student.batchIds.map((id) => id.toString()));
    const newSet = new Set(updates.batchIds);

    const toAdd = [...newSet].filter((id) => !oldSet.has(id));
    const toRemove = [...oldSet].filter((id) => !newSet.has(id));

    if (toAdd.length > 0) {
      await Batch.updateMany({ _id: { $in: toAdd } }, { $addToSet: { studentIds: student._id } });
    }
    if (toRemove.length > 0) {
      await Batch.updateMany({ _id: { $in: toRemove } }, { $pull: { studentIds: student._id } });
    }
  }

  Object.assign(student, updates);
  await student.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'STUDENT_UPDATED',
    entityType: 'Student',
    entityId: student._id,
    details: { fields: Object.keys(req.body) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Student updated successfully',
    data: { student },
  });
});

export const deleteStudent = asyncHandler(async (req, res) => {
  const hardDelete = req.query.permanent === 'true';
  const student = await Student.findById(req.params.id);
  if (!student) throw ApiError.notFound('Student not found');

  if (hardDelete) {
    await Batch.updateMany({ studentIds: student._id }, { $pull: { studentIds: student._id } });
    await Student.findByIdAndDelete(student._id);
  } else {
    student.isActive = false;
    await student.save();
  }

  await recordAudit({
    actorId: req.user._id,
    action: hardDelete ? 'STUDENT_DELETED' : 'STUDENT_DEACTIVATED',
    entityType: 'Student',
    entityId: student._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: hardDelete ? 'Student permanently deleted' : 'Student deactivated successfully',
    data: { studentId: student._id, isActive: hardDelete ? false : student.isActive },
  });
});
