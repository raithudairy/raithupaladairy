import { describe, expect, it } from 'vitest';
import { buildCsvDocument, escapeCsvCell } from '../utils/csv.js';

describe('csv utils', () => {
  it('escapes quotes, commas, and newlines', () => {
    expect(escapeCsvCell('hello, world')).toBe('"hello, world"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('neutralizes spreadsheet formula injection for strings only', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('-100')).toBe("'-100");
    // Real numeric values remain numeric
    expect(escapeCsvCell(-100)).toBe('-100');
  });

  it('prepends UTF-8 BOM and joins lines with CRLF', () => {
    const csv = buildCsvDocument(['Name', 'Amount'], [['లక్ష్మీ', '₹120.50']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFFName,Amount\r\nలక్ష్మీ,₹120.50\r\n');
  });
});
