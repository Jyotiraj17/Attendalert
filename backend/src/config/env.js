import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanFromEnv = z
  .string()
  .optional()
  .transform((val) => val === 'true' || val === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  TIMEZONE: z.string().default('Asia/Kolkata'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').optional(),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters').optional(),
  JWT_EXPIRES_IN: z.string().default('1d'),
  COOKIE_SECURE: booleanFromEnv,
  CLIENT_URL: z.string().default('http://localhost:5173'),

  EMAIL_HOST: z.string().optional().default('smtp.gmail.com'),
  EMAIL_PORT: z.coerce.number().int().positive().default(587),
  EMAIL_SECURE: booleanFromEnv,
  EMAIL_USER: z.string().optional().default(''),
  EMAIL_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().optional().default(''),
  RESET_TOKEN_EXPIRES_MINUTES: z.coerce.number().int().positive().default(15),

  NOTIFICATION_MODE: z.enum(['mock', 'live']).default('mock'),
  WHATSAPP_PROVIDER: z.enum(['mock', 'cloud']).default('mock'),
  NOTIFICATION_WORKER_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  PARENT_RESPONSE_TOKEN_EXPIRY_HOURS: z.coerce.number().int().positive().default(48),

  WHATSAPP_API_VERSION: z.string().default('v20.0'),
  WHATSAPP_ACCESS_TOKEN: z.string().optional().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().optional().default(''),
  WHATSAPP_APP_SECRET: z.string().optional().default(''),
  WHATSAPP_ABSENCE_TEMPLATE_NAME: z.string().default('attendalert_absence_alert'),
  WHATSAPP_LATE_TEMPLATE_NAME: z.string().default('attendalert_late_alert'),
  WHATSAPP_PRESENT_TEMPLATE_NAME: z.string().default('attendalert_present_alert'),
  WHATSAPP_TEMPLATE_LANG: z.string().default('en'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  clientOrigins: parsed.data.CLIENT_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export function getEmailConfigIssues(config = env) {
  const issues = [];
  if (!config.EMAIL_HOST?.trim()) issues.push('EMAIL_HOST is missing');
  if (!config.EMAIL_PORT || Number.isNaN(Number(config.EMAIL_PORT))) {
    issues.push('EMAIL_PORT is missing or invalid');
  }
  if (!config.EMAIL_USER?.trim()) issues.push('EMAIL_USER is missing');
  if (!config.EMAIL_PASS?.trim()) issues.push('EMAIL_PASS is missing');
  return issues;
}

export function isEmailConfigured(config = env) {
  return getEmailConfigIssues(config).length === 0;
}

export function getWhatsappConfigIssues(config = env, { requireWebhookSecrets = false } = {}) {
  const issues = [];
  if (!config.WHATSAPP_ACCESS_TOKEN?.trim()) issues.push('WHATSAPP_ACCESS_TOKEN is missing');
  if (!config.WHATSAPP_PHONE_NUMBER_ID?.trim()) issues.push('WHATSAPP_PHONE_NUMBER_ID is missing');
  if (requireWebhookSecrets) {
    if (!config.WHATSAPP_VERIFY_TOKEN?.trim()) issues.push('WHATSAPP_VERIFY_TOKEN is missing');
    if (!config.WHATSAPP_APP_SECRET?.trim()) issues.push('WHATSAPP_APP_SECRET is missing');
  }
  return issues;
}

export function isWhatsappConfigured(config = env, options = {}) {
  return getWhatsappConfigIssues(config, options).length === 0;
}

/**
 * Returns non-secret provider readiness flags for admin diagnostics and logs.
 */
export function getProviderStatus(config = env) {
  const emailIssues = getEmailConfigIssues(config);
  const whatsappIssues = getWhatsappConfigIssues(config, {
    requireWebhookSecrets: config.isProduction,
  });

  return {
    notificationMode: config.NOTIFICATION_MODE,
    email: {
      selectedProvider: 'smtp',
      configured: emailIssues.length === 0,
      host: config.EMAIL_HOST?.trim() || null,
      port: config.EMAIL_PORT,
      secure: Boolean(config.EMAIL_SECURE || Number(config.EMAIL_PORT) === 465),
      hasUser: Boolean(config.EMAIL_USER?.trim()),
      hasPass: Boolean(config.EMAIL_PASS?.trim()),
      fromConfigured: Boolean(config.EMAIL_FROM?.trim() || config.EMAIL_USER?.trim()),
      issues: emailIssues,
    },
    whatsapp: {
      selectedProvider: config.WHATSAPP_PROVIDER,
      configured: whatsappIssues.length === 0,
      optional: true,
      hasAccessToken: Boolean(config.WHATSAPP_ACCESS_TOKEN?.trim()),
      hasPhoneNumberId: Boolean(config.WHATSAPP_PHONE_NUMBER_ID?.trim()),
      hasVerifyToken: Boolean(config.WHATSAPP_VERIFY_TOKEN?.trim()),
      hasAppSecret: Boolean(config.WHATSAPP_APP_SECRET?.trim()),
      issues: whatsappIssues,
    },
  };
}

export function assertRequiredRuntimeEnv(config = env) {
  const missing = [];
  if (!config.MONGODB_URI) missing.push('MONGODB_URI');
  if (!config.JWT_SECRET) missing.push('JWT_SECRET');
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (config.isProduction) {
    const prodIssues = [];
    if (config.JWT_SECRET.length < 32) {
      prodIssues.push('JWT_SECRET must be at least 32 characters in production');
    }
    if (!config.clientOrigins || config.clientOrigins.length === 0) {
      prodIssues.push('CLIENT_URL must define at least one allowed frontend origin in production');
    }
    if (prodIssues.length > 0) {
      throw new Error(`Invalid production environment configuration: ${prodIssues.join('; ')}`);
    }
  }

  if (config.NOTIFICATION_MODE === 'live') {
    const emailIssues = getEmailConfigIssues(config);
    if (emailIssues.length > 0) {
      console.warn(
        `[AttendAlert] Email notifications are not fully configured (${emailIssues.join('; ')}). Email sends will fail gracefully without crashing the server.`
      );
    }

    if (config.WHATSAPP_PROVIDER === 'cloud') {
      const waIssues = getWhatsappConfigIssues(config, {
        requireWebhookSecrets: config.isProduction,
      });
      if (waIssues.length > 0) {
        if (config.isProduction) {
          throw new Error(
            `WhatsApp Cloud API selected in live production mode, but configuration is incomplete: ${waIssues.join('; ')}`
          );
        }
        console.warn(
          `[AttendAlert] WhatsApp Cloud API is optional and not fully configured (${waIssues.join('; ')}). WhatsApp sends will fail gracefully and fall back to email when enabled.`
        );
      }
    }
  }
}
