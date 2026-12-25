/**
 * Order placement against a store that behaves like Firestore (optimistic transactions, all-or-nothing commits).
 * The scenarios are the legacy Security-Rules order tests (honest orders, attacks, coupons, manual payments, cooldown, restricted
 * accounts) re-expressed against server-side code — plus the cases the old design could not even express: more than 5 lines,
 * concurrent buyers, idempotent retries, and shop documents that are malformed.
 */
import { describe, expect, it } from 'vitest';
import { OrderError, type OrderErrorCode } from './errors';
import { placeOrder, type PlaceOrderDeps, type PlaceOrderInput } from './place-order';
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
  s.seed('shippingZones/z2', {
    name: 'Dhaka',
    districts: ['Dhaka', 'Gazipur'],
    fee: 60,
    active: true,
  });
  s.seed('shippingZones/zOff', {
    name: 'Switched off',
    districts: ['Bogura'],
    fee: 1,
    active: false,
  });
  s.seed('inventory/p1', {
    active: true,
    productId: 'p1',
    variantId: null,
    categoryId: 'c1',
    sku: 'SKU1',
    price: 1000,
    salePrice: null,
    track: true,
    stock: 10,
    reserved: 0,
  });
  s.seed('inventory/p2', {
    active: true,
    productId: 'p2',
    variantId: null,
    categoryId: 'c2',
    sku: 'SKU2',
    price: 500,
    salePrice: 400,
    saleStart: NOW - DAY,
    saleEnd: NOW + DAY,
    track: true,
    stock: 5,
    reserved: 1,
  });
  s.seed('inventory/p3__v1', {
    active: true,
    productId: 'p3',
    variantId: 'v1',
    categoryId: 'c1',
    sku: 'SKU3-V1',
    price: 250,
    track: false,
  });
  s.seed('inventory/p4', {
    active: true,
    productId: 'p4',
    variantId: null,
    categoryId: 'c1',
    price: 300,
    track: true,
    allowBackorder: true,
    stock: 0,
    reserved: 0,
  });
  s.seed('users/u1', { name: 'Rahim' });
  s.seed('users/u2', { name: 'Karim' });
  return s;
}

const deps = (store: MemoryOrderStore, nowMs: () => number = () => NOW): PlaceOrderDeps => ({
  store,
  nowMs,
  newOrderNumber: () => `SV-260601-T${String((counter += 1)).padStart(5, '0')}`,
});

const customer = { name: 'Rahim Uddin', phone: '01712345678', email: 'rahim@example.com' };
const address = { district: 'Sirajganj', line1: 'House 12, Road 3', upazila: 'Sadar' };
const line = (key: string, qty: number, extra: Record<string, string> = {}) => ({
  key,
  qty,
  name: `Name ${key}`,
  ...extra,
});
const input = (over: Partial<PlaceOrderInput> = {}): PlaceOrderInput => ({
  uid: 'u1',
  customer,
  address,
  lines: [line('p1', 2)],
  payment: { method: 'cod' },
  ...over,
});

async function refusal(p: Promise<unknown>): Promise<OrderError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof OrderError) return e;
    throw e;
  }
  throw new Error('expected the order to be refused, but it was placed');
}

/** The order must be refused with `code` AND leave the database exactly as it was. */
async function expectRefused(
  store: MemoryOrderStore,
  i: PlaceOrderInput,
  code: OrderErrorCode,
  details: Record<string, unknown> = {},
  d: PlaceOrderDeps = deps(store),
) {
  const before = store.snapshot();
  const err = await refusal(placeOrder(d, i));
  expect(err.code, err.message).toBe(code);
  expect(err.details).toMatchObject(details);
  expect(store.snapshot(), 'a refused order must not write anything').toBe(before);
  return err;
}

describe('an honest order', () => {
  it('COD, one line: totals are derived from the database, and every consequence is committed together', async () => {
    const store = shop();
    const r = await placeOrder(deps(store), input());
    expect(r.replayed).toBe(false);
    expect(r.totals).toEqual({
      subtotal: 2000,
      eligibleSubtotal: 0,
      discount: 0,
      shipping: 100,
      tax: 0,
      total: 2100,
    });

    const saved = store.peek(`orders/${r.orderNumber}`);
    expect(saved).toMatchObject({
      schemaVersion: 2,
      orderNumber: r.orderNumber,
      userId: 'u1',
      status: 'pending',
      zoneId: 'z1',
      zoneName: 'Sirajganj',
      couponCode: '',
      itemOrder: ['p1'],
      payment: { method: 'cod', status: 'unpaid', trxId: '', senderNumber: '', amountDue: 2100 },
      items: {
        p1: {
          productId: 'p1',
          variantId: null,
          sku: 'SKU1',
          name: 'Name p1',
          unitPrice: 1000,
          regularPrice: 1000,
          qty: 2,
          lineTotal: 2000,
          categoryId: 'c1',
        },
      },
    });
    expect(saved?.['createdAt']).toEqual(new Date(NOW));
    expect(JSON.stringify(saved)).not.toContain('$op'); // no symbolic value ever reaches the database

    expect(store.peek('inventory/p1')).toMatchObject({ reserved: 2, lastOrderId: r.orderNumber });
    expect(store.peek('users/u1')).toMatchObject({ name: 'Rahim', lastOrderAt: new Date(NOW) });
    expect(store.commits).toBe(1);
  });

  it('uses the sale price while the sale runs, and reserves against the remaining stock', async () => {
    const store = shop();
    const r = await placeOrder(deps(store), input({ lines: [line('p2', 2)] }));
    expect(r.totals).toMatchObject({ subtotal: 800, shipping: 100, total: 900 });
    expect(store.peek(`orders/${r.orderNumber}`)).toMatchObject({
      items: { p2: { unitPrice: 400, regularPrice: 500, lineTotal: 800 } },
    });
    expect(store.peek('inventory/p2')?.['reserved']).toBe(3); // 1 already reserved + 2
  });

  it('is no longer limited to 5 lines (that limit existed only because of the Security-Rules budget)', async () => {
    const store = shop();
    const lines = Array.from({ length: 12 }, (_, i) => {
      store.seed(`inventory/q${i + 1}`, {
        active: true,
        productId: `q${i + 1}`,
        variantId: null,
        categoryId: 'c1',
        price: 100,
        track: false,
      });
      return line(`q${i + 1}`, 1);
    });
    const r = await placeOrder(deps(store), input({ lines }));
    expect(r.totals).toMatchObject({ subtotal: 1200, total: 1300 });
    expect(store.commits).toBe(1);
    for (let i = 1; i <= 12; i += 1)
      expect(store.peek(`inventory/q${i}`)?.['lastOrderId']).toBe(r.orderNumber);

    const tooMany = Array.from({ length: 31 }, (_, i) => line(`z${i}`, 1));
    await expectRefused(store, input({ lines: tooMany }), 'too_many_lines', { max: 30 });
  });

  it('a made-to-order product (not stock-tracked) is orderable and never reserves; a variant keeps its key', async () => {
    const store = shop();
    const r = await placeOrder(
      deps(store),
      input({ lines: [line('p3__v1', 3, { variantLabel: 'Red / XL' })] }),
    );
    expect(r.totals).toMatchObject({ subtotal: 750, total: 850 });
    expect(store.peek('inventory/p3__v1')).not.toHaveProperty('reserved');
    expect(store.peek('inventory/p3__v1')?.['lastOrderId']).toBe(r.orderNumber);
    expect(store.peek(`orders/${r.orderNumber}`)).toMatchObject({
      items: { p3__v1: { variantId: 'v1', variantLabel: 'Red / XL', sku: 'SKU3-V1' } },
    });
  });

  it('a back-orderable product may be reserved beyond its stock', async () => {
    const store = shop();
    const r = await placeOrder(deps(store), input({ lines: [line('p4', 4)] }));
    expect(r.totals.subtotal).toBe(1200);
    expect(store.peek('inventory/p4')?.['reserved']).toBe(4);
  });

  it('free shipping from the zone threshold, and the zone is chosen by the SERVER from the district', async () => {
    const store = shop();
    const big = await placeOrder(deps(store), input({ lines: [line('p1', 3)] }));
    expect(big.totals).toMatchObject({ subtotal: 3000, shipping: 0, total: 3000 });
    const dhaka = await placeOrder(
      deps(store),
      input({ uid: 'u2', address: { ...address, district: 'Dhaka' }, lines: [line('p1', 1)] }),
    );
    expect(dhaka.totals.shipping).toBe(60);
    expect(store.peek(`orders/${dhaka.orderNumber}`)).toMatchObject({
      zoneId: 'z2',
      zoneName: 'Dhaka',
    });
  });
});

describe('coupons', () => {
  function withCoupons(): MemoryOrderStore {
    const s = shop();
    s.seed('coupons/SAVE10', {
      active: true,
      type: 'percent',
      value: 10,
      appliesTo: 'all',
      minOrder: 0,
      usedCount: 3,
      usageLimit: 100,
      perCustomerLimit: 2,
    });
    s.seed('coupons/SHIP', {
      active: true,
      type: 'free_shipping',
      value: 0,
      appliesTo: 'all',
      usedCount: 0,
    });
    s.seed('coupons/FIX50', {
      active: true,
      type: 'fixed',
      value: 50,
      appliesTo: 'all',
      usedCount: 0,
    });
    s.seed('coupons/CAT2', {
      active: true,
      type: 'percent',
      value: 50,
      appliesTo: 'categories',
      categoryIds: ['c2'],
      usedCount: 0,
    });
    return s;
  }

  it("percent coupon: discount, shipping judged after the discount, counters and the customer's usage record", async () => {
    const store = withCoupons();
    const r = await placeOrder(deps(store), input({ couponCode: ' save10 ' }));
    expect(r.totals).toEqual({
      subtotal: 2000,
      eligibleSubtotal: 2000,
      discount: 200,
      shipping: 100,
      tax: 0,
      total: 1900,
    });
    expect(store.peek(`orders/${r.orderNumber}`)).toMatchObject({ couponCode: 'SAVE10' });
    expect(store.peek('coupons/SAVE10')).toMatchObject({
      usedCount: 4,
      lastOrderId: r.orderNumber,
    });
    expect(store.peek('couponUsage/SAVE10__u1')).toMatchObject({
      code: 'SAVE10',
      userId: 'u1',
      count: 1,
      lastOrderId: r.orderNumber,
    });
  });

  it('an existing usage record is incremented; the per-customer limit then stops a third use', async () => {
    const store = withCoupons();
    store.seed('couponUsage/SAVE10__u1', { code: 'SAVE10', userId: 'u1', count: 1 });
    await placeOrder(deps(store), input({ couponCode: 'SAVE10' }));
    expect(store.peek('couponUsage/SAVE10__u1')?.['count']).toBe(2);
    const later = deps(store, () => NOW + 60_000); // past the 15 s cooldown
    await expectRefused(
      store,
      input({ couponCode: 'SAVE10' }),
      'coupon',
      { reason: 'per_customer_limit' },
      later,
    );
  });

  it('free shipping, a fixed amount, and a category coupon that only discounts its own category', async () => {
    const ship = await placeOrder(
      deps(withCoupons()),
      input({ lines: [line('p1', 1)], couponCode: 'SHIP' }),
    );
    expect(ship.totals).toEqual({
      subtotal: 1000,
      eligibleSubtotal: 1000,
      discount: 0,
      shipping: 0,
      tax: 0,
      total: 1000,
    });
    const fixed = await placeOrder(
      deps(withCoupons()),
      input({ lines: [line('p1', 1)], couponCode: 'FIX50' }),
    );
    expect(fixed.totals).toMatchObject({ discount: 50, shipping: 100, total: 1050 });
    const cat = await placeOrder(
      deps(withCoupons()),
      input({ lines: [line('p1', 1), line('p2', 1)], couponCode: 'CAT2' }),
    );
    expect(cat.totals).toEqual({
      subtotal: 1400,
      eligibleSubtotal: 400,
      discount: 200,
      shipping: 100,
      tax: 0,
      total: 1300,
    });
  });

  it.each<[string, Record<string, unknown> | null, string, string]>([
    [
      'below the minimum order',
      { active: true, type: 'fixed', value: 10, appliesTo: 'all', minOrder: 5000, usedCount: 0 },
      'min_order',
      'MIN5000',
    ],
    [
      'expired',
      { active: true, type: 'fixed', value: 10, appliesTo: 'all', endsAt: NOW - 1, usedCount: 0 },
      'expired',
      'OLD',
    ],
    [
      'not started yet',
      {
        active: true,
        type: 'fixed',
        value: 10,
        appliesTo: 'all',
        startsAt: NOW + DAY,
        usedCount: 0,
      },
      'not_started',
      'SOON',
    ],
    [
      'switched off',
      { active: false, type: 'fixed', value: 10, appliesTo: 'all', usedCount: 0 },
      'inactive',
      'OFF',
    ],
    [
      'global usage limit reached',
      { active: true, type: 'fixed', value: 10, appliesTo: 'all', usageLimit: 1, usedCount: 1 },
      'usage_limit',
      'LIMIT1',
    ],
    [
      'reserved for other customers',
      {
        active: true,
        type: 'fixed',
        value: 10,
        appliesTo: 'all',
        customerIds: ['someone-else'],
        usedCount: 0,
      },
      'customer_only',
      'ONLYYOU',
    ],
    [
      'no eligible item in the cart',
      {
        active: true,
        type: 'percent',
        value: 10,
        appliesTo: 'products',
        productIds: ['zzz'],
        usedCount: 0,
      },
      'no_eligible_items',
      'NOELIG',
    ],
    ['unknown code', null, 'not_found', 'NOPE123'],
    ['not even a valid code', null, 'not_found', 'a'],
  ])(
    'refused when the coupon is %s — and nothing is written',
    async (_label, doc, reason, code) => {
      const store = shop();
      if (doc) store.seed(`coupons/${code}`, doc);
      const err = await expectRefused(store, input({ couponCode: code }), 'coupon', { reason });
      if (reason === 'min_order') expect(err.details.min).toBe(5000);
    },
  );
});

describe('manual payment (bKash / Nagad)', () => {
  const bkash = (over: Record<string, string> = {}) => ({
    method: 'bkash',
    trxId: 'abc 123-xyz',
    senderNumber: '+8801812345678',
    ...over,
  });

  it('the TrxID is only a claim: the order waits for staff to verify, and the TrxID is reserved to this order', async () => {
    const store = shop();
    const r = await placeOrder(deps(store), input({ payment: bkash() }));
    expect(store.peek(`orders/${r.orderNumber}`)).toMatchObject({
      payment: {
        method: 'bkash',
        status: 'awaiting_verification',
        trxId: 'ABC123XYZ',
        senderNumber: '01812345678',
        amountDue: 2100,
      },
    });
    expect(store.peek('paymentTrx/ABC123XYZ')).toMatchObject({
      orderId: r.orderNumber,
      userId: 'u1',
      method: 'bkash',
    });
  });

  it('a TrxID already attached to another order is refused', async () => {
    const store = shop();
    await placeOrder(deps(store), input({ payment: bkash() }));
    await expectRefused(
      store,
      input({ uid: 'u2', payment: bkash({ trxId: 'ABC123XYZ' }) }),
      'trx_used',
    );
  });

  it.each<[string, Record<string, string>, OrderErrorCode]>([
    ['malformed TrxID', { trxId: 'ab' }, 'trx'],
    ['missing TrxID', { trxId: '' }, 'trx'],
    ['missing sender number', { senderNumber: '' }, 'sender'],
    ['sender number that is not a Bangladeshi mobile', { senderNumber: '123' }, 'sender'],
    ['unknown method', { method: 'paypal' }, 'method'],
    ['no method', { method: '' }, 'method'],
  ])('%s is refused', async (_label, over, code) => {
    await expectRefused(shop(), input({ payment: bkash(over) }), code);
  });

  it('cash on delivery ignores any TrxID that came along', async () => {
    const store = shop();
    const r = await placeOrder(
      deps(store),
      input({ payment: { method: 'cod', trxId: 'LEFTOVER1' } }),
    );
    expect(store.paths('paymentTrx/')).toEqual([]);
    expect(store.peek(`orders/${r.orderNumber}`)).toMatchObject({
      payment: { method: 'cod', trxId: '' },
    });
  });
});

describe('the customer', () => {
  it('a restricted account cannot order', async () => {
    const store = shop();
    store.seed('users/u2', { restricted: true });
    await expectRefused(store, input({ uid: 'u2' }), 'restricted');
  });

  it('cooldown: a second order within 15 seconds is refused with an accurate wait; at exactly 15 seconds it is allowed', async () => {
    const store = shop();
    store.seed('users/u1', { lastOrderAt: new Date(NOW - 5_000) });
    await expectRefused(store, input(), 'cooldown', { retryAfterSeconds: 10 });
    store.seed('users/u1', { lastOrderAt: { toMillis: () => NOW - 15_000 } }); // a Firestore-style Timestamp works too
    await expect(placeOrder(deps(store), input())).resolves.toMatchObject({ replayed: false });
  });

  it('a customer without a users/{uid} record can still order — the record is created (the legacy "profile" failure cannot happen)', async () => {
    const store = shop();
    const r = await placeOrder(deps(store), input({ uid: 'brand-new' }));
    expect(store.peek('users/brand-new')).toEqual({ lastOrderAt: new Date(NOW) });
    expect(store.peek(`orders/${r.orderNumber}`)?.['userId']).toBe('brand-new');
  });

  it('nobody is anonymous', async () => {
    await expectRefused(shop(), input({ uid: '' }), 'auth');
  });
});

describe('what the browser cannot get away with', () => {
  it('more than the available stock → refused with what is left', async () => {
    await expectRefused(shop(), input({ lines: [line('p1', 11)] }), 'stock', {
      key: 'p1',
      available: 10,
    });
  });

  it('reservations by others count: only 4 of p2 are left', async () => {
    await expectRefused(shop(), input({ lines: [line('p2', 5)] }), 'stock', { available: 4 });
  });

  it('per-product limit, global per-line limit, and non-integer / zero quantities', async () => {
    const store = shop();
    store.seed('inventory/lim', {
      active: true,
      productId: 'lim',
      variantId: null,
      price: 10,
      track: false,
      maxPerOrder: 3,
    });
    store.seed('inventory/free', {
      active: true,
      productId: 'free',
      variantId: null,
      price: 10,
      track: false,
    });
    await expectRefused(store, input({ lines: [line('lim', 4)] }), 'max_per_order', {
      key: 'lim',
      max: 3,
    });
    await expectRefused(store, input({ lines: [line('free', 51)] }), 'max_per_order', { max: 50 });
    await expectRefused(store, input({ lines: [line('p1', 0)] }), 'qty');
    await expectRefused(store, input({ lines: [line('p1', 1.5)] }), 'qty');
    await expectRefused(store, input({ lines: [line('p1', -2)] }), 'qty');
  });

  it('a missing or switched-off product is "unavailable"', async () => {
    const store = shop();
    store.seed('inventory/off', { active: false, productId: 'off', variantId: null, price: 10 });
    await expectRefused(store, input({ lines: [line('ghost', 1)] }), 'unavailable', {
      key: 'ghost',
    });
    await expectRefused(store, input({ lines: [line('off', 1)] }), 'unavailable', { key: 'off' });
  });

  it('a cart line whose key does not match its inventory document, or a duplicated line, is refused', async () => {
    const store = shop();
    store.seed('inventory/odd', {
      active: true,
      productId: 'something-else',
      variantId: null,
      price: 10,
      track: false,
    });
    await expectRefused(store, input({ lines: [line('odd', 1)] }), 'key', { key: 'odd' });
    await expectRefused(store, input({ lines: [line('p1', 1), line('p1', 2)] }), 'duplicate');
  });

  it('delivery: a district nobody serves, or a zone that is switched off, is refused', async () => {
    await expectRefused(shop(), input({ address: { ...address, district: 'Bandarban' } }), 'zone');
    await expectRefused(shop(), input({ address: { ...address, district: 'Bogura' } }), 'zone');
  });

  it('phone numbers must be Bangladeshi mobiles', async () => {
    await expectRefused(shop(), input({ customer: { ...customer, phone: '12345' } }), 'phone');
    await expectRefused(shop(), input({ address: { ...address, phone: 'abc' } }), 'phone');
  });

  it('an empty cart is refused', async () => {
    await expectRefused(shop(), input({ lines: [] }), 'empty');
  });

  it('"changed": the customer never pays a total they have not seen', async () => {
    const store = shop();
    await expectRefused(store, input({ expectTotal: 2000 }), 'changed'); // they were shown 2000; the real total is 2100
    const price = shop();
    price.seed('inventory/p1', {
      active: true,
      productId: 'p1',
      variantId: null,
      categoryId: 'c1',
      price: 1200,
      track: true,
      stock: 10,
      reserved: 0,
    });
    await expectRefused(price, input({ expectTotal: 2100 }), 'changed'); // the price moved after the quote
    await expect(placeOrder(deps(shop()), input({ expectTotal: 2100 }))).resolves.toMatchObject({
      totals: { total: 2100 },
    });
  });

  it('the display hints from the cart can never smuggle in an unsafe image or an oversized text', async () => {
    const store = shop();
    const r = await placeOrder(
      deps(store),
      input({
        lines: [
          line('p1', 1, {
            image: 'javascript:alert(1)',
            name: 'N'.repeat(500),
            variantLabel: 'V'.repeat(500),
          }),
        ],
      }),
    );
    const item = (
      store.peek(`orders/${r.orderNumber}`)?.['items'] as Record<string, Record<string, unknown>>
    )['p1'];
    expect(item?.['image']).toBe('');
    expect(String(item?.['name'])).toHaveLength(200);
    expect(String(item?.['variantLabel'])).toHaveLength(120);
  });
});

describe('malformed shop documents', () => {
  it('are reported by document and field — never by value — instead of producing ৳NaN', async () => {
    const store = shop();
    store.seed('inventory/bad', {
      active: true,
      productId: 'bad',
      variantId: null,
      price: '1000-secret-looking',
      track: false,
    });
    const err = await expectRefused(store, input({ lines: [line('bad', 1)] }), 'data');
    expect(err.details.issues).toEqual([
      { doc: 'inventory/bad', field: 'price', code: 'invalid_type' },
    ]);
    expect(JSON.stringify(err.details)).not.toContain('secret-looking');
  });

  it('a broken coupon or zone is named the same way', async () => {
    const store = shop();
    store.seed('coupons/BROKEN', { active: true, value: 5 });
    const coupon = await expectRefused(store, input({ couponCode: 'BROKEN' }), 'data');
    expect(coupon.details.issues?.map((i) => i.field)).toEqual(
      expect.arrayContaining(['type', 'appliesTo']),
    );
    store.seed('shippingZones/z3', { name: 'North', districts: ['Rangpur'], active: true });
    const zone = await expectRefused(
      store,
      input({ address: { ...address, district: 'Rangpur' } }),
      'data',
    );
    expect(zone.details.issues).toEqual([
      { doc: 'shippingZones/z3', field: 'fee', code: 'invalid_type' },
    ]);
  });
});

describe('retries and concurrency (what the legacy design could not guarantee)', () => {
  it('retrying the same order number after a lost response returns the same order and changes nothing', async () => {
    const store = shop();
    const first = await placeOrder(deps(store), input({ orderNumber: 'SV-260601-REPLAY' }));
    const before = store.snapshot();
    const again = await placeOrder(deps(store), input({ orderNumber: 'SV-260601-REPLAY' })); // the cooldown does not block a replay
    expect(first.replayed).toBe(false);
    expect(again).toMatchObject({
      replayed: true,
      orderNumber: 'SV-260601-REPLAY',
      totals: first.totals,
    });
    expect(store.snapshot(), 'the replay wrote nothing').toBe(before);
    expect(store.peek('inventory/p1')?.['reserved']).toBe(2); // reserved once, not twice
  });

  it('an order number that belongs to someone else is never taken over', async () => {
    const store = shop();
    await placeOrder(deps(store), input({ orderNumber: 'SV-260601-OWNED1' }));
    await expectRefused(store, input({ uid: 'u2', orderNumber: 'SV-260601-OWNED1' }), 'conflict');
  });

  it('two buyers race for the last unit: exactly one order, no overselling', async () => {
    const store = shop();
    store.seed('inventory/p1', {
      active: true,
      productId: 'p1',
      variantId: null,
      categoryId: 'c1',
      price: 1000,
      track: true,
      stock: 1,
      reserved: 0,
    });
    const results = await Promise.allSettled([
      placeOrder(deps(store), input({ uid: 'u1', lines: [line('p1', 1)] })),
      placeOrder(deps(store), input({ uid: 'u2', lines: [line('p1', 1)] })),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r) => r.status === 'rejected');
    expect(lost?.status === 'rejected' && (lost.reason as OrderError).code).toBe('stock');
    expect(store.peek('inventory/p1')?.['reserved']).toBe(1);
    expect(store.paths('orders/')).toHaveLength(1);
  });

  it('someone else reserves between our read and our commit: the transaction re-runs on fresh data and refuses', async () => {
    const store = shop();
    store.seed('inventory/p1', {
      active: true,
      productId: 'p1',
      variantId: null,
      categoryId: 'c1',
      price: 1000,
      track: true,
      stock: 2,
      reserved: 0,
    });
    store.beforeCommit = (attempt) => {
      if (attempt === 1)
        store.seed('inventory/p1', {
          active: true,
          productId: 'p1',
          variantId: null,
          categoryId: 'c1',
          price: 1000,
          track: true,
          stock: 2,
          reserved: 1,
        });
    };
    const err = await refusal(placeOrder(deps(store), input({ lines: [line('p1', 2)] })));
    expect(err.code).toBe('stock');
    expect(err.details.available).toBe(1);
    expect(store.retries).toBe(1);
    expect(store.paths('orders/')).toEqual([]);
  });

  it('the delivery charge changes mid-checkout: the order carries the charge that was current at commit', async () => {
    const store = shop();
    store.beforeCommit = (attempt) => {
      if (attempt === 1)
        store.seed('shippingZones/z1', {
          name: 'Sirajganj',
          districts: ['Sirajganj'],
          fee: 150,
          freeOver: 3000,
          active: true,
        });
    };
    const r = await placeOrder(deps(store), input());
    expect(r.totals).toMatchObject({ shipping: 150, total: 2150 });
    expect(store.retries).toBe(1);
  });

  it('one TrxID, two customers, at the same moment: exactly one order claims it', async () => {
    const store = shop();
    const pay = { method: 'bkash', trxId: 'RACE12345', senderNumber: '01812345678' };
    const results = await Promise.allSettled([
      placeOrder(deps(store), input({ uid: 'u1', payment: pay })),
      placeOrder(deps(store), input({ uid: 'u2', payment: pay })),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r) => r.status === 'rejected');
    expect(lost?.status === 'rejected' && (lost.reason as OrderError).code).toBe('trx_used');
    expect(store.paths('paymentTrx/')).toEqual(['paymentTrx/RACE12345']);
    expect(store.peek('inventory/p1')?.['reserved']).toBe(2); // the loser reserved nothing
  });

  it('a coupon with a single use left is redeemed once, not twice', async () => {
    const store = shop();
    store.seed('coupons/LAST1', {
      active: true,
      type: 'fixed',
      value: 10,
      appliesTo: 'all',
      usageLimit: 1,
      usedCount: 0,
    });
    const results = await Promise.allSettled([
      placeOrder(deps(store), input({ uid: 'u1', couponCode: 'LAST1' })),
      placeOrder(deps(store), input({ uid: 'u2', couponCode: 'LAST1' })),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(store.peek('coupons/LAST1')?.['usedCount']).toBe(1);
  });

  it('two tabs of the same customer, two different order numbers: the 15-second cooldown holds even under concurrency', async () => {
    const store = shop();
    const results = await Promise.allSettled([
      placeOrder(deps(store), input()),
      placeOrder(deps(store), input()),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r) => r.status === 'rejected');
    expect(lost?.status === 'rejected' && (lost.reason as OrderError).code).toBe('cooldown');
    expect(store.paths('orders/')).toHaveLength(1);
  });

  it('a double click with the SAME order number places one order and reserves once', async () => {
    const store = shop();
    const results = await Promise.all([
      placeOrder(deps(store), input({ orderNumber: 'SV-260601-DOUBLE' })),
      placeOrder(deps(store), input({ orderNumber: 'SV-260601-DOUBLE' })),
    ]);
    expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
    expect(store.paths('orders/')).toHaveLength(1);
    expect(store.peek('inventory/p1')?.['reserved']).toBe(2);
  });
});
