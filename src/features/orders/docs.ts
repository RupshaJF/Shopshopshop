import { z } from 'zod';
import { COUPON_APPLIES, COUPON_TYPE_IDS } from '@/constants/catalog';
import { OrderError } from './errors';

/**
 * The parts of each shop document that pricing needs, parsed strictly. A document that cannot be digested produces a `data` error that
 * names the document and the field (never the value), so the owner knows exactly what to fix — instead of a customer seeing "৳NaN".
 */
export const inventorySchema = z.looseObject({
  productId: z.string().min(1),
  variantId: z.string().nullish(),
  categoryId: z.string().max(60).nullish(),
  sku: z.string().nullish(),
  price: z.number().min(0),
  salePrice: z.number().min(0).nullish(),
  saleStart: z.unknown().optional(),
  saleEnd: z.unknown().optional(),
  track: z.boolean().optional(),
  allowBackorder: z.boolean().optional(),
  stock: z.number().optional(),
  reserved: z.number().optional(),
  maxPerOrder: z.number().nullish(),
});
export type InventoryDoc = z.infer<typeof inventorySchema>;

export const zoneSchema = z.looseObject({
  name: z.string().min(1).max(100),
  districts: z.array(z.string()),
  fee: z.number().min(0),
  freeOver: z.number().min(0).nullish(),
  active: z.boolean().optional(),
});
export type ZoneDoc = z.infer<typeof zoneSchema> & { id: string };

export const couponSchema = z.looseObject({
  active: z.boolean().optional(),
  type: z.enum(COUPON_TYPE_IDS),
  value: z.number().min(0),
  maxDiscount: z.number().min(0).nullish(),
  minOrder: z.number().min(0).optional(),
  appliesTo: z.enum(COUPON_APPLIES),
  productIds: z.array(z.string()).optional(),
  categoryIds: z.array(z.string()).optional(),
  excludeSaleItems: z.boolean().optional(),
  startsAt: z.unknown().optional(),
  endsAt: z.unknown().optional(),
  usageLimit: z.number().min(0).nullish(),
  usedCount: z.number().min(0).optional(),
  perCustomerLimit: z.number().min(0).nullish(),
  customerIds: z.array(z.string()).optional(),
});
export type CouponDoc = z.infer<typeof couponSchema> & { code: string };

export const userSchema = z.looseObject({
  restricted: z.boolean().optional(),
  lastOrderAt: z.unknown().optional(),
});
export type UserDoc = z.infer<typeof userSchema>;

export const storedTotalsSchema = z.object({
  subtotal: z.number(),
  eligibleSubtotal: z.number(),
  discount: z.number(),
  shipping: z.number(),
  tax: z.number(),
  total: z.number(),
});

export function parseDoc<S extends z.ZodType>(schema: S, path: string, raw: unknown): z.output<S> {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  throw new OrderError('data', `Malformed document ${path}`, {
    issues: r.error.issues.map((i) => ({
      doc: path,
      field: i.path.map(String).join('.'),
      code: i.code,
    })),
  });
}

/** A missing or switched-off product is simply "unavailable" (not a data problem); anything else must parse. */
export function parseInventory(
  path: string,
  raw: Record<string, unknown> | null,
): InventoryDoc | null {
  if (!raw || raw['active'] !== true) return null;
  return parseDoc(inventorySchema, path, raw);
}
