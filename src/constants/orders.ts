export type Tone = 'neutral' | 'info' | 'warn' | 'ok' | 'bad';

export const ORDER_STATUS_IDS = [
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'return_requested',
  'returned',
  'refund_pending',
  'refunded',
] as const;
export type OrderStatus = (typeof ORDER_STATUS_IDS)[number];

export const ORDER_STATUS: Record<
  OrderStatus,
  { label: string; bn: string; tone: Tone; stage: number }
> = {
  pending: { label: 'Pending', bn: 'অপেক্ষমাণ', tone: 'warn', stage: 0 },
  confirmed: { label: 'Confirmed', bn: 'নিশ্চিত', tone: 'info', stage: 1 },
  processing: { label: 'Processing', bn: 'প্রস্তুত হচ্ছে', tone: 'info', stage: 2 },
  packed: { label: 'Packed', bn: 'প্যাক হয়েছে', tone: 'info', stage: 3 },
  shipped: { label: 'Shipped', bn: 'পাঠানো হয়েছে', tone: 'info', stage: 4 },
  delivered: { label: 'Delivered', bn: 'ডেলিভারি হয়েছে', tone: 'ok', stage: 5 },
  cancelled: { label: 'Cancelled', bn: 'বাতিল', tone: 'bad', stage: -1 },
  return_requested: { label: 'Return requested', bn: 'রিটার্নের অনুরোধ', tone: 'warn', stage: 6 },
  returned: { label: 'Returned', bn: 'ফেরত এসেছে', tone: 'neutral', stage: 7 },
  refund_pending: { label: 'Refund pending', bn: 'রিফান্ড বাকি', tone: 'warn', stage: 8 },
  refunded: { label: 'Refunded', bn: 'রিফান্ড হয়েছে', tone: 'neutral', stage: 9 },
};

/** Allowed next statuses (identical to the legacy rules' validTransition). */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'processing', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'shipped', 'delivered', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['return_requested', 'refund_pending'],
  return_requested: ['returned', 'delivered', 'refund_pending'],
  returned: ['refund_pending', 'refunded'],
  refund_pending: ['refunded'],
  cancelled: [],
  refunded: [],
};

/** Stages in which stock is only reserved, not yet physically shipped. */
export const RESERVED_STATUSES: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'packed',
];
/** Statuses that count as revenue in reports (payment is tracked separately). */
export const REVENUE_STATUSES: readonly OrderStatus[] = [
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'delivered',
];
export const OPEN_STATUSES: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'return_requested',
  'refund_pending',
];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export const PAYMENT_METHOD_IDS = ['cod', 'bkash', 'nagad'] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD_IDS)[number];

/** `manual` = the customer pays outside the site and staff must verify; `online` = a real gateway (none exist yet). */
export const PAYMENT_METHODS: Record<
  PaymentMethod,
  { label: string; bn: string; manual: boolean; online: boolean }
> = {
  cod: { label: 'Cash on Delivery', bn: 'ক্যাশ অন ডেলিভারি', manual: false, online: false },
  bkash: { label: 'bKash', bn: 'বিকাশ', manual: true, online: false },
  nagad: { label: 'Nagad', bn: 'নগদ', manual: true, online: false },
};

export const PAYMENT_STATUS_IDS = [
  'unpaid',
  'awaiting_verification',
  'paid',
  'failed',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS_IDS)[number];

/**
 * unpaid — COD, nothing received yet · awaiting_verification — the customer typed a TrxID, which is only a CLAIM ·
 * paid — staff verified it (or COD cash collected) · failed — staff could not verify; the customer may resubmit · refunded.
 */
export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; bn: string; tone: Tone }> = {
  unpaid: { label: 'Unpaid', bn: 'অপরিশোধিত', tone: 'neutral' },
  awaiting_verification: { label: 'Awaiting verification', bn: 'যাচাইয়ের অপেক্ষায়', tone: 'warn' },
  paid: { label: 'Paid', bn: 'পরিশোধিত', tone: 'ok' },
  failed: { label: 'Failed', bn: 'ব্যর্থ', tone: 'bad' },
  refunded: { label: 'Refunded', bn: 'ফেরত দেওয়া হয়েছে', tone: 'neutral' },
};
