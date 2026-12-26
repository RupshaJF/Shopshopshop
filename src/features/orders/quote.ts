/**
 * A price quote for a cart — what the cart and checkout pages show BEFORE the customer commits: per-line status (with the exact stock
 * and limits), the totals the order would have, the delivery charge and how far the cart is from free delivery, and whether a coupon
 * applies. It reads the same documents and uses the same arithmetic as `placeOrder` (a differential test proves they agree), but it
 * writes nothing, needs no sign-in, and reports EVERY problem instead of stopping at the first.
 */
import { LIMITS } from '@/constants/app';
import { PATTERNS } from '@/constants/patterns';
import {
  computeTotals,
  effectivePrice,
  freeShippingGap,
  maxOrderQty,
  stockState,
  zoneForDistrict,
  type CouponFailure,
  type OrderTotals,
  type PricedLine,
  type StockState,
} from '@/features/checkout/pricing';
import { lineKey as makeKey, normalizeCouponCode } from '@/lib/utilities/ids';
import {
  couponSchema,
  parseDoc,
  parseInventory,
  zoneSchema,
  type CouponDoc,
  type InventoryDoc,
} from './docs';
import type { OrderStore } from './place-order';

export type QuoteLineStatus =
  'ok' | 'unavailable' | 'qty' | 'max_per_order' | 'stock' | 'key' | 'duplicate';
export type QuoteIssue = 'empty' | 'too_many_lines' | 'no_zone';

export interface QuoteInput {
  /** The signed-in customer (coupons can be limited per customer); `null` for a guest. */
  uid: string | null;
  lines: readonly { key: string; qty: number }[];
  district?: string;
  couponCode?: string;
}

export interface QuoteLine {
  key: string;
  qty: number;
  status: QuoteLineStatus;
  unitPrice?: number;
  regularPrice?: number;
  lineTotal?: number;
  onSale?: boolean;
  /** The largest quantity that could be ordered right now (for the quantity stepper). */
  maxQty?: number;
  /** Units left; `null` = not limited. */
  available?: number | null;
  stock?: StockState;
}

export interface QuoteResult {
  lines: QuoteLine[];
  /** Over the lines whose status is `ok`. */
  totals: OrderTotals;
  shipping: {
    zoneId: string;
    zoneName: string;
    fee: number;
    freeOver: number | null;
    gapToFree: number | null;
  } | null;
  coupon: {
    code: string;
    applied: boolean;
    reason?: CouponFailure;
    min?: number;
    discount: number;
  } | null;
  issues: QuoteIssue[];
  /** Every line is fine, the cart is not empty / too big, and the district (when given) is served. A failing coupon does not block — the customer can drop it. */
  orderable: boolean;
}

const ZERO: OrderTotals = {
  subtotal: 0,
  eligibleSubtotal: 0,
  discount: 0,
  shipping: 0,
  tax: 0,
  total: 0,
};

function evaluateLine(
  key: string,
  qty: number,
  inv: InventoryDoc | null,
  nowMs: number,
): QuoteLine {
  if (!inv)
    return { key, qty, status: 'unavailable', stock: 'unavailable', maxQty: 0, available: 0 };
  const available =
    inv.track === true && inv.allowBackorder !== true
      ? Math.max(0, (inv.stock ?? 0) - (inv.reserved ?? 0))
      : null;
  const unitPrice = effectivePrice(inv, nowMs);
  const common = {
    key,
    qty,
    unitPrice,
    regularPrice: inv.price,
    onSale: unitPrice < inv.price,
    available,
    maxQty: maxOrderQty({ active: true, ...inv }),
    stock: stockState({ active: true, ...inv }),
  } as const;
  const maxAllowed = Math.min(
    typeof inv.maxPerOrder === 'number' ? inv.maxPerOrder : LIMITS.MAX_QTY_PER_LINE,
    LIMITS.MAX_QTY_PER_LINE,
  );
  if (!Number.isInteger(qty) || qty < 1) return { ...common, status: 'qty' };
  if (qty > maxAllowed) return { ...common, status: 'max_per_order' };
  if (available !== null && qty > available) return { ...common, status: 'stock' };
  if (makeKey(inv.productId, inv.variantId ? inv.variantId : null) !== key)
    return { key, qty, status: 'key' };
  return { ...common, status: 'ok', lineTotal: unitPrice * qty };
}

export async function quoteOrder(
  deps: { store: OrderStore; nowMs: () => number },
  input: QuoteInput,
): Promise<QuoteResult> {
  const nowMs = deps.nowMs();
  const couponCode = normalizeCouponCode(input.couponCode);
  const couponReadable = couponCode !== '' && PATTERNS.couponCode.test(couponCode);

  const paths = input.lines.map((l) => `inventory/${l.key}`);
  if (couponReadable)
    paths.push(
      `coupons/${couponCode}`,
      ...(input.uid ? [`couponUsage/${couponCode}__${input.uid}`] : []),
    );
  const [docs, zones] = await Promise.all([
    deps.store.getAll(paths),
    input.district ? deps.store.listZones() : Promise.resolve([]),
  ]);

  /* ---- lines ---- */
  const seen = new Set<string>();
  const lines: QuoteLine[] = input.lines.map((l, i) => {
    if (seen.has(l.key)) return { key: l.key, qty: l.qty, status: 'duplicate' };
    seen.add(l.key);
    return evaluateLine(l.key, l.qty, parseInventory(`inventory/${l.key}`, docs[i] ?? null), nowMs);
  });
  const ok = lines.filter((l) => l.status === 'ok');
  const priced: PricedLine[] = ok.map((l) => {
    const inv = parseInventory(
      `inventory/${l.key}`,
      docs[input.lines.findIndex((x) => x.key === l.key)] ?? null,
    ) as InventoryDoc;
    return {
      productId: inv.productId,
      categoryId: inv.categoryId ?? '',
      unitPrice: l.unitPrice ?? 0,
      regularPrice: l.regularPrice ?? 0,
      qty: l.qty,
    };
  });

  /* ---- delivery zone: chosen by the server from the district ---- */
  const chosen = input.district
    ? zoneForDistrict(
        zones.map((z) => ({
          id: z.id,
          active: z.data['active'] !== false,
          districts: Array.isArray(z.data['districts']) ? (z.data['districts'] as string[]) : [],
          fee: 0,
        })),
        input.district,
      )
    : null;
  const zoneData = chosen ? zones.find((z) => z.id === chosen.id) : undefined;
  const zone =
    chosen && zoneData
      ? { id: chosen.id, ...parseDoc(zoneSchema, `shippingZones/${chosen.id}`, zoneData.data) }
      : null;

  /* ---- coupon ---- */
  const couponRaw = couponReadable ? (docs[input.lines.length] ?? null) : null;
  const usageRaw = couponReadable && input.uid ? (docs[input.lines.length + 1] ?? null) : null;
  const couponDoc: CouponDoc | null = couponRaw
    ? { ...parseDoc(couponSchema, `coupons/${couponCode}`, couponRaw), code: couponCode }
    : null;
  const usedByUser = usageRaw ? Number(usageRaw['count']) || 0 : 0;

  const calc = computeTotals({
    lines: priced,
    coupon: couponDoc,
    zone,
    nowMs,
    uid: input.uid,
    usedByUser,
  });
  const totals = priced.length > 0 ? calc.totals : ZERO;

  let coupon: QuoteResult['coupon'] = null;
  if (couponCode) {
    const failed = !couponDoc || !calc.coupon.ok;
    const reason: CouponFailure | undefined = !couponDoc
      ? 'not_found'
      : !calc.coupon.ok
        ? calc.coupon.reason
        : undefined;
    coupon = {
      code: couponCode,
      applied: !failed,
      ...(reason ? { reason } : {}),
      ...(couponDoc && !calc.coupon.ok && 'min' in calc.coupon && calc.coupon.min !== undefined
        ? { min: calc.coupon.min }
        : {}),
      discount: failed ? 0 : totals.discount,
    };
  }

  const freeShippingCoupon = coupon?.applied === true && couponDoc?.type === 'free_shipping';
  const shipping: QuoteResult['shipping'] = zone
    ? {
        zoneId: zone.id,
        zoneName: zone.name,
        fee: zone.fee,
        freeOver: zone.freeOver ?? null,
        gapToFree:
          freeShippingCoupon || priced.length === 0
            ? null
            : freeShippingGap(zone, totals.subtotal - totals.discount),
      }
    : null;

  const issues: QuoteIssue[] = [];
  if (input.lines.length === 0) issues.push('empty');
  if (input.lines.length > LIMITS.MAX_ORDER_LINES) issues.push('too_many_lines');
  if (input.district && !zone) issues.push('no_zone');

  return {
    lines,
    totals,
    shipping,
    coupon,
    issues,
    orderable: issues.length === 0 && lines.every((l) => l.status === 'ok'),
  };
}
