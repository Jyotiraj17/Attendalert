import mongoose from 'mongoose';
import { Attendance, ATTENDANCE_STATUS } from '../models/Attendance.js';
import { Batch } from '../models/Batch.js';
import { Student } from '../models/Student.js';
import { ParentResponse } from '../models/ParentResponse.js';
import { getLocalDateString, getMonthRange, getWeekRange } from '../utils/dateTime.js';

function calcPercentage(presentAndLate, total) {
  if (!total) return 0;
  return Number(((presentAndLate / total) * 100).toFixed(2));
}

function buildBatchScopeFilter(accessibleBatchIds, requestedBatchId) {
  if (requestedBatchId) {
    return { batchId: new mongoose.Types.ObjectId(requestedBatchId) };
  }
  if (accessibleBatchIds !== null) {
    return { batchId: { $in: accessibleBatchIds } };
  }
  return {};
}

export async function getDailyReport({ date, batchId, accessibleBatchIds, page = 1, limit = 50 }) {
  const targetDate = date || getLocalDateString();
  const scopeFilter = buildBatchScopeFilter(accessibleBatchIds, batchId);

  const match = { date: targetDate, ...scopeFilter };

  const [totalsAgg, totalCount, records, pendingResponses] = await Promise.all([
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalRecords: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          totalLateMinutes: { $sum: '$lateMinutes' },
        },
      },
    ]),
    Attendance.countDocuments(match),
    Attendance.find(match)
      .populate('studentId', 'studentName className parentName parentPhone')
      .populate('batchId', 'batchName subject className startTime endTime')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ParentResponse.countDocuments({
      ...scopeFilter,
      status: { $in: ['RECEIVED', 'CALLBACK_REQUESTED'] },
    }),
  ]);

  const totals = totalsAgg[0] || {
    totalRecords: 0,
    present: 0,
    absent: 0,
    late: 0,
    totalLateMinutes: 0,
  };

  // Count total active enrolled students in scoped batches
  const batchQuery = batchId
    ? { _id: batchId }
    : accessibleBatchIds !== null
      ? { _id: { $in: accessibleBatchIds }, isActive: true }
      : { isActive: true };
  const batches = await Batch.find(batchQuery).select('studentIds').lean();
  const uniqueEnrolled = new Set();
  for (const b of batches) {
    for (const sid of b.studentIds || []) uniqueEnrolled.add(sid.toString());
  }

  return {
    date: targetDate,
    summary: {
      totalStudentsEnrolled: uniqueEnrolled.size,
      totalMarked: totals.totalRecords,
      present: totals.present,
      absent: totals.absent,
      late: totals.late,
      totalLateMinutes: totals.totalLateMinutes,
      attendancePercentage: calcPercentage(totals.present + totals.late, totals.totalRecords),
      pendingParentResponses: pendingResponses,
    },
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
    records,
  };
}

export async function getRangeReport({
  startDate,
  endDate,
  batchId,
  accessibleBatchIds,
  page = 1,
  limit = 50,
}) {
  const scopeFilter = buildBatchScopeFilter(accessibleBatchIds, batchId);
  const match = {
    date: { $gte: startDate, $lte: endDate },
    ...scopeFilter,
  };

  const [batchWise, studentWiseAll, overallAgg] = await Promise.all([
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$batchId',
          totalClasses: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          totalLateMinutes: { $sum: '$lateMinutes' },
        },
      },
      {
        $lookup: {
          from: 'batches',
          localField: '_id',
          foreignField: '_id',
          as: 'batch',
        },
      },
      { $unwind: { path: '$batch', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          batchId: '$_id',
          batchName: '$batch.batchName',
          subject: '$batch.subject',
          className: '$batch.className',
          totalClasses: 1,
          present: 1,
          absent: 1,
          late: 1,
          totalLateMinutes: 1,
        },
      },
      { $sort: { batchName: 1 } },
    ]),
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$studentId',
          totalClasses: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          totalLateMinutes: { $sum: '$lateMinutes' },
        },
      },
      {
        $lookup: {
          from: 'students',
          localField: '_id',
          foreignField: '_id',
          as: 'student',
        },
      },
      { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          studentId: '$_id',
          studentName: '$student.studentName',
          className: '$student.className',
          parentName: '$student.parentName',
          totalClasses: 1,
          present: 1,
          absent: 1,
          late: 1,
          totalLateMinutes: 1,
        },
      },
      { $sort: { studentName: 1 } },
    ]),
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalClasses: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          totalLateMinutes: { $sum: '$lateMinutes' },
        },
      },
    ]),
  ]);

  const overall = overallAgg[0] || {
    totalClasses: 0,
    present: 0,
    absent: 0,
    late: 0,
    totalLateMinutes: 0,
  };

  const formattedBatches = batchWise.map((b) => ({
    ...b,
    attendancePercentage: calcPercentage(b.present + b.late, b.totalClasses),
  }));

  const totalStudents = studentWiseAll.length;
  const paginatedStudents = studentWiseAll
    .slice((page - 1) * limit, page * limit)
    .map((s) => ({
      ...s,
      attendancePercentage: calcPercentage(s.present + s.late, s.totalClasses),
    }));

  return {
    startDate,
    endDate,
    summary: {
      totalClasses: overall.totalClasses,
      present: overall.present,
      absent: overall.absent,
      late: overall.late,
      totalLateMinutes: overall.totalLateMinutes,
      attendancePercentage: calcPercentage(overall.present + overall.late, overall.totalClasses),
    },
    batchWise: formattedBatches,
    studentWise: paginatedStudents,
    pagination: {
      page,
      limit,
      total: totalStudents,
      totalPages: Math.ceil(totalStudents / limit) || 1,
    },
  };
}

export async function getWeeklyReport({ referenceDate, startDate, endDate, batchId, accessibleBatchIds, page, limit }) {
  const range =
    startDate && endDate ? { startDate, endDate } : getWeekRange(referenceDate);
  return getRangeReport({ ...range, batchId, accessibleBatchIds, page, limit });
}

export async function getMonthlyReport({ month, year, batchId, accessibleBatchIds, page, limit }) {
  const now = new Date();
  const targetMonth = month || now.getMonth() + 1;
  const targetYear = year || now.getFullYear();
  const range = getMonthRange(targetMonth, targetYear);
  const report = await getRangeReport({ ...range, batchId, accessibleBatchIds, page, limit });
  return { month: Number(targetMonth), year: Number(targetYear), ...report };
}

export async function getStudentReport({
  studentId,
  startDate,
  endDate,
  accessibleBatchIds,
  page = 1,
  limit = 50,
}) {
  const student = await Student.findById(studentId).lean();
  if (!student) return null;

  const match = { studentId: new mongoose.Types.ObjectId(studentId) };
  if (accessibleBatchIds !== null) {
    match.batchId = { $in: accessibleBatchIds };
  }
  if (startDate || endDate) {
    match.date = {};
    if (startDate) match.date.$gte = startDate;
    if (endDate) match.date.$lte = endDate;
  }

  const [agg, total, history, responses] = await Promise.all([
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalClasses: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$currentStatus', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          totalLateMinutes: { $sum: '$lateMinutes' },
        },
      },
    ]),
    Attendance.countDocuments(match),
    Attendance.find(match)
      .populate('batchId', 'batchName subject className startTime endTime')
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ParentResponse.find({
      studentId,
      ...(accessibleBatchIds !== null ? { batchId: { $in: accessibleBatchIds } } : {}),
    })
      .sort({ responseTime: -1 })
      .limit(50)
      .lean(),
  ]);

  const stats = agg[0] || {
    totalClasses: 0,
    present: 0,
    absent: 0,
    late: 0,
    totalLateMinutes: 0,
  };

  return {
    student,
    summary: {
      totalClasses: stats.totalClasses,
      present: stats.present,
      absent: stats.absent,
      late: stats.late,
      totalLateMinutes: stats.totalLateMinutes,
      attendancePercentage: calcPercentage(stats.present + stats.late, stats.totalClasses),
    },
    lateHistory: history.filter((r) => r.currentStatus === ATTENDANCE_STATUS.LATE),
    absenceHistory: history.filter((r) => r.currentStatus === ATTENDANCE_STATUS.ABSENT),
    parentCommunication: responses,
    attendanceHistory: history,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export function toCsv(rows, columns) {
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = columns.map((c) => escapeCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => escapeCell(typeof c.value === 'function' ? c.value(row) : row[c.value])).join(',')
  );
  return [header, ...lines].join('\n');
}
