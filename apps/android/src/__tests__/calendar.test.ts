import { describe, expect, it } from 'vitest';
import {
  buildMonthCalendarCells,
  formatRupeeInputToPaise,
  toggleSelectedDate,
} from '../lib/calendar';

describe('admin calendar helpers', () => {
  it('builds leading blanks and disables future dates', () => {
    // 2026-12-01 is Tuesday (weekday 2)
    const cells = buildMonthCalendarCells('2026-12', '2026-12-10');
    expect(cells[0]?.date).toBeNull();
    expect(cells[1]?.date).toBeNull();
    expect(cells[2]?.date).toBe('2026-12-01');
    expect(cells[2]?.isFuture).toBe(false);

    const day10 = cells.find((c) => c.date === '2026-12-10');
    const day11 = cells.find((c) => c.date === '2026-12-11');
    expect(day10?.isFuture).toBe(false);
    expect(day11?.isFuture).toBe(true);
    expect(cells.filter((c) => c.date !== null)).toHaveLength(31);
  });

  it('toggles dates in sorted order', () => {
    let list: string[] = [];
    list = toggleSelectedDate(list, '2026-12-05');
    list = toggleSelectedDate(list, '2026-12-02');
    expect(list).toEqual(['2026-12-02', '2026-12-05']);
    list = toggleSelectedDate(list, '2026-12-02');
    expect(list).toEqual(['2026-12-05']);
  });

  it('converts rupee strings to integer paise', () => {
    expect(formatRupeeInputToPaise('1,250.50')).toBe(125050);
    expect(formatRupeeInputToPaise('₹500')).toBe(50000);
    expect(formatRupeeInputToPaise('')).toBeNull();
    expect(formatRupeeInputToPaise('-10')).toBeNull();
  });
});
