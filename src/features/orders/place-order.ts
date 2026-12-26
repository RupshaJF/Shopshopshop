/**
 * Places an order: ONE database transaction that re-reads everything a price or a promise depends on, re-derives the order with the
 * pure builder, and commits every consequence together — stock reservation, coupon counters, the TrxID claim, the customer's cooldown
 * stamp and the order itself — or nothing at all.
 *
 * This replaces the legacy design in which the browser sent a batch and 700 lines of Security Rules re-computed the order to decide
 * whether to accept it (a design that capped orders at 5 lines and could only answer "permission denied").
 *
 * Guarantees, each proven by a test against a store that behaves like Firestore:
 *  • all-or-nothing: a refusal leaves no partial writes;
 *  • no overselling: two buyers racing for the last unit → exactly one order;
 *  • idempotent: retrying the same order number after a lost response returns the same order and reserves stock only once;
 *  • a TrxID, a coupon's usage limit and a customer's per-coupon limit hold under concurrency.
 */
import { LIMITS } from '@/constants/app';
import { PATTERNS } from '@/constants/patterns';
import type { OrderTotals } from '@/features/checkout/pricing';
import { zoneForDistrict } from '@/features/checkout/pricing';
import { normalizeCouponCode, normalizeTrxId } from '@/lib/utilities/ids';
import { toMillis } from '@/lib/utilities/time';
import { buildOrder, type BuildInput } from './builder';
import {
  couponSchema,
  parseDoc,
  parseInventory,
  storedTotalsSchema,
  userSchema,
  zoneSchema,
  type CouponDoc,
  type ZoneDoc,
} from './docs';
import { OrderError } from './errors';
import type { WriteData, WriteIntent } from './write-values';

/** A database transaction as the order logic sees it. Reads come first; writes are queued and committed together. */
export interface OrderTx {
  /** `null` when the document does not exist. */
  get(path: string): Promise<Record<string, unknown> | null>;
  set(path: string, data: WriteData): void;
  /** Creates or merges fields into the document. */
  merge(path: string, data: WriteData): void;
  /** The document must already exist. */
  update(path: string, data: WriteData): void;
  /** The document must NOT exist. */
  create(path: string, data: WriteData): void;
}

export interface OrderStore {
  /** Reads several documents at once, outside any transaction (quotes). `null` = does not exist; the order of the answer matches `paths`. */
  getAll(paths: readonly string[]): Promise<(Record<string, unknown> | null)[]>;
  /** Every shipping zone (the code filters on `active`, so a missing flag counts as on, as on the storefront). */
  listZones(): Promise<{ id: string; data: Record<string, unknown> }[]>;
  /** Runs `fn`; may run it again if another writer touched a document it read. `fn` must therefore be free of side effects. */
  runTransaction<T>(fn: (tx: OrderTx) => Promise<T>): Promise<T>;
}

export interface PlaceOrderDeps {
  store: OrderStore;
  nowMs: () => number;
  newOrderNumber: () => string;
}

export interface PlaceOrderInput {
  uid: string;
  customer: BuildInput['customer'];
  address: BuildInput['address'];
  lines: readonly {
    key: string;
    qty: number;
    name?: string;
    variantLabel?: string;
    image?: string;
    sku?: string;
  }[];
  couponCode?: string;
  payment: BuildInput['payment'];
  note?: string;
  /** Reuse the number of an earlier attempt (retry after a lost response): one click can never become two orders. */
  orderNumber?: string;
  /** The total the customer was shown. A different fresh total aborts with `changed` so nobody is charged an unseen amount. */
  expectTotal?: number;
}

export interface PlaceOrderResult {
  orderNumber: string;
  totals: OrderTotals;
  order: Readonly<Record<string, unknown>>;
  /** `true` when this was a retry of an order that had already been placed. */
  replayed: boolean;
}

export async function placeOrder(
  deps: PlaceOrderDeps,
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const { uid } = input;
  if (!uid) throw new OrderError('auth', 'Sign in to place an order.');
  if (input.lines.length < 1) throw new OrderError('empty', 'Cart is empty.');
  if (input.lines.length > LIMITS.MAX_ORDER_LINES) {
    throw new OrderError(
      'too_many_lines',
      `You can order at most ${LIMITS.MAX_ORDER_LINES} different items at a time.`,
      { max: LIMITS.MAX_ORDER_LINES },
    );
  }
  const orderNumber =
    input.orderNumber && PATTERNS.orderNumber.test(input.orderNumber)
      ? input.orderNumber
      : deps.newOrderNumber();

  // Which zone serves this district? The server decides — the browser's idea of the zone (possibly cached for minutes) is not used.
  const rawZones = await deps.store.listZones();
  const chosen = zoneForDistrict(
    rawZones.map((z) => ({
      id: z.id,
      active: z.data['active'] !== false,
      districts: Array.isArray(z.data['districts']) ? (z.data['districts'] as string[]) : [],
      fee: 0,
    })),
    input.address.district,
  );
  if (!chosen) throw new OrderError('zone', 'We do not deliver to this district yet.');

  const couponCode = normalizeCouponCode(input.couponCode);
  if (couponCode && !PATTERNS.couponCode.test(couponCode))
    throw new OrderError('coupon', 'That coupon code does not exist.', { reason: 'not_found' });
  const wantedTrx =
    input.payment.method === 'bkash' || input.payment.method === 'nagad'
      ? normalizeTrxId(input.payment.trxId)
      : '';

  const keys = input.lines.map((l) => l.key);
  const orderPath = `orders/${orderNumber}`;

  return deps.store.runTransaction(async (tx): Promise<PlaceOrderResult> => {
    /* ---- 1. read everything (Firestore requires every read before the first write) ---- */
    const [existing, userRaw, zoneRaw, ...invRaw] = await Promise.all([
      tx.get(orderPath),
      tx.get(`users/${uid}`),
      tx.get(`shippingZones/${chosen.id}`),
      ...keys.map((k) => tx.get(`inventory/${k}`)),
    ]);
    const couponRaw = couponCode ? await tx.get(`coupons/${couponCode}`) : null;
    const usageRaw =
      couponCode && couponRaw ? await tx.get(`couponUsage/${couponCode}__${uid}`) : null;
    const trxRaw =
      wantedTrx && PATTERNS.trxId.test(wantedTrx) ? await tx.get(`paymentTrx/${wantedTrx}`) : null;

    /* ---- 2. a retry of an order that already exists is answered, not repeated ---- */
    if (existing) {
      const totals = storedTotalsSchema.safeParse(existing['totals']);
      if (existing['userId'] === uid && totals.success) {
        return { orderNumber, totals: { ...totals.data, tax: 0 }, order: existing, replayed: true };
      }
      throw new OrderError('conflict', 'This order number belongs to another order.');
    }

    /* ---- 3. the customer: restricted accounts cannot order; 15 s between orders ---- */
    const user = userRaw ? parseDoc(userSchema, `users/${uid}`, userRaw) : {};
    if (user.restricted === true)
      throw new OrderError('restricted', 'Online ordering is not available for this account.');
    const nowMs = deps.nowMs();
    const last = toMillis(user.lastOrderAt);
    if (last !== null && nowMs - last < LIMITS.ORDER_COOLDOWN_SECONDS * 1000) {
      throw new OrderError('cooldown', 'Please wait a few seconds before placing another order.', {
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((last + LIMITS.ORDER_COOLDOWN_SECONDS * 1000 - nowMs) / 1000),
        ),
      });
    }

    /* ---- 4. shop documents ---- */
    if (!zoneRaw) throw new OrderError('zone', 'We do not deliver to this district yet.');
    const zone: ZoneDoc = {
      id: chosen.id,
      ...parseDoc(zoneSchema, `shippingZones/${chosen.id}`, zoneRaw),
    };
    if (couponCode && !couponRaw)
      throw new OrderError('coupon', 'That coupon code does not exist.', { reason: 'not_found' });
    const coupon: CouponDoc | null = couponRaw
      ? { ...parseDoc(couponSchema, `coupons/${couponCode}`, couponRaw), code: couponCode }
      : null;
    const usedBefore = usageRaw ? Number(usageRaw['count']) || 0 : null;

    /* ---- 5. build the order from those documents ---- */
    const built = buildOrder({
      uid,
      orderNumber,
      nowMs,
      customer: input.customer,
      address: input.address,
      zone,
      lines: input.lines.map((l, i) => {
        const inv = parseInventory(`inventory/${l.key}`, invRaw[i] ?? null);
        return {
          key: l.key,
          inv,
          qty: l.qty,
          ...(l.name !== undefined ? { name: l.name } : {}),
          ...(l.variantLabel !== undefined ? { variantLabel: l.variantLabel } : {}),
          ...(l.image !== undefined ? { image: l.image } : {}),
          ...(l.sku !== undefined ? { sku: l.sku } : {}),
        };
      }),
      coupon,
      couponUsageCount: usedBefore,
      payment: input.payment,
      ...(input.note !== undefined ? { note: input.note } : {}),
    });

    if (input.expectTotal !== undefined && built.totals.total !== input.expectTotal) {
      throw new OrderError('changed', 'Prices or stock changed while you were checking out.');
    }
    if (trxRaw)
      throw new OrderError('trx_used', 'This transaction ID is already attached to another order.');

    /* ---- 6. commit every consequence together ---- */
    for (const op of built.ops) apply(tx, op);
    return { orderNumber, totals: built.totals, order: built.order, replayed: false };
  });
}

function apply(tx: OrderTx, op: WriteIntent): void {
  switch (op.op) {
    case 'set':
      return tx.set(op.path, op.data);
    case 'merge':
      return tx.merge(op.path, op.data);
    case 'update':
      return tx.update(op.path, op.data);
    case 'create':
      return tx.create(op.path, op.data);
  }
}
