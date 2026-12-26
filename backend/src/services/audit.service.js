import { AuditLog } from '../models/AuditLog.js';

export async function recordAudit({ actorId = null, action, entityType, entityId = null, details = {}, ip = null }) {
  try {
    await AuditLog.create({
      actorId,
      action,
      entityType,
      entityId,
      details,
      ip,
    });
  } catch (err) {
    // Audit log failures should not break core request flow, only warn
    console.warn('[AuditLog] Failed to persist audit entry:', err.message);
  }
}
