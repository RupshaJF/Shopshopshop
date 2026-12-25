/**
 * Values a write may contain, including two symbolic ones that only the database adapter can resolve: "the server's clock" and
 * "add n to the stored number". Keeping them symbolic lets the order logic stay pure and testable without any database.
 */
export const SERVER_TIME = Object.freeze({ $op: 'serverTime' as const });
export type ServerTime = typeof SERVER_TIME;

export interface Increment {
  readonly $op: 'increment';
  readonly by: number;
}
export const increment = (by: number): Increment => ({ $op: 'increment', by });

export type WriteValue =
  | string
  | number
  | boolean
  | null
  | Date
  | ServerTime
  | Increment
  | readonly WriteValue[]
  | { readonly [key: string]: WriteValue };
export type WriteData = { readonly [key: string]: WriteValue };

export const isServerTime = (v: unknown): v is ServerTime =>
  typeof v === 'object' && v !== null && (v as { $op?: unknown }).$op === 'serverTime';
export const isIncrement = (v: unknown): v is Increment =>
  typeof v === 'object' &&
  v !== null &&
  (v as { $op?: unknown }).$op === 'increment' &&
  typeof (v as { by?: unknown }).by === 'number';

/** Replaces the two symbolic values (at any depth) with whatever the target database uses for them. */
export function convertSentinels(
  value: WriteValue,
  make: { serverTime: () => unknown; increment: (by: number) => unknown },
): unknown {
  if (isServerTime(value)) return make.serverTime();
  if (isIncrement(value)) return make.increment(value.by);
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((v: WriteValue) => convertSentinels(v, make));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value as { readonly [key: string]: WriteValue }).map(([k, v]) => [
        k,
        convertSentinels(v, make),
      ]),
    );
  }
  return value;
}

export type WriteKind = 'set' | 'merge' | 'update' | 'create';
export interface WriteIntent {
  op: WriteKind;
  path: string;
  data: WriteData;
}
