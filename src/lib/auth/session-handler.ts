/**
 * The logic behind POST/DELETE /api/auth/session, written against injected dependencies so every branch is unit-tested without a
 * Firebase connection. The route file only wires real Firebase calls into `SessionDeps`.
 *
 * Creating a session: same-origin check → rate limit → body validation → verify the Firebase ID token (not revoked) →
 * require a RECENT sign-in → for the admin session, require an active `staff/{uid}` document → mint the cookie.
 */
import { z } from 'zod';
import { checkRateLimit, clientKey, type RateLimitStore } from '@/lib/security/rate-limit';
import { requestOrigins, verifySameOrigin } from '@/lib/security/origin';
import {
  sessionCookieName,
  sessionCookieOptions,
  type SessionCookieOptions,
  type SessionKind,
} from './cookies';
import { decideAdminAccess, isRecentSignIn } from './decide';

export interface SessionDeps {
  appUrl: string;
  isProd: boolean;
  nowMs: () => number;
  limiter: RateLimitStore;
  /** Whether the Firebase Admin SDK is configured; when it is not, the answer is 503 — never a misleading "invalid token". */
  isConfigured(): boolean;
  sessionSeconds: Record<SessionKind, number>;
  /** Throws when the token is invalid, expired or revoked. `authTime` is in seconds. */
  verifyIdToken(idToken: string): Promise<{ uid: string; authTime: number }>;
  readStaffDoc(uid: string): Promise<unknown>;
  createSessionCookie(idToken: string, expiresInMs: number): Promise<string>;
}

export interface SessionRequest {
  method: string;
  headers: Pick<Headers, 'get'>;
  json(): Promise<unknown>;
  /** Value of `?kind=` (DELETE only). */
  kindParam?: string | null;
}

export interface SessionResult {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  setCookie?: { name: string; value: string; options: SessionCookieOptions };
  clearCookie?: { name: string; options: SessionCookieOptions };
}

const bodySchema = z.object({
  idToken: z.string().min(20).max(4096),
  kind: z.enum(['store', 'admin']),
});

const fail = (status: number, error: string, headers?: Record<string, string>): SessionResult => ({
  status,
  body: { ok: false, error },
  ...(headers ? { headers } : {}),
});

export async function handleCreateSession(
  deps: SessionDeps,
  req: SessionRequest,
): Promise<SessionResult> {
  const origin = verifySameOrigin({
    method: req.method,
    headers: req.headers,
    allowedOrigins: requestOrigins(req.headers, deps.appUrl),
  });
  if (!origin.ok) return fail(403, 'forbidden_origin');

  const limit = checkRateLimit(
    deps.limiter,
    `session:${clientKey(req.headers)}`,
    { limit: 10, windowMs: 60_000 },
    deps.nowMs(),
  );
  if (!limit.allowed)
    return fail(429, 'rate_limited', { 'Retry-After': String(limit.retryAfterSeconds) });

  if (!deps.isConfigured()) return fail(503, 'not_configured');

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail(400, 'bad_request');
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return fail(400, 'bad_request');
  const { idToken, kind } = parsed.data;

  let verified: { uid: string; authTime: number };
  try {
    verified = await deps.verifyIdToken(idToken);
  } catch {
    return fail(401, 'invalid_token');
  }
  if (!isRecentSignIn(verified.authTime, deps.nowMs())) return fail(401, 'stale_sign_in');

  if (kind === 'admin') {
    const decision = decideAdminAccess({
      uid: verified.uid,
      staffDoc: await deps.readStaffDoc(verified.uid),
      requirement: null,
    });
    if (decision.kind !== 'ok') return fail(403, 'not_staff');
  }

  const maxAge = deps.sessionSeconds[kind];
  let value: string;
  try {
    value = await deps.createSessionCookie(idToken, maxAge * 1000);
  } catch {
    return fail(401, 'invalid_token');
  }
  return {
    status: 200,
    body: { ok: true },
    setCookie: {
      name: sessionCookieName(kind, deps.isProd),
      value,
      options: sessionCookieOptions(kind, { isProd: deps.isProd, maxAgeSeconds: maxAge }),
    },
  };
}

export function handleClearSession(
  deps: Pick<SessionDeps, 'appUrl' | 'isProd'>,
  req: SessionRequest,
): SessionResult {
  const origin = verifySameOrigin({
    method: req.method,
    headers: req.headers,
    allowedOrigins: requestOrigins(req.headers, deps.appUrl),
  });
  if (!origin.ok) return fail(403, 'forbidden_origin');
  if (req.kindParam !== 'store' && req.kindParam !== 'admin') return fail(400, 'bad_request');
  const kind: SessionKind = req.kindParam;
  return {
    status: 200,
    body: { ok: true },
    clearCookie: {
      name: sessionCookieName(kind, deps.isProd),
      options: sessionCookieOptions(kind, { isProd: deps.isProd, maxAgeSeconds: 0 }),
    },
  };
}
