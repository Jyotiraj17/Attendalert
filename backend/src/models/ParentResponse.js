import mongoose from 'mongoose';

export const PARENT_RESPONSE_TYPES = Object.freeze({
  ALREADY_AWARE: 'ALREADY_AWARE',
  STUDENT_SICK: 'STUDENT_SICK',
  PERSONAL_REASON: 'PERSONAL_REASON',
  UNABLE_TO_ATTEND: 'UNABLE_TO_ATTEND',
  CALLBACK_REQUESTED: 'CALLBACK_REQUESTED',
  OTHER: 'OTHER',
});

export const PARENT_RESPONSE_STATUS = Object.freeze({
  RECEIVED: 'RECEIVED',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  REASON_PROVIDED: 'REASON_PROVIDED',
  CALLBACK_REQUESTED: 'CALLBACK_REQUESTED',
  RESOLVED: 'RESOLVED',
});

const parentResponseSchema = new mongoose.Schema(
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
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      required: true,
      unique: true,
    },
    responseType: {
      type: String,
      enum: Object.values(PARENT_RESPONSE_TYPES),
      required: true,
    },
    responseMessage: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    responseTime: {
      type: Date,
      required: true,
      default: Date.now,
    },
    channel: {
      type: String,
      enum: ['WEB_LINK', 'WHATSAPP_REPLY'],
      default: 'WEB_LINK',
    },
    status: {
      type: String,
      enum: Object.values(PARENT_RESPONSE_STATUS),
      required: true,
      default: PARENT_RESPONSE_STATUS.RECEIVED,
      index: true,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

parentResponseSchema.index({ batchId: 1, status: 1, responseTime: -1 });

export const ParentResponse = mongoose.model('ParentResponse', parentResponseSchema);
