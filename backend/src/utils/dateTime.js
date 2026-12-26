import { DateTime } from 'luxon';
import { env } from '../config/env.js';

export const DEFAULT_TIMEZONE = env.TIMEZONE || 'Asia/Kolkata';

/**
 * Returns today's calendar date as YYYY-MM-DD in the given timezone (default IST).
 */
export function getLocalDateString(date = new Date(), tz = DEFAULT_TIMEZONE) {
  return DateTime.fromJSDate(date, { zone: tz }).toFormat('yyyy-LL-dd');
}

/**
 * Validates YYYY-MM-DD strictly.
 */
export function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const dt = DateTime.fromFormat(dateStr, 'yyyy-LL-dd', { zone: DEFAULT_TIMEZONE });
  return dt.isValid;
}

/**
 * Validates HH:mm (24-hour clock).
 */
export function isValidTimeString(timeStr) {
  return typeof timeStr === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

/**
 * Combines a local calendar date (YYYY-MM-DD) and local wall-clock time (HH:mm)
 * in the specified timezone and returns a UTC JS Date instant.
 */
export function combineLocalDateAndTime(dateStr, timeHHmm, tz = DEFAULT_TIMEZONE) {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  if (!isValidTimeString(timeHHmm)) {
    throw new Error(`Invalid time string: ${timeHHmm}`);
  }
  const dt = DateTime.fromFormat(`${dateStr} ${timeHHmm}`, 'yyyy-LL-dd HH:mm', { zone: tz });
  if (!dt.isValid) {
    throw new Error(`Invalid date/time combination: ${dateStr} ${timeHHmm} (${dt.invalidReason})`);
  }
  return dt.toUTC().toJSDate();
}

/**
 * Parses an arrival time provided as either:
 * - an ISO 8601 timestamp string (e.g. "2026-12-24T11:00:00Z" or with +05:30 offset)
 * - a local HH:mm string (e.g. "16:30") anchored to `dateStr` in `tz`
 * - a Date object
 * Defaults to current instant if omitted.
 */
export function parseArrivalInstant(input, dateStr, tz = DEFAULT_TIMEZONE) {
  if (!input) return new Date();
  if (input instanceof Date) return input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (isValidTimeString(trimmed)) {
      return combineLocalDateAndTime(dateStr, trimmed, tz);
    }
    const iso = DateTime.fromISO(trimmed, { setZone: true });
    if (iso.isValid) return iso.toUTC().toJSDate();
  }
  throw new Error('Invalid arrivalTime format. Use ISO timestamp or HH:mm (24-hour IST).');
}

/**
 * Computes late minutes between two UTC instants. Clamps early/on-time arrivals to 0.
 */
export function calculateLateMinutes(scheduledStartUtc, arrivalUtc) {
  const startMs = new Date(scheduledStartUtc).getTime();
  const arrivalMs = new Date(arrivalUtc).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(arrivalMs)) {
    throw new Error('Invalid timestamps for late calculation');
  }
  const diffMinutes = Math.round((arrivalMs - startMs) / 60000);
  return Math.max(0, diffMinutes);
}

/**
 * Formats a UTC Date for display in IST (e.g., "4:30 PM").
 */
export function formatLocalTime(utcDate, tz = DEFAULT_TIMEZONE, fmt = 'h:mm a') {
  if (!utcDate) return null;
  return DateTime.fromJSDate(new Date(utcDate), { zone: tz }).toFormat(fmt);
}

/**
 * Formats a UTC Date as full IST datetime string (e.g., "24 Dec 2026, 4:30 PM IST").
 */
export function formatLocalDateTime(utcDate, tz = DEFAULT_TIMEZONE) {
  if (!utcDate) return null;
  return `${DateTime.fromJSDate(new Date(utcDate), { zone: tz }).toFormat('dd LLL yyyy, h:mm a')} IST`;
}

/**
 * Formats HH:mm (24-hour) string to readable 12-hour format (e.g., "16:00" -> "4:00 PM").
 */
export function formatTimeString12h(timeHHmm, tz = DEFAULT_TIMEZONE) {
  const dt = DateTime.fromFormat(timeHHmm, 'HH:mm', { zone: tz });
  return dt.isValid ? dt.toFormat('h:mm a') : timeHHmm;
}

/**
 * Returns the weekday abbreviation matching Batch.workingDays (MON..SUN).
 */
export function getWeekdayCode(dateStr, tz = DEFAULT_TIMEZONE) {
  const dt = DateTime.fromFormat(dateStr, 'yyyy-LL-dd', { zone: tz });
  return dt.isValid ? dt.toFormat('ccc').toUpperCase() : null;
}

/**
 * Returns startDate and endDate (YYYY-MM-DD) for a week containing `referenceDateStr` (Mon-Sun).
 */
export function getWeekRange(referenceDateStr, tz = DEFAULT_TIMEZONE) {
  const dt = referenceDateStr
    ? DateTime.fromFormat(referenceDateStr, 'yyyy-LL-dd', { zone: tz })
    : DateTime.now().setZone(tz);
  const start = dt.startOf('week');
  const end = dt.endOf('week');
  return {
    startDate: start.toFormat('yyyy-LL-dd'),
    endDate: end.toFormat('yyyy-LL-dd'),
  };
}

/**
 * Returns startDate and endDate (YYYY-MM-DD) for a given month (1-12) and year.
 */
export function getMonthRange(month, year, tz = DEFAULT_TIMEZONE) {
  const dt = DateTime.fromObject({ year: Number(year), month: Number(month), day: 1 }, { zone: tz });
  if (!dt.isValid) throw new Error('Invalid month or year');
  return {
    startDate: dt.startOf('month').toFormat('yyyy-LL-dd'),
    endDate: dt.endOf('month').toFormat('yyyy-LL-dd'),
  };
}
