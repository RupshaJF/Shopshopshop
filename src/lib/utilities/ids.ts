/**
 * Identifiers and the small normalisers that decide what the data layer sees: order numbers, phone numbers, TrxIDs, coupon codes,
 * line keys. Ported from the legacy `js/shared/id.js`; the normalisers must stay byte-for-byte compatible with what the legacy
 * Security Rules compared against, because existing documents (orders, couponUsage, paymentTrx) were written with them.
 */
import { APP } from '@/constants/app';
import { PATTERNS } from '@/constants/patterns';

/** Unambiguous characters only — no 0 / O / 1 / I / L. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A source of numbers in [0, 1). Injected in tests; production uses the Web Crypto API. */
export type RandomSource = () => number;

/** A random string. Characters are drawn by rejection sampling, so every character of the alphabet is equally likely. */
export function randomCode(len = 6, alphabet: string = ALPHABET, rnd?: RandomSource): string {
  if (len <= 0) return '';
  const limit = 256 - (256 % alphabet.length);
  const out: string[] = [];
  for (let round = 0; out.length < len; round += 1) {
    if (round > 50) throw new Error('The random source produced no usable values.');
    const bytes = new Uint8Array(len * 2);
    if (rnd) for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(rnd() * 256);
    else globalThis.crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (out.length >= len) break;
      if (b < limit) out.push(alphabet[b % alphabet.length] ?? '');
    }
  }
  return out.join('');
}

/** yymmdd of the Bangladesh calendar day (UTC+6). */
export function dhakaDateStamp(nowMs: number = Date.now()): string {
  const d = new Date(nowMs + APP.utcOffsetMinutes * 60_000);
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return yy + mm + dd;
}

/** Order number == Firestore document id: PREFIX-yymmdd-XXXXXX (always satisfies `PATTERNS.orderNumber`). */
export function makeOrderNumber(
  prefix: string | null | undefined = 'SV',
  nowMs: number = Date.now(),
  rnd?: RandomSource,
): string {
  const p =
    String(prefix || 'SV')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'SV';
  const id = `${p.length < 2 ? `${p}X` : p}-${dhakaDateStamp(nowMs)}-${randomCode(6, ALPHABET, rnd)}`;
  if (!PATTERNS.orderNumber.test(id)) throw new Error(`Generated an invalid order number: ${id}`);
  return id;
}

/** Bangladesh mobile in any common spelling → the 11-digit local form (01XXXXXXXXX); '' when it cannot be a valid number. */
export function normalizePhone(input: unknown): string {
  let s = String(input ?? '').trim();
  s = s.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
  s = s.replace(/[\s\-()]/g, '');
  if (s.startsWith('+880')) s = `0${s.slice(4)}`;
  else if (s.startsWith('880')) s = `0${s.slice(3)}`;
  else if (/^1[3-9][0-9]{8}$/.test(s)) s = `0${s}`;
  return PATTERNS.bdPhone.test(s) ? s : '';
}

/** A TrxID as a customer typed it → canonical upper-case letters and digits. */
export const normalizeTrxId = (input: unknown): string =>
  String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export const normalizeCouponCode = (input: unknown): string =>
  String(input ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

/** Cart / order line key: `productId`, or `productId__variantId`. */
export const lineKey = (productId: string, variantId?: string | null): string =>
  variantId ? `${productId}__${variantId}` : productId;

export function splitLineKey(key: string): { productId: string; variantId: string | null } {
  const i = key.indexOf('__');
  return i < 0
    ? { productId: key, variantId: null }
    : { productId: key.slice(0, i), variantId: key.slice(i + 2) };
}

/** Short random id for variants, banners, sections … (lower-case, so it is safe inside document ids). */
export const shortId = (len = 8): string => randomCode(len, 'abcdefghjkmnpqrstuvwxyz23456789');

const AUTO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Firestore-style auto id (20 characters) generated without any SDK, so planners stay pure. */
export const autoId = (len = 20): string => randomCode(len, AUTO);
