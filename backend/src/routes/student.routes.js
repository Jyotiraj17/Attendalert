import { Router } from 'express';
import {
  createStudent,
  deleteStudent,
  getStudentById,
  listStudents,
  updateStudent,
} from '../controllers/student.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import {
  createStudentSchema,
  studentQuerySchema,
  updateStudentSchema,
} from '../validators/student.validator.js';
import { USER_ROLES } from '../models/User.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: studentQuerySchema }), listStudents);
router.post('/', requireRole(USER_ROLES.ADMIN), validate({ body: createStudentSchema }), createStudent);
router.get('/:id', validateObjectIdParam('id'), getStudentById);
router.put(
  '/:id',
  requireRole(USER_ROLES.ADMIN),
  validateObjectIdParam('id'),
  validate({ body: updateStudentSchema }),
  updateStudent
);
router.delete('/:id', requireRole(USER_ROLES.ADMIN), validateObjectIdParam('id'), deleteStudent);

export default router;
