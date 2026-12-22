import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { LIMITS } from '@/constants/app';
import type { CloudinaryConfig } from '@/config/env';

/** Where an uploaded image belongs; becomes part of the provider-side public id (never chosen by the browser beyond this list). */
export const UPLOAD_KINDS = ['products', 'categories', 'brands', 'banners', 'site', 'cms'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export interface UploadRequest {
  kind: UploadKind;
  mimeType: string;
  /** Size in bytes of the (already compressed) file the browser is about to send. */
  size: number;
}

export interface SignedUpload {
  provider: 'cloudinary';
  uploadUrl: string;
  /** Form fields to send with the file, in addition to `file` itself. */
  fields: Record<string, string>;
  publicId: string;
  expiresAt: number;
  maxBytes: number;
  allowedMimeTypes: readonly string[];
}

export class UploadRejectedError extends Error {
  constructor(readonly reason: 'bad_kind' | 'bad_mime' | 'too_large' | 'empty') {
    super(`Upload rejected: ${reason}`);
    this.name = 'UploadRejectedError';
  }
}

/**
 * Cloudinary's documented signing rule: take every parameter except file / cloud_name / resource_type / api_key, drop empty values,
 * sort by name, join as `name=value&name=value`, append the API secret and take the SHA-1 hex digest.
 */
export function cloudinarySignature(
  params: Readonly<Record<string, string | number>>,
  apiSecret: string,
): string {
  const toSign = Object.keys(params)
    .filter((k) => String(params[k] ?? '') !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1')
    .update(toSign + apiSecret)
    .digest('hex');
}

const ALLOWED_FORMATS = 'jpg,png,webp';

/**
 * Authorises ONE upload: the server picks the public id (random, inside the configured folder, so a browser can never overwrite
 * an existing asset), restricts the formats and signs the request. The API secret never leaves the server.
 */
export function createUploadAuthorization(
  config: CloudinaryConfig,
  req: UploadRequest,
  { nowMs = Date.now(), uuid = randomUUID }: { nowMs?: number; uuid?: () => string } = {},
): SignedUpload {
  if (!(UPLOAD_KINDS as readonly string[]).includes(req.kind))
    throw new UploadRejectedError('bad_kind');
  if (!(LIMITS.IMAGE_TYPES as readonly string[]).includes(req.mimeType))
    throw new UploadRejectedError('bad_mime');
  if (!Number.isFinite(req.size) || req.size <= 0) throw new UploadRejectedError('empty');
  if (req.size > LIMITS.MAX_IMAGE_BYTES) throw new UploadRejectedError('too_large');

  const timestamp = Math.floor(nowMs / 1000);
  const publicId = `${config.folder}/${req.kind}/${uuid()}`;
  const signed = { allowed_formats: ALLOWED_FORMATS, public_id: publicId, timestamp };
  return {
    provider: 'cloudinary',
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
    fields: {
      api_key: config.apiKey,
      allowed_formats: ALLOWED_FORMATS,
      public_id: publicId,
      timestamp: String(timestamp),
      signature: cloudinarySignature(signed, config.apiSecret),
    },
    publicId,
    expiresAt: nowMs + 55 * 60_000, // Cloudinary rejects signatures older than an hour
    maxBytes: LIMITS.MAX_IMAGE_BYTES,
    allowedMimeTypes: LIMITS.IMAGE_TYPES,
  };
}

/** Inserts an on-the-fly resize into a Cloudinary delivery URL; `undefined` for any other host. */
export function cloudinaryThumbnailUrl(
  secureUrl: string,
  { width, height = width }: { width: number; height?: number },
): string | undefined {
  let u: URL;
  try {
    u = new URL(secureUrl);
  } catch {
    return undefined;
  }
  const marker = '/image/upload/';
  const at = u.pathname.indexOf(marker);
  if (u.hostname !== 'res.cloudinary.com' || at === -1) return undefined;
  const w = Math.max(16, Math.min(4000, Math.round(width)));
  const h = Math.max(16, Math.min(4000, Math.round(height)));
  const head = u.pathname.slice(0, at + marker.length);
  u.pathname = `${head}c_fill,w_${w},h_${h},f_auto,q_auto/${u.pathname.slice(at + marker.length)}`;
  return u.href;
}
