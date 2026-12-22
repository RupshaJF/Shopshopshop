import { describe, expect, it, vi } from 'vitest';
import { MemoryRateLimitStore } from '@/lib/security/rate-limit';
import {
  handleClearSession,
  handleCreateSession,
  type SessionDeps,
  type SessionRequest,
} from './session-handler';
import { safeAdminNext, safeNextPath } from './redirect';
import { authErrorKey } from '@/features/authentication/firebase-errors';

const NOW = 1_800_000_000_000;
const TOKEN = 'x'.repeat(40);

function deps(over: Partial<SessionDeps> = {}): SessionDeps {
  return {
    appUrl: 'https://shop.example.com',
    isProd: true,
    nowMs: () => NOW,
    limiter: new MemoryRateLimitStore(),
    isConfigured: () => true,
    sessionSeconds: { store: 432_000, admin: 28_800 },
    verifyIdToken: vi.fn(async () => ({ uid: 'u1', authTime: NOW / 1000 - 30 })),
    readStaffDoc: vi.fn(async () => ({ role: 'store_admin', active: true })),
    createSessionCookie: vi.fn(async () => 'SESSION-COOKIE'),
    ...over,
  };
}

function request(
  body: unknown,
  headers: Record<string, string> = {
    origin: 'https://shop.example.com',
    'x-forwarded-for': '203.0.113.9',
  },
): SessionRequest {
  return {
    method: 'POST',
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    json: async () => body,
  };
}

describe('POST /api/auth/session', () => {
  it('a staff member with a fresh sign-in gets a short, strict, HttpOnly admin cookie', async () => {
    const d = deps();
    const r = await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }));
    expect(r.status).toBe(200);
    expect(r.setCookie).toEqual({
      name: '__Secure-sv_admin',
      value: 'SESSION-COOKIE',
      options: { httpOnly: true, secure: true, sameSite: 'strict', path: '/admin', maxAge: 28_800 },
    });
    expect(d.createSessionCookie).toHaveBeenCalledWith(TOKEN, 28_800_000);
    expect(JSON.stringify(r.body)).not.toContain('SESSION-COOKIE'); // the cookie value never appears in the response body
  });

  it('a customer gets the long store cookie and needs no staff document', async () => {
    const d = deps({ readStaffDoc: vi.fn(async () => undefined) });
    const r = await handleCreateSession(d, request({ idToken: TOKEN, kind: 'store' }));
    expect(r.status).toBe(200);
    expect(r.setCookie?.name).toBe('__Host-sv_session');
    expect(r.setCookie?.options).toMatchObject({ sameSite: 'lax', path: '/', maxAge: 432_000 });
    expect(d.readStaffDoc).not.toHaveBeenCalled();
  });

  it('a customer (no staff document) can NOT obtain an admin session — and nothing is minted', async () => {
    const d = deps({ readStaffDoc: vi.fn(async () => undefined) });
    const r = await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }));
    expect(r).toMatchObject({ status: 403, body: { ok: false, error: 'not_staff' } });
    expect(d.createSessionCookie).not.toHaveBeenCalled();
  });

  it('an inactive staff member is refused', async () => {
    const d = deps({ readStaffDoc: vi.fn(async () => ({ role: 'super_admin', active: false })) });
    expect((await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }))).status).toBe(
      403,
    );
  });

  it('a request from another website is refused before anything else happens', async () => {
    const d = deps();
    const r = await handleCreateSession(
      d,
      request({ idToken: TOKEN, kind: 'admin' }, { origin: 'https://evil.example.net' }),
    );
    expect(r).toMatchObject({ status: 403, body: { error: 'forbidden_origin' } });
    expect(d.verifyIdToken).not.toHaveBeenCalled();
  });

  it('a request with no Origin and no Fetch Metadata is refused', async () => {
    expect(
      (await handleCreateSession(deps(), request({ idToken: TOKEN, kind: 'admin' }, {}))).status,
    ).toBe(403);
  });

  it('a server without Firebase credentials answers 503 "not_configured" — never a misleading "invalid token"', async () => {
    const d = deps({ isConfigured: () => false });
    expect(await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }))).toMatchObject({
      status: 503,
      body: { ok: false, error: 'not_configured' },
    });
    expect(d.verifyIdToken).not.toHaveBeenCalled();
    expect(d.createSessionCookie).not.toHaveBeenCalled();
  });

  it('…but a stranger from another website still only learns "forbidden_origin" (the configuration state is not leaked)', async () => {
    const d = deps({ isConfigured: () => false });
    const r = await handleCreateSession(
      d,
      request({ idToken: TOKEN, kind: 'admin' }, { origin: 'https://evil.example.net' }),
    );
    expect(r).toMatchObject({ status: 403, body: { error: 'forbidden_origin' } });
  });

  it('malformed bodies are rejected without touching Firebase', async () => {
    const d = deps();
    for (const body of [
      null,
      {},
      { idToken: 'short', kind: 'admin' },
      { idToken: TOKEN, kind: 'root' },
      { idToken: 42, kind: 'store' },
      'text',
    ]) {
      expect((await handleCreateSession(d, request(body))).status, JSON.stringify(body)).toBe(400);
    }
    const broken: SessionRequest = {
      ...request({}),
      json: async () => {
        throw new Error('bad json');
      },
    };
    expect((await handleCreateSession(d, broken)).status).toBe(400);
    expect(d.verifyIdToken).not.toHaveBeenCalled();
  });

  it('an invalid / revoked token is 401', async () => {
    const d = deps({
      verifyIdToken: vi.fn(async () => {
        throw new Error('revoked');
      }),
    });
    expect(await handleCreateSession(d, request({ idToken: TOKEN, kind: 'store' }))).toMatchObject({
      status: 401,
      body: { error: 'invalid_token' },
    });
  });

  it('a token from an old sign-in (stolen or left open) cannot mint a session', async () => {
    const d = deps({
      verifyIdToken: vi.fn(async () => ({ uid: 'u1', authTime: NOW / 1000 - 3600 })),
    });
    expect(await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }))).toMatchObject({
      status: 401,
      body: { error: 'stale_sign_in' },
    });
    expect(d.createSessionCookie).not.toHaveBeenCalled();
  });

  it('brute-forcing is throttled per address (429 with Retry-After), other addresses are unaffected', async () => {
    const d = deps({
      verifyIdToken: vi.fn(async () => {
        throw new Error('bad');
      }),
    });
    let last = await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }));
    for (let i = 0; i < 10; i += 1)
      last = await handleCreateSession(d, request({ idToken: TOKEN, kind: 'admin' }));
    expect(last.status).toBe(429);
    expect(Number(last.headers?.['Retry-After'])).toBeGreaterThan(0);
    const other = await handleCreateSession(
      d,
      request(
        { idToken: TOKEN, kind: 'admin' },
        { origin: 'https://shop.example.com', 'x-forwarded-for': '198.51.100.4' },
      ),
    );
    expect(other.status).toBe(401);
  });

  it('cookie minting failure is reported as 401, not a crash', async () => {
    const d = deps({
      createSessionCookie: vi.fn(async () => {
        throw new Error('boom');
      }),
    });
    expect((await handleCreateSession(d, request({ idToken: TOKEN, kind: 'store' }))).status).toBe(
      401,
    );
  });
});

describe('DELETE /api/auth/session', () => {
  const del = (kindParam: string | null, origin = 'https://shop.example.com'): SessionRequest => ({
    method: 'DELETE',
    headers: { get: (n) => (n.toLowerCase() === 'origin' ? origin : null) },
    json: async () => ({}),
    kindParam,
  });

  it('clears exactly the requested cookie with the same scope it was set with', () => {
    expect(
      handleClearSession({ appUrl: 'https://shop.example.com', isProd: true }, del('admin')),
    ).toEqual({
      status: 200,
      body: { ok: true },
      clearCookie: {
        name: '__Secure-sv_admin',
        options: { httpOnly: true, secure: true, sameSite: 'strict', path: '/admin', maxAge: 0 },
      },
    });
    expect(
      handleClearSession({ appUrl: 'https://shop.example.com', isProd: true }, del('store'))
        .clearCookie?.name,
    ).toBe('__Host-sv_session');
  });

  it('refuses unknown kinds and cross-site requests', () => {
    expect(
      handleClearSession({ appUrl: 'https://shop.example.com', isProd: true }, del('both')).status,
    ).toBe(400);
    expect(
      handleClearSession({ appUrl: 'https://shop.example.com', isProd: true }, del(null)).status,
    ).toBe(400);
    expect(
      handleClearSession(
        { appUrl: 'https://shop.example.com', isProd: true },
        del('admin', 'https://evil.net'),
      ).status,
    ).toBe(403);
  });
});

describe('safe redirects (no open redirect)', () => {
  it('only paths inside /admin are accepted', () => {
    expect(safeAdminNext('/admin')).toBe('/admin');
    expect(safeAdminNext('/admin/orders?status=pending')).toBe('/admin/orders?status=pending');
    for (const bad of [
      '//evil.com',
      'https://evil.com',
      '/\\evil.com',
      '/administrator',
      'javascript:alert(1)',
      '/shop',
      '',
      undefined,
      null,
      5,
      '/admin\n/x',
      '/admin/../etc',
      '/admin/./x',
      '/admin/%2e%2e/etc',
      '/admin%2f..%2fetc',
    ]) {
      expect(safeAdminNext(bad), String(bad)).toBe('/admin');
    }
  });

  it('a custom prefix works the same way', () => {
    expect(safeNextPath('/account/orders', { prefix: '/account', fallback: '/' })).toBe(
      '/account/orders',
    );
    expect(safeNextPath('/accounting', { prefix: '/account', fallback: '/' })).toBe('/');
  });
});

describe('Firebase error codes → message keys', () => {
  it('never reveals whether an account exists', () => {
    for (const code of [
      'auth/invalid-credential',
      'auth/wrong-password',
      'auth/user-not-found',
      'auth/invalid-email',
    ]) {
      expect(authErrorKey({ code })).toBe('invalidCredentials');
    }
    expect(authErrorKey({ code: 'auth/too-many-requests' })).toBe('tooMany');
    expect(authErrorKey({ code: 'auth/user-disabled' })).toBe('disabled');
    expect(authErrorKey({ code: 'auth/network-request-failed' })).toBe('network');
    expect(authErrorKey({ code: 'auth/popup-closed-by-user' })).toBe('cancelled');
    expect(authErrorKey({ code: 'auth/popup-blocked' })).toBe('popupBlocked');
    expect(authErrorKey({ code: 'auth/operation-not-allowed' })).toBe('notConfigured');
    expect(authErrorKey(new Error('x'))).toBe('generic');
    expect(authErrorKey(null)).toBe('generic');
    expect(authErrorKey('auth/invalid-credential')).toBe('generic');
  });
});
