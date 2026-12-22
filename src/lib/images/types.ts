import { z } from 'zod';
import { LIMITS } from '@/constants/app';
import { validateImageUrl } from './url';

/**
 * One image as the application handles it. Firestore stores only references and metadata — never binary data or Base64.
 * `createdAt` is epoch milliseconds here (serialisable from server to client); the data-access layer converts it to a
 * Firestore Timestamp when writing and back when reading.
 */
export interface ProductImage {
  id: string;
  url: string;
  thumbnailUrl?: string;
  alt: string;
  width?: number;
  height?: number;
  size?: number;
  mimeType?: string;
  /** e.g. "cloudinary"; "firebase-storage" marks a legacy image that has not been migrated yet; absent for pasted URLs. */
  provider?: string;
  providerAssetId?: string;
  createdAt: number;
}

export const IMAGE_ALT_MAX = 200;

/** A string that is a valid public HTTPS image URL; the normalised URL is returned. Problems surface as Zod issues. */
export const imageUrlSchema = z.string().transform((value, ctx) => {
  const r = validateImageUrl(value);
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.reason });
    return z.NEVER;
  }
  return r.url;
});

/** What an admin form may submit for one image. The server adds `createdAt`; the array order decides which image is primary (index 0). */
export const imageInputSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[A-Za-z0-9_-]+$/),
  url: imageUrlSchema,
  thumbnailUrl: imageUrlSchema.optional(),
  alt: z.string().trim().max(IMAGE_ALT_MAX),
  width: z.number().int().positive().max(30_000).optional(),
  height: z.number().int().positive().max(30_000).optional(),
  size: z
    .number()
    .int()
    .nonnegative()
    .max(100 * 1024 * 1024)
    .optional(),
  mimeType: z
    .string()
    .regex(/^image\/(jpeg|png|webp|avif|gif)$/)
    .optional(),
  provider: z.string().max(40).optional(),
  providerAssetId: z.string().max(300).optional(),
});
export type ImageInput = z.infer<typeof imageInputSchema>;

export const imageListSchema = z
  .array(imageInputSchema)
  .max(LIMITS.MAX_IMAGES)
  .refine((list) => new Set(list.map((i) => i.id)).size === list.length, {
    message: 'duplicate_image_id',
  });
