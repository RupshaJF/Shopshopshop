/** What customers and staff read: taka with lakh grouping, Bangladesh dates (UTC+6, no daylight saving), relative times, masked contact details. Ported from the legacy tests. */
import { describe, expect, it } from 'vitest';
import {
  createFormatter,
  fileSize,
  fmtPhone,
  groupLakh,
  initials,
  maskEmail,
  maskPhone,
  plural,
  toBnDigits,
  toLatinDigits,
  truncate,
} from './format';
import { dhakaDayKey, fromDhakaInput, parseDhakaDate, startOfDhakaDay, toDhakaInput } from './time';

const en = createFormatter({ language: 'en', banglaDigits: false });
const bn = createFormatter({ language: 'bn', banglaDigits: true });
const bnLatin = createFormatter({ language: 'bn', banglaDigits: false });
/** ICU versions differ in the kind of space before "am"/"pm". */
const plain = (s: string): string => s.replace(/[\u202f\u00a0]/g, ' ');

describe('lakh grouping', () => {
  it('3 digits, then pairs', () => {
    expect(groupLakh(0)).toBe('0');
    expect(groupLakh(999)).toBe('999');
    expect(groupLakh(1000)).toBe('1,000');
    expect(groupLakh(12345)).toBe('12,345');
    expect(groupLakh(100000)).toBe('1,00,000');
    expect(groupLakh(1250000)).toBe('12,50,000');
    expect(groupLakh(12345678)).toBe('1,23,45,678');
    expect(groupLakh(-1250000)).toBe('-12,50,000');
    expect(groupLakh(1234.99)).toBe('1,234'); // whole taka only
    expect(groupLakh(-0.5)).toBe('0'); // never "-0"
  });
});

describe('money and numbers', () => {
  it('money: ৳ with grouping, whole taka, a real minus sign, optional plus', () => {
    expect(en.money(1250)).toBe('৳1,250');
    expect(en.money(0)).toBe('৳0');
    expect(en.money(1250.5)).toBe('৳1,251');
    expect(en.money(99.4)).toBe('৳99');
    expect(en.money(-1250)).toBe('−৳1,250'); // U+2212, not a hyphen
    expect(en.money(5, { sign: true })).toBe('+৳5');
    expect(en.money(0, { sign: true })).toBe('৳0');
    expect(en.money(-5, { sign: true })).toBe('−৳5');
    expect(en.money('1500')).toBe('৳1,500');
    for (const bad of [null, undefined, NaN, 'abc']) expect(en.money(bad)).toBe('—');
  });

  it('numbers: grouping, optional decimals, dash for "no value"', () => {
    expect(en.num(1234.5)).toBe('1,235');
    expect(en.num(1234.5, { decimals: 2 })).toBe('1,234.50');
    expect(en.num(-1234.5, { decimals: 1 })).toBe('-1,234.5');
    expect(en.num(0)).toBe('0');
    expect(en.num(null)).toBe('—');
    expect(en.num(undefined)).toBe('—');
    expect(en.num(NaN)).toBe('—');
    expect(en.pct(12.4)).toBe('12%');
    expect(en.pct(null)).toBe('0%');
  });

  it('Bengali digits switch every helper without touching call sites', () => {
    expect(bn.money(1250)).toBe('৳১,২৫০');
    expect(bn.num(1234567)).toBe('১২,৩৪,৫৬৭');
    expect(bn.pct(12.4)).toBe('১২%');
    expect(bn.num(1234.5, { decimals: 2 })).toBe('১,২৩৪.৫০');
    expect(toBnDigits('2026-01-05')).toBe('২০২৬-০১-০৫');
    expect(toLatinDigits('০১৭১২-৩৪৫৬৭৮')).toBe('01712-345678');
    expect(toLatinDigits(toBnDigits('9876543210'))).toBe('9876543210');
    expect(bn.language).toBe('bn');
    expect(bn.banglaDigits).toBe(true);
  });

  it('two formatters never share state (safe for concurrent server requests)', () => {
    expect(en.money(1250)).toBe('৳1,250');
    expect(bn.money(1250)).toBe('৳১,২৫০');
    expect(en.money(1250)).toBe('৳1,250');
  });

  it('compact amounts: k / L / Cr (or হাজার / লাখ / কোটি)', () => {
    expect(en.compact(0)).toBe('0');
    expect(en.compact(999)).toBe('999');
    expect(en.compact(1000)).toBe('1k');
    expect(en.compact(1500)).toBe('1.5k');
    expect(en.compact(99999)).toBe('100k'); // rounds up at the boundary
    expect(en.compact(100000)).toBe('1 L');
    expect(en.compact(250000)).toBe('2.5 L');
    expect(en.compact(10000000)).toBe('1 Cr');
    expect(en.compact(null)).toBe('0');
    expect(bn.compact(250000)).toBe('২.৫ লাখ');
    expect(bn.compact(1500)).toBe('১.৫ হাজার');
    expect(bn.compact(25000000)).toBe('২.৫ কোটি');
  });
});

describe('dates are the Bangladesh calendar day', () => {
  it('18:00 UTC is already tomorrow in Dhaka', () => {
    expect(en.date(Date.UTC(2026, 0, 1, 17, 59))).toBe('1 Jan 2026');
    expect(en.date(Date.UTC(2026, 0, 1, 18, 0))).toBe('2 Jan 2026');
    expect(en.shortDate(Date.UTC(2026, 0, 1, 18, 0))).toBe('2 Jan');
    expect(en.month(Date.UTC(2026, 0, 31, 18, 0))).toBe('Feb 2026');
    expect(plain(en.time(Date.UTC(2026, 0, 1, 18, 30))).toLowerCase()).toBe('12:30 am');
    expect(plain(en.dateTime(Date.UTC(2026, 5, 1, 6, 5))).toLowerCase()).toBe(
      '1 jun 2026, 12:05 pm',
    );
    expect(en.date({ seconds: Date.UTC(2026, 0, 1, 18, 0) / 1000 })).toBe('2 Jan 2026'); // Firestore timestamps work
    for (const f of [en.date, en.time, en.dateTime, en.shortDate, en.month]) {
      expect(f(null)).toBe('—');
      expect(f(undefined)).toBe('—');
      expect(f('garbage')).toBe('—');
    }
  });

  it('Bengali mode keeps Latin digits unless the digit switch is on', () => {
    const latin = bnLatin.date(Date.UTC(2026, 0, 1, 18, 0));
    expect(latin).toMatch(/2/);
    expect(latin).toMatch(/2026/);
    expect(latin).not.toMatch(/[০-৯]/);
    expect(bn.date(Date.UTC(2026, 0, 1, 18, 0))).toMatch(/২.*২০২৬/);
  });
});

describe('Dhaka day helpers', () => {
  it('report grouping, midnight, <input type=date> and datetime-local round trips', () => {
    expect(dhakaDayKey(Date.UTC(2026, 0, 1, 17, 59, 59))).toBe('2026-01-01');
    expect(dhakaDayKey(Date.UTC(2026, 0, 1, 18, 0, 0))).toBe('2026-01-02');
    expect(dhakaDayKey(Date.UTC(2026, 11, 31, 18, 0, 0))).toBe('2027-01-01');
    expect(startOfDhakaDay(Date.UTC(2026, 0, 1, 20, 0))).toBe(Date.UTC(2026, 0, 1, 18, 0));
    expect(startOfDhakaDay(Date.UTC(2026, 0, 1, 18, 0))).toBe(Date.UTC(2026, 0, 1, 18, 0)); // exactly midnight stays
    expect(startOfDhakaDay(Date.UTC(2026, 0, 1, 17, 59, 59, 999))).toBe(
      Date.UTC(2025, 11, 31, 18, 0),
    );

    expect(parseDhakaDate('2026-01-02')).toBe(Date.UTC(2026, 0, 1, 18, 0));
    expect(parseDhakaDate('2026-01-02', true)).toBe(Date.UTC(2026, 0, 2, 17, 59, 59, 999));
    for (const bad of ['2026-1-2', '02/01/2026', '', null, undefined, '2026-01-02T00:00'])
      expect(parseDhakaDate(bad), String(bad)).toBeNull();
    expect(dhakaDayKey(parseDhakaDate('2026-03-15') ?? 0)).toBe('2026-03-15');
    expect(dhakaDayKey(parseDhakaDate('2026-03-15', true) ?? 0)).toBe('2026-03-15'); // including its last millisecond

    expect(toDhakaInput(Date.UTC(2026, 0, 1, 18, 30))).toBe('2026-01-02T00:30');
    expect(toDhakaInput(null)).toBe('');
    expect(fromDhakaInput('2026-01-02T00:30')).toBe(Date.UTC(2026, 0, 1, 18, 30));
    for (const bad of ['2026-01-02', '2026-01-02 00:30', '', null])
      expect(fromDhakaInput(bad), String(bad)).toBeNull();
    const t = Date.UTC(2026, 7, 9, 3, 45);
    expect(fromDhakaInput(toDhakaInput(t))).toBe(t);
  });
});

describe('relative time', () => {
  const now = Date.UTC(2026, 5, 1, 6, 0, 0);

  it('just now under 45 seconds, then minutes, hours, days (past and future)', () => {
    expect(en.relTime(now - 10_000, now)).toBe('just now');
    expect(en.relTime(now + 30_000, now)).toBe('just now');
    expect(en.relTime(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(en.relTime(now + 3 * 3_600_000, now)).toBe('in 3 hours');
    expect(en.relTime(now - 86_400_000, now)).toBe('yesterday');
    expect(en.relTime(now - 2 * 86_400_000, now)).toBe('2 days ago');
    expect(en.relTime(null, now)).toBe('—');
    expect(bnLatin.relTime(now - 10_000, now)).toBe('এইমাত্র');
    expect(bnLatin.relTime(now - 5 * 60_000, now)).toMatch(/5/);
  });
});

describe('small text helpers', () => {
  it('plural, initials, truncate, file size', () => {
    expect(plural(1, 'item', 'items')).toBe('item');
    expect(plural(0, 'item', 'items')).toBe('items');
    expect(plural('1', 'item', 'items')).toBe('item');
    expect(initials('imran ahmed')).toBe('IA');
    expect(initials('  Rupsha   Jonokollan  Foundation ')).toBe('RJ');
    expect(initials('বাংলা নাম')).toBe('বন');
    expect(initials('')).toBe('?');
    expect(initials(null)).toBe('?');
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('x'.repeat(20), 10)).toBe('xxxxxxxxx…');
    expect(truncate(null)).toBe('');
    expect(fileSize(0)).toBe('0 B');
    expect(fileSize(1023)).toBe('1023 B');
    expect(fileSize(1024)).toBe('1 KB');
    expect(fileSize(1536)).toBe('2 KB');
    expect(fileSize(1048576)).toBe('1.0 MB');
    expect(fileSize(5.5 * 1048576)).toBe('5.5 MB');
    expect(fileSize('abc')).toBe('0 B');
  });

  it('phone numbers and e-mails are shown whole to the owner and masked for people who only need to recognise them', () => {
    expect(fmtPhone('01712345678')).toBe('01712-345678');
    expect(fmtPhone('+8801712345678')).toBe('+8801712345678'); // only the local form is re-spaced
    expect(fmtPhone('')).toBe('');
    expect(maskPhone('01712345678')).toBe('017••••••78');
    expect(maskPhone('01712345678')).toHaveLength(11);
    expect(maskPhone('12345')).toBe('12345'); // too short to mask
    expect(maskPhone(null)).toBe('');
    expect(maskEmail('imran@example.com')).toBe('im•••@example.com');
    expect(maskEmail('ab@x.co')).toBe('ab•@x.co');
    expect(maskEmail('no-at-sign')).toBe('no-at-sign');
    expect(maskEmail(null)).toBe('');
    expect(maskEmail('imran@example.com')).not.toContain('mran'); // the hidden part is really gone
  });
});
