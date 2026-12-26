/**
 * An in-memory database that behaves like Firestore where it matters for orders: transactions are optimistic — if any document a
 * transaction READ was changed by someone else before it commits, the whole callback runs again against fresh data — and a transaction's
 * writes are applied all together or not at all. Used by the tests (including the concurrent-buyers ones); never imported by app code.
 */
import { convertSentinels, isIncrement, type WriteData, type WriteValue } from '../write-values';
import type { OrderStore, OrderTx } from '../place-order';

type Stored = { data: Record<string, unknown>; version: number };

/** Copies plain objects, arrays and dates; leaves anything else (functions, class instances such as a Firestore Timestamp) as it is. */
function cloneValue<T>(value: T): T {
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => cloneValue(v)) as T;
  if (typeof value === 'object' && value !== null) {
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null)
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cloneValue(v)])) as T;
  }
  return value;
}
type Staged = { kind: 'set' | 'merge' | 'update' | 'create'; path: string; data: WriteData };

export class MemoryOrderStore implements OrderStore {
  private readonly docs = new Map<string, Stored>();
  /** How many transactions committed. */
  commits = 0;
  /** How many times a transaction callback had to be re-run because of a conflicting write. */
  retries = 0;
  /** Test hook: runs after a transaction callback finished and before it commits — a place to simulate "someone else wrote now". */
  beforeCommit: ((attempt: number) => void) | null = null;

  constructor(private readonly clock: () => number = Date.now) {}

  seed(path: string, data: Record<string, unknown>): void {
    this.docs.set(path, {
      data: cloneValue(data),
      version: (this.docs.get(path)?.version ?? 0) + 1,
    });
  }

  peek(path: string): Record<string, unknown> | undefined {
    const d = this.docs.get(path);
    return d ? cloneValue(d.data) : undefined;
  }

  /** Every document path, sorted — handy to prove that a refused order wrote nothing. */
  snapshot(): string {
    return JSON.stringify(
      [...this.docs].sort(([a], [b]) => a.localeCompare(b)).map(([p, d]) => [p, d.version, d.data]),
    );
  }

  paths(prefix: string): string[] {
    return [...this.docs.keys()].filter((p) => p.startsWith(prefix)).sort();
  }

  getAll(paths: readonly string[]): Promise<(Record<string, unknown> | null)[]> {
    return Promise.resolve(paths.map((p) => this.peek(p) ?? null));
  }

  listZones(): Promise<{ id: string; data: Record<string, unknown> }[]> {
    return Promise.resolve(
      this.paths('shippingZones/').map((p) => ({
        id: p.slice('shippingZones/'.length),
        data: this.peek(p) ?? {},
      })),
    );
  }

  async runTransaction<T>(fn: (tx: OrderTx) => Promise<T>): Promise<T> {
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const reads = new Map<string, number>(); // path → version seen (0 = did not exist)
      const staged: Staged[] = [];
      const tx: OrderTx = {
        get: (path) => {
          const d = this.docs.get(path);
          reads.set(path, d?.version ?? 0);
          return Promise.resolve(d ? cloneValue(d.data) : null);
        },
        set: (path, data) => void staged.push({ kind: 'set', path, data }),
        merge: (path, data) => void staged.push({ kind: 'merge', path, data }),
        update: (path, data) => void staged.push({ kind: 'update', path, data }),
        create: (path, data) => void staged.push({ kind: 'create', path, data }),
      };
      const result = await fn(tx);
      this.beforeCommit?.(attempt);

      // ── commit: no awaits from here to the end, so it is atomic ──
      if ([...reads].some(([path, version]) => (this.docs.get(path)?.version ?? 0) !== version)) {
        this.retries += 1;
        continue; // someone changed a document we read → run the callback again on fresh data
      }
      const next = new Map<string, Stored>();
      const current = (path: string): Stored | undefined => next.get(path) ?? this.docs.get(path);
      for (const w of staged) {
        const before = current(w.path);
        if (w.kind === 'create' && before) throw new Error(`ALREADY_EXISTS: ${w.path}`);
        if (w.kind === 'update' && !before) throw new Error(`NOT_FOUND: ${w.path}`);
        const base = w.kind === 'set' || !before ? {} : before.data;
        next.set(w.path, {
          data: this.applyFields(base, w.data),
          version: (before?.version ?? 0) + 1,
        });
      }
      for (const [path, stored] of next) this.docs.set(path, stored);
      this.commits += 1;
      return result;
    }
    throw new Error('Transaction kept conflicting; gave up.');
  }

  private applyFields(base: Record<string, unknown>, data: WriteData): Record<string, unknown> {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(data) as [string, WriteValue][]) {
      out[key] = isIncrement(value)
        ? (typeof out[key] === 'number' ? out[key] : 0) + value.by
        : convertSentinels(value, {
            serverTime: () => new Date(this.clock()),
            increment: (by) => by,
          });
    }
    return out;
  }
}
