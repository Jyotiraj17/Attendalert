import dns from 'node:dns';

dns.setServers(['8.8.8.8', '8.8.4.4']);

import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User, USER_ROLES } from '../models/User.js';
import { hashPassword } from '../services/auth.service.js';
import { getCentreSettings } from '../services/settings.service.js';
import { normalizeIndianPhone } from '../utils/phone.js';

/**
 * Secure initial admin seeding script.
 * Credentials are read strictly from environment variables — never hardcoded.
 *
 * Usage:
 *   ADMIN_NAME="Your Name" ADMIN_EMAIL="admin@domain.com" ADMIN_PASSWORD="StrongPassword1" npm run seed:admin
 */
async function seedAdmin() {
  const adminName = process.env.ADMIN_NAME?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminPhone = process.env.ADMIN_PHONE
    ? normalizeIndianPhone(process.env.ADMIN_PHONE)
    : null;

  if (!adminName || !adminEmail || !adminPassword) {
    console.error(
      'Missing required env vars. Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD before running seed:admin.'
    );
    process.exit(1);
  }

  if (adminPassword.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters long.');
    process.exit(1);
  }

  await connectDatabase();
  await getCentreSettings();

  const existing = await User.findOne({ email: adminEmail });
  if (existing) {
    console.log(`[SeedAdmin] User ${adminEmail} already exists (role=${existing.role}). No changes made.`);
    await disconnectDatabase();
    return;
  }

  const passwordHash = await hashPassword(adminPassword);
  const admin = await User.create({
    name: adminName,
    email: adminEmail,
    passwordHash,
    role: USER_ROLES.ADMIN,
    phone: adminPhone,
    isActive: true,
  });

  console.log(`[SeedAdmin] Created initial ADMIN account: ${admin.email} (id=${admin._id})`);
  await disconnectDatabase();
}

seedAdmin().catch(async (err) => {
  console.error('[SeedAdmin] Failed:', err.message);
  await disconnectDatabase();
  process.exit(1);
});
