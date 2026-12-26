import mongoose from 'mongoose';

const studentSchema = new mongoose.Schema(
  {
    studentName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    className: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      index: true,
    },
    parentName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    parentPhone: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    whatsappNumber: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Student email address is required.'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please enter a valid email address.'],
    },
    batchIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Batch',
      },
    ],
    parentConsent: {
      type: Boolean,
      default: true,
    },
    consentAt: {
      type: Date,
      default: Date.now,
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

studentSchema.index({ studentName: 1, className: 1 });
studentSchema.index({ batchIds: 1, isActive: 1 });
studentSchema.index({ studentName: 'text', parentName: 'text', parentPhone: 'text' });

export const Student = mongoose.model('Student', studentSchema);
