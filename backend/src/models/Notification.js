import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze({
  ABSENCE_ALERT: 'ABSENCE_ALERT',
  LATE_ARRIVAL_ALERT: 'LATE_ARRIVAL_ALERT',
  PRESENT_CONFIRMATION: 'PRESENT_CONFIRMATION',
});

export const NOTIFICATION_CHANNELS = Object.freeze({
  WHATSAPP: 'WHATSAPP',
  EMAIL: 'EMAIL',
  SMS: 'SMS',
});

export const DELIVERY_STATUS = Object.freeze({
  PENDING: 'PENDING',
  QUEUED: 'QUEUED',
  SENT: 'SENT',
  DELIVERED: 'DELIVERED',
  FAILED: 'FAILED',
  READ: 'READ',
});

const notificationSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
      index: true,
    },
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attendance',
      required: true,
      index: true,
    },
    attendanceEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AttendanceEvent',
      default: null,
    },
    parentPhone: {
      type: String,
      required: true,
      trim: true,
    },
    recipientEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    notificationType: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
      index: true,
    },
    channel: {
      type: String,
      enum: Object.values(NOTIFICATION_CHANNELS),
      required: true,
    },
    provider: {
      type: String,
      enum: ['mock', 'cloud', 'email'],
      required: true,
      default: 'mock',
    },
    message: {
      type: String,
      required: true,
    },
    providerMessageId: {
      type: String,
      default: null,
      index: true,
    },
    deliveryStatus: {
      type: String,
      enum: Object.values(DELIVERY_STATUS),
      default: DELIVERY_STATUS.QUEUED,
      index: true,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
    },
    fallbackFromNotificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null,
    },
    fallbackTriggered: {
      type: Boolean,
      default: false,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxRetries: {
      type: Number,
      default: 3,
      min: 0,
    },
    nextRetryAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    processingLockedAt: {
      type: Date,
      default: null,
    },
    parentResponseTokenHash: {
      type: String,
      default: null,
      index: true,
      sparse: true,
      select: false,
    },
    parentResponseExpiresAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.parentResponseTokenHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ deliveryStatus: 1, nextRetryAt: 1 });
notificationSchema.index({ createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
