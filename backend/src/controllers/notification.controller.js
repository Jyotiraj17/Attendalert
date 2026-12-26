import mongoose from 'mongoose';
import {
  Notification,
  DELIVERY_STATUS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
} from '../models/Notification.js';
import { Attendance } from '../models/Attendance.js';
import { Batch } from '../models/Batch.js';
import { Student } from '../models/Student.js';
import { USER_ROLES } from '../models/User.js';
import { env, getProviderStatus } from '../config/env.js';
import { getAccessibleBatchIds } from '../middleware/role.middleware.js';
import {
  handleWhatsappWebhookPayload,
  processNotificationById,
  queueAttendanceNotification,
  sendSingleTestEmail,
  verifyWhatsappWebhookSignature,
} from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const { batchId, studentId, attendanceId, notificationType, channel, deliveryStatus } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  const filter = {};

  if (batchId && mongoose.isValidObjectId(batchId)) {
    if (
      accessibleBatchIds !== null &&
      !accessibleBatchIds.some((id) => id.toString() === batchId)
    ) {
      throw ApiError.forbidden('You do not have access to this batch');
    }
    filter.batchId = batchId;
  } else if (accessibleBatchIds !== null) {
    filter.batchId = { $in: accessibleBatchIds };
  }

  if (studentId && mongoose.isValidObjectId(studentId)) filter.studentId = studentId;
  if (attendanceId && mongoose.isValidObjectId(attendanceId)) filter.attendanceId = attendanceId;
  if (notificationType && Object.values(NOTIFICATION_TYPES).includes(notificationType)) {
    filter.notificationType = notificationType;
  }
  if (channel && Object.values(NOTIFICATION_CHANNELS).includes(channel)) filter.channel = channel;
  if (deliveryStatus && Object.values(DELIVERY_STATUS).includes(deliveryStatus)) {
    filter.deliveryStatus = deliveryStatus;
  }

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .populate('studentId', 'studentName className parentName parentPhone email')
      .populate('batchId', 'batchName subject className startTime')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Notification.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Notifications retrieved successfully',
    data: {
      notifications,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

export const getNotificationById = asyncHandler(async (req, res) => {
  const notification = await Notification.findById(req.params.id)
    .populate('studentId', 'studentName className parentName parentPhone whatsappNumber email')
    .populate('batchId', 'batchName subject className teacherId')
    .populate('attendanceId');

  if (!notification) throw ApiError.notFound('Notification not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    notification.batchId?.teacherId?.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You do not have permission to view this notification');
  }

  return sendSuccess(res, {
    message: 'Notification retrieved successfully',
    data: { notification },
  });
});

export const sendManualNotification = asyncHandler(async (req, res) => {
  const { attendanceId, notificationType, channel, forceResend = false } = req.body;

  if (!mongoose.isValidObjectId(attendanceId)) {
    throw ApiError.badRequest('Valid attendanceId is required');
  }
  if (!Object.values(NOTIFICATION_TYPES).includes(notificationType)) {
    throw ApiError.badRequest('Invalid notificationType');
  }
  if (channel && ![NOTIFICATION_CHANNELS.WHATSAPP, NOTIFICATION_CHANNELS.EMAIL].includes(channel)) {
    throw ApiError.badRequest('Invalid channel (WHATSAPP or EMAIL)');
  }

  const attendance = await Attendance.findById(attendanceId);
  if (!attendance) throw ApiError.notFound('Attendance record not found');

  const [batch, student] = await Promise.all([
    Batch.findById(attendance.batchId),
    Student.findById(attendance.studentId),
  ]);
  if (!batch || !student) throw ApiError.notFound('Associated batch or student not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    batch.teacherId.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  // Use default ${attendanceId}:${notificationType}:${channel} key when not forcing resend
  // so manual sends share the same idempotency guard as automated attendance alerts.
  const customKey = forceResend
    ? `${attendance._id.toString()}:${notificationType}:manual:${Date.now()}`
    : null;

  const result = await queueAttendanceNotification({
    student,
    batch,
    attendance,
    notificationType,
    preferredChannel: channel || null,
    customIdempotencyKey: customKey,
    extraMetadata: { triggeredBy: req.user._id.toString(), manual: true },
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'NOTIFICATION_MANUAL_SEND',
    entityType: 'Notification',
    entityId: result.notification?._id || null,
    details: { attendanceId, notificationType, channel, duplicate: Boolean(result.duplicate) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: result.queued ? 201 : 200,
    message: result.duplicate
      ? 'Notification already exists for this event (duplicate prevented)'
      : result.skipped
        ? result.reason
        : 'Notification queued and processed',
    data: result,
  });
});

export const retryNotification = asyncHandler(async (req, res) => {
  const notification = await Notification.findById(req.params.id).populate('batchId', 'teacherId');
  if (!notification) throw ApiError.notFound('Notification not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    notification.batchId?.teacherId?.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  if (notification.deliveryStatus !== DELIVERY_STATUS.FAILED) {
    throw ApiError.badRequest('Only FAILED notifications can be manually retried');
  }

  notification.deliveryStatus = DELIVERY_STATUS.QUEUED;
  notification.retryCount = 0;
  notification.nextRetryAt = new Date();
  notification.processingLockedAt = null;
  await notification.save();

  const updated = await processNotificationById(notification._id);

  await recordAudit({
    actorId: req.user._id,
    action: 'NOTIFICATION_RETRIED',
    entityType: 'Notification',
    entityId: notification._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Notification retry processed',
    data: { notification: updated || notification },
  });
});

export const verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && token === env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.status(403).json({
    success: false,
    message: 'Webhook verification failed',
    errors: [],
  });
};

export const receiveWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-hub-signature-256'];
  const isValid = verifyWhatsappWebhookSignature(req.rawBody, signature);

  if (!isValid) {
    throw ApiError.unauthorized('Invalid webhook signature');
  }

  const summary = await handleWhatsappWebhookPayload(req.body);
  return sendSuccess(res, {
    message: 'Webhook processed successfully',
    data: summary,
  });
});

export const getNotificationProviderStatus = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    message: 'Notification provider readiness retrieved',
    data: getProviderStatus(),
  });
});

export const sendTestEmailHandler = asyncHandler(async (req, res) => {
  const {
    to,
    mode = 'mock',
    notificationType = NOTIFICATION_TYPES.ABSENCE_ALERT,
    variables = {},
  } = req.body || {};

  if (!to || typeof to !== 'string') {
    throw ApiError.badRequest('Provide a single valid email address in "to"');
  }
  if (!['mock', 'live'].includes(mode)) {
    throw ApiError.badRequest('mode must be "mock" or "live"');
  }
  const allowedTypes = [...Object.values(NOTIFICATION_TYPES), 'ADMIN_NOTIFICATION'];
  if (!allowedTypes.includes(notificationType)) {
    throw ApiError.badRequest('Invalid notificationType');
  }

  const result = await sendSingleTestEmail({
    to,
    mode,
    notificationType,
    variables,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'NOTIFICATION_TEST_EMAIL',
    entityType: 'Notification',
    entityId: null,
    details: {
      mode: result.mode,
      provider: result.provider,
      status: result.status,
      deliveryConfirmed: false,
      recipientDomain: result.to && result.to.includes('@') ? result.to.split('@')[1] : null,
    },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: result.success ? 200 : 400,
    message: result.note || result.error || 'Test email processed',
    data: result,
  });
});
