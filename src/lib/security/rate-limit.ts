/**
 * Sliding-window rate limiting behind a small store interface.
 *
 * LIMITATION: `MemoryRateLimitStore` lives in one server instance. On serverless hosting every instance has its own memory, so this
 * only slows a single-instance attacker; a production deployment must supply a shared store (Redis/Upstash, Firestore) that
 * implements `RateLimitStore`. The interface exists so that swap changes no call site.
 */
export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitHit {
  /** Attempts in the current window, including this one. */
  count: number;
  /** Timestamp of the oldest attempt still inside the window. */
  oldestMs: number;
}

export interface RateLimitStore {
  hit(key: string, windowMs: number, nowMs: number): RateLimitHit;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const MAX_TRACKED_PER_KEY = 1000;

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly hits = new Map<string, number[]>();

  hit(key: string, windowMs: number, nowMs: number): RateLimitHit {
    const recent = (this.hits.get(key) ?? []).filter((t) => nowMs - t < windowMs);
    recent.push(nowMs);
    if (recent.length > MAX_TRACKED_PER_KEY) recent.splice(0, recent.length - MAX_TRACKED_PER_KEY);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.sweep(windowMs, nowMs);
    return { count: recent.length, oldestMs: recent[0] ?? nowMs };
  }

  /** Drops keys with no attempt left inside the window (bounds memory under a flood of distinct keys). */
  private sweep(windowMs: number, nowMs: number): void {
    for (const [k, times] of this.hits) {
      if (times.every((t) => nowMs - t >= windowMs)) this.hits.delete(k);
    }
  }
}

export function checkRateLimit(
  store: RateLimitStore,
  key: string,
  rule: RateLimitRule,
  nowMs: number = Date.now(),
): RateLimitDecision {
  const { count, oldestMs } = store.hit(key, rule.windowMs, nowMs);
  if (count <= rule.limit)
    return { allowed: true, remaining: rule.limit - count, retryAfterSeconds: 0 };
  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((oldestMs + rule.windowMs - nowMs) / 1000)),
  };
}

/** The caller's address from the proxy-set `x-forwarded-for` (first hop), or "unknown". Only meaningful behind a trusted proxy. */
export function clientKey(headers: Pick<Headers, 'get'>): string {
  const first = headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  return /^[0-9a-fA-F:.]{3,45}$/.test(first) ? first : 'unknown';
}
