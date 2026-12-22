import { APP } from '@/constants/app';

/**
 * Anything that stands for a moment in time → epoch milliseconds, or `null` when it is none of them.
 * Accepts numbers, `Date`, ISO strings, Firestore `Timestamp` objects (`toMillis()`), `{ seconds, nanoseconds }` and `{ ms }`.
 */
export function toMillis(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  if (typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    const fn = rec['toMillis'];
    if (typeof fn === 'function') {
      const ms: unknown = fn.call(v);
      return typeof ms === 'number' ? ms : null;
    }
    const seconds = rec['seconds'];
    if (typeof seconds === 'number') {
      const nanos = rec['nanoseconds'];
      return seconds * 1000 + Math.floor((typeof nanos === 'number' ? nanos : 0) / 1e6);
    }
    const ms = rec['ms'];
    if (typeof ms === 'number') return ms;
  }
  return null;
}

const OFFSET_MS = APP.utcOffsetMinutes * 60_000;

/** 'YYYY-MM-DD' of the Dhaka calendar day containing `ms` (used to group reports). */
export function dhakaDayKey(ms: number): string {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
}

/** Epoch ms of 00:00 Dhaka time on the day containing `ms`. */
export function startOfDhakaDay(ms: number): number {
  const d = new Date(ms + OFFSET_MS);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() - OFFSET_MS;
}

/** Parses an `<input type="date">` value (YYYY-MM-DD) as Dhaka midnight, or the last millisecond of that day. */
export function parseDhakaDate(value: string | null | undefined, endOfDay = false): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return null;
  const [y, m, d] = (value as string).split('-').map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, d) - OFFSET_MS;
  return endOfDay ? ms + 86_400_000 - 1 : ms;
}

/** Epoch ms → value for `<input type="datetime-local">` in Dhaka time. */
export function toDhakaInput(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '';
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 16);
}

export function fromDhakaInput(value: string | null | undefined): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value ?? '')) return null;
  const [date, time] = (value as string).split('T') as [string, string];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  return Date.UTC(y, m - 1, d, hh, mm) - OFFSET_MS;
}
