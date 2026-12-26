import { getProviderStatus } from '../config/env.js';
import { NOTIFICATION_TYPES } from '../models/Notification.js';
import { isValidEmail, sendTestEmail, verifyEmailConnection } from '../services/email.service.js';

/**
 * Email SMTP verification & single test email script.
 *
 * Defaults to MOCK mode (no real email sent).
 * Pass --verify to test SMTP connectivity only.
 * Pass --live --to=recipient@example.com to send ONE real test email.
 *
 * Examples:
 *   npm run test:email -- --verify
 *   npm run test:email -- --to=parent@example.com
 *   npm run test:email -- --to=parent@example.com --type=ABSENCE_ALERT --live
 *   npm run test:email -- --to=admin@example.com --type=ADMIN_NOTIFICATION --live
 */
function parseArgs(argv) {
  const args = {
    to: '',
    live: false,
    verify: false,
    type: NOTIFICATION_TYPES.ABSENCE_ALERT,
  };
  for (const raw of argv) {
    if (raw === '--live') {
      args.live = true;
    } else if (raw === '--verify') {
      args.verify = true;
    } else if (raw.startsWith('--to=')) {
      args.to = raw.slice('--to='.length).trim();
    } else if (raw.startsWith('--type=')) {
      args.type = raw.slice('--type='.length).trim();
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allowedTypes = [...Object.values(NOTIFICATION_TYPES), 'ADMIN_NOTIFICATION'];

  console.log('[TestEmail] Provider readiness:', JSON.stringify(getProviderStatus(), null, 2));

  if (args.verify) {
    const verification = await verifyEmailConnection();
    console.log('[TestEmail] SMTP verification:', JSON.stringify(verification, null, 2));
    if (!verification.ok) {
      process.exit(1);
    }
    if (!args.to) return;
  }

  if (!args.to) {
    console.error('[TestEmail] Provide a recipient via --to=user@example.com (or pass --verify)');
    process.exit(1);
  }

  if (args.to.includes(',') || !isValidEmail(args.to)) {
    console.error('[TestEmail] Pass strictly one valid email address.');
    process.exit(1);
  }

  if (!allowedTypes.includes(args.type)) {
    console.error(`[TestEmail] Invalid --type. Allowed: ${allowedTypes.join(', ')}`);
    process.exit(1);
  }

  const mode = args.live ? 'live' : 'mock';
  const result = await sendTestEmail({
    to: args.to,
    mode,
    notificationType: args.type,
  });

  console.log('[TestEmail] Result:', JSON.stringify(result, null, 2));
  if (!result.success) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[TestEmail] Error:', err.message);
  process.exit(1);
});
