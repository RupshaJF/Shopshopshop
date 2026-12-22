/**
 * Validation of an image URL pasted by an administrator ("Image URL" option). HTTPS only, public hostnames only:
 * no credentials, no IP literals, no localhost/intranet names, no odd ports. The same rules protect any server-side
 * code that might one day fetch the URL (preview probe, provider import) from being aimed at an internal address.
 */
export type ImageUrlProblem =
  'empty' | 'too_long' | 'invalid' | 'not_https' | 'has_credentials' | 'bad_host' | 'bad_port';
export type ImageUrlResult =
  { ok: true; url: string; host: string } | { ok: false; reason: ImageUrlProblem };

export const MAX_IMAGE_URL_LENGTH = 2000;

const BLOCKED_SUFFIXES = [
  '.local',
  '.localhost',
  '.internal',
  '.lan',
  '.intranet',
  '.home',
  '.corp',
  '.localdomain',
  '.home.arpa',
] as const;

function isPublicHostname(host: string): boolean {
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return false; // IP literals (v6 are bracketed; v4 are canonicalised by URL)
  if (host === 'localhost' || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false; // single-label names are intranet names
  if (!labels.every((l) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l))) return false;
  const tld = labels[labels.length - 1] ?? '';
  return /^[a-z]{2,}$/.test(tld) || /^xn--[a-z0-9-]+$/.test(tld);
}

export function validateImageUrl(input: unknown): ImageUrlResult {
  if (typeof input !== 'string') return { ok: false, reason: 'invalid' };
  const raw = input.trim();
  if (raw === '') return { ok: false, reason: 'empty' };
  if (raw.length > MAX_IMAGE_URL_LENGTH) return { ok: false, reason: 'too_long' };
  if (/[\u0000-\u0020\u007f]/.test(raw)) return { ok: false, reason: 'invalid' }; // whitespace/control characters inside

  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (u.protocol !== 'https:') return { ok: false, reason: 'not_https' };
  if (u.username !== '' || u.password !== '') return { ok: false, reason: 'has_credentials' };
  const host = u.hostname.toLowerCase();
  if (!isPublicHostname(host)) return { ok: false, reason: 'bad_host' };
  if (u.port !== '' && u.port !== '443') return { ok: false, reason: 'bad_port' };
  return { ok: true, url: u.href, host };
}
