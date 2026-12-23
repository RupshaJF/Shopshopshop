/** CSV in (inventory import, customers) and out (every export): quoting, line endings, the BOM Excel wants, and spreadsheet formula injection. Ported from the legacy tests/unit/csv.test.mjs. */
import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvObjects, toCsv } from './csv';

const BOM = '\uFEFF';

describe('parseCsv', () => {
  it('plain rows; CRLF, LF and a lone CR all separate records; blank lines are skipped', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\n\n\n1,2\n\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv(null)).toEqual([]);
    expect(parseCsv('\n\n')).toEqual([]);
    expect(parseCsv('single')).toEqual([['single']]);
  });

  it('empty cells stay empty cells', () => {
    expect(parseCsv('a,,c')).toEqual([['a', '', 'c']]);
    expect(parseCsv(',,')).toEqual([['', '', '']]);
    expect(parseCsv('a,b,')).toEqual([['a', 'b', '']]);
  });

  it('quoted cells may hold commas, line breaks and doubled quotes', () => {
    expect(parseCsv('a,"b, c",d')).toEqual([['a', 'b, c', 'd']]);
    expect(parseCsv('"x\ny",z')).toEqual([['x\ny', 'z']]);
    expect(parseCsv('a,"b ""q"" c"')).toEqual([['a', 'b "q" c']]);
    expect(parseCsv('"a\r\nb",c\r\n"d",e')).toEqual([
      ['a\r\nb', 'c'],
      ['d', 'e'],
    ]);
    expect(parseCsv('"",x')).toEqual([['', 'x']]);
  });

  it('a leading byte-order mark (Excel "UTF-8 CSV") does not end up in the first header', () => {
    expect(parseCsv(`${BOM}sku,stock\nA,1`)).toEqual([
      ['sku', 'stock'],
      ['A', '1'],
    ]);
    expect(parseCsvObjects(`${BOM}SKU, Stock \nA,1`).headers).toEqual(['sku', 'stock']);
  });
});

describe('parseCsvObjects', () => {
  it('keys by the trimmed, lower-cased header; short rows get empty strings; values are trimmed', () => {
    const r = parseCsvObjects('SKU, Stock ,Note\n A1 , 5 \nB2,7');
    expect(r.headers).toEqual(['sku', 'stock', 'note']);
    expect(r.rows).toEqual([
      { sku: 'A1', stock: '5', note: '' },
      { sku: 'B2', stock: '7', note: '' },
    ]);
    expect(parseCsvObjects('')).toEqual({ headers: [], rows: [] });
    expect(parseCsvObjects('only,headers').rows).toEqual([]);
  });
});

describe('toCsv', () => {
  const line = (csv: string): string => csv.split('\r\n')[1] ?? '';

  it('BOM first, CRLF between lines, a final CRLF, quotes only where needed', () => {
    const out = toCsv(
      ['name', 'note'],
      [
        { name: 'Shirt', note: 'blue, large' },
        { name: 'He said "hi"', note: 'two\nlines' },
      ],
    );
    expect(out).toBe(`${BOM}name,note\r\nShirt,"blue, large"\r\n"He said ""hi""","two\nlines"\r\n`);
  });

  it('accepts objects or arrays, numbers, null / undefined, booleans and dates', () => {
    const d = new Date(Date.UTC(2026, 5, 1, 6, 0, 0));
    const out = toCsv(
      ['a', 'b', 'c', 'd', 'e'],
      [[1, null, undefined, true, d], { a: 2, b: 'x', c: 0, d: false }],
    );
    expect(out).toBe(`${BOM}a,b,c,d,e\r\n1,,,true,2026-06-01T06:00:00.000Z\r\n2,x,0,false,\r\n`);
  });

  it('formula injection: a text cell that starts like a formula is written as plain text', () => {
    for (const evil of [
      '=SUM(A1:A9)',
      '+1+1',
      '-2+3',
      '@cmd',
      '\tTAB',
      '\rCR',
      '=HYPERLINK("http://x","y")',
    ]) {
      const l = line(toCsv(['v'], [{ v: evil }]));
      expect(l.startsWith("'") || l.startsWith('"\''), `${JSON.stringify(evil)} → ${l}`).toBe(true);
    }
    expect(line(toCsv(['v'], [{ v: -5 }]))).toBe('-5'); // a real negative number stays a number
    expect(line(toCsv(['v'], [{ v: 'safe=ok' }]))).toBe('safe=ok'); // only the first character matters
  });

  it('columns are matched by position for array rows, even when two headers share a name', () => {
    expect(line(toCsv(['x', 'x'], [[1, 2]]))).toBe('1,2');
  });

  it('what we write, we can read back', () => {
    const rows = [
      { sku: 'A-1', name: 'Plain', note: '' },
      { sku: 'B-2', name: 'Comma, and "quotes"', note: 'line one\nline two' },
      { sku: 'C-3', name: 'বাংলা নাম', note: '১২৩' },
    ];
    const back = parseCsvObjects(toCsv(['sku', 'name', 'note'], rows));
    expect(back.headers).toEqual(['sku', 'name', 'note']);
    expect(back.rows).toEqual(rows);
  });
});
