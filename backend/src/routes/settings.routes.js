import { Router } from 'express';
import {
  getSettings,
  removeBatchSettings,
  updateBatchSettings,
  updateSettings,
} from '../controllers/settings.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import { settingsUpdateSchema } from '../validators/attendance.validator.js';
import { USER_ROLES } from '../models/User.js';

const router = Router();

router.use(authenticate);

// Both Admin and Teacher can read effective settings; ONLY Admin can mutate them
router.get('/', getSettings);
router.put(
  '/',
  requireRole(USER_ROLES.ADMIN),
  validate({ body: settingsUpdateSchema }),
  updateSettings
);
router.put(
  '/batch/:batchId',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('batchId'),
  validate({ body: settingsUpdateSchema }),
  updateBatchSettings
);
router.delete(
  '/batch/:batchId',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('batchId'),
  removeBatchSettings
);

export default router;
