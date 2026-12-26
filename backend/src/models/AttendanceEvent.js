import mongoose from 'mongoose';

export const ATTENDANCE_EVENT_TYPES = Object.freeze({
  PRESENT_MARKED: 'PRESENT_MARKED',
  ABSENT_MARKED: 'ABSENT_MARKED',
  LATE_MARKED: 'LATE_MARKED',
  STUDENT_ARRIVED: 'STUDENT_ARRIVED',
  ATTENDANCE_CORRECTED: 'ATTENDANCE_CORRECTED',
  ATTENDANCE_UPDATED: 'ATTENDANCE_UPDATED',
});

const attendanceEventSchema = new mongoose.Schema(
  {
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attendance',
      required: true,
      immutable: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      immutable: true,
      index: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
      immutable: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: Object.values(ATTENDANCE_EVENT_TYPES),
      required: true,
      immutable: true,
    },
    previousStatus: {
      type: String,
      enum: ['PRESENT', 'ABSENT', 'LATE', null],
      default: null,
      immutable: true,
    },
    newStatus: {
      type: String,
      enum: ['PRESENT', 'ABSENT', 'LATE'],
      required: true,
      immutable: true,
    },
    eventTime: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    arrivalTime: {
      type: Date,
      default: null,
      immutable: true,
    },
    lateMinutes: {
      type: Number,
      default: null,
      immutable: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

attendanceEventSchema.index({ attendanceId: 1, eventTime: 1 });
attendanceEventSchema.index({ studentId: 1, eventTime: -1 });

// Prevent accidental mutation/deletion of immutable attendance history
function blockMutation(next) {
  next(new Error('AttendanceEvent records are immutable and cannot be modified or deleted.'));
}

attendanceEventSchema.pre('updateOne', blockMutation);
attendanceEventSchema.pre('updateMany', blockMutation);
attendanceEventSchema.pre('findOneAndUpdate', blockMutation);
attendanceEventSchema.pre('deleteOne', blockMutation);
attendanceEventSchema.pre('deleteMany', blockMutation);
attendanceEventSchema.pre('findOneAndDelete', blockMutation);

export const AttendanceEvent = mongoose.model('AttendanceEvent', attendanceEventSchema);
