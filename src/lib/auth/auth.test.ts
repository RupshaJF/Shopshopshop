import { describe, expect, it } from 'vitest';
import { sessionCookieName, sessionCookieOptions } from './cookies';
import { decideAdminAccess, isRecentSignIn } from './decide';

describe('session cookies', () => {
  it('production names carry the __Host- / __Secure- prefixes; development names do not (plain http on localhost)', () => {
    expect(sessionCookieName('store', true)).toBe('__Host-sv_session');
    expect(sessionCookieName('admin', true)).toBe('__Secure-sv_admin');
    expect(sessionCookieName('store', false)).toBe('sv_session');
    expect(sessionCookieName('admin', false)).toBe('sv_admin');
    expect(sessionCookieName('store', true)).not.toBe(sessionCookieName('admin', true));
  });

  it('both cookies are HttpOnly; the admin cookie is Strict and only sent under /admin', () => {
    const store = sessionCookieOptions('store', { isProd: true, maxAgeSeconds: 432_000 });
    const admin = sessionCookieOptions('admin', { isProd: true, maxAgeSeconds: 28_800 });
    expect(store).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 432_000,
    });
    expect(admin).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/admin',
      maxAge: 28_800,
    });
    expect(sessionCookieOptions('store', { isProd: false, maxAgeSeconds: 1 }).secure).toBe(false);
  });
});

describe('decideAdminAccess', () => {
  const active = (role: string) => ({ role, active: true, email: 'a@b.c', name: 'A' });

  it('no verified session → unauthenticated, whatever the document says', () => {
    expect(
      decideAdminAccess({ uid: null, staffDoc: active('super_admin'), requirement: null }),
    ).toEqual({ kind: 'unauthenticated' });
  });

  it('a signed-in customer (no staff document) or an inactive / malformed one → not_staff', () => {
    for (const doc of [
      undefined,
      null,
      { role: 'super_admin', active: false },
      { role: 'super_admin', active: 'true' },
      { role: 'root', active: true },
      'x',
    ]) {
      expect(
        decideAdminAccess({ uid: 'u1', staffDoc: doc, requirement: null }),
        JSON.stringify(doc),
      ).toEqual({ kind: 'not_staff' });
    }
  });

  it('staff without the permission → forbidden (with who they are); with it → ok', () => {
    const forbidden = decideAdminAccess({
      uid: 'u1',
      staffDoc: active('reporting'),
      requirement: 'orders.update',
    });
    expect(forbidden.kind).toBe('forbidden');
    const ok = decideAdminAccess({
      uid: 'u1',
      staffDoc: active('order_manager'),
      requirement: 'orders.update',
    });
    expect(ok.kind).toBe('ok');
    expect(ok.kind === 'ok' && ok.staff.uid).toBe('u1');
  });

  it('requirement null admits any active staff; an array admits any-of', () => {
    expect(
      decideAdminAccess({ uid: 'u1', staffDoc: active('reporting'), requirement: null }).kind,
    ).toBe('ok');
    expect(
      decideAdminAccess({
        uid: 'u1',
        staffDoc: active('reporting'),
        requirement: ['orders.update', 'reports.read'],
      }).kind,
    ).toBe('ok');
    expect(
      decideAdminAccess({
        uid: 'u1',
        staffDoc: active('reporting'),
        requirement: ['orders.update', 'products.write'],
      }).kind,
    ).toBe('forbidden');
  });

  it('only Super Admin passes staff.manage', () => {
    expect(
      decideAdminAccess({ uid: 'u', staffDoc: active('store_admin'), requirement: 'staff.manage' })
        .kind,
    ).toBe('forbidden');
    expect(
      decideAdminAccess({ uid: 'u', staffDoc: active('super_admin'), requirement: 'staff.manage' })
        .kind,
    ).toBe('ok');
  });
});

describe('isRecentSignIn', () => {
  const now = 1_800_000_000_000;
  it('accepts a sign-in from the last five minutes and nothing older, nothing from the far future', () => {
    expect(isRecentSignIn(now / 1000 - 60, now)).toBe(true);
    expect(isRecentSignIn(now / 1000 - 300, now)).toBe(true);
    expect(isRecentSignIn(now / 1000 - 301, now)).toBe(false);
    expect(isRecentSignIn(now / 1000 + 3600, now)).toBe(false);
    expect(isRecentSignIn(Number.NaN, now)).toBe(false);
  });
});
