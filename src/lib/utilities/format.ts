/**
 * Formatting: money (৳ with lakh grouping), numbers, dates in Bangladesh time, relative time, masked contact details.
 *
 * Unlike the legacy module there is NO module-level language state (that would leak between concurrent server requests):
 * call `createFormatter({ language, banglaDigits })` once per request/component and use the returned helpers.
 */
import { APP } from '@/constants/app';
import { toMillis } from './time';

export type Language = 'bn' | 'en';
export interface FormatOptions {
  language: Language;
  /** Show ০১২৩… instead of 0123… (store setting `ui.banglaDigits`). */
  banglaDigits: boolean;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const toBnDigits = (s: string | number): string =>
  String(s).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
export const toLatinDigits = (s: string | number): string =>
  String(s).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** 1250000 → "12,50,000" (South-Asian grouping). Whole taka only: the fraction is dropped. */
export function groupLakh(n: number): string {
  const whole = Math.trunc(n);
  const neg = whole < 0;
  const s = String(Math.abs(whole));
  if (s.length <= 3) return (neg ? '-' : '') + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${rest},${last3}`;
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(opts);
  let f = dtfCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: APP.timezone, ...opts });
    dtfCache.set(key, f);
  }
  return f;
}

const REL_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
];

const isNoValue = (n: unknown): boolean => n === null || n === undefined || Number.isNaN(Number(n));

export function createFormatter(options: Partial<FormatOptions> = {}) {
  const language: Language = options.language ?? 'bn';
  const banglaDigits = options.banglaDigits ?? false;
  const digits = (s: string | number): string => (banglaDigits ? toBnDigits(s) : String(s));
  const locale = language === 'bn' ? 'bn-BD-u-nu-latn' : 'en-GB';

  function num(n: unknown, { decimals = 0 }: { decimals?: number } = {}): string {
    if (isNoValue(n)) return '—';
    const v = Number(n);
    if (!decimals) return digits(groupLakh(Math.round(v)));
    const [int = '0', frac = ''] = Math.abs(v).toFixed(decimals).split('.');
    return digits(`${v < 0 ? '-' : ''}${groupLakh(Number(int))}.${frac}`);
  }

  /** 1250 → "৳1,250"; negative → "−৳1,250" (a real minus sign). Amounts are whole taka. */
  function money(n: unknown, { sign = false }: { sign?: boolean } = {}): string {
    if (isNoValue(n)) return '—';
    const v = Math.round(Number(n));
    const body = APP.currencySymbol + digits(groupLakh(Math.abs(v)));
    if (v < 0) return `−${body}`;
    return sign && v > 0 ? `+${body}` : body;
  }

  const pct = (n: unknown): string => digits(`${Math.round(Number(n) || 0)}%`);

  function compact(n: unknown): string {
    const v = Number(n) || 0;
    const bn = language === 'bn';
    const one = (x: number): string => digits(x.toFixed(1).replace(/\.0$/, ''));
    if (v >= 10_000_000) return one(v / 10_000_000) + (bn ? ' কোটি' : ' Cr');
    if (v >= 100_000) return one(v / 100_000) + (bn ? ' লাখ' : ' L');
    if (v >= 1000) return one(v / 1000) + (bn ? ' হাজার' : 'k');
    return digits(String(Math.round(v)));
  }

  const withDate = (v: unknown, opts: Intl.DateTimeFormatOptions): string => {
    const ms = toMillis(v);
    return ms === null ? '—' : digitsOut(dtf(locale, opts).format(ms));
  };
  const digitsOut = (s: string): string => (banglaDigits ? toBnDigits(s) : s);

  return {
    language,
    banglaDigits,
    num,
    money,
    pct,
    compact,
    date: (v: unknown, { month = 'short' }: { month?: 'short' | 'long' | 'numeric' } = {}) =>
      withDate(v, { day: 'numeric', month, year: 'numeric' }),
    time: (v: unknown) => withDate(v, { hour: 'numeric', minute: '2-digit', hour12: true }),
    dateTime: (v: unknown) =>
      withDate(v, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }),
    shortDate: (v: unknown) => withDate(v, { day: 'numeric', month: 'short' }),
    month: (v: unknown) => withDate(v, { month: 'short', year: 'numeric' }),
    relTime(v: unknown, nowMs: number = Date.now()): string {
      const ms = toMillis(v);
      if (ms === null) return '—';
      const diff = Math.round((ms - nowMs) / 1000);
      const abs = Math.abs(diff);
      if (abs < 45) return language === 'bn' ? 'এইমাত্র' : 'just now';
      const rtf = new Intl.RelativeTimeFormat(language === 'bn' ? 'bn-BD-u-nu-latn' : 'en', {
        numeric: 'auto',
      });
      for (const [unit, secs] of REL_UNITS)
        if (abs >= secs) return digitsOut(rtf.format(Math.round(diff / secs), unit));
      return digitsOut(rtf.format(Math.round(diff / 60), 'minute'));
    },
  };
}
export type Formatter = ReturnType<typeof createFormatter>;

/* ───────────────────────── language-independent helpers ───────────────────────── */

export const plural = <T>(n: unknown, one: T, other: T): T => (Number(n) === 1 ? one : other);

export const initials = (name: unknown): string =>
  String(name ?? '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toUpperCase() || '?';

export const truncate = (s: unknown, n = 80): string => {
  const str = String(s ?? '');
  return str.length > n ? `${str.slice(0, n - 1).trimEnd()}…` : str;
};

export function fileSize(bytes: unknown): string {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1_048_576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1_048_576).toFixed(1)} MB`;
}

/** 01712345678 → "01712-345678" for display (only the local form is re-spaced). */
export function fmtPhone(p: unknown): string {
  const s = String(p ?? '');
  return /^01\d{9}$/.test(s) ? `${s.slice(0, 5)}-${s.slice(5)}` : s;
}

/** Shows enough to recognise a number without revealing it: 017••••••78. */
export function maskPhone(p: unknown): string {
  const s = String(p ?? '');
  return s.length >= 6 ? `${s.slice(0, 3)}${'•'.repeat(s.length - 5)}${s.slice(-2)}` : s;
}

export function maskEmail(e: unknown): string {
  const raw = String(e ?? '');
  const [user = '', domain] = raw.split('@');
  return domain ? `${user.slice(0, 2)}${'•'.repeat(Math.max(1, user.length - 2))}@${domain}` : raw;
}
