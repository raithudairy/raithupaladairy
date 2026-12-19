/**
 * Pure calendar grid helpers for Admin multi-day Add Milk selection.
 */

export interface CalendarCell {
  /** YYYY-MM-DD, or null for leading blank padding cells */
  date: string | null;
  day: number | null;
  isFuture: boolean;
}

export function buildMonthCalendarCells(month: string, todayIst: string): CalendarCell[] {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1; // 0-indexed
  if (!Number.isFinite(year) || !Number.isFinite(monthIndex) || monthIndex < 0 || monthIndex > 11) {
    return [];
  }

  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay(); // 0 = Sun
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const cells: CalendarCell[] = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ date: null, day: null, isFuture: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const date = `${year}-${mm}-${dd}`;
    cells.push({ date, day, isFuture: date > todayIst });
  }
  return cells;
}

export function toggleSelectedDate(selected: string[], date: string): string[] {
  return selected.includes(date)
    ? selected.filter((d) => d !== date)
    : [...selected, date].sort();
}

export const ADDITIVE_MILK_BUTTONS_ML = [250, 500, 750, 1000, 2000] as const;

export function formatRupeeInputToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[,₹\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}
