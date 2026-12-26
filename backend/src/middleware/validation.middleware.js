import { ApiError } from '../utils/ApiError.js';
import mongoose from 'mongoose';

/**
 * Validates req.body, req.query, and/or req.params using Zod schemas.
 */
export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    const issues = [];

    if (params) {
      const result = params.safeParse(req.params);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error, 'params'));
      } else {
        req.params = result.data;
      }
    }

    if (query) {
      const result = query.safeParse(req.query);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error, 'query'));
      } else {
        req.query = result.data;
      }
    }

    if (body) {
      const result = body.safeParse(req.body);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error, 'body'));
      } else {
        req.body = result.data;
      }
    }

    if (issues.length > 0) {
      return next(ApiError.badRequest('Validation failed', issues));
    }

    next();
  };
}

function formatZodIssues(zodError, location) {
  return zodError.issues.map((issue) => ({
    location,
    field: issue.path.join('.') || location,
    message: issue.message,
  }));
}

export function validateObjectIdParam(paramName = 'id') {
  return (req, _res, next) => {
    const value = req.params[paramName];
    if (!mongoose.isValidObjectId(value)) {
      return next(ApiError.badRequest(`Invalid ${paramName} identifier`));
    }
    next();
  };
}

/**
 * Recursively strips MongoDB operators ($..., keys containing '.') from user inputs
 * to mitigate NoSQL injection.
 */
function stripDangerousKeys(value) {
  if (Array.isArray(value)) {
    return value.map(stripDangerousKeys);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = stripDangerousKeys(val);
    }
    return clean;
  }
  return value;
}

const ALLOWED_WEBHOOK_QUERY_KEYS = new Set(['hub.mode', 'hub.verify_token', 'hub.challenge']);

export function sanitizeNoSql(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = stripDangerousKeys(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripDangerousKeys(req.params);
  }
  if (req.query && typeof req.query === 'object') {
    const isWhatsappVerify =
      req.method === 'GET' && req.path === '/api/notifications/webhook';
    if (isWhatsappVerify) {
      const cleanQuery = {};
      for (const [key, val] of Object.entries(req.query)) {
        if (ALLOWED_WEBHOOK_QUERY_KEYS.has(key) && typeof val === 'string') {
          cleanQuery[key] = val;
        }
      }
      req.query = cleanQuery;
    } else {
      req.query = stripDangerousKeys(req.query);
    }
  }
  next();
}
