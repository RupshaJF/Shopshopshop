/**
 * The price / stock / coupon / shipping maths. Ported from the legacy tests (tests/unit/pricing.test.mjs) with the same
 * cases: integer taka, floors, caps and the order in which the legacy Security Rules applied them.
 */
import { describe, expect, it } from 'vitest';
import {
  availableQty,
  baseShipping,
  checkCoupon,
  computeTotals,
  couponDiscount,
  discountPercent,
  effectivePrice,
  freeShippingGap,
  isOnSale,
  lineEligible,
  maxOrderQty,
  stockState,
  toMillis,
  zoneForDistrict,
  type CouponRules,
  type PricedLine,
} from './pricing';

const NOW = Date.UTC(2026, 5, 1, 6, 0, 0);
const DAY = 86_400_000;
/** Test inputs that deliberately break the declared types (the legacy tests probed bad data too). */
const loose = (v: unknown): never => v as never;

describe('toMillis', () => {
  it('reads every timestamp shape and nothing else', () => {
    expect(toMillis(null)).toBeNull();
    expect(toMillis(undefined)).toBeNull();
    expect(toMillis('')).toBeNull();
    expect(toMillis(5)).toBe(5);
    expect(toMillis(new Date(7))).toBe(7);
    expect(toMillis('2026-06-01T00:00:00Z')).toBe(Date.UTC(2026, 5, 1));
    expect(toMillis('not a date')).toBeNull();
    expect(toMillis({ toMillis: () => 9 })).toBe(9);
    expect(toMillis({ toMillis: () => 'x' })).toBeNull();
    expect(toMillis({ seconds: 2, nanoseconds: 5e6 })).toBe(2005);
    expect(toMillis({ seconds: 2 })).toBe(2000);
    expect(toMillis({ ms: 11 })).toBe(11);
    expect(toMillis({})).toBeNull();
    expect(toMillis(true)).toBeNull();
  });
});

describe('unit price', () => {
  const inv = { price: 1000, salePrice: 800, saleStart: NOW - DAY, saleEnd: NOW + DAY };

  it('a sale applies only inside its window and only when it is really cheaper', () => {
    expect(isOnSale(inv, NOW)).toBe(true);
    expect(effectivePrice(inv, NOW)).toBe(800);
    expect(discountPercent(inv, NOW)).toBe(20);

    expect(isOnSale({ ...inv, saleStart: NOW + 1 }, NOW)).toBe(false); // not started
    expect(isOnSale({ ...inv, saleEnd: NOW }, NOW)).toBe(false); // the end instant is already over
    expect(isOnSale({ ...inv, saleStart: NOW }, NOW)).toBe(true); // the start instant counts
    expect(isOnSale({ ...inv, saleStart: null, saleEnd: null }, NOW)).toBe(true); // open-ended sale
    expect(isOnSale({ ...inv, salePrice: 1000 }, NOW)).toBe(false); // equal price is not a sale
    expect(isOnSale({ ...inv, salePrice: 1200 }, NOW)).toBe(false); // a higher "sale" price is not a sale
    expect(isOnSale({ ...inv, salePrice: null }, NOW)).toBe(false);
    expect(isOnSale(null, NOW)).toBe(false);
    expect(effectivePrice({ ...inv, saleEnd: NOW - 1 }, NOW)).toBe(1000);
    expect(discountPercent({ price: 0, salePrice: 0 }, NOW)).toBe(0);
    expect(
      discountPercent({ price: 999, salePrice: 666, saleStart: null, saleEnd: null }, NOW),
    ).toBe(33); // whole percent
  });

  it('accepts Firestore-style timestamps for the sale window', () => {
    const ts = (ms: number) => ({ toMillis: () => ms });
    expect(
      isOnSale({ price: 10, salePrice: 5, saleStart: ts(NOW - 1), saleEnd: ts(NOW + 1) }, NOW),
    ).toBe(true);
  });
});

describe('stock', () => {
  it('available quantity: untracked and backorder are unlimited, reservations reduce stock, inactive is zero', () => {
    expect(availableQty(null)).toBe(0);
    expect(availableQty({ active: false, track: true, stock: 9 })).toBe(0);
    expect(availableQty({ track: false, stock: 0 })).toBe(Infinity);
    expect(availableQty({ track: true, allowBackorder: true, stock: 0 })).toBe(Infinity);
    expect(availableQty({ track: true, stock: 10, reserved: 3 })).toBe(7);
    expect(availableQty({ track: true, stock: 2, reserved: 5 })).toBe(0); // never negative
  });

  it('the per-order limit is the smallest of the product limit, the global cap (50) and the stock', () => {
    expect(maxOrderQty({ track: true, stock: 100, reserved: 0 })).toBe(50);
    expect(maxOrderQty({ track: true, stock: 100, reserved: 0, maxPerOrder: 3 })).toBe(3);
    expect(maxOrderQty({ track: true, stock: 2, reserved: 0, maxPerOrder: 10 })).toBe(2);
    expect(maxOrderQty({ track: false, maxPerOrder: 80 })).toBe(50);
    expect(maxOrderQty({ track: true, stock: 0, reserved: 0 })).toBe(0);
    expect(maxOrderQty(loose({ track: false, maxPerOrder: '5' }))).toBe(50); // not a number → ignored
  });

  it('stock states: unavailable, in stock, low, out, backorder', () => {
    expect(stockState(null)).toBe('unavailable');
    expect(stockState({ active: false })).toBe('unavailable');
    expect(stockState({ track: false })).toBe('in_stock');
    expect(stockState({ track: true, stock: 50, reserved: 0 })).toBe('in_stock');
    expect(stockState({ track: true, stock: 5, reserved: 0 })).toBe('low'); // default threshold is 5
    expect(stockState({ track: true, stock: 6, reserved: 0 })).toBe('in_stock');
    expect(stockState({ track: true, stock: 8, reserved: 0, lowStockThreshold: 10 })).toBe('low'); // own threshold wins
    expect(stockState({ track: true, stock: 5, reserved: 5 })).toBe('out');
    expect(stockState({ track: true, stock: 0, reserved: 0, allowBackorder: true })).toBe(
      'backorder',
    );
  });
});

describe('coupons', () => {
  it('discount: percent floors and respects the cap, fixed never exceeds the goods, free shipping is not a discount', () => {
    expect(couponDiscount(null, 1000)).toBe(0);
    expect(couponDiscount({ type: 'percent', value: 10 }, 999)).toBe(99); // floor(99.9)
    expect(couponDiscount({ type: 'percent', value: 50, maxDiscount: 100 }, 1000)).toBe(100);
    expect(couponDiscount({ type: 'percent', value: 5, maxDiscount: 100 }, 1000)).toBe(50); // under the cap → untouched
    expect(couponDiscount({ type: 'percent', value: 100, maxDiscount: null }, 321)).toBe(321);
    expect(couponDiscount({ type: 'fixed', value: 200 }, 1000)).toBe(200);
    expect(couponDiscount({ type: 'fixed', value: 500 }, 300)).toBe(300); // cannot make the goods negative
    expect(couponDiscount({ type: 'fixed', value: 300 }, 300)).toBe(300);
    expect(couponDiscount({ type: 'free_shipping', value: 0 }, 1000)).toBe(0);
  });

  it('which lines a coupon covers: everything, chosen products, chosen categories, minus sale items when asked', () => {
    const line = { productId: 'p1', categoryId: 'c1', unitPrice: 90, regularPrice: 100 };
    const full = { productId: 'p2', categoryId: 'c2', unitPrice: 50, regularPrice: 50 };
    expect(lineEligible(line, null)).toBe(false);
    expect(lineEligible(line, { appliesTo: 'all' })).toBe(true);
    expect(lineEligible(line, { appliesTo: 'products', productIds: ['p1'] })).toBe(true);
    expect(lineEligible(line, { appliesTo: 'products', productIds: ['p9'] })).toBe(false);
    expect(lineEligible(line, { appliesTo: 'categories', categoryIds: ['c1'] })).toBe(true);
    expect(lineEligible(line, { appliesTo: 'categories', categoryIds: ['c9'] })).toBe(false);
    expect(lineEligible(line, { appliesTo: 'categories' })).toBe(false); // missing list = nothing
    expect(
      lineEligible(
        { ...line, categoryId: undefined },
        { appliesTo: 'categories', categoryIds: ['c1'] },
      ),
    ).toBe(false);
    expect(lineEligible(line, { appliesTo: 'all', excludeSaleItems: true })).toBe(false); // a discounted line is excluded
    expect(lineEligible(full, { appliesTo: 'all', excludeSaleItems: true })).toBe(true);
    expect(lineEligible(line, loose({ appliesTo: 'whatever' }))).toBe(false); // unknown scope covers nothing
  });

  it('eligibility gives one precise reason, checked in a fixed order', () => {
    const c = {
      active: true,
      minOrder: 500,
      usageLimit: 10,
      usedCount: 3,
      perCustomerLimit: 1,
      customerIds: [] as string[],
    };
    expect(checkCoupon(c, { subtotal: 600, uid: 'u', nowMs: NOW })).toEqual({ ok: true });
    expect(checkCoupon(null, { subtotal: 600 })).toEqual({ ok: false, reason: 'not_found' });
    expect(checkCoupon({ ...c, active: false }, { subtotal: 600, nowMs: NOW })).toMatchObject({
      reason: 'inactive',
    });
    expect(
      checkCoupon(loose({ ...c, active: 'yes' }), { subtotal: 600, nowMs: NOW }),
    ).toMatchObject({ reason: 'inactive' }); // only a real true counts
    expect(checkCoupon({ ...c, startsAt: NOW + 1 }, { subtotal: 600, nowMs: NOW })).toMatchObject({
      reason: 'not_started',
    });
    expect(checkCoupon({ ...c, endsAt: NOW }, { subtotal: 600, nowMs: NOW })).toMatchObject({
      reason: 'expired',
    });
    expect(checkCoupon(c, { subtotal: 499, nowMs: NOW })).toEqual({
      ok: false,
      reason: 'min_order',
      min: 500,
    });
    expect(
      checkCoupon({ ...c, customerIds: ['other'] }, { subtotal: 600, uid: 'u', nowMs: NOW }),
    ).toMatchObject({ reason: 'customer_only' });
    expect(
      checkCoupon({ ...c, customerIds: ['other'] }, { subtotal: 600, uid: null, nowMs: NOW }),
    ).toMatchObject({ reason: 'customer_only' });
    expect(
      checkCoupon({ ...c, customerIds: ['u'] }, { subtotal: 600, uid: 'u', nowMs: NOW }),
    ).toMatchObject({ ok: true });
    expect(checkCoupon({ ...c, usedCount: 10 }, { subtotal: 600, nowMs: NOW })).toMatchObject({
      reason: 'usage_limit',
    });
    expect(checkCoupon(c, { subtotal: 600, nowMs: NOW, usedByUser: 1 })).toMatchObject({
      reason: 'per_customer_limit',
    });
    expect(
      checkCoupon(
        { ...c, usageLimit: null, perCustomerLimit: null, usedCount: 999 },
        { subtotal: 600, nowMs: NOW, usedByUser: 99 },
      ),
    ).toMatchObject({ ok: true }); // null = unlimited
  });
});

describe('shipping', () => {
  it('the zone fee, free from the threshold, nothing without a zone', () => {
    expect(baseShipping(null, 1000)).toBe(0);
    expect(baseShipping({ fee: 120, freeOver: null }, 100_000)).toBe(120);
    expect(baseShipping({ fee: 120, freeOver: 2000 }, 1999)).toBe(120);
    expect(baseShipping({ fee: 120, freeOver: 2000 }, 2000)).toBe(0); // the threshold itself is free
    expect(freeShippingGap(null, 5)).toBeNull();
    expect(freeShippingGap({ fee: 1, freeOver: null }, 5)).toBeNull();
    expect(freeShippingGap({ fee: 1, freeOver: 2000 }, 1500)).toBe(500);
    expect(freeShippingGap({ fee: 1, freeOver: 2000 }, 2500)).toBe(0);
  });

  it('zones match by district and skip inactive ones', () => {
    const zones = [
      { id: 'a', fee: 1, districts: ['Dhaka'], active: false },
      { id: 'b', fee: 1, districts: ['Dhaka', 'Gazipur'], active: true },
      { id: 'c', fee: 1, districts: ['Sirajganj'] },
    ];
    expect(zoneForDistrict(zones, 'Dhaka')?.id).toBe('b'); // an inactive zone is skipped
    expect(zoneForDistrict(zones, 'Sirajganj')?.id).toBe('c'); // active defaults to on
    expect(zoneForDistrict(zones, 'Bandarban')).toBeNull();
    expect(zoneForDistrict(null, 'Dhaka')).toBeNull();
  });
});

describe('computeTotals', () => {
  const L = (
    productId: string,
    unitPrice: number,
    qty: number,
    regularPrice = unitPrice,
  ): PricedLine => ({
    productId,
    categoryId: 'c1',
    unitPrice,
    regularPrice,
    qty,
  });
  const ZONE = { fee: 100, freeOver: 3000 };
  const coupon = (
    c: Partial<CouponRules> & Pick<CouponRules, 'type' | 'appliesTo'>,
  ): CouponRules => ({ code: 'X', active: true, value: 0, minOrder: 0, ...c });

  it('without a coupon: lines add up, shipping follows the goods total', () => {
    const r = computeTotals({ lines: [L('p1', 250, 2), L('p2', 100, 1)], zone: ZONE, nowMs: NOW });
    expect(r.totals).toEqual({
      subtotal: 600,
      eligibleSubtotal: 0,
      discount: 0,
      shipping: 100,
      tax: 0,
      total: 700,
    });
    expect(r.lines.map((l) => l.lineTotal)).toEqual([500, 100]);
    expect(r.coupon).toEqual({ ok: false, reason: 'none' });
    expect(r.appliedCoupon).toBeNull();
    const big = computeTotals({ lines: [L('p1', 3000, 1)], zone: ZONE, nowMs: NOW });
    expect(big.totals.shipping).toBe(0);
    expect(big.totals.total).toBe(3000);
  });

  it('percent coupon: only eligible lines are discounted, and free shipping is judged after the discount', () => {
    const c = coupon({
      code: 'TEN',
      type: 'percent',
      value: 10,
      appliesTo: 'products',
      productIds: ['p1'],
    });
    const r = computeTotals({
      lines: [L('p1', 1000, 2), L('p2', 1000, 1)],
      coupon: c,
      zone: ZONE,
      nowMs: NOW,
      uid: 'u',
    });
    expect(r.totals).toEqual({
      subtotal: 3000,
      eligibleSubtotal: 2000,
      discount: 200,
      shipping: 100,
      tax: 0,
      total: 2900,
    });
    expect(r.coupon.ok).toBe(true);
    expect(r.appliedCoupon).toBe(c);
    expect(r.totals.total).toBe(r.totals.subtotal - r.totals.discount + r.totals.shipping);
  });

  it('free-shipping coupon: no discount, no shipping fee', () => {
    const r = computeTotals({
      lines: [L('p1', 400, 1)],
      coupon: coupon({ code: 'SHIP', type: 'free_shipping', appliesTo: 'all' }),
      zone: ZONE,
      nowMs: NOW,
    });
    expect(r.totals).toEqual({
      subtotal: 400,
      eligibleSubtotal: 400,
      discount: 0,
      shipping: 0,
      tax: 0,
      total: 400,
    });
  });

  it('a coupon that cannot be used leaves the totals untouched and says why', () => {
    const base = coupon({ type: 'fixed', value: 50, appliesTo: 'products', productIds: ['zzz'] });
    const none = computeTotals({ lines: [L('p1', 400, 1)], coupon: base, zone: ZONE, nowMs: NOW });
    expect(none.coupon).toMatchObject({ reason: 'no_eligible_items' });
    expect(none.totals.discount).toBe(0);
    expect(none.appliedCoupon).toBeNull();

    const expired = computeTotals({
      lines: [L('p1', 400, 1)],
      coupon: { ...base, appliesTo: 'all', endsAt: NOW - 1 },
      zone: ZONE,
      nowMs: NOW,
    });
    expect(expired.coupon).toMatchObject({ reason: 'expired' });
    expect(expired.totals.total).toBe(500);
  });

  it('a fixed coupon larger than the eligible goods never produces a negative total', () => {
    const r = computeTotals({
      lines: [L('p1', 300, 1)],
      coupon: coupon({ code: 'BIG', type: 'fixed', value: 9999, appliesTo: 'all' }),
      zone: { fee: 0, freeOver: null },
      nowMs: NOW,
    });
    expect(r.totals.discount).toBe(300);
    expect(r.totals.total).toBe(0);
  });

  it('sale items are excluded when the coupon says so, and the exclusion changes the discount', () => {
    const c = coupon({ type: 'percent', value: 10, appliesTo: 'all', excludeSaleItems: true });
    const r = computeTotals({
      lines: [L('p1', 900, 1, 1000), L('p2', 500, 1)],
      coupon: c,
      zone: { fee: 0 },
      nowMs: NOW,
    });
    expect(r.totals.eligibleSubtotal).toBe(500);
    expect(r.totals.discount).toBe(50);
  });
});
