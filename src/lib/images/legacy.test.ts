import { describe, expect, it } from 'vitest';
import { LIMITS } from '@/constants/app';
import {
  isLegacyStorageImage,
  legacyImageUrl,
  normalizeStoredImages,
  singleImage,
  toProductImage,
} from './legacy';
import { imageInputSchema, imageListSchema } from './types';

describe('legacyImageUrl (legacy cleanImage)', () => {
  it('keeps root-relative and http(s) URLs, turns bare gallery paths into root-relative ones, drops the rest', () => {
    expect(legacyImageUrl('https://x.com/a.jpg')).toBe('https://x.com/a.jpg');
    expect(legacyImageUrl('/gallery/a.webp')).toBe('/gallery/a.webp');
    expect(legacyImageUrl('gallery/a.webp')).toBe('/gallery/a.webp');
    expect(legacyImageUrl('  gallery/B.JPG ')).toBe('/gallery/B.JPG');
    for (const bad of [
      '//evil.com/a.jpg',
      '/\\evil.com',
      'javascript:alert(1)',
      'data:image/png;base64,AA',
      'a b.jpg',
      '',
      null,
      7,
      'readme.txt',
    ]) {
      expect(legacyImageUrl(bad), String(bad)).toBe('');
    }
  });
});

describe('legacy product image shape → ProductImage', () => {
  const legacy = {
    id: 'i1',
    url: 'https://firebasestorage.googleapis.com/v0/b/x/o/products%2Fp1%2Fa-large.webp?alt=media',
    thumb: 'https://firebasestorage.googleapis.com/v0/b/x/o/products%2Fp1%2Fa-thumb.webp?alt=media',
    alt: 'Red mug',
    w: 800,
    h: 600,
    path: 'products/p1/a-large.webp',
    thumbPath: 'products/p1/a-thumb.webp',
  };

  it('maps thumb/w/h/path, and flags images that still live in Firebase Storage', () => {
    const img = toProductImage(legacy, 0);
    expect(img).toMatchObject({
      id: 'i1',
      url: legacy.url,
      thumbnailUrl: legacy.thumb,
      alt: 'Red mug',
      width: 800,
      height: 600,
      provider: 'firebase-storage',
      providerAssetId: 'products/p1/a-large.webp',
      createdAt: 0,
    });
    expect(img && isLegacyStorageImage(img)).toBe(true);
  });

  it('the new shape passes through unchanged and is never flagged as legacy', () => {
    const next = {
      id: 'n1',
      url: 'https://res.cloudinary.com/d/image/upload/a.jpg',
      thumbnailUrl: 'https://res.cloudinary.com/d/image/upload/t.jpg',
      alt: 'x',
      width: 10,
      height: 20,
      size: 999,
      mimeType: 'image/webp',
      provider: 'cloudinary',
      providerAssetId: 'shopverse/products/abc',
      createdAt: { toMillis: () => 5 },
    };
    const img = toProductImage(next, 3);
    expect(img).toEqual({ ...next, createdAt: 5 });
    expect(img && isLegacyStorageImage(img)).toBe(false);
  });

  it('entries without a usable URL are dropped; missing ids and alts get defaults', () => {
    expect(toProductImage({ url: 'javascript:alert(1)' }, 0)).toBeNull();
    expect(toProductImage(null, 0)).toBeNull();
    expect(toProductImage('str', 0)).toBeNull();
    expect(toProductImage({ url: 'https://x.com/a.jpg' }, 2, 'Fallback')).toMatchObject({
      id: 'img-2',
      alt: 'Fallback',
    });
  });
});

describe('normalizeStoredImages (a whole product document)', () => {
  it('keeps the order (index 0 = primary) and caps the list', () => {
    const images = Array.from({ length: 20 }, (_, i) => ({
      id: `i${i}`,
      url: `https://x.com/${i}.jpg`,
    }));
    const out = normalizeStoredImages({ name: 'Mug', images });
    expect(out).toHaveLength(LIMITS.MAX_IMAGES);
    expect(out[0]?.id).toBe('i0');
    expect(out[0]?.alt).toBe('Mug');
  });

  it('falls back to the pre-upgrade single imageUrl / image (relative gallery paths included)', () => {
    expect(normalizeStoredImages({ name: 'Old', imageUrl: 'gallery/old.webp' })).toEqual([
      {
        id: 'legacy-0',
        url: '/gallery/old.webp',
        alt: 'Old',
        createdAt: 0,
        provider: 'legacy-static',
      },
    ]);
    expect(normalizeStoredImages({ image: 'https://x.com/o.jpg' })[0]?.url).toBe(
      'https://x.com/o.jpg',
    );
    expect(normalizeStoredImages({})).toEqual([]);
    expect(normalizeStoredImages({ images: 'oops', name: 'x' })).toEqual([]);
  });

  it('single-image fields (category image, brand logo, store logo)', () => {
    expect(singleImage('https://x.com/l.png', 'brands/b1/l.webp', 'Logo')).toMatchObject({
      url: 'https://x.com/l.png',
      provider: 'firebase-storage',
    });
    expect(singleImage('', undefined)).toBeNull();
  });
});

describe('image input schema (what an admin form may submit)', () => {
  const ok = { id: 'abc_1', url: 'https://cdn.example.com/a.jpg', alt: ' A mug ' };

  it('accepts and normalises a valid image', () => {
    expect(imageInputSchema.parse(ok)).toEqual({
      id: 'abc_1',
      url: 'https://cdn.example.com/a.jpg',
      alt: 'A mug',
    });
  });

  it('a bad URL surfaces the precise reason as the issue message', () => {
    const r = imageInputSchema.safeParse({ ...ok, url: 'http://cdn.example.com/a.jpg' });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]?.message).toBe('not_https');
    expect(
      imageInputSchema.safeParse({ ...ok, thumbnailUrl: 'https://localhost/t.jpg' }).success,
    ).toBe(false);
  });

  it('rejects bad ids, oversize alt text, impossible sizes and unknown mime types', () => {
    expect(imageInputSchema.safeParse({ ...ok, id: 'has space' }).success).toBe(false);
    expect(imageInputSchema.safeParse({ ...ok, alt: 'x'.repeat(201) }).success).toBe(false);
    expect(imageInputSchema.safeParse({ ...ok, width: 0 }).success).toBe(false);
    expect(imageInputSchema.safeParse({ ...ok, width: 1.5 }).success).toBe(false);
    expect(imageInputSchema.safeParse({ ...ok, mimeType: 'application/pdf' }).success).toBe(false);
  });

  it('a list holds at most 12 images with unique ids', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...ok, id: `i${i}` }));
    expect(imageListSchema.safeParse(many).success).toBe(false);
    expect(imageListSchema.safeParse(many.slice(0, 12)).success).toBe(true);
    expect(imageListSchema.safeParse([ok, ok]).success).toBe(false);
  });
});
