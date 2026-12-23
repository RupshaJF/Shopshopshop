/**
 * URL slugs. Whatever the owner types (Bengali, accents, symbols), the result satisfies `PATTERNS.slug` (^[a-z0-9]+(-[a-z0-9]+)*$).
 * Ported from the legacy `js/shared/slug.js`; the Bengali letter tables below are copied from the legacy file by
 * scripts/port (never retyped), so conjuncts and combining signs are exactly as before and existing slugs stay stable.
 */

// Rough phonetic Bengali → Latin transliteration, good enough for readable, editable slugs.
const VOWELS: Readonly<Record<string, string>> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};
const SIGNS: Readonly<Record<string, string>> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};
const CONS: Readonly<Record<string, string>> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'chh',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'v',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 'sh',
  ষ: 'sh',
  স: 's',
  হ: 'h',
  ড়: 'r',
  ঢ়: 'rh',
  য়: 'y',
  ৎ: 't',
};
const OTHER: Readonly<Record<string, string>> = { 'ং': 'ng', 'ঃ': 'h', 'ঁ': 'n', '্': '' };
const DIGITS = '০১২৩৪৫৬৭৮৯';

export function transliterateBengali(input: unknown): string {
  const s = String(input ?? '').normalize('NFC');
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i] ?? '';
    const pairConsonant = CONS[s.slice(i, i + 2)];
    if (pairConsonant !== undefined) {
      out += pairConsonant;
      i += 1;
      continue;
    }
    const consonant = CONS[c];
    if (consonant !== undefined) {
      out += consonant;
      const next = s[i + 1];
      // inherent vowel: add "o" unless followed by a vowel sign / virama / end of word
      const followedBySign =
        next !== undefined &&
        (SIGNS[next] !== undefined || next === '্' || OTHER[next] !== undefined);
      if (!followedBySign && next !== undefined && CONS[next] !== undefined) out += 'o';
      continue;
    }
    const vowel = VOWELS[c];
    if (vowel !== undefined) {
      out += vowel;
      continue;
    }
    const sign = SIGNS[c];
    if (sign !== undefined) {
      out += sign;
      continue;
    }
    const other = OTHER[c];
    if (other !== undefined) {
      out += other;
      continue;
    }
    const digit = DIGITS.indexOf(c);
    if (digit >= 0) {
      out += String(digit);
      continue;
    }
    out += c;
  }
  return out;
}

export function slugify(input: unknown, { max = 80 }: { max?: number } = {}): string {
  let s = transliterateBengali(input)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
  s = s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > max) s = s.slice(0, max).replace(/-+[^-]*$/, '') || s.slice(0, max);
  return s.replace(/^-+|-+$/g, '');
}

/** `slugify` with a fallback (used when a name produces nothing useful). */
export const slugOr = (input: unknown, fallback: string): string => slugify(input) || fallback;

/** Makes `base` unique against a set of taken slugs by appending -2, -3 … */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  const b = base || 'item';
  if (!taken.has(b)) return b;
  for (let n = 2; n < 1000; n += 1) if (!taken.has(`${b}-${n}`)) return `${b}-${n}`;
  return `${b}-${Date.now().toString(36)}`;
}
