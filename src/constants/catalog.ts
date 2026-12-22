import type { Tone } from './orders';

export const PRODUCT_STATUS_IDS = ['draft', 'published', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUS_IDS)[number];

export const PRODUCT_STATUS: Record<ProductStatus, { label: string; bn: string; tone: Tone }> = {
  draft: { label: 'Draft', bn: 'ড্রাফট', tone: 'neutral' },
  published: { label: 'Published', bn: 'প্রকাশিত', tone: 'ok' },
  archived: { label: 'Archived', bn: 'আর্কাইভ', tone: 'warn' },
};

export const PRODUCT_TYPES = ['simple', 'variable'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const COUPON_TYPE_IDS = ['percent', 'fixed', 'free_shipping'] as const;
export type CouponType = (typeof COUPON_TYPE_IDS)[number];

export const COUPON_TYPES: Record<CouponType, { label: string; bn: string }> = {
  percent: { label: 'Percentage', bn: 'শতকরা ছাড়' },
  fixed: { label: 'Fixed amount', bn: 'নির্দিষ্ট পরিমাণ ছাড়' },
  free_shipping: { label: 'Free shipping', bn: 'ফ্রি শিপিং' },
};

export const COUPON_APPLIES = ['all', 'products', 'categories'] as const;
export type CouponScope = (typeof COUPON_APPLIES)[number];

export const INVENTORY_MOVEMENT_IDS = [
  'adjust',
  'receive',
  'ship',
  'return',
  'correction',
  'import',
  'reserve_fix',
  'initial',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_IDS)[number];

export const INVENTORY_MOVEMENT_TYPES: Record<
  InventoryMovementType,
  { label: string; bn: string }
> = {
  adjust: { label: 'Manual adjustment', bn: 'ম্যানুয়াল সমন্বয়' },
  receive: { label: 'Stock received', bn: 'স্টক এসেছে' },
  ship: { label: 'Shipped', bn: 'শিপ হয়েছে' },
  return: { label: 'Return restock', bn: 'রিটার্ন থেকে স্টক' },
  correction: { label: 'Correction', bn: 'সংশোধন' },
  import: { label: 'CSV import', bn: 'CSV ইমপোর্ট' },
  reserve_fix: { label: 'Reservation recount', bn: 'রিজার্ভেশন পুনর্গণনা' },
  initial: { label: 'Initial stock', bn: 'প্রারম্ভিক স্টক' },
};
