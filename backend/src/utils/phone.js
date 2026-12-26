/**
 * Normalizes an Indian mobile number to E.164 format (+91XXXXXXXXXX).
 * Accepts: "9876543210", "09876543210", "919876543210", "+919876543210", or with spaces/dashes.
 * Returns null if invalid.
 */
export function normalizeIndianPhone(input) {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input.replace(/[\s\-()]/g, '');

  let digits = cleaned;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }

  return `+91${digits}`;
}

export function isValidIndianPhone(input) {
  return normalizeIndianPhone(input) !== null;
}

/**
 * Strips leading '+' for providers like Meta WhatsApp that expect digits with country code.
 */
export function toProviderPhone(e164Phone) {
  return String(e164Phone || '').replace(/[^\d]/g, '');
}
