/**
 * CSRF defence for state-changing requests that are not Next.js Server Actions (those carry their own Origin check):
 * a browser always labels a cross-site POST with its true `Origin` (and `Sec-Fetch-Site`), which a malicious page cannot forge.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export type OriginVerdict =
  { ok: true } | { ok: false; reason: 'missing' | 'mismatch' | 'cross_site' };

const normalise = (origin: string): string => origin.trim().replace(/\/+$/, '').toLowerCase();

export function verifySameOrigin(input: {
  method: string;
  headers: Pick<Headers, 'get'>;
  allowedOrigins: readonly string[];
}): OriginVerdict {
  if (SAFE_METHODS.has(input.method.toUpperCase())) return { ok: true };
  const allowed = input.allowedOrigins.map(normalise);

  const origin = input.headers.get('origin');
  if (origin !== null && origin !== '') {
    return allowed.includes(normalise(origin)) ? { ok: true } : { ok: false, reason: 'mismatch' };
  }
  // No Origin header (some same-origin navigations): fall back to Fetch Metadata.
  const site = input.headers.get('sec-fetch-site');
  if (site === 'same-origin') return { ok: true };
  if (site === 'cross-site' || site === 'same-site') return { ok: false, reason: 'cross_site' };
  return { ok: false, reason: 'missing' };
}

/**
 * The origins this deployment answers on: the configured site URL plus the host the request actually arrived on
 * (preview deployments have their own host). `x-forwarded-*` are only trustworthy behind a proxy that overwrites them, as Vercel does.
 */
export function requestOrigins(headers: Pick<Headers, 'get'>, appUrl: string): string[] {
  const origins = new Set<string>([normalise(appUrl)]);
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  if (host) {
    const proto =
      headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    origins.add(normalise(`${proto}://${host}`));
  }
  return [...origins];
}
