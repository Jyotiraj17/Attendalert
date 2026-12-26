import { Attendance } from '../models/Attendance.js';
import { Batch } from '../models/Batch.js';
import { Student } from '../models/Student.js';
import { USER_ROLES } from '../models/User.js';
import { getAccessibleBatchIds } from '../middleware/role.middleware.js';
import {
  getAttendanceTimeline,
  getBatchAttendanceSheet,
  markBatchAttendance,
  updateAttendanceRecord,
} from '../services/attendance.service.js';
import { recordAudit } from '../services/audit.service.js';
import { isValidDateString } from '../utils/dateTime.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listAttendance = asyncHandler(async (req, res) => {
  const { batchId, studentId, date, startDate, endDate, status, page, limit } = req.query;
  const accessibleBatchIds = await getAccessibleBatchIds(req.user);

  const filter = {};
  if (batchId) {
    if (
      accessibleBatchIds !== null &&
      !accessibleBatchIds.some((id) => id.toString() === batchId)
    ) {
      throw ApiError.forbidden('You are not assigned to this batch');
    }
    filter.batchId = batchId;
  } else if (accessibleBatchIds !== null) {
    filter.batchId = { $in: accessibleBatchIds };
  }

  if (studentId) filter.studentId = studentId;
  if (status) filter.currentStatus = status;

  if (date) {
    filter.date = date;
  } else if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = startDate;
    if (endDate) filter.date.$lte = endDate;
  }

  const [records, total] = await Promise.all([
    Attendance.find(filter)
      .populate('studentId', 'studentName className parentName parentPhone')
      .populate('batchId', 'batchName subject className startTime endTime')
      .populate('markedBy', 'name role')
      .sort({ date: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Attendance.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Attendance records retrieved successfully',
    data: {
      records,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

export const getBatchAttendance = asyncHandler(async (req, res) => {
  const { date } = req.query;
  if (date && !isValidDateString(date)) {
    throw ApiError.badRequest('Date must be in YYYY-MM-DD format');
  }

  // req.batch is verified & populated by requireBatchAccess middleware
  const sheet = await getBatchAttendanceSheet({ batch: req.batch, date });
  return sendSuccess(res, {
    message: 'Batch attendance sheet loaded successfully',
    data: sheet,
  });
});

export const markAttendance = asyncHandler(async (req, res) => {
  const { batchId, date, records } = req.body;

  const batch = await Batch.findById(batchId);
  if (!batch || !batch.isActive) {
    throw ApiError.notFound('Active batch not found');
  }

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    batch.teacherId.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  const summary = await markBatchAttendance({
    batch,
    date,
    records,
    performedBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'ATTENDANCE_BULK_MARKED',
    entityType: 'Batch',
    entityId: batch._id,
    details: {
      date: summary.date,
      processed: summary.processed,
      created: summary.created,
      updated: summary.updated,
    },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Attendance saved successfully',
    data: summary,
  });
});

export const updateAttendance = asyncHandler(async (req, res) => {
  const attendance = await Attendance.findById(req.params.id);
  if (!attendance) throw ApiError.notFound('Attendance record not found');

  const batch = await Batch.findById(attendance.batchId);
  if (!batch) throw ApiError.notFound('Associated batch not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    batch.teacherId.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  const { status, arrivalTime, remarks, isCorrection } = req.body;
  const result = await updateAttendanceRecord({
    attendance,
    status,
    arrivalTime,
    remarks,
    isCorrection,
    performedBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: isCorrection ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_UPDATED',
    entityType: 'Attendance',
    entityId: attendance._id,
    details: {
      status,
      lateMinutes: result.attendance.lateMinutes,
      eventType: result.event?.eventType || null,
    },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Attendance updated successfully',
    data: result,
  });
});

export const getStudentAttendance = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const { startDate, endDate } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));

  const student = await Student.findById(studentId);
  if (!student) throw ApiError.notFound('Student not found');

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  if (accessibleBatchIds !== null) {
    const allowedSet = new Set(accessibleBatchIds.map((id) => id.toString()));
    const hasAccess = student.batchIds.some((id) => allowedSet.has(id.toString()));
    if (!hasAccess) {
      throw ApiError.forbidden('You do not have permission to view this student');
    }
  }

  const filter = { studentId };
  if (accessibleBatchIds !== null) {
    filter.batchId = { $in: accessibleBatchIds };
  }
  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = startDate;
    if (endDate) filter.date.$lte = endDate;
  }

  const [records, total] = await Promise.all([
    Attendance.find(filter)
      .populate('batchId', 'batchName subject className startTime endTime')
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Attendance.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Student attendance history retrieved',
    data: {
      student,
      records,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

export const getTimeline = asyncHandler(async (req, res) => {
  const data = await getAttendanceTimeline(req.params.id);

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    data.attendance.batchId?.teacherId?.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  return sendSuccess(res, {
    message: 'Attendance timeline retrieved successfully',
    data,
  });
});
