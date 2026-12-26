import mongoose from 'mongoose';

export const SETTINGS_SCOPES = Object.freeze({
  CENTRE: 'CENTRE',
  BATCH: 'BATCH',
});

const settingsSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: Object.values(SETTINGS_SCOPES),
      required: true,
      default: SETTINGS_SCOPES.CENTRE,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
    },
    centreName: {
      type: String,
      trim: true,
      default: 'AttendAlert Tuition Centre',
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
    },
    whatsappEnabled: {
      type: Boolean,
      default: true,
    },
    emailEnabled: {
      type: Boolean,
      default: true,
    },
    emailFallbackEnabled: {
      type: Boolean,
      default: true,
    },
    smsEnabled: {
      type: Boolean,
      default: false,
    },
    smsFallbackEnabled: {
      type: Boolean,
      default: false,
    },
    absentAlertEnabled: {
      type: Boolean,
      default: true,
    },
    lateAlertEnabled: {
      type: Boolean,
      default: true,
    },
    // Present notifications are OFF by default to control messaging costs
    presentAlertEnabled: {
      type: Boolean,
      default: false,
    },
    notificationMode: {
      type: String,
      enum: ['mock', 'live'],
      default: 'mock',
    },
    smsProvider: {
      type: String,
      enum: ['mock'],
      default: 'mock',
    },
    whatsappProvider: {
      type: String,
      enum: ['mock', 'cloud'],
      default: 'mock',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

// One singleton CENTRE settings doc, and at most one override doc per batchId
settingsSchema.index(
  { scope: 1, batchId: 1 },
  { unique: true }
);

export const Settings = mongoose.model('Settings', settingsSchema);
