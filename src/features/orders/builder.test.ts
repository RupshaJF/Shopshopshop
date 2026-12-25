import { describe, expect, it } from 'vitest';
import { buildOrder, type BuildInput, type BuildLine } from './builder';
import type { InventoryDoc, ZoneDoc } from './docs';
import { OrderError } from './errors';
import { isIncrement, isServerTime } from './write-values';

const NOW = Date.UTC(2026, 5, 1, 6, 0, 0);
const ZONE: ZoneDoc = {
  id: 'z1',
  name: 'Sirajganj',
  districts: ['Sirajganj'],
  fee: 100,
  freeOver: 3000,
};
const inv = (over: Record<string, unknown> = {}): InventoryDoc =>
  ({
    productId: 'p1',
    variantId: null,
    categoryId: 'c1',
    sku: 'S1',
    price: 1000,
    track: true,
    stock: 10,
    reserved: 0,
    ...over,
  }) as InventoryDoc;
const L = (
  key: string,
  qty: number,
  i: InventoryDoc | null,
  extra: Partial<BuildLine> = {},
): BuildLine => ({ key, qty, inv: i, ...extra });

function base(over: Partial<BuildInput> = {}): BuildInput {
  return {
    uid: 'u1',
    orderNumber: 'SV-260601-ABC123',
    nowMs: NOW,
    customer: { name: '  Rahim Uddin ', phone: '+880 1712-345678', email: 'r@example.com' },
    address: { district: 'Sirajganj', line1: 'House 12, Road 3' },
    zone: ZONE,
    lines: [L('p1', 2, inv())],
    coupon: null,
    couponUsageCount: null,
    payment: { method: 'cod' },
    ...over,
  };
}

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof OrderError ? e.code : `non-OrderError: ${String(e)}`;
  }
  return undefined;
};

describe('buildOrder — the document and the write set', () => {
  it('the order document has exactly the legacy schema-v2 keys (existing admin tools and reports keep working)', () => {
    const { order } = buildOrder(base());
    expect(Object.keys(order).sort()).toEqual([
      'address',
      'couponCode',
      'createdAt',
      'customer',
      'itemOrder',
      'items',
      'notes',
      'orderNumber',
      'payment',
      'schemaVersion',
      'status',
      'totals',
      'updatedAt',
      'userId',
      'zoneId',
      'zoneName',
    ]);
    expect(Object.keys(order.items['p1'] ?? {}).sort()).toEqual([
      'categoryId',
      'image',
      'lineTotal',
      'name',
      'productId',
      'qty',
      'regularPrice',
      'sku',
      'unitPrice',
      'variantId',
      'variantLabel',
    ]);
    expect(isServerTime(order.createdAt) && isServerTime(order.updatedAt)).toBe(true);
  });

  it('the write set, in the order the legacy builder produced it', () => {
    const coupon = {
      code: 'SAVE10',
      active: true,
      type: 'percent' as const,
      value: 10,
      appliesTo: 'all' as const,
      usedCount: 0,
    };
    const fresh = buildOrder(
      base({
        lines: [L('p1', 2, inv()), L('p2', 1, inv({ productId: 'p2', track: false }))],
        coupon,
        payment: { method: 'bkash', trxId: 'abc123', senderNumber: '01812345678' },
      }),
    );
    expect(fresh.ops.map((o) => `${o.op} ${o.path}`)).toEqual([
      'update inventory/p1',
      'update inventory/p2',
      'update coupons/SAVE10',
      'set couponUsage/SAVE10__u1',
      'create paymentTrx/ABC123',
      'merge users/u1',
      'create orders/SV-260601-ABC123',
    ]);
    const reserve = fresh.ops[0]?.data['reserved'];
    expect(isIncrement(reserve) && reserve.by).toBe(2);
    expect(fresh.ops[1]?.data).not.toHaveProperty('reserved'); // untracked: nothing to reserve

    const again = buildOrder(base({ coupon, couponUsageCount: 1 }));
    expect(again.ops.find((o) => o.path === 'couponUsage/SAVE10__u1')).toMatchObject({
      op: 'update',
      data: { count: 2 },
    }); // existing counter → update
  });

  it('is a pure function: same input, same output', () => {
    expect(buildOrder(base())).toEqual(buildOrder(base()));
  });

  it('normalises and clips what the customer typed', () => {
    const { order } = buildOrder(
      base({
        customer: { name: `  ${'N'.repeat(200)} `, phone: '০১৭১২৩৪৫৬৭৮' },
        address: {
          district: 'Sirajganj',
          line1: ` ${'L'.repeat(900)} `,
          notes: 'x'.repeat(900),
          phone: '01912345678',
          area: 'a'.repeat(500),
        },
        note: 'n'.repeat(900),
      }),
    );
    // like the legacy builder, text is cut to its limit first and trimmed afterwards (the two leading spaces used up part of the 80)
    expect(order.customer.name).toHaveLength(78);
    expect(order.customer.phone).toBe('01712345678');
    expect(order.address).toMatchObject({ phone: '01912345678', name: 'N'.repeat(78) });
    expect(order.address.line1).toHaveLength(299); // clipped to 300 characters first, then trimmed of the leading space
    expect(order.address.notes).toHaveLength(200);
    expect(order.address.area).toHaveLength(80);
    expect(order.notes.customer).toHaveLength(300);
  });

  it('the delivery phone falls back to the customer phone', () => {
    expect(buildOrder(base()).order.address.phone).toBe('01712345678');
  });

  it('a line is never nameless: the cart name, else the SKU, else the key', () => {
    const named = buildOrder(base({ lines: [L('p1', 1, inv(), { name: 'Cotton shirt' })] })).order
      .items['p1'];
    const sku = buildOrder(base({ lines: [L('p1', 1, inv({ sku: 'SKU-9' }))] })).order.items['p1'];
    const key = buildOrder(base({ lines: [L('p1', 1, inv({ sku: null }))] })).order.items['p1'];
    expect([named?.name, sku?.name, key?.name]).toEqual(['Cotton shirt', 'SKU-9', 'p1']);
  });

  it('image references from the cart are sanitised', () => {
    const image = (value: string): string | undefined =>
      buildOrder(base({ lines: [L('p1', 1, inv(), { image: value })] })).order.items['p1']?.image;
    expect(image('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(image('gallery/a.webp')).toBe('/gallery/a.webp');
    for (const bad of [
      'javascript:alert(1)',
      'data:image/png;base64,AA',
      '//evil.com/x.png',
      'file:///etc/passwd',
    ])
      expect(image(bad), bad).toBe('');
  });

  it('an empty-string variantId means "no variant" — the key must then be the bare product id', () => {
    expect(() => buildOrder(base({ lines: [L('p1', 1, inv({ variantId: '' }))] }))).not.toThrow();
    expect(code(() => buildOrder(base({ lines: [L('p1__', 1, inv({ variantId: '' }))] })))).toBe(
      'key',
    );
  });
});

describe('buildOrder — refusals (first problem wins, in the legacy order)', () => {
  it.each<[string, Partial<BuildInput>, string]>([
    ['no user', { uid: '' }, 'auth'],
    ['bad order number', { orderNumber: 'nope' }, 'order_number'],
    ['no lines', { lines: [] }, 'empty'],
    ['inactive zone', { zone: { ...ZONE, active: false } }, 'zone'],
    [
      'district outside the zone',
      { address: { district: 'Dhaka', line1: 'x'.repeat(10) } },
      'zone',
    ],
    ['bad customer phone', { customer: { name: 'A', phone: '12' } }, 'phone'],
    ['unknown payment method', { payment: { method: 'cheque' } }, 'method'],
    ['bKash without TrxID', { payment: { method: 'bkash', senderNumber: '01812345678' } }, 'trx'],
    ['bKash without sender', { payment: { method: 'nagad', trxId: 'ABC123' } }, 'sender'],
  ])('%s', (_label, over, expected) => {
    expect(code(() => buildOrder(base(over)))).toBe(expected);
  });

  it('line problems carry the line key and the limit', () => {
    expect(() => buildOrder(base({ lines: [L('p1', 99, inv({ track: false }))] }))).toThrowError(
      expect.objectContaining({ code: 'max_per_order', details: { key: 'p1', max: 50 } }) as Error,
    );
    expect(() => buildOrder(base({ lines: [L('p1', 11, inv())] }))).toThrowError(
      expect.objectContaining({ code: 'stock', details: { key: 'p1', available: 10 } }) as Error,
    );
    expect(() => buildOrder(base({ lines: [L('ghost', 1, null)] }))).toThrowError(
      expect.objectContaining({ code: 'unavailable', details: { key: 'ghost' } }) as Error,
    );
  });

  it('a coupon that fails explains why, including the minimum', () => {
    const coupon = {
      code: 'BIG',
      active: true,
      type: 'fixed' as const,
      value: 10,
      appliesTo: 'all' as const,
      minOrder: 9999,
    };
    expect(() => buildOrder(base({ coupon }))).toThrowError(
      expect.objectContaining({
        code: 'coupon',
        details: { reason: 'min_order', min: 9999 },
      }) as Error,
    );
  });
});
