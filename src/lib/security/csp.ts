/**
 * Content-Security-Policy, in two tiers.
 *
 *  strict — pages that are rendered per request anyway (admin, account, checkout, login, tracking, auth API): scripts run only with a
 *           fresh per-request nonce (`'strict-dynamic'`), so injected markup cannot execute.
 *  public — the cacheable catalogue pages. A per-request nonce would force every page to be rendered on every request and lose static
 *           caching, so inline scripts (Next.js's own bootstrap) are allowed by `'unsafe-inline'`. This is a deliberate trade-off,
 *           mitigated by: no user-supplied HTML anywhere (CMS markdown is sanitised), `object-src 'none'`, `base-uri 'self'`,
 *           `form-action 'self'`, `frame-ancestors 'none'`, and by keeping everything that handles accounts or money in the strict tier.
 */
import { stripLocalePrefix } from '@/lib/i18n/config';

export type CspTier = 'strict' | 'public';

const STRICT_PREFIXES = [
  '/admin',
  '/account',
  '/checkout',
  '/login',
  '/track',
  '/order-success',
  '/api',
] as const;

const matchesSegment = (path: string, prefix: string): boolean =>
  path === prefix || path.startsWith(`${prefix}/`);

export function cspTierFor(pathname: string): CspTier {
  const { path } = stripLocalePrefix(pathname);
  return STRICT_PREFIXES.some((p) => matchesSegment(path, p)) ? 'strict' : 'public';
}

/** 128 random bits, base64 — unguessable per request. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export interface CspInput {
  tier: CspTier;
  /** Required for the strict tier. */
  nonce?: string;
  isDev?: boolean;
}

export function buildCsp({ tier, nonce, isDev = false }: CspInput): string {
  if (tier === 'strict' && !nonce) throw new Error('The strict CSP tier needs a nonce.');

  const script =
    tier === 'strict'
      ? ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]
      : [
          "'self'",
          "'unsafe-inline'",
          'https://apis.google.com',
          'https://www.google.com',
          'https://www.gstatic.com',
        ];
  if (isDev) script.push("'unsafe-eval'"); // React's dev tooling

  const connect = ["'self'", 'https://*.googleapis.com', 'https://api.cloudinary.com'];
  if (isDev)
    connect.push(
      'http://localhost:*',
      'http://127.0.0.1:*',
      'ws://localhost:*',
      'ws://127.0.0.1:*',
    );

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': script,
    'style-src':
      tier === 'strict' && !isDev ? ["'self'", `'nonce-${nonce}'`] : ["'self'", "'unsafe-inline'"],
    'style-src-attr': ["'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': connect,
    'frame-src': [
      'https://*.firebaseapp.com',
      'https://accounts.google.com',
      'https://www.google.com',
    ],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'manifest-src': ["'self'"],
    'worker-src': ["'self'", 'blob:'],
  };
  if (!isDev) directives['upgrade-insecure-requests'] = [];

  return Object.entries(directives)
    .map(([name, values]) => (values.length > 0 ? `${name} ${values.join(' ')}` : name))
    .join('; ');
}
