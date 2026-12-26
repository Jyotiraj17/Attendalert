import { env } from './env.js';

export const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (Postman, curl, mobile apps, webhooks) with no Origin header
    if (!origin) return callback(null, true);

    if (env.clientOrigins.includes(origin)) {
      return callback(null, true);
    }

    // In local development, allow localhost ports for convenience
    if (!env.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }

    return callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};
