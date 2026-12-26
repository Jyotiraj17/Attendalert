import { Settings, SETTINGS_SCOPES } from '../models/Settings.js';
import { env } from '../config/env.js';

export async function getCentreSettings() {
  let settings = await Settings.findOne({ scope: SETTINGS_SCOPES.CENTRE, batchId: null });
  if (!settings) {
    settings = await Settings.findOneAndUpdate(
      { scope: SETTINGS_SCOPES.CENTRE, batchId: null },
      {
        $setOnInsert: {
          scope: SETTINGS_SCOPES.CENTRE,
          batchId: null,
          centreName: 'AttendAlert Tuition Centre',
          timezone: env.TIMEZONE || 'Asia/Kolkata',
          whatsappEnabled: true,
          emailEnabled: true,
          emailFallbackEnabled: true,
          absentAlertEnabled: true,
          lateAlertEnabled: true,
          presentAlertEnabled: false,
          notificationMode: env.NOTIFICATION_MODE,
          whatsappProvider: env.WHATSAPP_PROVIDER,
        },
      },
      { upsert: true, new: true }
    );
  }
  return settings;
}

/**
 * Resolves effective settings for a batch by merging batch-level overrides
 * on top of centre-level defaults.
 */
export async function getEffectiveSettings(batchId = null) {
  const centre = await getCentreSettings();
  const base = centre.toObject();

  if (!batchId) return base;

  const override = await Settings.findOne({ scope: SETTINGS_SCOPES.BATCH, batchId }).lean();
  if (!override) return base;

  const merged = { ...base };
  const overridableKeys = [
    'timezone',
    'whatsappEnabled',
    'emailEnabled',
    'emailFallbackEnabled',
    'absentAlertEnabled',
    'lateAlertEnabled',
    'presentAlertEnabled',
    'notificationMode',
    'whatsappProvider',
  ];

  for (const key of overridableKeys) {
    if (override[key] !== undefined && override[key] !== null) {
      merged[key] = override[key];
    }
  }
  merged.hasBatchOverride = true;
  merged.batchOverrideId = override._id;
  return merged;
}

export async function updateCentreSettings(updates, updatedBy) {
  await getCentreSettings();
  return Settings.findOneAndUpdate(
    { scope: SETTINGS_SCOPES.CENTRE, batchId: null },
    { $set: { ...updates, updatedBy } },
    { new: true, runValidators: true }
  );
}

export async function upsertBatchSettings(batchId, updates, updatedBy) {
  return Settings.findOneAndUpdate(
    { scope: SETTINGS_SCOPES.BATCH, batchId },
    {
      $set: { ...updates, updatedBy },
      $setOnInsert: { scope: SETTINGS_SCOPES.BATCH, batchId },
    },
    { upsert: true, new: true, runValidators: true }
  );
}

export async function deleteBatchSettings(batchId) {
  return Settings.findOneAndDelete({ scope: SETTINGS_SCOPES.BATCH, batchId });
}
