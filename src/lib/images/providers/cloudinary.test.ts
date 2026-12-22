import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '@/constants/app';
import {
  cloudinarySignature,
  cloudinaryThumbnailUrl,
  createUploadAuthorization,
  UploadRejectedError,
} from './cloudinary';

const CONFIG = {
  cloudName: 'demo-cloud',
  apiKey: 'API-KEY-1',
  apiSecret: 'S3cr3t-value',
  folder: 'shopverse',
};
const NOW = 1_700_000_000_000;

describe('cloudinarySignature', () => {
  it("matches the example in Cloudinary's documentation (known-answer test)", () => {
    const sig = cloudinarySignature(
      {
        eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
        public_id: 'sample_image',
        timestamp: 1315060510,
      },
      'abcd',
    );
    expect(sig).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('sorts parameters and ignores empty values', () => {
    expect(cloudinarySignature({ b: '2', a: '1', c: '' }, 'k')).toBe(
      createHash('sha1').update('a=1&b=2k').digest('hex'),
    );
  });
});

describe('createUploadAuthorization', () => {
  const req = { kind: 'products', mimeType: 'image/webp', size: 120_000 } as const;

  it('signs exactly the fields the browser will send, with a server-chosen random public id', () => {
    const a = createUploadAuthorization(CONFIG, req, { nowMs: NOW, uuid: () => 'uuid-1' });
    expect(a.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    expect(a.publicId).toBe('shopverse/products/uuid-1');
    expect(a.fields).toEqual({
      api_key: 'API-KEY-1',
      allowed_formats: 'jpg,png,webp',
      public_id: 'shopverse/products/uuid-1',
      timestamp: '1700000000',
      signature: createHash('sha1')
        .update(
          'allowed_formats=jpg,png,webp&public_id=shopverse/products/uuid-1&timestamp=1700000000S3cr3t-value',
        )
        .digest('hex'),
    });
    expect(a.expiresAt).toBe(NOW + 55 * 60_000);
    expect(a.maxBytes).toBe(LIMITS.MAX_IMAGE_BYTES);
  });

  it('never exposes the API secret', () => {
    const a = createUploadAuthorization(CONFIG, req, { nowMs: NOW });
    expect(JSON.stringify(a)).not.toContain('S3cr3t-value');
  });

  it('two authorisations get different public ids (a browser can never overwrite an existing asset)', () => {
    const a = createUploadAuthorization(CONFIG, req);
    const b = createUploadAuthorization(CONFIG, req);
    expect(a.publicId).not.toBe(b.publicId);
    expect(a.publicId.startsWith('shopverse/products/')).toBe(true);
  });

  it.each([
    [{ ...req, kind: 'secrets' }, 'bad_kind'],
    [{ ...req, kind: '../etc' }, 'bad_kind'],
    [{ ...req, mimeType: 'application/pdf' }, 'bad_mime'],
    [{ ...req, mimeType: 'image/svg+xml' }, 'bad_mime'],
    [{ ...req, mimeType: 'image/gif' }, 'bad_mime'],
    [{ ...req, size: 0 }, 'empty'],
    [{ ...req, size: Number.NaN }, 'empty'],
    [{ ...req, size: LIMITS.MAX_IMAGE_BYTES + 1 }, 'too_large'],
  ])('rejects %j → %s', (bad, reason) => {
    let error: unknown;
    try {
      createUploadAuthorization(CONFIG, bad as never);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(UploadRejectedError);
    expect((error as UploadRejectedError).reason).toBe(reason);
  });

  it('accepts a file of exactly the maximum size', () => {
    expect(() =>
      createUploadAuthorization(CONFIG, { ...req, size: LIMITS.MAX_IMAGE_BYTES }),
    ).not.toThrow();
  });
});

describe('cloudinaryThumbnailUrl', () => {
  it('inserts a resize into a Cloudinary delivery URL and leaves everything else alone', () => {
    expect(
      cloudinaryThumbnailUrl(
        'https://res.cloudinary.com/demo/image/upload/v12/shopverse/products/a.jpg',
        { width: 400 },
      ),
    ).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_fill,w_400,h_400,f_auto,q_auto/v12/shopverse/products/a.jpg',
    );
    expect(
      cloudinaryThumbnailUrl('https://res.cloudinary.com/demo/image/upload/a.jpg', {
        width: 200,
        height: 100,
      }),
    ).toContain('w_200,h_100');
  });

  it('returns undefined for other hosts, non-delivery paths and junk', () => {
    expect(
      cloudinaryThumbnailUrl('https://example.com/image/upload/a.jpg', { width: 400 }),
    ).toBeUndefined();
    expect(
      cloudinaryThumbnailUrl('https://res.cloudinary.com/demo/raw/a.pdf', { width: 400 }),
    ).toBeUndefined();
    expect(cloudinaryThumbnailUrl('nope', { width: 400 })).toBeUndefined();
  });

  it('clamps absurd sizes', () => {
    expect(
      cloudinaryThumbnailUrl('https://res.cloudinary.com/d/image/upload/a.jpg', { width: 999_999 }),
    ).toContain('w_4000,h_4000');
    expect(
      cloudinaryThumbnailUrl('https://res.cloudinary.com/d/image/upload/a.jpg', { width: 1 }),
    ).toContain('w_16,h_16');
  });
});
