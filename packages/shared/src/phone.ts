/**
 * Indian mobile phone normalization & formatting helpers.
 * Canonical storage format: +91XXXXXXXXXX (10 digits starting with 6-9).
 */

export const INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * Strips whitespace, hyphens, dots, and parentheses, then normalizes valid
 * Indian mobile inputs (`9848012345`, `09848012345`, `919848012345`,
 * `+919848012345`) to `+91XXXXXXXXXX`. Returns `null` if invalid.
 */
export function normalizeIndianPhone(raw: string): string | null {
  if (typeof raw !== 'string') return null;

  const cleaned = raw.replace(/[\s\-().]/g, '').trim();
  if (!cleaned) return null;

  let digits = cleaned;
  if (digits.startsWith('+')) {
    if (!digits.startsWith('+91')) return null;
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }

  return `+91${digits}`;
}

/**
 * Formats `+919848012345` as `+91 98480 12345` for display.
 * Falls back to the input string if it does not match canonical format.
 */
export function formatIndianPhone(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  const local = normalized.slice(3);
  return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
}

/**
 * Extracts raw digits for flexible search matching (e.g. "98480" or "+91 98480").
 */
export function extractPhoneDigits(input: string): string {
  return input.replace(/\D/g, '');
}
