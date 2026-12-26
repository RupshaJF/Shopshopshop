import { describe, expect, it } from 'vitest';
import type { OrderError } from './errors';
import { placeOrder, type PlaceOrderDeps } from './place-order';
import { quoteOrder, type QuoteInput, type QuoteResult } from './quote';
import { MemoryOrderStore } from './testing/memory-store';

const NOW = Date.UTC(2026, 5, 1, 6, 0, 0);
const DAY = 86_400_000;
let counter = 0;

function shop(): MemoryOrderStore {
  const s = new MemoryOrderStore(() => NOW);
  s.seed('shippingZones/z1', {
    name: 'Sirajganj',
    districts: ['Sirajganj'],
    fee: 100,
    freeOver: 3000,
    active: true,
  });
  s.seed('shippingZones/zOff', { name: 'Off', districts: ['Bogura'], fee: 1, active: false });
  s.seed('inventory/p1', {
    active: true,
    productId: 'p1',
    variantId: null,
    categoryId: 'c1',
    sku: 'SKU1',
    price: 1000,
    track: true,
    stock: 10,
    reserved: 0,
  });
  s.seed('inventory/p2', {
    active: true,
    productId: 'p2',
    variantId: null,
    categoryId: 'c2',
    price: 500,
    salePrice: 400,
    saleStart: NOW - DAY,
    saleEnd: NOW + DAY,
    track: true,
    stock: 5,
    reserved: 1,
  });
  s.seed('inventory/lim', {
    active: true,
    productId: 'lim',
    variantId: null,
    price: 10,
    track: false,
    maxPerOrder: 3,
  });
  s.seed('inventory/odd', {
    active: true,
    productId: 'something-else',
    variantId: null,
    price: 10,
    track: false,
  });
  s.seed('inventory/p3__v1', {
    active: true,
    productId: 'p3',
    variantId: 'v1',
    categoryId: 'c1',
    price: 250,
    track: false,
  });
  s.seed('users/u1', {});
  s.seed('coupons/SAVE10', {
    active: true,
    type: 'percent',
    value: 10,
    appliesTo: 'all',
    usedCount: 0,
    perCustomerLimit: 2,
  });
  s.seed('coupons/SHIP', {
    active: true,
    type: 'free_shipping',
    value: 0,
    appliesTo: 'all',
    usedCount: 0,
  });
  s.seed('coupons/ONLYU1', {
    active: true,
    type: 'fixed',
    value: 10,
    appliesTo: 'all',
    customerIds: ['u1'],
    usedCount: 0,
  });
  s.seed('coupons/BIG', {
    active: true,
    type: 'fixed',
    value: 10,
    appliesTo: 'all',
    minOrder: 5000,
    usedCount: 0,
  });
  s.seed('coupons/OLD', {
    active: true,
    type: 'fixed',
    value: 10,
    appliesTo: 'all',
    endsAt: NOW - 1,
    usedCount: 0,
  });
  return s;
}
const quote = (
  store: MemoryOrderStore,
  input: Partial<QuoteInput> & Pick<QuoteInput, 'lines'>,
): Promise<QuoteResult> =>
  quoteOrder({ store, nowMs: () => NOW }, { uid: 'u1', district: 'Sirajganj', ...input });

describe('quoteOrder', () => {
  it('a valid cart: prices from the database, stock facts for the steppers, delivery charge and the gap to free delivery', async () => {
    const q = await quote(shop(), {
      lines: [
        { key: 'p1', qty: 2 },
        { key: 'p2', qty: 1 },
      ],
    });
    expect(q.orderable).toBe(true);
    expect(q.issues).toEqual([]);
    expect(q.totals).toEqual({
      subtotal: 2400,
      eligibleSubtotal: 0,
      discount: 0,
      shipping: 100,
      tax: 0,
      total: 2500,
    });
    expect(q.shipping).toEqual({
      zoneId: 'z1',
      zoneName: 'Sirajganj',
      fee: 100,
      freeOver: 3000,
      gapToFree: 600,
    });
    expect(q.lines[0]).toEqual({
      key: 'p1',
      qty: 2,
      status: 'ok',
      unitPrice: 1000,
      regularPrice: 1000,
      lineTotal: 2000,
      onSale: false,
      maxQty: 10,
      available: 10,
      stock: 'in_stock',
    });
    expect(q.lines[1]).toMatchObject({
      key: 'p2',
      status: 'ok',
      unitPrice: 400,
      regularPrice: 500,
      onSale: true,
      maxQty: 4,
      available: 4,
      stock: 'low',
    });
    expect(q.coupon).toBeNull();
  });

  it('reports EVERY problem at once, each with the exact numbers the page needs', async () => {
    const q = await quote(shop(), {
      lines: [
        { key: 'ghost', qty: 1 },
        { key: 'p1', qty: 11 },
        { key: 'p2', qty: 1.5 },
        { key: 'odd', qty: 1 },
        { key: 'lim', qty: 4 },
      ],
    });
    expect(q.orderable).toBe(false);
    expect(q.lines.map((l) => [l.key, l.status])).toEqual([
      ['ghost', 'unavailable'],
      ['p1', 'stock'],
      ['p2', 'qty'],
      ['odd', 'key'],
      ['lim', 'max_per_order'],
    ]);
    expect(q.lines[1]).toMatchObject({ available: 10, maxQty: 10 });
    expect(q.lines[4]).toMatchObject({ maxQty: 3 });
    expect(q.totals.total).toBe(0); // nothing orderable → no totals, and no delivery charge
  });

  it('totals cover only the orderable lines, so the good part of the cart is still priced', async () => {
    const q = await quote(shop(), {
      lines: [
        { key: 'p1', qty: 2 },
        { key: 'ghost', qty: 1 },
      ],
    });
    expect(q.orderable).toBe(false);
    expect(q.totals).toMatchObject({ subtotal: 2000, shipping: 100, total: 2100 });
  });

  it('a repeated line is flagged, and counted once', async () => {
    const q = await quote(shop(), {
      lines: [
        { key: 'p1', qty: 1 },
        { key: 'p1', qty: 2 },
      ],
    });
    expect(q.lines.map((l) => l.status)).toEqual(['ok', 'duplicate']);
    expect(q.totals.subtotal).toBe(1000);
    expect(q.orderable).toBe(false);
  });

  it('a variant keeps its key', async () => {
    const q = await quote(shop(), { lines: [{ key: 'p3__v1', qty: 2 }] });
    expect(q.lines[0]).toMatchObject({
      status: 'ok',
      lineTotal: 500,
      available: null,
      stock: 'in_stock',
    });
  });

  describe('delivery', () => {
    it('no district yet: no zone, no delivery charge', async () => {
      const q = await quoteOrder(
        { store: shop(), nowMs: () => NOW },
        { uid: 'u1', lines: [{ key: 'p1', qty: 1 }] },
      );
      expect(q.shipping).toBeNull();
      expect(q.totals.shipping).toBe(0);
      expect(q.orderable).toBe(true);
    });

    it('a district nobody serves (or a switched-off zone) makes the cart not orderable', async () => {
      for (const district of ['Bandarban', 'Bogura']) {
        const q = await quote(shop(), { district, lines: [{ key: 'p1', qty: 1 }] });
        expect(q.issues, district).toEqual(['no_zone']);
        expect(q.shipping).toBeNull();
        expect(q.orderable).toBe(false);
      }
    });

    it('free delivery: the gap shrinks to zero at the threshold, and a free-shipping coupon removes the question', async () => {
      expect(
        (
          await quote(shop(), {
            lines: [
              { key: 'p1', qty: 2 },
              { key: 'lim', qty: 3 },
            ],
          })
        ).shipping?.gapToFree,
      ).toBe(970); // 3000 − 2030
      const free = await quote(shop(), { lines: [{ key: 'p1', qty: 3 }] });
      expect(free.shipping?.gapToFree).toBe(0);
      expect(free.totals.shipping).toBe(0);
      const coupon = await quote(shop(), { lines: [{ key: 'p1', qty: 1 }], couponCode: 'SHIP' });
      expect(coupon.shipping?.gapToFree).toBeNull();
      expect(coupon.totals).toMatchObject({ shipping: 0, total: 1000 });
    });
  });

  describe('coupons', () => {
    it('applied: the discount is reported, and delivery is judged after it', async () => {
      const q = await quote(shop(), { lines: [{ key: 'p1', qty: 3 }], couponCode: ' save10 ' });
      expect(q.coupon).toEqual({ code: 'SAVE10', applied: true, discount: 300 });
      expect(q.totals).toMatchObject({ subtotal: 3000, discount: 300, shipping: 100, total: 2800 }); // 2700 after the discount is below the free-delivery line
      expect(q.shipping?.gapToFree).toBe(300);
    });

    it('a coupon that cannot be applied says why, without blocking the cart (the customer can drop it)', async () => {
      const cases: [string, string, number | undefined][] = [
        ['NOPE123', 'not_found', undefined],
        ['a', 'not_found', undefined],
        ['OLD', 'expired', undefined],
        ['BIG', 'min_order', 5000],
      ];
      for (const [code, reason, min] of cases) {
        const q = await quote(shop(), { lines: [{ key: 'p1', qty: 1 }], couponCode: code });
        expect(q.coupon, code).toEqual({
          code: code.toUpperCase(),
          applied: false,
          reason,
          ...(min !== undefined ? { min } : {}),
          discount: 0,
        });
        expect(q.orderable, code).toBe(true);
        expect(q.totals.discount).toBe(0);
      }
    });

    it('customer-specific and per-customer rules use who is asking', async () => {
      expect(
        (await quote(shop(), { uid: null, lines: [{ key: 'p1', qty: 1 }], couponCode: 'ONLYU1' }))
          .coupon,
      ).toMatchObject({ applied: false, reason: 'customer_only' });
      expect(
        (await quote(shop(), { lines: [{ key: 'p1', qty: 1 }], couponCode: 'ONLYU1' })).coupon,
      ).toMatchObject({ applied: true, discount: 10 });
      const used = shop();
      used.seed('couponUsage/SAVE10__u1', { code: 'SAVE10', userId: 'u1', count: 2 });
      expect(
        (await quote(used, { lines: [{ key: 'p1', qty: 1 }], couponCode: 'SAVE10' })).coupon,
      ).toMatchObject({ applied: false, reason: 'per_customer_limit' });
    });
  });

  it('empty and oversized carts are flagged', async () => {
    const empty = await quote(shop(), { lines: [] });
    expect(empty).toMatchObject({ issues: ['empty'], orderable: false, totals: { total: 0 } });
    const store = shop();
    const lines = Array.from({ length: 31 }, (_, i) => {
      store.seed(`inventory/q${i}`, {
        active: true,
        productId: `q${i}`,
        variantId: null,
        price: 10,
        track: false,
      });
      return { key: `q${i}`, qty: 1 };
    });
    const big = await quote(store, { lines });
    expect(big.issues).toEqual(['too_many_lines']);
    expect(big.lines.every((l) => l.status === 'ok')).toBe(true);
    expect(big.orderable).toBe(false);
  });

  it('is a pure read: nothing in the database changes', async () => {
    const store = shop();
    const before = store.snapshot();
    await quote(store, { lines: [{ key: 'p1', qty: 2 }], couponCode: 'SAVE10' });
    expect(store.snapshot()).toBe(before);
    expect(store.commits).toBe(0);
  });

  it('a malformed shop document is a data error naming document and field, not a wrong price', async () => {
    const store = shop();
    store.seed('inventory/bad', {
      active: true,
      productId: 'bad',
      variantId: null,
      price: 'x',
      track: false,
    });
    await expect(quote(store, { lines: [{ key: 'bad', qty: 1 }] })).rejects.toMatchObject({
      code: 'data',
      details: { issues: [{ doc: 'inventory/bad', field: 'price', code: 'invalid_type' }] },
    });
  });
});

/**
 * DIFFERENTIAL TEST — the quote the customer sees and the order the server places must never disagree. For each cart, the same
 * documents are asked both ways: if the order is placed, the quote must have called it orderable with the very same totals; if the order
 * is refused, the quote must already have flagged exactly that problem on exactly that line.
 */
describe('quote ⇄ placeOrder agreement', () => {
  const deps = (store: MemoryOrderStore): PlaceOrderDeps => ({
    store,
    nowMs: () => NOW,
    newOrderNumber: () => `SV-260601-Q${String((counter += 1)).padStart(5, '0')}`,
  });
  const untracked = (s: MemoryOrderStore, n: number) =>
    Array.from({ length: n }, (_, i) => {
      s.seed(`inventory/m${i}`, {
        active: true,
        productId: `m${i}`,
        variantId: null,
        categoryId: 'c1',
        price: 100,
        track: false,
      });
      return { key: `m${i}`, qty: 1 };
    });

  const cases: {
    name: string;
    lines: { key: string; qty: number }[];
    coupon?: string;
    district?: string;
    setup?: (s: MemoryOrderStore) => void;
  }[] = [
    { name: 'plain valid cart', lines: [{ key: 'p1', qty: 2 }] },
    {
      name: 'sale price and a variant',
      lines: [
        { key: 'p2', qty: 2 },
        { key: 'p3__v1', qty: 3 },
      ],
    },
    { name: 'free-delivery threshold', lines: [{ key: 'p1', qty: 3 }] },
    { name: 'more than the stock', lines: [{ key: 'p1', qty: 11 }] },
    { name: 'reservations by others count', lines: [{ key: 'p2', qty: 5 }] },
    { name: 'missing product', lines: [{ key: 'ghost', qty: 1 }] },
    {
      name: 'switched-off product',
      lines: [{ key: 'off', qty: 1 }],
      setup: (s) =>
        s.seed('inventory/off', { active: false, productId: 'off', variantId: null, price: 1 }),
    },
    { name: 'zero quantity', lines: [{ key: 'p1', qty: 0 }] },
    { name: 'fractional quantity', lines: [{ key: 'p1', qty: 1.5 }] },
    { name: 'per-product limit', lines: [{ key: 'lim', qty: 4 }] },
    {
      name: 'global per-line limit',
      lines: [{ key: 'lim', qty: 4 }],
      setup: (s) =>
        s.seed('inventory/lim', {
          active: true,
          productId: 'lim',
          variantId: null,
          price: 10,
          track: false,
        }),
    },
    { name: 'key does not match product', lines: [{ key: 'odd', qty: 1 }] },
    {
      name: 'repeated line',
      lines: [
        { key: 'p1', qty: 1 },
        { key: 'p1', qty: 1 },
      ],
    },
    { name: 'empty cart', lines: [] },
    { name: 'district not served', lines: [{ key: 'p1', qty: 1 }], district: 'Bandarban' },
    { name: 'percent coupon', lines: [{ key: 'p1', qty: 3 }], coupon: 'SAVE10' },
    { name: 'free-shipping coupon', lines: [{ key: 'p1', qty: 1 }], coupon: 'SHIP' },
    { name: 'coupon below minimum', lines: [{ key: 'p1', qty: 1 }], coupon: 'BIG' },
    { name: 'expired coupon', lines: [{ key: 'p1', qty: 1 }], coupon: 'OLD' },
    { name: 'unknown coupon', lines: [{ key: 'p1', qty: 1 }], coupon: 'NOPE123' },
    {
      name: 'coupon for another customer',
      lines: [{ key: 'p1', qty: 1 }],
      coupon: 'FOROTHERS',
      setup: (s) =>
        s.seed('coupons/FOROTHERS', {
          active: true,
          type: 'fixed',
          value: 5,
          appliesTo: 'all',
          customerIds: ['u9'],
          usedCount: 0,
        }),
    },
    { name: 'a bad line AND a coupon', lines: [{ key: 'ghost', qty: 1 }], coupon: 'SAVE10' },
  ];

  it.each(cases)('$name', async (c) => {
    const quoteStore = shop();
    const placeStore = shop();
    c.setup?.(quoteStore);
    c.setup?.(placeStore);
    const district = c.district ?? 'Sirajganj';
    const lines = c.name.startsWith('too many') ? untracked(quoteStore, 31) : c.lines;

    const q = await quoteOrder(
      { store: quoteStore, nowMs: () => NOW },
      { uid: 'u1', lines, district, ...(c.coupon ? { couponCode: c.coupon } : {}) },
    );
    let refusal: OrderError | undefined;
    let placed: Awaited<ReturnType<typeof placeOrder>> | undefined;
    try {
      placed = await placeOrder(deps(placeStore), {
        uid: 'u1',
        customer: { name: 'Rahim', phone: '01712345678' },
        address: { district, line1: 'House 12, Road 3' },
        lines: lines.map((l) => ({ ...l, name: l.key })),
        payment: { method: 'cod' },
        ...(c.coupon ? { couponCode: c.coupon } : {}),
      });
    } catch (e) {
      refusal = e as OrderError;
    }

    if (placed) {
      expect(q.orderable, 'the order was placed, so the quote must have said orderable').toBe(true);
      expect(q.coupon === null || q.coupon.applied).toBe(true);
      expect(q.totals).toEqual(placed.totals);
    } else if (refusal) {
      const code = refusal.code;
      if (['unavailable', 'qty', 'max_per_order', 'stock', 'key'].includes(code)) {
        expect(
          q.lines.find((l) => l.key === refusal?.details.key)?.status,
          `line ${String(refusal.details.key)}`,
        ).toBe(code);
        expect(q.orderable).toBe(false);
      } else if (code === 'duplicate')
        expect(q.lines.some((l) => l.status === 'duplicate')).toBe(true);
      else if (code === 'empty' || code === 'too_many_lines') expect(q.issues).toContain(code);
      else if (code === 'zone') expect(q.issues).toContain('no_zone');
      else if (code === 'coupon')
        expect(q.coupon).toMatchObject({ applied: false, reason: refusal.details.reason });
      else
        throw new Error(
          `placeOrder refused with "${code}", which a quote is not expected to predict`,
        );
    }
  });

  it('too many lines: refused by the order, flagged by the quote', async () => {
    const store = shop();
    const lines = untracked(store, 31);
    const q = await quoteOrder(
      { store, nowMs: () => NOW },
      { uid: 'u1', lines, district: 'Sirajganj' },
    );
    expect(q.issues).toContain('too_many_lines');
    await expect(
      placeOrder(deps(store), {
        uid: 'u1',
        customer: { name: 'R', phone: '01712345678' },
        address: { district: 'Sirajganj', line1: 'House 12, Road 3' },
        lines,
        payment: { method: 'cod' },
      }),
    ).rejects.toMatchObject({ code: 'too_many_lines' });
  });
});
