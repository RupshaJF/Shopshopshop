import { describe, expect, it } from 'vitest';
import { buildCsp, cspTierFor, generateNonce } from './csp';
import { requestOrigins, verifySameOrigin } from './origin';
import { checkRateLimit, clientKey, MemoryRateLimitStore } from './rate-limit';

const headers = (h: Record<string, string>): Pick<Headers, 'get'> => ({
  get: (name: string) => h[name.toLowerCase()] ?? null,
});

describe('CSP', () => {
  const directive = (csp: string, name: string): string[] =>
    (csp.split('; ').find((d) => d.startsWith(`${name} `) || d === name) ?? '').split(' ').slice(1);

  it('strict tier: scripts need the per-request nonce; nothing inline runs', () => {
    const csp = buildCsp({ tier: 'strict', nonce: 'abc123' });
    const script = directive(csp, 'script-src');
    expect(script).toContain("'nonce-abc123'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(directive(csp, 'style-src')).toEqual(["'self'", "'nonce-abc123'"]);
  });

  it('the strict tier refuses to build without a nonce', () => {
    expect(() => buildCsp({ tier: 'strict' })).toThrow(/nonce/);
  });

  it('every tier forbids plugins, framing, base-tag and cross-origin form posts', () => {
    for (const csp of [buildCsp({ tier: 'strict', nonce: 'n' }), buildCsp({ tier: 'public' })]) {
      expect(directive(csp, 'object-src')).toEqual(["'none'"]);
      expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
      expect(directive(csp, 'base-uri')).toEqual(["'self'"]);
      expect(directive(csp, 'form-action')).toEqual(["'self'"]);
      expect(directive(csp, 'default-src')).toEqual(["'self'"]);
      expect(directive(csp, 'script-src')).not.toContain('*');
      expect(directive(csp, 'script-src')).not.toContain('https:');
    }
  });

  it('public tier allows inline bootstrap scripts (documented trade-off) but only for the listed Google hosts', () => {
    const script = directive(buildCsp({ tier: 'public' }), 'script-src');
    expect(script).toContain("'unsafe-inline'");
    expect(script).toContain('https://apis.google.com');
  });

  it('production upgrades insecure requests; development allows eval and the local emulators', () => {
    expect(buildCsp({ tier: 'public' })).toContain('upgrade-insecure-requests');
    const dev = buildCsp({ tier: 'strict', nonce: 'n', isDev: true });
    expect(dev).not.toContain('upgrade-insecure-requests');
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toContain('http://127.0.0.1:*');
    expect(directive(buildCsp({ tier: 'strict', nonce: 'n' }), 'connect-src')).not.toContain(
      'http://127.0.0.1:*',
    );
  });

  it('nonces are unguessable and unique', () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(22);
    expect(a).toMatch(/^[A-Za-z0-9+/=]+$/);
  });

  it('pages that handle accounts or money are strict; catalogue pages are public (with or without a language prefix)', () => {
    for (const p of [
      '/admin',
      '/admin/login',
      '/account',
      '/account/orders',
      '/en/account/orders',
      '/checkout',
      '/en/checkout',
      '/login',
      '/track/SV-260101-ABC123',
      '/order-success/x',
      '/api/auth/session',
    ]) {
      expect(cspTierFor(p), p).toBe('strict');
    }
    for (const p of [
      '/',
      '/en',
      '/shop',
      '/en/shop',
      '/product/mug',
      '/en/product/mug',
      '/category/a/b',
      '/page/about',
      '/administration-guide',
      '/accounting',
      '/en/login-help',
    ]) {
      expect(cspTierFor(p), p).toBe('public');
    }
  });
});

describe('CSRF origin check', () => {
  const allowed = ['https://shop.example.com'];

  it('safe methods are never blocked', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get'])
      expect(verifySameOrigin({ method, headers: headers({}), allowedOrigins: allowed })).toEqual({
        ok: true,
      });
  });

  it('a same-origin POST passes; a cross-origin POST, "null" origin and look-alike hosts fail', () => {
    const check = (origin: string) =>
      verifySameOrigin({ method: 'POST', headers: headers({ origin }), allowedOrigins: allowed });
    expect(check('https://shop.example.com')).toEqual({ ok: true });
    expect(check('https://SHOP.example.com/')).toEqual({ ok: true });
    expect(check('https://evil.example.net')).toEqual({ ok: false, reason: 'mismatch' });
    expect(check('https://shop.example.com.evil.net')).toEqual({ ok: false, reason: 'mismatch' });
    expect(check('http://shop.example.com')).toEqual({ ok: false, reason: 'mismatch' });
    expect(check('null')).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('without an Origin header it falls back to Fetch Metadata, and otherwise refuses', () => {
    const run = (h: Record<string, string>) =>
      verifySameOrigin({ method: 'DELETE', headers: headers(h), allowedOrigins: allowed });
    expect(run({ 'sec-fetch-site': 'same-origin' })).toEqual({ ok: true });
    expect(run({ 'sec-fetch-site': 'cross-site' })).toEqual({ ok: false, reason: 'cross_site' });
    expect(run({ 'sec-fetch-site': 'same-site' })).toEqual({ ok: false, reason: 'cross_site' });
    expect(run({})).toEqual({ ok: false, reason: 'missing' });
  });

  it('requestOrigins: the configured site plus the host the request arrived on', () => {
    expect(
      requestOrigins(
        headers({ host: 'preview-123.vercel.app', 'x-forwarded-proto': 'https' }),
        'https://shop.example.com/',
      ),
    ).toEqual(['https://shop.example.com', 'https://preview-123.vercel.app']);
    expect(requestOrigins(headers({ host: 'localhost:3000' }), 'http://localhost:3000')).toEqual([
      'http://localhost:3000',
    ]);
    expect(
      requestOrigins(
        headers({
          'x-forwarded-host': 'a.example.com',
          host: 'internal:3000',
          'x-forwarded-proto': 'https, http',
        }),
        'https://b.example.com',
      ),
    ).toEqual(['https://b.example.com', 'https://a.example.com']);
  });
});

describe('rate limiting', () => {
  const rule = { limit: 3, windowMs: 10_000 };

  it('allows up to the limit, then blocks with an accurate Retry-After', () => {
    const store = new MemoryRateLimitStore();
    const t0 = 1_000_000;
    expect(checkRateLimit(store, 'ip', rule, t0)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit(store, 'ip', rule, t0 + 1000).remaining).toBe(1);
    expect(checkRateLimit(store, 'ip', rule, t0 + 2000).remaining).toBe(0);
    const blocked = checkRateLimit(store, 'ip', rule, t0 + 3000);
    expect(blocked).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 7 });
  });

  it('the window slides: old attempts stop counting', () => {
    const store = new MemoryRateLimitStore();
    for (let i = 0; i < 3; i += 1) checkRateLimit(store, 'ip', rule, 1_000_000 + i);
    expect(checkRateLimit(store, 'ip', rule, 1_000_000 + 11_000).allowed).toBe(true);
  });

  it('keys are independent', () => {
    const store = new MemoryRateLimitStore();
    for (let i = 0; i < 5; i += 1) checkRateLimit(store, 'a', rule, 5000);
    expect(checkRateLimit(store, 'a', rule, 5000).allowed).toBe(false);
    expect(checkRateLimit(store, 'b', rule, 5000).allowed).toBe(true);
  });

  it('clientKey takes the first forwarded address and ignores junk', () => {
    expect(clientKey(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientKey(headers({ 'x-forwarded-for': '2001:db8::1' }))).toBe('2001:db8::1');
    expect(clientKey(headers({ 'x-forwarded-for': '<script>alert(1)</script>' }))).toBe('unknown');
    expect(clientKey(headers({}))).toBe('unknown');
  });
});
