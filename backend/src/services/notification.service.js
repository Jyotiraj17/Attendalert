import crypto from 'crypto';
import {
  Notification,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  DELIVERY_STATUS,
} from '../models/Notification.js';
import {
  ParentResponse,
  PARENT_RESPONSE_STATUS,
  PARENT_RESPONSE_TYPES,
} from '../models/ParentResponse.js';
import { Student } from '../models/Student.js';
import { User, USER_ROLES } from '../models/User.js';
import { env, isWhatsappConfigured } from '../config/env.js';
import { formatLocalTime, formatTimeString12h } from '../utils/dateTime.js';
import { generateOpaqueToken, hashToken } from '../utils/generateToken.js';
import { getEffectiveSettings } from './settings.service.js';
import { assertWhatsappProvider } from './whatsapp/whatsapp.interface.js';
import { mockWhatsappProvider } from './whatsapp/mock.whatsapp.js';
import { cloudWhatsappProvider } from './whatsapp/cloud.whatsapp.js';
import {
  isValidEmail,
  sendAdminNotification,
  sendAttendanceAlert,
  sendTestEmail,
} from './email.service.js';

const PROCESSING_LOCK_MS = 2 * 60 * 1000;

const whatsappProviders = {
  mock: assertWhatsappProvider(mockWhatsappProvider),
  cloud: assertWhatsappProvider(cloudWhatsappProvider),
};

let workerTimer = null;
let workerRunning = false;
let activeTickPromise = null;

function selectWhatsappProvider(settings) {
  if (settings.notificationMode === 'mock') return whatsappProviders.mock;
  return whatsappProviders[settings.whatsappProvider] || whatsappProviders.mock;
}

export function buildParentResponseUrl(rawToken) {
  const baseUrl = (env.clientOrigins[0] || 'http://localhost:5173').replace(/\/$/, '');
  return `${baseUrl}/parent/respond?token=${rawToken}`;
}

export function buildNotificationContent({
  notificationType,
  student,
  batch,
  attendance,
  tz = 'Asia/Kolkata',
  responseUrl = null,
}) {
  const scheduledTime = formatTimeString12h(batch.startTime, tz);
  const arrivalTime = attendance.arrivalTime ? formatLocalTime(attendance.arrivalTime, tz) : null;
  const lateMinutes = attendance.lateMinutes ?? 0;

  if (notificationType === NOTIFICATION_TYPES.ABSENCE_ALERT) {
    const lines = [
      'Dear Parent,',
      '',
      `Your child ${student.studentName} has been marked absent for today's tuition class.`,
      '',
      `Batch: ${batch.batchName}`,
      `Scheduled time: ${scheduledTime}`,
      '',
      'Please let us know if you are already aware of the absence.',
    ];
    if (responseUrl) {
      lines.push('', `Respond securely here: ${responseUrl}`);
    }
    return {
      message: lines.join('\n'),
      templateParams: [student.studentName, batch.batchName, scheduledTime],
      smsVariables: {
        studentName: student.studentName,
        batchName: batch.batchName,
        scheduledTime,
        responseUrl: responseUrl || '',
      },
    };
  }

  if (notificationType === NOTIFICATION_TYPES.LATE_ARRIVAL_ALERT) {
    const lines = [
      'Dear Parent,',
      '',
      `Your child ${student.studentName} has now arrived at the tuition centre.`,
      '',
      `Batch: ${batch.batchName}`,
      `Scheduled time: ${scheduledTime}`,
      `Arrival time: ${arrivalTime || 'N/A'}`,
      `Late by: ${lateMinutes} minutes.`,
    ];
    return {
      message: lines.join('\n'),
      templateParams: [
        student.studentName,
        batch.batchName,
        scheduledTime,
        arrivalTime || 'N/A',
        String(lateMinutes),
      ],
      smsVariables: {
        studentName: student.studentName,
        batchName: batch.batchName,
        scheduledTime,
        arrivalTime: arrivalTime || 'N/A',
        lateMinutes: String(lateMinutes),
      },
    };
  }

  const lines = [
    'Dear Parent,',
    '',
    `Your child ${student.studentName} has been marked present for today's ${batch.batchName} tuition session.`,
    '',
    `Scheduled time: ${scheduledTime}`,
    'Attendance confirmed.',
  ];
  return {
    message: lines.join('\n'),
    templateParams: [student.studentName, batch.batchName, scheduledTime],
    smsVariables: {
      studentName: student.studentName,
      batchName: batch.batchName,
      scheduledTime,
    },
  };
}

function isAlertTypeEnabled(settings, notificationType) {
  if (notificationType === NOTIFICATION_TYPES.ABSENCE_ALERT) return settings.absentAlertEnabled;
  if (notificationType === NOTIFICATION_TYPES.LATE_ARRIVAL_ALERT) return settings.lateAlertEnabled;
  if (notificationType === NOTIFICATION_TYPES.PRESENT_CONFIRMATION) {
    return settings.presentAlertEnabled === true;
  }
  return false;
}

/**
 * Enqueues a notification safely with strict idempotency.
 * Returns null if disabled by settings, missing parent consent, or already queued/sent.
 */
export async function queueAttendanceNotification({
  student,
  batch,
  attendance,
  attendanceEvent,
  notificationType,
  preferredChannel = null,
  customIdempotencyKey = null,
  extraMetadata = {},
  processImmediately = true,
}) {
  if (student.parentConsent === false) {
    return { skipped: true, reason: 'Parent consent not granted' };
  }

  const settings = await getEffectiveSettings(batch._id);
  if (!isAlertTypeEnabled(settings, notificationType)) {
    return { skipped: true, reason: `${notificationType} is disabled in settings` };
  }

  let channel = preferredChannel;
  // Legacy SMS requests are routed to email so MSG91/SMS is never invoked.
  if (channel === NOTIFICATION_CHANNELS.SMS) {
    channel = NOTIFICATION_CHANNELS.EMAIL;
  }

  if (!channel) {
    const whatsappUsable =
      settings.whatsappEnabled &&
      (settings.whatsappProvider === 'cloud'
        ? isWhatsappConfigured()
        : settings.notificationMode === 'mock');

    if (whatsappUsable) channel = NOTIFICATION_CHANNELS.WHATSAPP;
    else if (settings.emailEnabled !== false) channel = NOTIFICATION_CHANNELS.EMAIL;
    else return { skipped: true, reason: 'All configured notification channels are disabled' };
  }

  const recipientEmail = student.email ? String(student.email).trim().toLowerCase() : null;
  if (channel === NOTIFICATION_CHANNELS.EMAIL && !isValidEmail(recipientEmail || '')) {
    console.warn(
      `[Notification] Skipping EMAIL ${notificationType} for student ${student.studentName}: no valid registered email address`
    );
    return {
      skipped: true,
      reason: 'No valid registered email address found for this student',
    };
  }

  const idempotencyKey =
    customIdempotencyKey ||
    `${attendance._id.toString()}:${notificationType}:${channel}`;

  const existing = await Notification.findOne({ idempotencyKey });
  if (existing) {
    return { duplicate: true, notification: existing };
  }

  const rawResponseToken =
    notificationType === NOTIFICATION_TYPES.ABSENCE_ALERT ? generateOpaqueToken(32) : null;
  const responseUrl = rawResponseToken ? buildParentResponseUrl(rawResponseToken) : null;
  const expiryHours = env.PARENT_RESPONSE_TOKEN_EXPIRY_HOURS || 48;

  const { message, templateParams, smsVariables } = buildNotificationContent({
    notificationType,
    student,
    batch,
    attendance,
    tz: settings.timezone,
    responseUrl,
  });

  const providerName =
    channel === NOTIFICATION_CHANNELS.WHATSAPP
      ? selectWhatsappProvider(settings).name
      : settings.notificationMode === 'mock'
        ? 'mock'
        : 'email';

  const parentPhone =
    channel === NOTIFICATION_CHANNELS.WHATSAPP
      ? student.whatsappNumber || student.parentPhone
      : student.parentPhone;

  const scheduledTimeFormatted = formatTimeString12h(batch.startTime, settings.timezone);
  const arrivalTimeFormatted = attendance.arrivalTime
    ? formatLocalTime(attendance.arrivalTime, settings.timezone)
    : null;

  let notification;
  try {
    notification = await Notification.create({
      studentId: student._id,
      batchId: batch._id,
      attendanceId: attendance._id,
      attendanceEventId: attendanceEvent?._id || null,
      parentPhone,
      recipientEmail: channel === NOTIFICATION_CHANNELS.EMAIL ? recipientEmail : recipientEmail || null,
      notificationType,
      channel,
      provider: providerName,
      message,
      deliveryStatus: DELIVERY_STATUS.QUEUED,
      idempotencyKey,
      retryCount: 0,
      maxRetries: 3,
      nextRetryAt: new Date(),
      parentResponseTokenHash: rawResponseToken ? hashToken(rawResponseToken) : null,
      parentResponseExpiresAt: rawResponseToken
        ? new Date(Date.now() + expiryHours * 60 * 60 * 1000)
        : null,
      metadata: {
        templateParams,
        emailVariables: {
          ...smsVariables,
          scheduledTime: scheduledTimeFormatted,
          arrivalTime: arrivalTimeFormatted,
          lateMinutes: attendance.lateMinutes ?? 0,
        },
        recipientEmail,
        studentName: student.studentName,
        parentName: student.parentName,
        batchName: batch.batchName,
        centreName: settings.centreName,
        date: attendance.date,
        scheduledTime: scheduledTimeFormatted,
        arrivalTime: arrivalTimeFormatted,
        lateMinutes: attendance.lateMinutes ?? 0,
        mode: settings.notificationMode,
        isMock: providerName === 'mock',
        deliveryConfirmed: false,
        responseUrl: channel === NOTIFICATION_CHANNELS.EMAIL || !env.isProduction ? responseUrl : undefined,
        ...extraMetadata,
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      const dup = await Notification.findOne({ idempotencyKey });
      return { duplicate: true, notification: dup };
    }
    throw err;
  }

  if (processImmediately) {
    await processNotificationById(notification._id);
    notification = await Notification.findById(notification._id);
  }

  return {
    queued: true,
    notification,
    ...(rawResponseToken && !env.isProduction ? { devResponseToken: rawResponseToken } : {}),
  };
}

/**
 * Atomically claims and dispatches a single queued notification.
 * Implements retry backoff and automatic WhatsApp -> Email fallback.
 */
export async function processNotificationById(notificationId) {
  const lockExpiry = new Date(Date.now() - PROCESSING_LOCK_MS);
  const notification = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      deliveryStatus: { $in: [DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.PENDING] },
      $or: [{ processingLockedAt: null }, { processingLockedAt: { $lt: lockExpiry } }],
    },
    { $set: { processingLockedAt: new Date() } },
    { new: true }
  );

  if (!notification) return null;

  const settings = await getEffectiveSettings(notification.batchId);
  const isWhatsapp = notification.channel === NOTIFICATION_CHANNELS.WHATSAPP;
  const fallbackProviderName = settings.notificationMode === 'mock' ? 'mock' : 'email';

  let result;
  try {
    if (isWhatsapp) {
      const waProvider = selectWhatsappProvider(settings);
      result = await waProvider.send({
        to: notification.parentPhone,
        message: notification.message,
        notificationType: notification.notificationType,
        templateParams: notification.metadata?.templateParams || [],
        variables: notification.metadata?.emailVariables || notification.metadata?.smsVariables || {},
        metadata: notification.metadata || {},
      });
    } else {
      // EMAIL channel (and any legacy queued SMS notifications) dispatch via Nodemailer email service
      let recipientEmail =
        notification.recipientEmail || notification.metadata?.recipientEmail || null;

      if (!recipientEmail && notification.studentId) {
        const studentDoc = await Student.findById(notification.studentId)
          .select('email studentName parentName')
          .lean();
        recipientEmail = studentDoc?.email || null;
      }

      if (!isValidEmail(recipientEmail || '')) {
        result = {
          success: false,
          provider: fallbackProviderName,
          providerMessageId: null,
          status: 'FAILED',
          providerStatus: 'INVALID_EMAIL',
          retryable: false,
          deliveryConfirmed: false,
          isMock: settings.notificationMode === 'mock',
          error: 'No valid registered email address found for recipient',
        };
      } else {
        const emailVars =
          notification.metadata?.emailVariables || notification.metadata?.smsVariables || {};
        result = await sendAttendanceAlert({
          to: recipientEmail,
          studentName: notification.metadata?.studentName || emailVars.studentName || 'Student',
          parentName: notification.metadata?.parentName || 'Parent',
          batchName: notification.metadata?.batchName || emailVars.batchName || 'Tuition Batch',
          notificationType: notification.notificationType,
          date: notification.metadata?.date || null,
          scheduledTime: notification.metadata?.scheduledTime || emailVars.scheduledTime || null,
          arrivalTime: notification.metadata?.arrivalTime || emailVars.arrivalTime || null,
          lateMinutes: notification.metadata?.lateMinutes ?? emailVars.lateMinutes ?? 0,
          responseUrl: notification.metadata?.responseUrl || emailVars.responseUrl || null,
          centreName: notification.metadata?.centreName || settings.centreName,
          metadata: notification.metadata || {},
          allowMockFallback: settings.notificationMode === 'mock',
          forceLive: settings.notificationMode === 'live',
        });
      }
    }
  } catch (err) {
    result = {
      success: false,
      provider: isWhatsapp ? selectWhatsappProvider(settings).name : fallbackProviderName,
      providerMessageId: null,
      status: 'FAILED',
      retryable: true,
      deliveryConfirmed: false,
      isMock: settings.notificationMode === 'mock',
      error: err?.message || 'Unexpected provider error',
    };
  }

  const attemptMeta = {
    ...(notification.metadata && typeof notification.metadata === 'object'
      ? notification.metadata
      : {}),
    mode: settings.notificationMode,
    isMock: result.isMock ?? result.provider === 'mock',
    deliveryConfirmed: false,
    providerStatus: result.providerStatus || (result.success ? 'ACCEPTED' : 'FAILED'),
    lastAttemptAt: new Date().toISOString(),
  };

  if (result.success) {
    notification.provider = result.provider;
    notification.providerMessageId = result.providerMessageId;
    notification.deliveryStatus = DELIVERY_STATUS.SENT;
    notification.sentAt = new Date();
    notification.errorMessage = null;
    notification.processingLockedAt = null;
    notification.metadata = attemptMeta;
    await notification.save();
    return notification;
  }

  // Delivery attempt failed
  notification.retryCount += 1;
  notification.errorMessage = result.error || 'Provider delivery failed';
  notification.provider = result.provider;
  notification.processingLockedAt = null;
  notification.metadata = attemptMeta;

  const shouldRetry =
    result.retryable !== false && notification.retryCount < notification.maxRetries;

  if (shouldRetry) {
    // Exponential backoff: 30s, 60s, 120s... capped at 10m
    const backoffMs = Math.min(30_000 * Math.pow(2, notification.retryCount - 1), 10 * 60_000);
    notification.deliveryStatus = DELIVERY_STATUS.QUEUED;
    notification.nextRetryAt = new Date(Date.now() + backoffMs);
    await notification.save();
    return notification;
  }

  // Non-retryable failure or exhausted retries -> mark FAILED and trigger Email fallback if eligible
  notification.deliveryStatus = DELIVERY_STATUS.FAILED;
  await notification.save();

  if (
    notification.channel === NOTIFICATION_CHANNELS.WHATSAPP &&
    settings.emailEnabled !== false &&
    settings.emailFallbackEnabled !== false &&
    !notification.fallbackTriggered
  ) {
    await triggerEmailFallback(notification, settings);
  }

  return notification;
}

export async function triggerEmailFallback(failedWhatsappNotification, settings) {
  const fallbackKey = `${failedWhatsappNotification.idempotencyKey}:email_fallback`;
  const existing = await Notification.findOne({ idempotencyKey: fallbackKey });
  if (existing) return existing;

  let recipientEmail =
    failedWhatsappNotification.recipientEmail ||
    failedWhatsappNotification.metadata?.recipientEmail ||
    null;

  if (!recipientEmail && failedWhatsappNotification.studentId) {
    const student = await Student.findById(failedWhatsappNotification.studentId)
      .select('email')
      .lean();
    recipientEmail = student?.email || null;
  }

  if (!isValidEmail(recipientEmail || '')) {
    console.warn(
      `[Notification] Email fallback skipped for ${failedWhatsappNotification._id}: no valid registered email address`
    );
    return null;
  }

  const providerName = settings.notificationMode === 'mock' ? 'mock' : 'email';

  // Copy parentResponseTokenHash if the original WhatsApp alert carried a response token
  const fullOrig = await Notification.findById(failedWhatsappNotification._id).select(
    '+parentResponseTokenHash'
  );

  const fallbackNotification = await Notification.create({
    studentId: failedWhatsappNotification.studentId,
    batchId: failedWhatsappNotification.batchId,
    attendanceId: failedWhatsappNotification.attendanceId,
    attendanceEventId: failedWhatsappNotification.attendanceEventId,
    parentPhone: failedWhatsappNotification.parentPhone,
    recipientEmail: recipientEmail.trim().toLowerCase(),
    notificationType: failedWhatsappNotification.notificationType,
    channel: NOTIFICATION_CHANNELS.EMAIL,
    provider: providerName,
    message: failedWhatsappNotification.message,
    deliveryStatus: DELIVERY_STATUS.QUEUED,
    idempotencyKey: fallbackKey,
    fallbackFromNotificationId: failedWhatsappNotification._id,
    retryCount: 0,
    maxRetries: 3,
    nextRetryAt: new Date(),
    parentResponseTokenHash: fullOrig?.parentResponseTokenHash || null,
    parentResponseExpiresAt: fullOrig?.parentResponseExpiresAt || null,
    metadata: {
      ...failedWhatsappNotification.metadata,
      recipientEmail: recipientEmail.trim().toLowerCase(),
      isFallbackFrom: failedWhatsappNotification._id.toString(),
    },
  });

  await Notification.findByIdAndUpdate(failedWhatsappNotification._id, {
    $set: { fallbackTriggered: true },
  });

  await processNotificationById(fallbackNotification._id);
  return Notification.findById(fallbackNotification._id);
}

/**
 * Processes due notifications from the persistent MongoDB queue.
 */
export async function processDueNotifications(limit = 20) {
  if (workerRunning) return 0;
  workerRunning = true;
  let processed = 0;

  try {
    const now = new Date();
    const lockExpiry = new Date(now.getTime() - PROCESSING_LOCK_MS);
    const due = await Notification.find({
      deliveryStatus: { $in: [DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.PENDING] },
      nextRetryAt: { $lte: now },
      $or: [{ processingLockedAt: null }, { processingLockedAt: { $lt: lockExpiry } }],
    })
      .sort({ nextRetryAt: 1 })
      .limit(limit)
      .select('_id')
      .lean();

    for (const item of due) {
      try {
        await processNotificationById(item._id);
        processed += 1;
      } catch (itemErr) {
        console.error(
          `[NotificationWorker] Failed processing notification ${item._id}:`,
          itemErr.message
        );
      }
    }
  } catch (err) {
    console.error('[NotificationWorker] Error processing queue:', err.message);
  } finally {
    workerRunning = false;
  }

  return processed;
}

export function startNotificationWorker() {
  if (workerTimer || env.isTest) return;
  const intervalMs = env.NOTIFICATION_WORKER_INTERVAL_MS || 5000;
  workerTimer = setInterval(() => {
    if (workerRunning) return;
    activeTickPromise = processDueNotifications()
      .catch((err) => console.error('[NotificationWorker] Unhandled tick error:', err.message))
      .finally(() => {
        activeTickPromise = null;
      });
  }, intervalMs);
  console.log(`[NotificationWorker] Started (interval: ${intervalMs}ms)`);
}

export async function stopNotificationWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
  if (activeTickPromise) {
    await activeTickPromise;
  }
}

/**
 * Safe single-email test helper (delegates to reusable email.service.js).
 */
export async function sendSingleTestEmail({
  to,
  mode = 'mock',
  notificationType = NOTIFICATION_TYPES.ABSENCE_ALERT,
  variables = {},
}) {
  return sendTestEmail({ to, mode, notificationType, variables });
}

/**
 * Dispatches an admin notification email to all active ADMIN users with valid email addresses.
 * Never throws so email issues cannot break core application workflows.
 */
export async function notifyAdminsOfEvent({
  subject,
  title,
  message,
  details = [],
  actionUrl = null,
  actionLabel = 'Open Dashboard',
}) {
  try {
    const admins = await User.find({ role: USER_ROLES.ADMIN, isActive: true })
      .select('email name')
      .lean();

    const results = [];
    for (const admin of admins) {
      if (!isValidEmail(admin.email || '')) continue;
      const res = await sendAdminNotification({
        to: admin.email,
        subject,
        title,
        message,
        details,
        actionUrl,
        actionLabel,
      });
      results.push({ email: admin.email, success: res.success, status: res.status });
    }
    return results;
  } catch (err) {
    console.error('[Notification] Failed to notify admins via email:', err.message);
    return [];
  }
}

/**
 * Verifies Meta WhatsApp webhook HMAC-SHA256 signature when WHATSAPP_APP_SECRET is configured.
 */
export function verifyWhatsappWebhookSignature(rawBody, signatureHeader) {
  if (!env.WHATSAPP_APP_SECRET) {
    // Allow unsigned webhooks only outside production
    return !env.isProduction;
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected =
    'sha256=' +
    crypto
      .createHmac('sha256', env.WHATSAPP_APP_SECRET)
      .update(rawBody || '')
      .digest('hex');

  const sigBuf = Buffer.from(signatureHeader, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

const WHATSAPP_REPLY_MAP = {
  '1': PARENT_RESPONSE_TYPES.ALREADY_AWARE,
  '2': PARENT_RESPONSE_TYPES.STUDENT_SICK,
  '3': PARENT_RESPONSE_TYPES.PERSONAL_REASON,
  '4': PARENT_RESPONSE_TYPES.UNABLE_TO_ATTEND,
  '5': PARENT_RESPONSE_TYPES.CALLBACK_REQUESTED,
  '6': PARENT_RESPONSE_TYPES.OTHER,
};

export function mapResponseTypeToStatus(responseType) {
  if (responseType === PARENT_RESPONSE_TYPES.ALREADY_AWARE) {
    return PARENT_RESPONSE_STATUS.ACKNOWLEDGED;
  }
  if (responseType === PARENT_RESPONSE_TYPES.CALLBACK_REQUESTED) {
    return PARENT_RESPONSE_STATUS.CALLBACK_REQUESTED;
  }
  return PARENT_RESPONSE_STATUS.REASON_PROVIDED;
}

/**
 * Processes Meta WhatsApp webhook payloads for delivery statuses & incoming parent replies.
 */
export async function handleWhatsappWebhookPayload(payload) {
  const summary = { statusesUpdated: 0, repliesRecorded: 0 };
  const entries = payload?.entry || [];

  for (const entry of entries) {
    for (const change of entry?.changes || []) {
      const value = change?.value || {};

      // 1. Delivery status updates
      for (const statusUpdate of value.statuses || []) {
        const providerMessageId = statusUpdate.id;
        const rawStatus = String(statusUpdate.status || '').toLowerCase();
        if (!providerMessageId) continue;

        const notification = await Notification.findOne({ providerMessageId });
        if (!notification) continue;

        const timestamp = statusUpdate.timestamp
          ? new Date(Number(statusUpdate.timestamp) * 1000)
          : new Date();

        if (rawStatus === 'sent') {
          notification.deliveryStatus = DELIVERY_STATUS.SENT;
          notification.sentAt = notification.sentAt || timestamp;
        } else if (rawStatus === 'delivered') {
          notification.deliveryStatus = DELIVERY_STATUS.DELIVERED;
          notification.deliveredAt = timestamp;
        } else if (rawStatus === 'read') {
          notification.deliveryStatus = DELIVERY_STATUS.READ;
          notification.readAt = timestamp;
        } else if (rawStatus === 'failed') {
          notification.deliveryStatus = DELIVERY_STATUS.FAILED;
          notification.errorMessage =
            statusUpdate.errors?.[0]?.title ||
            statusUpdate.errors?.[0]?.message ||
            'WhatsApp delivery failed';
        }

        await notification.save();
        summary.statusesUpdated += 1;

        if (rawStatus === 'failed' && !notification.fallbackTriggered) {
          const settings = await getEffectiveSettings(notification.batchId);
          if (settings.emailEnabled !== false && settings.emailFallbackEnabled !== false) {
            await triggerEmailFallback(notification, settings);
          }
        }
      }

      // 2. Incoming parent replies
      for (const incoming of value.messages || []) {
        const contextMessageId = incoming.context?.id;
        let linkedNotification = null;

        if (contextMessageId) {
          linkedNotification = await Notification.findOne({ providerMessageId: contextMessageId });
        }

        if (!linkedNotification && incoming.from) {
          const last10 = String(incoming.from).slice(-10);
          linkedNotification = await Notification.findOne({
            notificationType: NOTIFICATION_TYPES.ABSENCE_ALERT,
            parentPhone: { $regex: `${last10}$` },
          }).sort({ createdAt: -1 });
        }

        if (!linkedNotification) continue;

        const existingReply = await ParentResponse.findOne({
          notificationId: linkedNotification._id,
        });
        if (existingReply) continue;

        const replyText =
          incoming.interactive?.button_reply?.title ||
          incoming.interactive?.list_reply?.title ||
          incoming.button?.text ||
          incoming.text?.body ||
          '';

        const trimmed = replyText.trim();
        const mappedType =
          WHATSAPP_REPLY_MAP[trimmed] ||
          WHATSAPP_REPLY_MAP[incoming.interactive?.button_reply?.id] ||
          PARENT_RESPONSE_TYPES.OTHER;

        await ParentResponse.create({
          studentId: linkedNotification.studentId,
          batchId: linkedNotification.batchId,
          attendanceId: linkedNotification.attendanceId,
          notificationId: linkedNotification._id,
          responseType: mappedType,
          responseMessage: trimmed || null,
          responseTime: incoming.timestamp
            ? new Date(Number(incoming.timestamp) * 1000)
            : new Date(),
          channel: 'WHATSAPP_REPLY',
          status: mapResponseTypeToStatus(mappedType),
        });

        summary.repliesRecorded += 1;
      }
    }
  }

  return summary;
}
