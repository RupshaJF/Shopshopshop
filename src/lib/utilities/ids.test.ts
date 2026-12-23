/** Identifiers and the small normalisers that decide what the data layer sees. Ported from the legacy tests/unit/ids.test.mjs. */
import { describe, expect, it } from 'vitest';
import { PATTERNS } from '@/constants/patterns';
import {
  autoId,
  dhakaDateStamp,
  lineKey,
  makeOrderNumber,
  normalizeCouponCode,
  normalizePhone,
  normalizeTrxId,
  randomCode,
  shortId,
  splitLineKey,
} from './ids';

describe('random codes', () => {
  it('have the requested length and only unambiguous characters (no 0 O 1 I L)', () => {
    for (let i = 0; i < 200; i += 1) {
      const c = randomCode(10);
      expect(c).toHaveLength(10);
      expect(c).toMatch(/^[A-HJKMNP-Z2-9]{10}$/);
    }
    expect(randomCode(0)).toBe('');
  });

  it('are reproducible with an injected source, and spread over the whole alphabet', () => {
    let n = 0;
    const rnd = () => ((n++ * 37) % 256) / 256;
    n = 0;
    const a = randomCode(8, undefined, rnd);
    n = 0;
    const b = randomCode(8, undefined, rnd);
    expect(a).toBe(b);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i += 1) for (const ch of randomCode(8)) seen.add(ch);
    expect(seen.size, `only ${seen.size} different characters seen`).toBeGreaterThanOrEqual(28);
  });

  it('a broken random source cannot hang the server (it fails loudly instead)', () => {
    expect(() => randomCode(4, undefined, () => 0.999)).toThrow(/random source/i);
  });

  it('short ids are lower-case (safe inside document ids); auto ids are 20 alphanumerics', () => {
    expect(shortId()).toMatch(/^[a-z2-9]{8}$/);
    expect(shortId(12)).toMatch(/^[a-z2-9]{12}$/);
    expect(autoId()).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(autoId()).not.toBe(autoId());
  });
});

describe('order numbers', () => {
  it('the date part is the Bangladesh calendar day (UTC+6), across midnight and new year', () => {
    expect(dhakaDateStamp(Date.UTC(2026, 0, 1, 17, 59, 59))).toBe('260101');
    expect(dhakaDateStamp(Date.UTC(2026, 0, 1, 18, 0, 0))).toBe('260102'); // 18:00 UTC is already midnight in Dhaka
    expect(dhakaDateStamp(Date.UTC(2026, 11, 31, 18, 0, 0))).toBe('270101');
    expect(dhakaDateStamp(Date.UTC(2026, 1, 28, 18, 0, 0))).toBe('260301');
  });

  it('always satisfy the pattern the data layer demands, whatever prefix the settings hold', () => {
    const now = Date.UTC(2026, 5, 1, 6, 0, 0);
    for (const prefix of [
      'SV',
      'sv',
      's',
      '',
      null,
      undefined,
      'toolongprefix',
      'a-b c',
      '!!!',
      'শপ',
    ]) {
      const id = makeOrderNumber(prefix, now);
      expect(id, `prefix ${JSON.stringify(prefix)} → ${id}`).toMatch(PATTERNS.orderNumber);
      expect(id).toContain('-260601-');
    }
    expect(makeOrderNumber('s', now).startsWith('SX-')).toBe(true); // a one-letter prefix is padded
    expect(makeOrderNumber('toolongprefix', now).startsWith('TOOLON-')).toBe(true); // cut to six
    expect(makeOrderNumber('', now).startsWith('SV-')).toBe(true); // empty falls back to SV
    const ids = new Set(Array.from({ length: 300 }, () => makeOrderNumber('SV', now)));
    expect(ids.size, 'no collisions in 300 draws').toBe(300);
  });
});

describe('normalisers', () => {
  it('phone: every way people write a Bangladeshi mobile becomes the 11-digit local form; anything else becomes empty', () => {
    for (const ok of [
      '01712345678',
      '+8801712345678',
      '8801712345678',
      '1712345678',
      '০১৭১২৩৪৫৬৭৮',
      '0171-234 5678',
      ' (0171) 234-5678 ',
      '+880 1712-345678',
    ]) {
      expect(normalizePhone(ok), ok).toBe('01712345678');
    }
    for (const bad of [
      '01212345678',
      '0171234567',
      '017123456789',
      '+8801212345678',
      'abc',
      '',
      '   ',
      null,
      undefined,
      '02-9876543',
    ]) {
      expect(normalizePhone(bad), String(bad)).toBe('');
    }
    expect(normalizePhone('01312345678')).toMatch(PATTERNS.bdPhone);
    expect(normalizePhone('01912345678')).toMatch(PATTERNS.bdPhone);
  });

  it('TrxIDs and coupon codes are canonicalised the same way existing documents were written', () => {
    expect(normalizeTrxId('9a b-c1d2e3 f')).toBe('9ABC1D2E3F');
    expect(normalizeTrxId(null)).toBe('');
    expect(normalizeTrxId('ab!')).toBe('AB');
    expect(normalizeTrxId('8n5 f2k 9q1')).toMatch(PATTERNS.trxId);
    expect(normalizeCouponCode(' save 10 ')).toBe('SAVE10');
    expect(normalizeCouponCode('Eid\t2026')).toBe('EID2026');
    expect(normalizeCouponCode(undefined)).toBe('');
  });

  it('line keys: productId, or productId__variantId — and back again', () => {
    expect(lineKey('p1', null)).toBe('p1');
    expect(lineKey('p1', undefined)).toBe('p1');
    expect(lineKey('p1', 'v1')).toBe('p1__v1');
    expect(splitLineKey('p1')).toEqual({ productId: 'p1', variantId: null });
    expect(splitLineKey('p1__v1')).toEqual({ productId: 'p1', variantId: 'v1' });
    expect(splitLineKey('p1__v1__x')).toEqual({ productId: 'p1', variantId: 'v1__x' }); // only the first separator splits
    expect(splitLineKey(lineKey('abc', 'red-xl'))).toEqual({
      productId: 'abc',
      variantId: 'red-xl',
    });
  });
});
