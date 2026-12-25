/**
 * Builds the complete write set for placing an order — pure, no I/O. Ported from the legacy `js/shared/orderBuilder.js`, whose output
 * the legacy Security Rules re-derived and checked. Here the same function runs on the server inside a transaction, so the order
 * document that lands in Firestore is exactly the legacy schema-v2 document.
 *
 * Everything that matters comes from DATABASE documents (inventory, zone, coupon, usage counter) read by the caller. The browser supplies
 * only: who the customer is, where to deliver, which lines (key + quantity) and how they pay.
 */
import { APP, LIMITS } from '@/constants/app';
import { PATTERNS } from '@/constants/patterns';
import {
  computeTotals,
  effectivePrice,
  type CouponRules,
  type OrderTotals,
} from '@/features/checkout/pricing';
import { legacyImageUrl } from '@/lib/images/legacy';
import {
  lineKey as makeKey,
  normalizeCouponCode,
  normalizePhone,
  normalizeTrxId,
} from '@/lib/utilities/ids';
import type { InventoryDoc, ZoneDoc } from './docs';
import { OrderError } from './errors';
import { increment, SERVER_TIME, type ServerTime, type WriteIntent } from './write-values';

const clip = (v: unknown, n: number): string => String(v ?? '').slice(0, n);

export interface BuildLine {
  key: string;
  /** `null` when the document does not exist or is switched off. */
  inv: InventoryDoc | null;
  qty: number;
  /** Display snapshot hints from the cart. Sanitised, never trusted for money. */
  name?: string;
  variantLabel?: string;
  image?: string;
  sku?: string;
}

export interface BuildInput {
  uid: string;
  orderNumber: string;
  nowMs: number;
  customer: { name: string; phone: string; email?: string };
  address: {
    name?: string;
    phone?: string;
    district: string;
    upazila?: string;
    area?: string;
    postalCode?: string;
    line1: string;
    notes?: string;
  };
  zone: ZoneDoc;
  lines: readonly BuildLine[];
  /** The coupon document (code included), or `null` when the customer entered none. */
  coupon: (CouponRules & { code: string }) | null;
  /** Existing `couponUsage.count`, or `null` when this customer never used the coupon. */
  couponUsageCount: number | null;
  payment: { method?: string; trxId?: string; senderNumber?: string };
  note?: string;
}

export type OrderLineDoc = {
  productId: string;
  variantId: string | null;
  sku: string;
  name: string;
  variantLabel: string;
  unitPrice: number;
  regularPrice: number;
  qty: number;
  lineTotal: number;
  image: string;
  categoryId: string;
};

export type OrderPaymentDoc = {
  method: 'cod' | 'bkash' | 'nagad';
  status: 'unpaid' | 'awaiting_verification';
  trxId: string;
  senderNumber: string;
  amountDue: number;
};

export type OrderDocument = {
  schemaVersion: number;
  orderNumber: string;
  userId: string;
  customer: { name: string; phone: string; email: string };
  address: {
    name: string;
    phone: string;
    district: string;
    upazila: string;
    area: string;
    postalCode: string;
    line1: string;
    notes: string;
  };
  zoneId: string;
  zoneName: string;
  items: { [lineKey: string]: OrderLineDoc };
  itemOrder: string[];
  totals: OrderTotals;
  couponCode: string;
  payment: OrderPaymentDoc;
  status: 'pending';
  notes: { customer: string };
  createdAt: ServerTime;
  updatedAt: ServerTime;
};

export interface BuiltOrder {
  orderNumber: string;
  order: OrderDocument;
  totals: OrderTotals;
  ops: WriteIntent[];
}

/** A stored `maxPerOrder` the way the shop reads it: missing → the platform maximum. */
const maxPerOrderOf = (inv: InventoryDoc): number =>
  typeof inv.maxPerOrder === 'number' ? inv.maxPerOrder : LIMITS.MAX_QTY_PER_LINE;

export function buildOrder(i: BuildInput): BuiltOrder {
  const { uid, orderNumber, nowMs } = i;
  if (!uid) throw new OrderError('auth', 'Sign in to place an order.');
  if (!PATTERNS.orderNumber.test(orderNumber))
    throw new OrderError('order_number', 'Bad order number.');
  if (i.lines.length < 1) throw new OrderError('empty', 'Cart is empty.');
  if (i.lines.length > LIMITS.MAX_ORDER_LINES) {
    throw new OrderError(
      'too_many_lines',
      `You can order at most ${LIMITS.MAX_ORDER_LINES} different items at a time.`,
      { max: LIMITS.MAX_ORDER_LINES },
    );
  }
  if (i.zone.active === false || !i.zone.districts.includes(i.address.district))
    throw new OrderError('zone', 'We do not deliver to this district yet.');

  const phone = normalizePhone(i.customer.phone);
  const addrPhone = normalizePhone(i.address.phone || i.customer.phone);
  if (!phone)
    throw new OrderError('phone', 'Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
  if (!addrPhone) throw new OrderError('phone', 'Enter a valid delivery phone number.');

  /* ---- lines: re-priced from the inventory documents ---- */
  const priced = i.lines.map((l) => {
    const inv = l.inv;
    if (!inv)
      throw new OrderError('unavailable', `${l.name || l.key} is no longer available.`, {
        key: l.key,
      });
    if (!Number.isInteger(l.qty) || l.qty < 1)
      throw new OrderError('qty', 'Quantity must be at least 1.', { key: l.key });
    const maxPer = maxPerOrderOf(inv);
    const maxAllowed = Math.min(maxPer, LIMITS.MAX_QTY_PER_LINE);
    if (l.qty > maxAllowed)
      throw new OrderError(
        'max_per_order',
        `Maximum ${maxAllowed} per order for ${l.name || l.key}.`,
        { key: l.key, max: maxAllowed },
      );
    const stock = inv.stock ?? 0;
    const reserved = inv.reserved ?? 0;
    if (inv.track === true && inv.allowBackorder !== true && reserved + l.qty > stock) {
      throw new OrderError(
        'stock',
        `Only ${Math.max(0, stock - reserved)} left of ${l.name || l.key}.`,
        { key: l.key, available: Math.max(0, stock - reserved) },
      );
    }
    const variantId = inv.variantId ? inv.variantId : null; // '' and null both mean "no variant"
    if (makeKey(inv.productId, variantId) !== l.key)
      throw new OrderError('key', 'Cart line does not match the product.', { key: l.key });
    return {
      key: l.key,
      productId: inv.productId,
      variantId,
      categoryId: inv.categoryId ?? '',
      unitPrice: effectivePrice(inv, nowMs),
      regularPrice: inv.price,
      qty: l.qty,
      inv,
      meta: l,
    };
  });
  if (new Set(priced.map((p) => p.key)).size !== priced.length)
    throw new OrderError('duplicate', 'Duplicate cart lines.');

  /* ---- coupon / totals ---- */
  const couponCode = i.coupon ? normalizeCouponCode(i.coupon.code) : '';
  const calc = computeTotals({
    lines: priced,
    coupon: i.coupon,
    zone: i.zone,
    nowMs,
    uid,
    usedByUser: i.couponUsageCount ?? 0,
  });
  if (i.coupon && !calc.coupon.ok) {
    throw new OrderError('coupon', 'Coupon cannot be applied.', {
      reason: calc.coupon.reason,
      ...('min' in calc.coupon && calc.coupon.min !== undefined ? { min: calc.coupon.min } : {}),
    });
  }
  const totals = calc.totals;

  /* ---- payment ---- */
  const method = i.payment.method;
  let payment: OrderPaymentDoc;
  if (method === 'cod') {
    payment = { method, status: 'unpaid', trxId: '', senderNumber: '', amountDue: totals.total };
  } else if (method === 'bkash' || method === 'nagad') {
    const trxId = normalizeTrxId(i.payment.trxId);
    const sender = normalizePhone(i.payment.senderNumber);
    if (!PATTERNS.trxId.test(trxId))
      throw new OrderError(
        'trx',
        'Enter the transaction ID shown in your payment message (6–20 letters/digits).',
      );
    if (!sender) throw new OrderError('sender', 'Enter the mobile number you paid from.');
    // The TrxID is the customer's CLAIM; staff verify it before anything counts as paid.
    payment = {
      method,
      status: 'awaiting_verification',
      trxId,
      senderNumber: sender,
      amountDue: totals.total,
    };
  } else {
    throw new OrderError('method', 'Choose a payment method.');
  }

  /* ---- the order document (legacy schema v2) ---- */
  const items: { [lineKey: string]: OrderLineDoc } = {};
  const itemOrder: string[] = [];
  for (const p of priced) {
    items[p.key] = {
      productId: p.productId,
      variantId: p.variantId,
      sku: clip(p.meta.sku ?? p.inv.sku ?? '', 60),
      name: clip(p.meta.name || p.inv.sku || p.key, 200), // never an empty name on the order
      variantLabel: clip(p.meta.variantLabel ?? '', 120),
      unitPrice: p.unitPrice,
      regularPrice: p.regularPrice,
      qty: p.qty,
      lineTotal: p.unitPrice * p.qty,
      image: legacyImageUrl(p.meta.image), // only an https / site-relative image reference can be stored
      categoryId: clip(p.categoryId, 60),
    };
    itemOrder.push(p.key);
  }

  const a = i.address;
  const order: OrderDocument = {
    schemaVersion: APP.schemaVersion,
    orderNumber,
    userId: uid,
    customer: {
      name: clip(i.customer.name, 80).trim(),
      phone,
      email: clip(i.customer.email ?? '', 120).trim(),
    },
    address: {
      name: clip(a.name || i.customer.name, 80).trim(),
      phone: addrPhone,
      district: a.district,
      upazila: clip(a.upazila, 60),
      area: clip(a.area, 80),
      postalCode: clip(a.postalCode, 10),
      line1: clip(a.line1, 300).trim(),
      notes: clip(a.notes, 200),
    },
    zoneId: i.zone.id,
    zoneName: i.zone.name,
    items,
    itemOrder,
    totals,
    couponCode,
    payment,
    status: 'pending',
    notes: { customer: clip(i.note, 300) },
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  /* ---- the atomic write set ---- */
  const ops: WriteIntent[] = [];
  for (const p of priced) {
    ops.push({
      op: 'update',
      path: `inventory/${p.key}`,
      data:
        p.inv.track === true
          ? { reserved: increment(p.qty), lastOrderId: orderNumber }
          : { lastOrderId: orderNumber },
    });
  }
  if (couponCode) {
    ops.push({
      op: 'update',
      path: `coupons/${couponCode}`,
      data: { usedCount: increment(1), lastOrderId: orderNumber },
    });
    const usagePath = `couponUsage/${couponCode}__${uid}`;
    ops.push(
      i.couponUsageCount === null
        ? {
            op: 'set',
            path: usagePath,
            data: {
              code: couponCode,
              userId: uid,
              count: 1,
              lastOrderId: orderNumber,
              updatedAt: SERVER_TIME,
            },
          }
        : {
            op: 'update',
            path: usagePath,
            data: {
              count: i.couponUsageCount + 1,
              lastOrderId: orderNumber,
              updatedAt: SERVER_TIME,
            },
          },
    );
  }
  if (payment.trxId) {
    ops.push({
      op: 'create',
      path: `paymentTrx/${payment.trxId}`,
      data: { orderId: orderNumber, userId: uid, method: payment.method, createdAt: SERVER_TIME },
    });
  }
  ops.push({ op: 'merge', path: `users/${uid}`, data: { lastOrderAt: SERVER_TIME } });
  ops.push({ op: 'create', path: `orders/${orderNumber}`, data: order });

  return { orderNumber, order, totals, ops };
}
