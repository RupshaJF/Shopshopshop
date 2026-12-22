/**
 * Reads image references the way the legacy v2.0.1 app stored them and returns the new ProductImage model, WITHOUT touching
 * the database. Legacy fields: products.images[{id,url,thumb,alt,w,h,path,thumbPath}], products.imageUrl|image (often a relative
 * "gallery/x.webp"), categories.image/imagePath, brands.logo/logoPath, settings.logoUrl.
 * Images that came from Firebase Storage keep rendering from their stored https URL (no Storage SDK is needed to display them) and are
 * flagged `provider: "firebase-storage"` so the migration report can list what still has to move.
 */
import { LIMITS } from '@/constants/app';
import { toMillis } from '@/lib/utilities/time';
import type { ProductImage } from './types';

export const LEGACY_STORAGE_PROVIDER = 'firebase-storage';
export const LEGACY_STATIC_PROVIDER = 'legacy-static';

/** Legacy `cleanImage`: root-relative paths and http(s) URLs pass; a bare "gallery/a.webp" becomes "/gallery/a.webp". Anything else is dropped. */
export function legacyImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const s = value.trim().slice(0, 600);
  if (/^\/(?![/\\])/.test(s) || /^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9][a-z0-9._~\-/]*\.(png|jpe?g|webp|gif|avif)$/i.test(s)) return `/${s}`;
  return '';
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const positiveInt = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined;

function providerFor(
  url: string,
  explicit: unknown,
  path: unknown,
): Pick<ProductImage, 'provider' | 'providerAssetId'> {
  if (typeof explicit === 'string' && explicit) return { provider: explicit.slice(0, 40) };
  if (typeof path === 'string' && path)
    return { provider: LEGACY_STORAGE_PROVIDER, providerAssetId: path.slice(0, 300) };
  if (url.startsWith('/')) return { provider: LEGACY_STATIC_PROVIDER };
  return {};
}

/** A single stored image object (new or legacy shape) → ProductImage, or `null` when it has no usable URL. */
export function toProductImage(raw: unknown, index: number, fallbackAlt = ''): ProductImage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const url = legacyImageUrl(r['url']);
  if (!url) return null;
  const thumb = legacyImageUrl(r['thumbnailUrl'] ?? r['thumb']);
  const base: ProductImage = {
    id: text(r['id'], 80) || `img-${index}`,
    url,
    alt: text(r['alt'], 200) || fallbackAlt.slice(0, 200),
    createdAt: toMillis(r['createdAt']) ?? 0,
  };
  const width = positiveInt(r['width'] ?? r['w']);
  const height = positiveInt(r['height'] ?? r['h']);
  const size = positiveInt(r['size']);
  const mimeType = text(r['mimeType'], 40);
  const assetId =
    typeof r['providerAssetId'] === 'string' && r['providerAssetId']
      ? { providerAssetId: r['providerAssetId'].slice(0, 300) }
      : {};
  return {
    ...base,
    ...(thumb ? { thumbnailUrl: thumb } : {}),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(size ? { size } : {}),
    ...(mimeType ? { mimeType } : {}),
    ...providerFor(url, r['provider'], r['path']),
    ...assetId,
  };
}

/** The ordered image list of a product document (index 0 is the primary image). Falls back to the pre-upgrade single `imageUrl` / `image`. */
export function normalizeStoredImages(
  doc: Record<string, unknown>,
  fallbackAlt = '',
): ProductImage[] {
  const alt = fallbackAlt || text(doc['name'], 200);
  const list = Array.isArray(doc['images']) ? (doc['images'] as unknown[]) : [];
  const images = list
    .map((r, i) => toProductImage(r, i, alt))
    .filter((i): i is ProductImage => i !== null)
    .slice(0, LIMITS.MAX_IMAGES);
  if (images.length > 0) return images;
  const single = toProductImage(
    { id: 'legacy-0', url: doc['imageUrl'] ?? doc['image'], alt },
    0,
    alt,
  );
  return single ? [single] : [];
}

/** A one-image field (category image, brand logo, store logo) plus its legacy Storage path, as a ProductImage — or `null` when empty. */
export function singleImage(url: unknown, path?: unknown, alt = ''): ProductImage | null {
  return toProductImage({ id: 'single', url, path, alt }, 0, alt);
}

export const isLegacyStorageImage = (img: Pick<ProductImage, 'provider'>): boolean =>
  img.provider === LEGACY_STORAGE_PROVIDER;
