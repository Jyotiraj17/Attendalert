import { Batch } from '../models/Batch.js';
import { getEmailConfigIssues, getWhatsappConfigIssues } from '../config/env.js';
import {
  deleteBatchSettings,
  getCentreSettings,
  getEffectiveSettings,
  updateCentreSettings,
  upsertBatchSettings,
} from '../services/settings.service.js';
import { recordAudit } from '../services/audit.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function assertLiveProviderReadiness(effective) {
  if (effective.notificationMode !== 'live') return;

  if (effective.emailEnabled !== false) {
    const issues = getEmailConfigIssues();
    if (issues.length > 0) {
      console.warn(
        `[Settings] Live email notifications enabled, but SMTP config is incomplete: ${issues.join('; ')}`
      );
    }
  }

  if (effective.whatsappEnabled && effective.whatsappProvider === 'cloud') {
    const issues = getWhatsappConfigIssues();
    if (issues.length > 0) {
      throw ApiError.badRequest(
        `Cannot enable live WhatsApp Cloud API: ${issues.join('; ')}`,
        issues
      );
    }
  }
}

export const getSettings = asyncHandler(async (req, res) => {
  const { batchId } = req.query;
  const settings = batchId ? await getEffectiveSettings(batchId) : await getCentreSettings();

  return sendSuccess(res, {
    message: 'Settings retrieved successfully',
    data: { settings },
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const current = await getCentreSettings();
  assertLiveProviderReadiness({ ...current.toObject(), ...req.body });

  const settings = await updateCentreSettings(req.body, req.user._id);

  await recordAudit({
    actorId: req.user._id,
    action: 'SETTINGS_UPDATED',
    entityType: 'Settings',
    entityId: settings._id,
    details: { scope: 'CENTRE', fields: Object.keys(req.body) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Centre settings updated successfully',
    data: { settings },
  });
});

export const updateBatchSettings = asyncHandler(async (req, res) => {
  const batch = await Batch.findById(req.params.batchId);
  if (!batch) throw ApiError.notFound('Batch not found');

  const current = await getEffectiveSettings(batch._id);
  assertLiveProviderReadiness({ ...current, ...req.body });

  const settings = await upsertBatchSettings(batch._id, req.body, req.user._id);

  await recordAudit({
    actorId: req.user._id,
    action: 'BATCH_SETTINGS_UPDATED',
    entityType: 'Settings',
    entityId: settings._id,
    details: { scope: 'BATCH', batchId: batch._id, fields: Object.keys(req.body) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Batch notification settings updated successfully',
    data: { settings },
  });
});

export const removeBatchSettings = asyncHandler(async (req, res) => {
  await deleteBatchSettings(req.params.batchId);
  return sendSuccess(res, {
    message: 'Batch settings override removed; centre defaults now apply',
  });
});
