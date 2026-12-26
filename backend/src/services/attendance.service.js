import { Attendance, ATTENDANCE_STATUS } from '../models/Attendance.js';
import { AttendanceEvent, ATTENDANCE_EVENT_TYPES } from '../models/AttendanceEvent.js';
import { Batch } from '../models/Batch.js';
import { Student } from '../models/Student.js';
import { Notification, NOTIFICATION_TYPES } from '../models/Notification.js';
import { ParentResponse } from '../models/ParentResponse.js';
import { ApiError } from '../utils/ApiError.js';
import {
  calculateLateMinutes,
  combineLocalDateAndTime,
  getLocalDateString,
  parseArrivalInstant,
} from '../utils/dateTime.js';
import { getEffectiveSettings } from './settings.service.js';
import { queueAttendanceNotification } from './notification.service.js';

function mapInitialEventType(status) {
  if (status === ATTENDANCE_STATUS.PRESENT) return ATTENDANCE_EVENT_TYPES.PRESENT_MARKED;
  if (status === ATTENDANCE_STATUS.ABSENT) return ATTENDANCE_EVENT_TYPES.ABSENT_MARKED;
  return ATTENDANCE_EVENT_TYPES.LATE_MARKED;
}

function mapStatusToNotificationType(status) {
  if (status === ATTENDANCE_STATUS.ABSENT) return NOTIFICATION_TYPES.ABSENCE_ALERT;
  if (status === ATTENDANCE_STATUS.LATE) return NOTIFICATION_TYPES.LATE_ARRIVAL_ALERT;
  return NOTIFICATION_TYPES.PRESENT_CONFIRMATION;
}

/**
 * Loads batch roster merged with existing attendance records for the requested date (IST).
 */
export async function getBatchAttendanceSheet({ batch, date }) {
  const settings = await getEffectiveSettings(batch._id);
  const classDate = date || getLocalDateString(new Date(), settings.timezone);

  const students = await Student.find({
    _id: { $in: batch.studentIds },
    isActive: true,
  })
    .sort({ studentName: 1 })
    .lean();

  const records = await Attendance.find({
    batchId: batch._id,
    date: classDate,
  }).lean();

  const attendanceIds = records.map((r) => r._id);
  const [notifications, responses] = await Promise.all([
    Notification.find({ attendanceId: { $in: attendanceIds } })
      .sort({ createdAt: -1 })
      .lean(),
    ParentResponse.find({ attendanceId: { $in: attendanceIds } }).lean(),
  ]);

  const recordByStudent = new Map(records.map((r) => [r.studentId.toString(), r]));
  const notifByAttendance = new Map();
  for (const n of notifications) {
    const key = n.attendanceId.toString();
    if (!notifByAttendance.has(key)) notifByAttendance.set(key, []);
    notifByAttendance.get(key).push(n);
  }
  const responseByAttendance = new Map(responses.map((r) => [r.attendanceId.toString(), r]));

  const roster = students.map((student) => {
    const att = recordByStudent.get(student._id.toString()) || null;
    const attId = att?._id?.toString();
    return {
      student,
      attendance: att,
      notifications: attId ? notifByAttendance.get(attId) || [] : [],
      parentResponse: attId ? responseByAttendance.get(attId) || null : null,
    };
  });

  const summary = {
    totalStudents: students.length,
    markedCount: records.length,
    unmarkedCount: students.length - records.length,
    present: records.filter((r) => r.currentStatus === ATTENDANCE_STATUS.PRESENT).length,
    absent: records.filter((r) => r.currentStatus === ATTENDANCE_STATUS.ABSENT).length,
    late: records.filter((r) => r.currentStatus === ATTENDANCE_STATUS.LATE).length,
  };

  return {
    batch,
    date: classDate,
    timezone: settings.timezone,
    summary,
    roster,
  };
}

/**
 * Processes a single student attendance mark/update (used by both bulk mark & single update).
 * Preserves immutable AttendanceEvent history and prevents duplicate notifications.
 */
export async function upsertSingleAttendance({
  batch,
  student,
  date,
  status,
  arrivalTime = null,
  remarks = null,
  isCorrection = false,
  performedBy,
  tz,
}) {
  const scheduledStartTime = combineLocalDateAndTime(date, batch.startTime, tz);
  const scheduledEndTime = combineLocalDateAndTime(date, batch.endTime, tz);

  let existing = await Attendance.findOne({
    studentId: student._id,
    batchId: batch._id,
    date,
  });

  // Case 1: First time marking attendance for this student/batch/date
  if (!existing) {
    let arrivalUtc = null;
    let lateMinutes = 0;

    if (status === ATTENDANCE_STATUS.LATE) {
      arrivalUtc = parseArrivalInstant(arrivalTime, date, tz);
      lateMinutes = calculateLateMinutes(scheduledStartTime, arrivalUtc);
    } else if (status === ATTENDANCE_STATUS.PRESENT) {
      arrivalUtc = arrivalTime ? parseArrivalInstant(arrivalTime, date, tz) : new Date();
      lateMinutes = 0;
    }

    existing = await Attendance.create({
      studentId: student._id,
      batchId: batch._id,
      date,
      scheduledStartTime,
      scheduledEndTime,
      currentStatus: status,
      arrivalTime: arrivalUtc,
      lateMinutes,
      markedBy: performedBy,
      lastUpdatedBy: performedBy,
      remarks: remarks || null,
    });

    const event = await AttendanceEvent.create({
      attendanceId: existing._id,
      studentId: student._id,
      batchId: batch._id,
      eventType: mapInitialEventType(status),
      previousStatus: null,
      newStatus: status,
      eventTime: new Date(),
      arrivalTime: arrivalUtc,
      lateMinutes: status === ATTENDANCE_STATUS.LATE ? lateMinutes : null,
      performedBy,
      remarks: remarks || null,
    });

    const notifResult = await queueAttendanceNotification({
      student,
      batch,
      attendance: existing,
      attendanceEvent: event,
      notificationType: mapStatusToNotificationType(status),
      // Strictly one automatic notification per attendanceId + notificationType
      customIdempotencyKey: `${existing._id.toString()}:${mapStatusToNotificationType(status)}`,
    });

    return {
      action: 'CREATED',
      attendance: existing,
      event,
      notification: notifResult,
    };
  }

  // Case 2: Repeated save with identical status (and no arrivalTime change) -> no duplicate event/notification
  const statusChanged = existing.currentStatus !== status;
  if (!statusChanged && !isCorrection && !arrivalTime) {
    return {
      action: 'UNCHANGED',
      attendance: existing,
      event: null,
      notification: { skipped: true, reason: 'Status unchanged' },
    };
  }

  const previousStatus = existing.currentStatus;
  let arrivalUtc = existing.arrivalTime;
  let lateMinutes = existing.lateMinutes;
  let eventType = ATTENDANCE_EVENT_TYPES.ATTENDANCE_UPDATED;
  let shouldNotify = false;
  let notificationType = null;

  // Critical workflow: ABSENT -> LATE (student arrived late after being marked absent)
  if (
    previousStatus === ATTENDANCE_STATUS.ABSENT &&
    status === ATTENDANCE_STATUS.LATE &&
    !isCorrection
  ) {
    arrivalUtc = parseArrivalInstant(arrivalTime, date, tz);
    lateMinutes = calculateLateMinutes(existing.scheduledStartTime, arrivalUtc);
    eventType = ATTENDANCE_EVENT_TYPES.STUDENT_ARRIVED;
    shouldNotify = true;
    notificationType = NOTIFICATION_TYPES.LATE_ARRIVAL_ALERT;
  } else if (isCorrection) {
    eventType = ATTENDANCE_EVENT_TYPES.ATTENDANCE_CORRECTED;
    if (status === ATTENDANCE_STATUS.LATE) {
      arrivalUtc = parseArrivalInstant(arrivalTime, date, tz);
      lateMinutes = calculateLateMinutes(existing.scheduledStartTime, arrivalUtc);
    } else if (status === ATTENDANCE_STATUS.ABSENT) {
      arrivalUtc = null;
      lateMinutes = 0;
    } else {
      arrivalUtc = arrivalTime ? parseArrivalInstant(arrivalTime, date, tz) : new Date();
      lateMinutes = 0;
    }
  } else {
    // General status update (e.g., PRESENT -> ABSENT, PRESENT -> LATE, LATE arrival time refined)
    if (status === ATTENDANCE_STATUS.LATE) {
      arrivalUtc = parseArrivalInstant(arrivalTime, date, tz);
      lateMinutes = calculateLateMinutes(existing.scheduledStartTime, arrivalUtc);
      if (statusChanged) {
        eventType = ATTENDANCE_EVENT_TYPES.LATE_MARKED;
        shouldNotify = true;
        notificationType = NOTIFICATION_TYPES.LATE_ARRIVAL_ALERT;
      }
    } else if (status === ATTENDANCE_STATUS.ABSENT) {
      arrivalUtc = null;
      lateMinutes = 0;
      if (statusChanged) {
        eventType = ATTENDANCE_EVENT_TYPES.ABSENT_MARKED;
        shouldNotify = true;
        notificationType = NOTIFICATION_TYPES.ABSENCE_ALERT;
      }
    } else {
      arrivalUtc = arrivalTime ? parseArrivalInstant(arrivalTime, date, tz) : new Date();
      lateMinutes = 0;
      if (statusChanged) {
        eventType = ATTENDANCE_EVENT_TYPES.PRESENT_MARKED;
        shouldNotify = true;
        notificationType = NOTIFICATION_TYPES.PRESENT_CONFIRMATION;
      }
    }
  }

  existing.currentStatus = status;
  existing.arrivalTime = arrivalUtc;
  existing.lateMinutes = lateMinutes;
  existing.lastUpdatedBy = performedBy;
  if (remarks !== undefined && remarks !== null) {
    existing.remarks = remarks;
  }
  await existing.save();

  // Always APPEND a new immutable event; original ABSENT_MARKED event is NEVER overwritten/deleted
  const event = await AttendanceEvent.create({
    attendanceId: existing._id,
    studentId: student._id,
    batchId: batch._id,
    eventType,
    previousStatus,
    newStatus: status,
    eventTime: new Date(),
    arrivalTime: arrivalUtc,
    lateMinutes: status === ATTENDANCE_STATUS.LATE ? lateMinutes : null,
    performedBy,
    remarks: remarks || null,
  });

  let notifResult = { skipped: true, reason: 'No notification required for this update' };
  if (shouldNotify && notificationType) {
    notifResult = await queueAttendanceNotification({
      student,
      batch,
      attendance: existing,
      attendanceEvent: event,
      notificationType,
      customIdempotencyKey: `${existing._id.toString()}:${notificationType}`,
    });
  }

  return {
    action: 'UPDATED',
    attendance: existing,
    event,
    notification: notifResult,
  };
}

/**
 * Bulk marks attendance for multiple students in a batch on a given IST date.
 */
export async function markBatchAttendance({ batch, date, records, performedBy }) {
  const settings = await getEffectiveSettings(batch._id);
  const classDate = date || getLocalDateString(new Date(), settings.timezone);

  const uniqueStudentIds = [...new Set(records.map((r) => r.studentId))];
  const enrolledSet = new Set(batch.studentIds.map((id) => id.toString()));

  // Validate every student belongs to this batch
  const invalidIds = uniqueStudentIds.filter((id) => !enrolledSet.has(id));
  if (invalidIds.length > 0) {
    throw ApiError.badRequest('One or more students are not enrolled in this batch', [
      { field: 'records', message: `Students not in batch: ${invalidIds.join(', ')}` },
    ]);
  }

  const students = await Student.find({ _id: { $in: uniqueStudentIds }, isActive: true });
  const studentMap = new Map(students.map((s) => [s._id.toString(), s]));

  const results = [];
  for (const record of records) {
    const student = studentMap.get(record.studentId);
    if (!student) continue;

    const outcome = await upsertSingleAttendance({
      batch,
      student,
      date: classDate,
      status: record.status,
      arrivalTime: record.arrivalTime || null,
      remarks: record.remarks || null,
      isCorrection: Boolean(record.isCorrection),
      performedBy,
      tz: settings.timezone,
    });
    results.push({
      studentId: student._id,
      studentName: student.studentName,
      ...outcome,
    });
  }

  return {
    batchId: batch._id,
    date: classDate,
    processed: results.length,
    created: results.filter((r) => r.action === 'CREATED').length,
    updated: results.filter((r) => r.action === 'UPDATED').length,
    unchanged: results.filter((r) => r.action === 'UNCHANGED').length,
    results,
  };
}

/**
 * Updates an existing attendance record (e.g., ABSENT -> LATE late-arrival flow or correction).
 */
export async function updateAttendanceRecord({
  attendance,
  status,
  arrivalTime = null,
  remarks = null,
  isCorrection = false,
  performedBy,
}) {
  const [batch, student] = await Promise.all([
    Batch.findById(attendance.batchId),
    Student.findById(attendance.studentId),
  ]);

  if (!batch) throw ApiError.notFound('Associated batch not found');
  if (!student) throw ApiError.notFound('Associated student not found');

  const settings = await getEffectiveSettings(batch._id);

  return upsertSingleAttendance({
    batch,
    student,
    date: attendance.date,
    status,
    arrivalTime,
    remarks,
    isCorrection,
    performedBy,
    tz: settings.timezone,
  });
}

/**
 * Builds the complete chronological attendance timeline merging:
 * class start, attendance events, notifications, and parent responses.
 */
export async function getAttendanceTimeline(attendanceId) {
  const attendance = await Attendance.findById(attendanceId)
    .populate('studentId', 'studentName className parentName parentPhone whatsappNumber email')
    .populate('batchId', 'batchName subject className startTime endTime teacherId')
    .populate('markedBy', 'name role')
    .lean();

  if (!attendance) {
    throw ApiError.notFound('Attendance record not found');
  }

  const [events, notifications, responses] = await Promise.all([
    AttendanceEvent.find({ attendanceId })
      .populate('performedBy', 'name role')
      .sort({ eventTime: 1 })
      .lean(),
    Notification.find({ attendanceId }).sort({ createdAt: 1 }).lean(),
    ParentResponse.find({ attendanceId })
      .populate('resolvedBy', 'name role')
      .sort({ responseTime: 1 })
      .lean(),
  ]);

  const timeline = [
    {
      category: 'CLASS',
      type: 'CLASS_SCHEDULED',
      timestamp: attendance.scheduledStartTime,
      summary: `Scheduled class start (${attendance.batchId?.batchName || 'Batch'})`,
      details: null,
    },
    ...events.map((evt) => ({
      category: 'ATTENDANCE_EVENT',
      type: evt.eventType,
      timestamp: evt.eventTime,
      summary: buildEventSummary(evt),
      details: {
        previousStatus: evt.previousStatus,
        newStatus: evt.newStatus,
        arrivalTime: evt.arrivalTime,
        lateMinutes: evt.lateMinutes,
        performedBy: evt.performedBy,
        remarks: evt.remarks,
      },
    })),
    ...notifications.map((notif) => ({
      category: 'NOTIFICATION',
      type: notif.notificationType,
      timestamp: notif.sentAt || notif.createdAt,
      summary: `${notif.channel} ${notif.notificationType.replace(/_/g, ' ').toLowerCase()} (${notif.deliveryStatus})`,
      details: {
        id: notif._id,
        channel: notif.channel,
        provider: notif.provider,
        deliveryStatus: notif.deliveryStatus,
        parentPhone: notif.parentPhone,
        recipientEmail: notif.recipientEmail || notif.metadata?.recipientEmail || null,
        errorMessage: notif.errorMessage,
      },
    })),
    ...responses.map((resp) => ({
      category: 'PARENT_RESPONSE',
      type: resp.responseType,
      timestamp: resp.responseTime,
      summary: `Parent responded: ${resp.responseType.replace(/_/g, ' ').toLowerCase()}`,
      details: {
        id: resp._id,
        status: resp.status,
        responseMessage: resp.responseMessage,
        channel: resp.channel,
        resolvedBy: resp.resolvedBy,
        resolvedAt: resp.resolvedAt,
      },
    })),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return {
    attendance,
    events,
    notifications,
    parentResponses: responses,
    timeline,
  };
}

function buildEventSummary(evt) {
  if (evt.eventType === ATTENDANCE_EVENT_TYPES.STUDENT_ARRIVED) {
    return `Student arrived late by ${evt.lateMinutes ?? 0} minutes (updated from ${evt.previousStatus} to ${evt.newStatus})`;
  }
  if (evt.eventType === ATTENDANCE_EVENT_TYPES.ATTENDANCE_CORRECTED) {
    return `Attendance corrected from ${evt.previousStatus} to ${evt.newStatus}`;
  }
  if (evt.eventType === ATTENDANCE_EVENT_TYPES.ABSENT_MARKED) {
    return 'Student marked absent';
  }
  if (evt.eventType === ATTENDANCE_EVENT_TYPES.PRESENT_MARKED) {
    return 'Student marked present';
  }
  if (evt.eventType === ATTENDANCE_EVENT_TYPES.LATE_MARKED) {
    return `Student marked late (${evt.lateMinutes ?? 0} minutes)`;
  }
  return `Attendance updated from ${evt.previousStatus} to ${evt.newStatus}`;
}
