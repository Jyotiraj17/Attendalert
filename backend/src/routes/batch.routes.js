import { Router } from 'express';
import {
  assignStudents,
  createBatch,
  deleteBatch,
  getBatchById,
  listBatches,
  removeStudentFromBatch,
  updateBatch,
} from '../controllers/batch.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import {
  assignStudentsSchema,
  createBatchSchema,
  updateBatchSchema,
} from '../validators/batch.validator.js';
import { USER_ROLES } from '../models/User.js';

const router = Router();

router.use(authenticate);

router.get('/', listBatches);
router.post('/', requireRole(USER_ROLES.ADMIN), validate({ body: createBatchSchema }), createBatch);
router.get('/:id', validateObjectIdParam('id'), getBatchById);
router.put(
  '/:id',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('id'),
  validate({ body: updateBatchSchema }),
  updateBatch
);
router.delete('/:id', requireRole(USER_ROLES.ADMIN), validateObjectIdParam('id'), deleteBatch);
router.post(
  '/:id/students',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('id'),
  validate({ body: assignStudentsSchema }),
  assignStudents
);
router.delete(
  '/:id/students/:studentId',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('id'),
  validateObjectIdParam('studentId'),
  removeStudentFromBatch
);

export default router;
