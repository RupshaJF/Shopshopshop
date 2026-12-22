/**
 * Open-redirect protection: a `next` parameter may only point back into the area the user came from, never to another site
 * (`//evil.com`, `https://evil.com`, `/\evil.com`, `javascript:` …).
 */
export function safeNextPath(
  raw: unknown,
  { prefix, fallback }: { prefix: string; fallback: string },
): string {
  if (typeof raw !== 'string') return fallback;
  const value = raw.trim();
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return fallback;
  const path = value.split(/[?#]/)[0] ?? '';
  if (/(^|\/)\.\.?(\/|$)/.test(path) || /%2e|%2f|%5c/i.test(value)) return fallback; // dot-segments and encoded separators
  if (path !== prefix && !path.startsWith(`${prefix}/`)) return fallback;
  return value;
}

export const safeAdminNext = (raw: unknown): string =>
  safeNextPath(raw, { prefix: '/admin', fallback: '/admin' });
