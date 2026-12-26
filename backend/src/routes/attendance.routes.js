import { Router } from 'express';
import {
  getBatchAttendance,
  getStudentAttendance,
  getTimeline,
  listAttendance,
  markAttendance,
  updateAttendance,
} from '../controllers/attendance.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireBatchAccess } from '../middleware/role.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import {
  attendanceQuerySchema,
  markAttendanceSchema,
  updateAttendanceSchema,
} from '../validators/attendance.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: attendanceQuerySchema }), listAttendance);
router.get(
  '/batch/:batchId',
  validateObjectIdParam('batchId'),
  requireBatchAccess('batchId'),
  getBatchAttendance
);
router.post('/mark', validate({ body: markAttendanceSchema }), markAttendance);
router.get('/student/:studentId', validateObjectIdParam('studentId'), getStudentAttendance);
router.get('/timeline/:id', validateObjectIdParam('id'), getTimeline);
router.put(
  '/:id',
  validateObjectIdParam('id'),
  validate({ body: updateAttendanceSchema }),
  updateAttendance
);

export default router;
