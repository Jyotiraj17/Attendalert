import { Router } from 'express';
import {
  createUser,
  deactivateUser,
  getUserById,
  listUsers,
  updateUser,
} from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import { createUserSchema, updateUserSchema } from '../validators/auth.validator.js';
import { USER_ROLES } from '../models/User.js';

const router = Router();

// Strictly Admin-only: only administrators can manage teacher/admin accounts
router.use(authenticate, requireRole(USER_ROLES.ADMIN));

router.get('/', listUsers);
router.post('/', validate({ body: createUserSchema }), createUser);
router.get('/:id', validateObjectIdParam('id'), getUserById);
router.put('/:id', validateObjectIdParam('id'), validate({ body: updateUserSchema }), updateUser);
router.delete('/:id', validateObjectIdParam('id'), deactivateUser);

export default router;
