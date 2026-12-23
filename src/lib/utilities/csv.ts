/**
 * Minimal RFC 4180 CSV reader / writer (ported from the legacy `js/shared/csv.js`).
 *  - `parseCsv` handles quoted fields, embedded commas / line breaks / doubled quotes, CRLF, LF, lone CR and a UTF-8 BOM.
 *  - `toCsv` guards against spreadsheet formula injection: a TEXT cell starting with = + - @ (or a tab / CR) is written with a
 *    leading apostrophe so Excel and Sheets treat it as text. Numbers are written as numbers.
 */
const BOM = '\uFEFF';

export function parseCsv(text: unknown): string[][] {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const pushRow = (): void => {
    row.push(field);
    field = '';
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === '') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      pushRow();
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

/** Rows as objects keyed by the (trimmed, lower-cased) header row; values are trimmed; short rows get empty strings. */
export function parseCsvObjects(text: unknown): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const [head, ...body] = parseCsv(text);
  if (!head) return { headers: [], rows: [] };
  const headers = head.map((h) => h.trim().toLowerCase());
  return {
    headers,
    rows: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))),
  };
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'string' ? v : v instanceof Date ? v.toISOString() : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export type CsvRow = readonly unknown[] | Readonly<Record<string, unknown>>;

/** BOM first (Excel needs it for UTF-8), CRLF between lines, a final CRLF, quotes only where needed. */
export function toCsv(headers: readonly string[], rows: readonly CsvRow[]): string {
  const lines = [headers.map(cell).join(',')];
  for (const r of rows) {
    lines.push(
      headers
        .map((h, i) => cell(Array.isArray(r) ? r[i] : (r as Readonly<Record<string, unknown>>)[h]))
        .join(','),
    );
  }
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
