import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoose from 'mongoose';

import { env } from './config/env.js';
import { corsOptions } from './config/cors.js';
import { apiLimiter } from './middleware/rateLimiter.middleware.js';
import { sanitizeNoSql } from './middleware/validation.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import studentRoutes from './routes/student.routes.js';
import batchRoutes from './routes/batch.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import parentRoutes from './routes/parent.routes.js';
import reportRoutes from './routes/report.routes.js';
import settingsRoutes from './routes/settings.routes.js';
// TEMPORARY: remove after SMTP verification
import testEmailRoutes from './routes/testEmail.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());

  // CORS
  app.use(cors(corsOptions));

  // Request logging
  if (!env.isTest) {
    app.use(morgan(env.isProduction ? 'combined' : 'dev'));
  }

  // Body parsing — preserve rawBody for WhatsApp HMAC webhook signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify(req, _res, buf) {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // Sanitize MongoDB operators in inputs
  app.use(sanitizeNoSql);

  // General API rate limit
  app.use('/api', apiLimiter);

  // Health check
  app.get('/api/health', (_req, res) => {
    const dbStateMap = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };
    const dbState = dbStateMap[mongoose.connection.readyState] || 'unknown';
    return res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
      success: mongoose.connection.readyState === 1,
      message: 'AttendAlert API health check',
      data: {
        status: mongoose.connection.readyState === 1 ? 'ok' : 'degraded',
        database: dbState,
        timezone: env.TIMEZONE,
        notificationMode: env.NOTIFICATION_MODE,
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/students', studentRoutes);
  app.use('/api/batches', batchRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/parent', parentRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/settings', settingsRoutes);
  // TEMPORARY: protected admin-only Gmail SMTP test endpoint
  app.use('/api/test-email', testEmailRoutes);

  // 404 & centralized error handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
