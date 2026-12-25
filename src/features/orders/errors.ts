/**
 * Everything that can stop an order, as a code the storefront translates (src/lib/i18n). Because orders are now written by trusted server
 * code inside one transaction, every refusal has an exact, known cause — the legacy "which rule said no?" detective work is gone.
 */
export const ORDER_ERROR_CODES = [
  'auth',
  'empty',
  'too_many_lines',
  'zone',
  'phone',
  'unavailable',
  'qty',
  'max_per_order',
  'stock',
  'key',
  'duplicate',
  'coupon',
  'trx',
  'sender',
  'method',
  'changed',
  'cooldown',
  'restricted',
  'trx_used',
  'order_number',
  'conflict',
  'data',
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

/** A malformed shop document: WHERE and WHAT KIND of problem — never the stored value. */
export interface OrderIssue {
  doc: string;
  field: string;
  code: string;
}

export interface OrderErrorDetails {
  /** The cart line concerned. */
  key?: string;
  max?: number;
  available?: number;
  /** For `coupon`: why (see CouponFailure). */
  reason?: string;
  min?: number;
  retryAfterSeconds?: number;
  issues?: readonly OrderIssue[];
}

export class OrderError extends Error {
  readonly code: OrderErrorCode;
  readonly details: OrderErrorDetails;
  constructor(code: OrderErrorCode, message?: string, details: OrderErrorDetails = {}) {
    super(message ?? code);
    this.name = 'OrderError';
    this.code = code;
    this.details = details;
  }
}
