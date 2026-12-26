import dns from "node:dns";

dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);
import { env, assertRequiredRuntimeEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';
import { getCentreSettings } from './services/settings.service.js';
import {
  startNotificationWorker,
  stopNotificationWorker,
} from './services/notification.service.js';

let server;

async function bootstrap() {
  assertRequiredRuntimeEnv();

  // Fail fast: never start the HTTP server without a working MongoDB connection
  await connectDatabase();

  // Ensure singleton centre-level settings document exists (with presentAlertEnabled: false)
  await getCentreSettings();

  const app = createApp();
  server = app.listen(env.PORT, () => {
    console.log(
      `[AttendAlert] Server running on port ${env.PORT} (${env.NODE_ENV}) | TZ=${env.TIMEZONE} | Notifications=${env.NOTIFICATION_MODE}`
    );
  });

  startNotificationWorker();
}

async function shutdown(signal) {
  console.log(`[AttendAlert] Received ${signal}. Shutting down gracefully...`);
  await stopNotificationWorker();

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[AttendAlert] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[AttendAlert] Uncaught Exception:', err);
  shutdown('uncaughtException');
});

bootstrap().catch((err) => {
  console.error('[AttendAlert] Startup failed:', err.message);
  process.exit(1);
});
