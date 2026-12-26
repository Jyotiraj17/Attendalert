import mongoose from 'mongoose';

export const WORKING_DAYS = Object.freeze(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

const batchSchema = new mongoose.Schema(
  {
    batchName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    className: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    studentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
      },
    ],
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    workingDays: {
      type: [String],
      enum: WORKING_DAYS,
      default: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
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

batchSchema.index({ teacherId: 1, isActive: 1 });
batchSchema.index({ batchName: 1, className: 1 });

export const Batch = mongoose.model('Batch', batchSchema);
