import { NextResponse } from 'next/server';
import { ConfigError, readAppUrl, readSessionConfig } from '@/config/env';
import {
  handleClearSession,
  handleCreateSession,
  type SessionDeps,
  type SessionResult,
} from '@/lib/auth/session-handler';
import { adminAuth, adminDb, isAdminSdkConfigured } from '@/lib/firebase/admin';
import { MemoryRateLimitStore } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// One store per server instance — see the limitation documented in src/lib/security/rate-limit.ts.
const limiter = new MemoryRateLimitStore();

function toResponse(result: SessionResult): NextResponse {
  const res = NextResponse.json(result.body, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store', ...result.headers },
  });
  if (result.setCookie)
    res.cookies.set(result.setCookie.name, result.setCookie.value, result.setCookie.options);
  if (result.clearCookie)
    res.cookies.set(result.clearCookie.name, '', { ...result.clearCookie.options, maxAge: 0 });
  return res;
}

function failure(error: unknown): NextResponse {
  if (error instanceof ConfigError)
    return toResponse({ status: 503, body: { ok: false, error: 'not_configured' } });
  console.error(
    'auth/session: unexpected failure',
    error instanceof Error ? error.name : 'unknown',
  ); // name only — never a message that could carry a token
  return toResponse({ status: 500, body: { ok: false, error: 'server_error' } });
}

function dependencies(): SessionDeps {
  const sessions = readSessionConfig(process.env);
  return {
    appUrl: readAppUrl(process.env),
    isProd: process.env.NODE_ENV === 'production',
    nowMs: Date.now,
    limiter,
    isConfigured: isAdminSdkConfigured,
    sessionSeconds: { store: sessions.storeSeconds, admin: sessions.adminSeconds },
    verifyIdToken: async (idToken) => {
      const decoded = await adminAuth().verifyIdToken(idToken, true); // true = reject revoked tokens
      return { uid: decoded.uid, authTime: decoded.auth_time };
    },
    readStaffDoc: async (uid) => (await adminDb().doc(`staff/${uid}`).get()).data(),
    createSessionCookie: (idToken, expiresInMs) =>
      adminAuth().createSessionCookie(idToken, { expiresIn: expiresInMs }),
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    return toResponse(
      await handleCreateSession(dependencies(), {
        method: 'POST',
        headers: request.headers,
        json: () => request.json(),
      }),
    );
  } catch (error) {
    return failure(error);
  }
}

export function DELETE(request: Request): NextResponse {
  try {
    const { appUrl, isProd } = dependencies();
    const kindParam = new URL(request.url).searchParams.get('kind');
    return toResponse(
      handleClearSession(
        { appUrl, isProd },
        { method: 'DELETE', headers: request.headers, json: () => Promise.resolve({}), kindParam },
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
