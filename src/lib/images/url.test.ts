import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_URL_LENGTH, validateImageUrl } from './url';

describe('validateImageUrl — accepts public HTTPS image URLs', () => {
  it.each([
    'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
    'https://images.example.co.uk/a/b.webp?w=800&q=80',
    'https://cdn.example.com:443/x.png',
    '  https://example.com/pic.jpg  ',
    'https://münchen.example/bild.jpg',
  ])('%s', (url) => {
    const r = validateImageUrl(url);
    expect(r.ok).toBe(true);
  });

  it('returns the normalised URL and the host', () => {
    expect(validateImageUrl('  HTTPS://CDN.Example.COM/A/b.JPG  ')).toEqual({
      ok: true,
      url: 'https://cdn.example.com/A/b.JPG',
      host: 'cdn.example.com',
    });
  });
});

describe('validateImageUrl — rejects everything else, with one precise reason', () => {
  it.each<[unknown, string]>([
    ['', 'empty'],
    ['   ', 'empty'],
    [null, 'invalid'],
    [42, 'invalid'],
    ['not a url', 'invalid'],
    ['https://exa mple.com/a.jpg', 'invalid'],
    ['https://example.com/a\n.jpg', 'invalid'],
    ['http://example.com/a.jpg', 'not_https'],
    ['javascript:alert(1)', 'not_https'],
    ['data:image/png;base64,AAAA', 'not_https'],
    ['ftp://example.com/a.jpg', 'not_https'],
    ['//example.com/a.jpg', 'invalid'],
    ['https://user:pw@example.com/a.jpg', 'has_credentials'],
    ['https://user@example.com/a.jpg', 'has_credentials'],
    ['https://localhost/a.jpg', 'bad_host'],
    ['https://app.localhost/a.jpg', 'bad_host'],
    ['https://printer.local/a.jpg', 'bad_host'],
    ['https://db.internal/a.jpg', 'bad_host'],
    ['https://intranet/a.jpg', 'bad_host'],
    ['https://127.0.0.1/a.jpg', 'bad_host'],
    ['https://10.0.0.5/a.jpg', 'bad_host'],
    ['https://192.168.1.1/a.jpg', 'bad_host'],
    ['https://169.254.169.254/latest/meta-data', 'bad_host'],
    ['https://2130706433/a.jpg', 'bad_host'],
    ['https://0x7f.1/a.jpg', 'bad_host'],
    ['https://[::1]/a.jpg', 'bad_host'],
    ['https://[fd00::1]/a.jpg', 'bad_host'],
    ['https://example.com:8443/a.jpg', 'bad_port'],
    ['https://example.com:22/a.jpg', 'bad_port'],
  ])('%j → %s', (input, reason) => {
    expect(validateImageUrl(input)).toEqual({ ok: false, reason });
  });

  it('too long', () => {
    expect(validateImageUrl(`https://example.com/${'a'.repeat(MAX_IMAGE_URL_LENGTH)}`)).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });
});
