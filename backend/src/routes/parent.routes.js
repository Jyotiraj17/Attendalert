import { Router } from 'express';
import {
  getParentResponseContext,
  listParentResponses,
  submitParentResponse,
  updateParentResponse,
} from '../controllers/parent.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { parentResponseLimiter } from '../middleware/rateLimiter.middleware.js';
import { validate, validateObjectIdParam } from '../middleware/validation.middleware.js';
import {
  parentResponseSubmitSchema,
  updateParentResponseSchema,
} from '../validators/attendance.validator.js';

const router = Router();

// Public, rate-limited, opaque-token-gated parent response endpoints
router.get('/respond/:token', parentResponseLimiter, getParentResponseContext);
router.post(
  '/respond',
  parentResponseLimiter,
  validate({ body: parentResponseSubmitSchema }),
  submitParentResponse
);

// Protected routes for Admins and assigned Teachers
router.get('/responses', authenticate, listParentResponses);
router.put(
  '/responses/:id',
  authenticate,
  validateObjectIdParam('id'),
  validate({ body: updateParentResponseSchema }),
  updateParentResponse
);

export default router;
