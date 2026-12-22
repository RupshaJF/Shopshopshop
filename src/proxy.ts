import { NextResponse, type NextRequest } from 'next/server';
import { sessionCookieName } from '@/lib/auth/cookies';
import { DEFAULT_LOCALE, stripLocalePrefix } from '@/lib/i18n/config';
import { buildCsp, cspTierFor, generateNonce } from '@/lib/security/csp';

/**
 * Runs before every page request (static files and /api are excluded by the matcher):
 *  1. attaches the Content-Security-Policy (nonce-based for the strict tier — see src/lib/security/csp.ts);
 *  2. a COARSE admin gate: no admin cookie → sign-in page. Only the cookie's presence is checked here; the real verification
 *     (signature, revocation, staff document, permission) happens in server code on every page and action;
 *  3. language routing: Bengali lives at unprefixed URLs (rewritten to /bn/…), English at /en/…; /bn/… redirects to its canonical URL.
 */
const ADMIN_PUBLIC_PATHS = new Set(['/admin/login', '/admin/forbidden']);
const isAdminPath = (p: string): boolean => p === '/admin' || p.startsWith('/admin/');

function withSecurityHeaders(request: NextRequest, rewriteTo?: string): NextResponse {
  const tier = cspTierFor(request.nextUrl.pathname);
  const nonce = tier === 'strict' ? generateNonce() : undefined;
  const csp = buildCsp({
    tier,
    ...(nonce ? { nonce } : {}),
    isDev: process.env.NODE_ENV !== 'production',
  });

  // Next.js reads the nonce from the request's CSP header and applies it to its own scripts.
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', csp);
  if (nonce) headers.set('x-nonce', nonce);

  let response: NextResponse;
  if (rewriteTo) {
    const url = request.nextUrl.clone();
    url.pathname = rewriteTo;
    response = NextResponse.rewrite(url, { request: { headers } });
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  response.headers.set('content-security-policy', csp);
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;

  if (isAdminPath(pathname)) {
    const hasCookie = request.cookies.has(
      sessionCookieName('admin', process.env.NODE_ENV === 'production'),
    );
    if (!ADMIN_PUBLIC_PATHS.has(pathname) && !hasCookie) {
      const url = request.nextUrl.clone();
      url.pathname = '/admin/login';
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return withSecurityHeaders(request);
  }

  // The default language must not have a second URL: /bn/shop → /shop (permanent).
  if (pathname === `/${DEFAULT_LOCALE}` || pathname.startsWith(`/${DEFAULT_LOCALE}/`)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(DEFAULT_LOCALE.length + 1) || '/';
    return NextResponse.redirect(url, 308);
  }

  if (stripLocalePrefix(pathname).locale === DEFAULT_LOCALE) {
    return withSecurityHeaders(request, `/${DEFAULT_LOCALE}${pathname === '/' ? '' : pathname}`);
  }
  return withSecurityHeaders(request);
}

export const config = {
  // Skip /api, Next.js internals and anything with a file extension (images, robots.txt, sitemap.xml, …).
  matcher: ['/((?!api(?:/|$)|_next/static|_next/image|.*\\..*).*)'],
};
