import mongoose from 'mongoose';

export const ATTENDANCE_STATUS = Object.freeze({
  PRESENT: 'PRESENT',
  ABSENT: 'ABSENT',
  LATE: 'LATE',
});

const attendanceSchema = new mongoose.Schema(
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
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    scheduledStartTime: {
      type: Date,
      required: true,
    },
    scheduledEndTime: {
      type: Date,
      required: true,
    },
    currentStatus: {
      type: String,
      enum: Object.values(ATTENDANCE_STATUS),
      required: true,
    },
    arrivalTime: {
      type: Date,
      default: null,
    },
    lateMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lastUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    remarks: {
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

// Guarantees exactly one attendance record per student, batch, and IST class date
attendanceSchema.index({ studentId: 1, batchId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ batchId: 1, date: 1, currentStatus: 1 });
attendanceSchema.index({ studentId: 1, date: -1 });

export const Attendance = mongoose.model('Attendance', attendanceSchema);
