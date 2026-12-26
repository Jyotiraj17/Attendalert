import { Router } from 'express';
import {
  dailyReport,
  monthlyReport,
  studentReport,
  weeklyReport,
} from '../controllers/report.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateObjectIdParam } from '../middleware/validation.middleware.js';

const router = Router();

router.use(authenticate);

router.get('/daily', dailyReport);
router.get('/weekly', weeklyReport);
router.get('/monthly', monthlyReport);
router.get('/student/:studentId', validateObjectIdParam('studentId'), studentReport);

export default router;
