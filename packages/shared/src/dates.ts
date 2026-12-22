/**
 * IST (Asia/Kolkata) date and billing month utilities.
 * Timestamps are stored in UTC; logical business dates & months are always
 * computed using the server's IST clock.
 */

export const IST_TIMEZONE = 'Asia/Kolkata' as const;
export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Returns the IST business date as "YYYY-MM-DD".
 */
export function getIstDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns the IST billing month as "YYYY-MM".
 */
export function getIstMonth(date: Date = new Date()): string {
  return getIstDate(date).slice(0, 7);
}

/**
 * Shifts a "YYYY-MM" string by `delta` months (negative for earlier, positive for later).
 */
export function shiftMonth(month: string, delta: number): string {
  if (!MONTH_REGEX.test(month)) {
    throw new Error(`Invalid month format: ${month}`);
  }
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const total = year * 12 + monthIdx + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12 + 12) % 12;
  return `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}`;
}

/**
 * Formats "YYYY-MM" as "Dec 2026" (or "December 2026" when `long` is true).
 */
export function formatMonthLabel(month: string, long = false): string {
  if (!MONTH_REGEX.test(month)) return month;
  const [yearStr, monthStr] = month.split('-');
  const dt = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 15));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    month: long ? 'long' : 'short',
    year: 'numeric',
  }).format(dt);
}

/**
 * Formats an ISO UTC date/timestamp as a short IST date like "18 Dec 2026".
 */
export function formatIstShortDate(date: Date | string): string {
  const dt = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(dt.getTime())) return String(date);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

/**
 * Formats an ISO UTC date/timestamp in IST with date and time.
 */
export function formatIstDateTime(date: Date | string): string {
  const dt = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(dt.getTime())) return String(date);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(dt);
}

/**
 * Shifts a "YYYY-MM-DD" string by `deltaDays` days (negative for earlier, positive for later).
 */
export function shiftIstDate(dateStr: string, deltaDays: number): string {
  if (!DATE_REGEX.test(dateStr)) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays, 12, 0, 0));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns true if `dateStr` ("YYYY-MM-DD") is strictly after today's IST date.
 */
export function isFutureIstDate(dateStr: string, now: Date = new Date()): boolean {
  return dateStr > getIstDate(now);
}

/**
 * Formats a "YYYY-MM-DD" string as "18 Dec 2026".
 */
export function formatBusinessDate(dateStr: string): string {
  if (!DATE_REGEX.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

/**
 * Returns all "YYYY-MM-DD" dates in the given "YYYY-MM" month.
 */
export function getDaysInMonth(month: string): string[] {
  if (!MONTH_REGEX.test(month)) {
    throw new Error(`Invalid month format: ${month}`);
  }
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const days: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    days.push(`${month}-${String(d).padStart(2, '0')}`);
  }
  return days;
}

/**
 * Formats an ISO UTC date/timestamp as a short IST time like "08:45 AM IST".
 */
export function formatIstTime(date: Date | string): string {
  const dt = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(dt.getTime())) return String(date);
  const timeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(dt)
    .toUpperCase();
  return `${timeStr} IST`;
}

/**
 * Formats "YYYY-MM" as "December-2026" for PDF filenames.
 */
export function formatFilenameMonth(month: string): string {
  if (!MONTH_REGEX.test(month)) return month;
  const [yearStr, monthStr] = month.split('-');
  const dt = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 15));
  const monthName = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    month: 'long',
  }).format(dt);
  return `${monthName}-${yearStr}`;
}

/**
 * Calculates whole days elapsed since a "YYYY-MM-DD" delivery date relative to IST today.
 * Returns null if `deliveryDate` is missing, invalid, or in the future.
 * Always computed dynamically — never stored in the database.
 */
export function computeDaysSinceDelivery(
  deliveryDate: string | null | undefined,
  todayIst: string = getIstDate(),
): number | null {
  if (!deliveryDate || !DATE_REGEX.test(deliveryDate) || !DATE_REGEX.test(todayIst)) {
    return null;
  }
  const [dy, dm, dd] = deliveryDate.split('-').map(Number);
  const [ty, tm, td] = todayIst.split('-').map(Number);
  const deliveryUtc = Date.UTC(dy!, dm! - 1, dd!);
  const todayUtc = Date.UTC(ty!, tm! - 1, td!);
  const diffDays = Math.floor((todayUtc - deliveryUtc) / 86_400_000);
  if (!Number.isFinite(diffDays) || diffDays < 0) {
    return null;
  }
  return diffDays;
}
