/**
 * Pricing, coupon and shipping maths — the single implementation used by the storefront preview AND by the trusted
 * server code that places orders. All amounts are whole taka (integers); there is no tax line (prices include VAT).
 *
 * Ported 1:1 from the legacy `js/shared/pricing.js`, whose formulas the legacy Security Rules re-derived at write time.
 * The rules are gone from the order path (orders are now written by server code), so these functions ARE the authority:
 * never call them with prices taken from the browser — load inventory, zone and coupon documents on the server first.
 */
import { LIMITS } from '@/constants/app';
import type { CouponScope, CouponType } from '@/constants/catalog';
import { toMillis } from '@/lib/utilities/time';

export { toMillis };

/* ───────────────────────── shapes (the subset of each Firestore document the maths needs) ───────────────────────── */

export interface PriceInfo {
  price: number;
  salePrice?: number | null;
  saleStart?: unknown;
  saleEnd?: unknown;
}

export interface StockInfo {
  active?: boolean;
  track?: boolean;
  allowBackorder?: boolean;
  stock?: number;
  reserved?: number;
  maxPerOrder?: number | null;
  lowStockThreshold?: number | null;
}

export interface PricedLine {
  productId: string;
  categoryId?: string;
  unitPrice: number;
  regularPrice: number;
  qty: number;
}

export interface CouponScopeRules {
  appliesTo: CouponScope;
  productIds?: readonly string[];
  categoryIds?: readonly string[];
  excludeSaleItems?: boolean;
}

export interface CouponDiscountRules {
  type: CouponType;
  value: number;
  maxDiscount?: number | null;
}

export interface CouponEligibilityRules {
  active?: boolean;
  startsAt?: unknown;
  endsAt?: unknown;
  minOrder?: number;
  customerIds?: readonly string[];
  usageLimit?: number | null;
  usedCount?: number;
  perCustomerLimit?: number | null;
}

export type CouponRules = CouponScopeRules &
  CouponDiscountRules &
  CouponEligibilityRules & { code?: string };

export interface ShippingZoneRules {
  fee: number;
  freeOver?: number | null;
  districts?: readonly string[];
  active?: boolean;
}

export type CouponFailure =
  | 'not_found'
  | 'inactive'
  | 'not_started'
  | 'expired'
  | 'min_order'
  | 'customer_only'
  | 'usage_limit'
  | 'per_customer_limit'
  | 'no_eligible_items'
  | 'none';

export type CouponCheck = { ok: true } | { ok: false; reason: CouponFailure; min?: number };

/** A type alias (not an interface) so it is assignable to a write payload, which is an index-signature object. */
export type OrderTotals = {
  subtotal: number;
  eligibleSubtotal: number;
  discount: number;
  shipping: number;
  tax: 0;
  total: number;
};

/* ───────────────────────── unit price ───────────────────────── */

export function isOnSale(inv: PriceInfo | null | undefined, nowMs: number = Date.now()): boolean {
  if (!inv) return false;
  const sale = inv.salePrice;
  if (sale === null || sale === undefined || !(sale < inv.price)) return false;
  const start = toMillis(inv.saleStart);
  const end = toMillis(inv.saleEnd);
  return (start === null || nowMs >= start) && (end === null || nowMs < end);
}

/** The price a customer pays right now for one unit. */
export function effectivePrice(inv: PriceInfo, nowMs: number = Date.now()): number {
  const sale = inv.salePrice;
  return sale != null && isOnSale(inv, nowMs) ? sale : inv.price;
}

export function discountPercent(inv: PriceInfo, nowMs: number = Date.now()): number {
  const sale = inv.salePrice;
  if (sale == null || !isOnSale(inv, nowMs) || !inv.price) return 0;
  return Math.round(((inv.price - sale) / inv.price) * 100);
}

/* ───────────────────────── stock ───────────────────────── */

/** Units still buyable (`Infinity` when untracked or backorder is allowed). */
export function availableQty(inv: StockInfo | null | undefined): number {
  if (!inv || inv.active === false) return 0;
  if (inv.track !== true) return Infinity;
  if (inv.allowBackorder === true) return Infinity;
  return Math.max(0, (inv.stock ?? 0) - (inv.reserved ?? 0));
}

export function maxOrderQty(inv: StockInfo | null | undefined): number {
  const own = inv?.maxPerOrder;
  const per = typeof own === 'number' && Number.isFinite(own) ? own : LIMITS.MAX_QTY_PER_LINE;
  return Math.max(0, Math.min(per, LIMITS.MAX_QTY_PER_LINE, availableQty(inv)));
}

export type StockState = 'in_stock' | 'low' | 'out' | 'backorder' | 'unavailable';

export function stockState(inv: StockInfo | null | undefined, lowDefault = 5): StockState {
  if (!inv || inv.active === false) return 'unavailable';
  if (inv.track !== true) return 'in_stock';
  const avail = (inv.stock ?? 0) - (inv.reserved ?? 0);
  if (avail <= 0) return inv.allowBackorder === true ? 'backorder' : 'out';
  const own = inv.lowStockThreshold;
  const low = typeof own === 'number' && Number.isFinite(own) ? own : lowDefault;
  return avail <= low ? 'low' : 'in_stock';
}

/* ───────────────────────── coupons ───────────────────────── */

export function lineEligible(
  line: Pick<PricedLine, 'productId' | 'categoryId' | 'unitPrice' | 'regularPrice'>,
  coupon: CouponScopeRules | null | undefined,
): boolean {
  if (!coupon) return false;
  const applies =
    coupon.appliesTo === 'all' ||
    (coupon.appliesTo === 'products' && (coupon.productIds ?? []).includes(line.productId)) ||
    (coupon.appliesTo === 'categories' &&
      line.categoryId !== undefined &&
      (coupon.categoryIds ?? []).includes(line.categoryId));
  return applies && (coupon.excludeSaleItems !== true || line.unitPrice === line.regularPrice);
}

/** Discount on `eligibleSubtotal` taka of eligible goods. Free-shipping coupons give none (shipping is handled separately). */
export function couponDiscount(
  coupon: CouponDiscountRules | null | undefined,
  eligibleSubtotal: number,
): number {
  if (!coupon) return 0;
  if (coupon.type === 'percent') {
    const raw = Math.floor((eligibleSubtotal * coupon.value) / 100);
    return coupon.maxDiscount != null && raw > coupon.maxDiscount ? coupon.maxDiscount : raw;
  }
  if (coupon.type === 'fixed')
    return coupon.value < eligibleSubtotal ? coupon.value : eligibleSubtotal;
  return 0;
}

/**
 * Eligibility that does not depend on the cart's lines, checked in a fixed order; the first failure is the reason.
 * `usedByUser` = how many times this customer already redeemed the coupon (`couponUsage.count`, or 0).
 */
export function checkCoupon(
  coupon: CouponEligibilityRules | null | undefined,
  {
    subtotal,
    uid,
    nowMs = Date.now(),
    usedByUser = 0,
  }: { subtotal: number; uid?: string | null; nowMs?: number; usedByUser?: number },
): CouponCheck {
  if (!coupon) return { ok: false, reason: 'not_found' };
  if (coupon.active !== true) return { ok: false, reason: 'inactive' };
  const start = toMillis(coupon.startsAt);
  const end = toMillis(coupon.endsAt);
  if (start !== null && nowMs < start) return { ok: false, reason: 'not_started' };
  if (end !== null && nowMs >= end) return { ok: false, reason: 'expired' };
  const min = coupon.minOrder ?? 0;
  if (subtotal < min) return { ok: false, reason: 'min_order', min };
  const only = coupon.customerIds;
  if (Array.isArray(only) && only.length > 0 && !(uid != null && only.includes(uid))) {
    return { ok: false, reason: 'customer_only' };
  }
  if (coupon.usageLimit != null && (coupon.usedCount ?? 0) >= coupon.usageLimit)
    return { ok: false, reason: 'usage_limit' };
  if (coupon.perCustomerLimit != null && usedByUser >= coupon.perCustomerLimit)
    return { ok: false, reason: 'per_customer_limit' };
  return { ok: true };
}

/* ───────────────────────── shipping ───────────────────────── */

export function baseShipping(zone: ShippingZoneRules | null | undefined, amount: number): number {
  if (!zone) return 0;
  return zone.freeOver != null && amount >= zone.freeOver ? 0 : zone.fee;
}

/** The first active zone that lists the district (a missing `active` flag counts as on, as on the storefront). */
export function zoneForDistrict<Z extends ShippingZoneRules>(
  zones: readonly Z[] | null | undefined,
  district: string,
): Z | null {
  return (
    (zones ?? []).find((z) => z.active !== false && (z.districts ?? []).includes(district)) ?? null
  );
}

/** "Add ৳X more for free shipping". `null` when the zone has no threshold. */
export function freeShippingGap(
  zone: ShippingZoneRules | null | undefined,
  subtotal: number,
): number | null {
  if (!zone || zone.freeOver == null) return null;
  return subtotal >= zone.freeOver ? 0 : zone.freeOver - subtotal;
}

/* ───────────────────────── totals ───────────────────────── */

export interface ComputeTotalsInput {
  lines: readonly PricedLine[];
  coupon?: CouponRules | null;
  zone: ShippingZoneRules | null | undefined;
  nowMs?: number;
  uid?: string | null;
  usedByUser?: number;
}

export interface ComputeTotalsResult {
  lines: (PricedLine & { lineTotal: number })[];
  totals: OrderTotals;
  /** Whether the coupon could be applied, and why not when it could not. */
  coupon: CouponCheck;
  appliedCoupon: CouponRules | null;
}

export function computeTotals({
  lines,
  coupon = null,
  zone,
  nowMs = Date.now(),
  uid = null,
  usedByUser = 0,
}: ComputeTotalsInput): ComputeTotalsResult {
  const withTotals = lines.map((l) => ({ ...l, lineTotal: l.unitPrice * l.qty }));
  const subtotal = withTotals.reduce((s, l) => s + l.lineTotal, 0);

  let couponResult: CouponCheck = { ok: false, reason: 'none' };
  let eligible: number | null = null;
  if (coupon) {
    couponResult = checkCoupon(coupon, { subtotal, uid, nowMs, usedByUser });
    if (couponResult.ok) {
      const sum = withTotals.reduce((s, l) => s + (lineEligible(l, coupon) ? l.lineTotal : 0), 0);
      if (sum === 0 && coupon.type !== 'free_shipping')
        couponResult = { ok: false, reason: 'no_eligible_items' };
      else eligible = sum;
    }
  }

  let eligibleSubtotal = 0;
  let discount = 0;
  let shipping: number;
  if (coupon && eligible !== null) {
    eligibleSubtotal = eligible;
    discount = couponDiscount(coupon, eligibleSubtotal);
    shipping = coupon.type === 'free_shipping' ? 0 : baseShipping(zone, subtotal - discount);
  } else {
    shipping = baseShipping(zone, subtotal);
  }

  return {
    lines: withTotals,
    totals: {
      subtotal,
      eligibleSubtotal,
      discount,
      shipping,
      tax: 0,
      total: subtotal - discount + shipping,
    },
    coupon: couponResult,
    appliedCoupon: coupon && eligible !== null ? coupon : null,
  };
}
