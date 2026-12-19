/**
 * CSV serialization helpers with spreadsheet formula-injection neutralization
 * and UTF-8 BOM so Microsoft Excel renders ₹ and Telugu text properly.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export type CsvCellValue = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Neutralize formula injection in spreadsheet apps (only for string values; negative numbers stay numeric)
  if (typeof value === 'string' && FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: CsvCellValue[][]): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
