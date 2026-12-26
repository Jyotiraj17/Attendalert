import mongoose from 'mongoose';

const passwordResetSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    requestedIp: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Automatically remove expired reset documents after 1 hour buffer past expiry
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const PasswordReset = mongoose.model('PasswordReset', passwordResetSchema);
