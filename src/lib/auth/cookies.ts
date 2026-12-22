/**
 * Session-cookie naming and attributes. Two independent cookies: the customer session (long) and the staff session (short, strict,
 * scoped to /admin so it is never sent with storefront requests). Both are HttpOnly + Secure in production.
 *
 * `__Host-` (Secure, Path=/, no Domain) protects the store cookie from being set by a sibling subdomain; the admin cookie
 * uses `__Secure-` because `__Host-` forbids a path scope.
 */
export type SessionKind = 'store' | 'admin';

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax' | 'strict';
  path: string;
  maxAge: number;
}

export function sessionCookieName(kind: SessionKind, isProd: boolean): string {
  if (kind === 'store') return isProd ? '__Host-sv_session' : 'sv_session';
  return isProd ? '__Secure-sv_admin' : 'sv_admin';
}

export function sessionCookieOptions(
  kind: SessionKind,
  { isProd, maxAgeSeconds }: { isProd: boolean; maxAgeSeconds: number },
): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: kind === 'admin' ? 'strict' : 'lax',
    path: kind === 'admin' ? '/admin' : '/',
    maxAge: maxAgeSeconds,
  };
}
