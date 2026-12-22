/** Store-wide facts. Money is always whole taka (integer BDT); time is Bangladesh time (UTC+6, no daylight saving). */
export const APP = {
  name: 'Shop Verse',
  /** Order document schema written by this code base (identical to the legacy v2 documents). */
  schemaVersion: 2,
  currency: 'BDT',
  currencySymbol: '৳',
  timezone: 'Asia/Dhaka',
  utcOffsetMinutes: 360,
  defaultLocale: 'bn',
} as const;

export const LIMITS = {
  /**
   * Order lines per order. The legacy cap of 5 existed only because Firestore Security Rules had to re-derive an order
   * inside their call/expression budget; orders are now validated and written by trusted server code in one transaction.
   */
  MAX_ORDER_LINES: 30,
  MAX_QTY_PER_LINE: 50,
  ORDER_COOLDOWN_SECONDS: 15,
  MAX_PRICE: 100_000_000,
  MAX_CART_LINES: 60,
  MAX_IMAGES: 12,
  MAX_VARIANTS: 40,
  MAX_OPTIONS: 3,
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
  IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
} as const;
