import mongoose from 'mongoose';
import { getAccessibleBatchIds } from '../middleware/role.middleware.js';
import {
  getDailyReport,
  getMonthlyReport,
  getStudentReport,
  getWeeklyReport,
  toCsv,
} from '../services/report.service.js';
import { isValidDateString } from '../utils/dateTime.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function assertBatchAllowed(accessibleBatchIds, batchId) {
  if (!batchId) return;
  if (!mongoose.isValidObjectId(batchId)) {
    throw ApiError.badRequest('Invalid batchId');
  }
  if (
    accessibleBatchIds !== null &&
    !accessibleBatchIds.some((id) => id.toString() === batchId)
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }
}

export const dailyReport = asyncHandler(async (req, res) => {
  const { date, batchId, format } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 50));

  if (date && !isValidDateString(date)) {
    throw ApiError.badRequest('Date must be in YYYY-MM-DD format');
  }

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  assertBatchAllowed(accessibleBatchIds, batchId);

  const report = await getDailyReport({ date, batchId, accessibleBatchIds, page, limit });

  if (format === 'csv') {
    const csv = toCsv(report.records, [
      { label: 'Date', value: 'date' },
      { label: 'Student', value: (r) => r.studentId?.studentName || '' },
      { label: 'Class', value: (r) => r.studentId?.className || '' },
      { label: 'Batch', value: (r) => r.batchId?.batchName || '' },
      { label: 'Status', value: 'currentStatus' },
      { label: 'Late Minutes', value: 'lateMinutes' },
      { label: 'Parent Phone', value: (r) => r.studentId?.parentPhone || '' },
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-daily-${report.date}.csv"`);
    return res.status(200).send(csv);
  }

  return sendSuccess(res, {
    message: 'Daily attendance report generated',
    data: report,
  });
});

export const weeklyReport = asyncHandler(async (req, res) => {
  const { date, startDate, endDate, batchId, format } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 50));

  if ((startDate && !isValidDateString(startDate)) || (endDate && !isValidDateString(endDate))) {
    throw ApiError.badRequest('startDate and endDate must be in YYYY-MM-DD format');
  }
  if (date && !isValidDateString(date)) {
    throw ApiError.badRequest('date must be in YYYY-MM-DD format');
  }

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  assertBatchAllowed(accessibleBatchIds, batchId);

  const report = await getWeeklyReport({
    referenceDate: date,
    startDate,
    endDate,
    batchId,
    accessibleBatchIds,
    page,
    limit,
  });

  if (format === 'csv') {
    const csv = toCsv(report.studentWise, [
      { label: 'Student', value: 'studentName' },
      { label: 'Class', value: 'className' },
      { label: 'Total Classes', value: 'totalClasses' },
      { label: 'Present', value: 'present' },
      { label: 'Absent', value: 'absent' },
      { label: 'Late', value: 'late' },
      { label: 'Late Minutes', value: 'totalLateMinutes' },
      { label: 'Attendance %', value: 'attendancePercentage' },
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="attendance-weekly-${report.startDate}-to-${report.endDate}.csv"`
    );
    return res.status(200).send(csv);
  }

  return sendSuccess(res, {
    message: 'Weekly attendance report generated',
    data: report,
  });
});

export const monthlyReport = asyncHandler(async (req, res) => {
  const { month, year, batchId, format } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 50));

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  assertBatchAllowed(accessibleBatchIds, batchId);

  const report = await getMonthlyReport({
    month,
    year,
    batchId,
    accessibleBatchIds,
    page,
    limit,
  });

  if (format === 'csv') {
    const csv = toCsv(report.studentWise, [
      { label: 'Student', value: 'studentName' },
      { label: 'Class', value: 'className' },
      { label: 'Total Classes', value: 'totalClasses' },
      { label: 'Present', value: 'present' },
      { label: 'Absent', value: 'absent' },
      { label: 'Late', value: 'late' },
      { label: 'Late Minutes', value: 'totalLateMinutes' },
      { label: 'Attendance %', value: 'attendancePercentage' },
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="attendance-monthly-${report.year}-${String(report.month).padStart(2, '0')}.csv"`
    );
    return res.status(200).send(csv);
  }

  return sendSuccess(res, {
    message: 'Monthly attendance report generated',
    data: report,
  });
});

export const studentReport = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const { startDate, endDate } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 50));

  if ((startDate && !isValidDateString(startDate)) || (endDate && !isValidDateString(endDate))) {
    throw ApiError.badRequest('startDate and endDate must be in YYYY-MM-DD format');
  }

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  const report = await getStudentReport({
    studentId,
    startDate,
    endDate,
    accessibleBatchIds,
    page,
    limit,
  });

  if (!report) throw ApiError.notFound('Student not found');

  if (accessibleBatchIds !== null) {
    const allowedSet = new Set(accessibleBatchIds.map((id) => id.toString()));
    const hasAccess = report.student.batchIds.some((id) => allowedSet.has(id.toString()));
    if (!hasAccess) {
      throw ApiError.forbidden('You do not have permission to view this student report');
    }
  }

  return sendSuccess(res, {
    message: 'Student attendance report generated',
    data: report,
  });
});
