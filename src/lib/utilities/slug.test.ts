/** URL slugs: whatever the owner types (Bengali, accents, symbols), the result must satisfy the pattern the data layer requires. Ported from the legacy tests/unit/slug.test.mjs. */
import { describe, expect, it } from 'vitest';
import { PATTERNS } from '@/constants/patterns';
import { slugOr, slugify, transliterateBengali, uniqueSlug } from './slug';

describe('slugify', () => {
  it('English names become clean slugs', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
    expect(slugify('  Cotton   T-Shirt  ')).toBe('cotton-t-shirt');
    expect(slugify('Tom & Jerry')).toBe('tom-and-jerry');
    expect(slugify("Men's Shirt")).toBe('mens-shirt'); // apostrophes vanish instead of splitting the word
    expect(slugify('Crème Brûlée')).toBe('creme-brulee'); // accents are folded
    expect(slugify('100% Cotton / XL')).toBe('100-cotton-xl');
  });

  it('nothing usable gives an empty slug (callers decide the fallback)', () => {
    expect(slugify('')).toBe('');
    expect(slugify('  --  ')).toBe('');
    expect(slugify('!!!')).toBe('');
    expect(slugify(null)).toBe('');
    expect(slugOr('!!!', 'fallback')).toBe('fallback');
    expect(slugOr('Shirt', 'x')).toBe('shirt');
  });

  it('Bengali is transliterated so a Bengali-only name still gets a readable address', () => {
    expect(transliterateBengali('বাংলা')).toBe('bangla');
    expect(transliterateBengali('কলম')).toBe('kolom');
    expect(transliterateBengali('১২৩')).toBe('123');
    expect(slugify('কলম ১২')).toBe('kolom-12');
    expect(slugify('বাংলাদেশের সেরা শার্ট')).toMatch(PATTERNS.slug);
    expect(slugify('বাংলাদেশের সেরা শার্ট').length).toBeGreaterThan(5);
  });

  it('every output satisfies PATTERNS.slug and the length limit, for hostile input too', () => {
    const inputs = [
      'a'.repeat(300),
      'word '.repeat(60),
      '--a--b--',
      '\u0000\u0001 x',
      '😀 smile 😀',
      '<script>alert(1)</script>',
      '../../etc/passwd',
      'ＦＵＬＬ　ＷＩＤＴＨ',
      'শার্ট & জিন্স / ২০২৬',
    ];
    for (const input of inputs) {
      const s = slugify(input);
      if (s) expect(s, JSON.stringify(input)).toMatch(PATTERNS.slug);
      expect(s.length, `${JSON.stringify(input).slice(0, 30)} → ${s.length}`).toBeLessThanOrEqual(
        80,
      );
    }
    expect(slugify('../../etc/passwd')).toBe('etc-passwd');
    expect(slugify('<script>alert(1)</script>')).toBe('script-alert-1-script');
    expect(slugify('ＦＵＬＬ　ＷＩＤＴＨ')).toBe('full-width'); // full-width letters are folded
  });

  it('a long name is cut at a word boundary where it can be', () => {
    expect(slugify('word '.repeat(30), { max: 20 })).toBe('word-word-word-word');
    expect(slugify('abcdefghij klmnopqrst uvwxyz', { max: 12 })).toBe('abcdefghij');
    expect(slugify('a'.repeat(100))).toHaveLength(80); // one endless word is cut hard
    expect(slugify('a'.repeat(100), { max: 10 })).toBe('aaaaaaaaaa');
  });
});

describe('uniqueSlug', () => {
  it('the base if free, then -2, -3 …', () => {
    expect(uniqueSlug('shirt', new Set())).toBe('shirt');
    expect(uniqueSlug('shirt', new Set(['shirt']))).toBe('shirt-2');
    expect(uniqueSlug('shirt', new Set(['shirt', 'shirt-2', 'shirt-3']))).toBe('shirt-4');
    expect(uniqueSlug('', new Set())).toBe('item');
    expect(uniqueSlug('', new Set(['item']))).toBe('item-2');
    const taken = new Set(['x', ...Array.from({ length: 998 }, (_, i) => `x-${i + 2}`)]);
    const s = uniqueSlug('x', taken);
    expect(taken.has(s), 'even when all 999 numbered names are taken it finds a free one').toBe(
      false,
    );
    expect(s).toMatch(PATTERNS.slug);
  });
});
