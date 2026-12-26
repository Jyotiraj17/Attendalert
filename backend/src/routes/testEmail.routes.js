import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { USER_ROLES } from '../models/User.js';
import { NOTIFICATION_TYPES } from '../models/Notification.js';
import { isValidEmail, sendTestEmail } from '../services/email.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// TEMPORARY: Remove this route and its mount in src/app.js once Postman SMTP testing is complete.
const router = Router();

const testEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 10000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many test email requests. Please wait 15 minutes and try again.',
    errors: [],
  },
});

const ALLOWED_TYPES = [...Object.values(NOTIFICATION_TYPES), 'ADMIN_NOTIFICATION'];

router.post(
  '/',
  authenticate,
  requireRole(USER_ROLES.ADMIN),
  testEmailLimiter,
  asyncHandler(async (req, res) => {
    const recipient = String(req.body?.to || req.body?.email || '').trim();
    const notificationType = req.body?.notificationType || 'ADMIN_NOTIFICATION';

    if (!recipient || !isValidEmail(recipient)) {
      throw ApiError.badRequest('Provide a valid recipient email address in "to" (or "email").');
    }

    if (!ALLOWED_TYPES.includes(notificationType)) {
      throw ApiError.badRequest(
        `Invalid notificationType. Allowed values: ${ALLOWED_TYPES.join(', ')}`
      );
    }

    const result = await sendTestEmail({
      to: recipient,
      mode: 'live',
      notificationType,
    });

    if (!result.success) {
      const statusCode = result.providerStatus === 'INVALID_EMAIL' ? 400 : 502;
      return res.status(statusCode).json({
        success: false,
        message: result.error || 'Failed to send test email via Gmail SMTP.',
        data: {
          status: result.status,
          provider: result.provider,
          providerStatus: result.providerStatus,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Test email sent successfully',
      data: {
        to: result.to,
        provider: result.provider,
        status: result.status,
        providerStatus: result.providerStatus,
        messageId: result.providerMessageId,
      },
    });
  })
);

export default router;
