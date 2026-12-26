import { Router } from 'express';
import {
  getNotificationById,
  getNotificationProviderStatus,
  listNotifications,
  receiveWebhook,
  retryNotification,
  sendManualNotification,
  sendTestEmailHandler,
  verifyWebhook,
} from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validateObjectIdParam } from '../middleware/validation.middleware.js';
import { USER_ROLES } from '../models/User.js';

const router = Router();

// Meta WhatsApp Webhook endpoints (public, verified by verify_token / X-Hub-Signature-256)
router.get('/webhook', verifyWebhook);
router.post('/webhook', receiveWebhook);

// Protected notification management routes
router.use(authenticate);

// Admin-only provider readiness diagnostics & safe single-email test endpoint
router.get('/provider-status', requireRole(USER_ROLES.ADMIN), getNotificationProviderStatus);
router.post('/test-email', requireRole(USER_ROLES.ADMIN), sendTestEmailHandler);

router.get('/', listNotifications);
router.post('/send', sendManualNotification);
router.get('/:id', validateObjectIdParam('id'), getNotificationById);
router.post('/:id/retry', validateObjectIdParam('id'), retryNotification);

export default router;
