import { describe, expect, it, vi } from 'vitest';
import { MemoryRateLimitStore } from '@/lib/security/rate-limit';
import {
  handlePlaceOrder,
  handleQuote,
  type CustomerSession,
  type PlaceOrderHandlerDeps,
} from './handler';
import { MemoryOrderStore } from './testing/memory-store';

const NOW = Date.UTC(2026, 5, 1, 6, 0, 0);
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
  s.seed('inventory/p1', {
    active: true,
    productId: 'p1',
    variantId: null,
    categoryId: 'c1',
    sku: 'S1',
    price: 1000,
    track: true,
    stock: 2,
    reserved: 0,
  });
  s.seed('users/u1', {});
  return s;
}
const deps = (
  store = shop(),
  over: Partial<PlaceOrderHandlerDeps> = {},
): PlaceOrderHandlerDeps => ({
  store,
  nowMs: () => NOW,
  newOrderNumber: () => `SV-260601-H${String((counter += 1)).padStart(5, '0')}`,
  limiter: new MemoryRateLimitStore(),
  ...over,
});
const session: CustomerSession = { uid: 'u1', email: 'rahim@example.com' };
const form = {
  name: 'Rahim Uddin',
  phone: '01712345678',
  district: 'Sirajganj',
  line1: 'House 12, Road 3',
  method: 'cod',
};
const body = (over: Record<string, unknown> = {}) => ({
  lines: [{ key: 'p1', qty: 1, name: 'Mug' }],
  form,
  ...over,
});

describe('handlePlaceOrder', () => {
  it('a signed-in customer with a valid cart gets a minimal confirmation (the totals, never the stored document)', async () => {
    const store = shop();
    const r = await handlePlaceOrder(deps(store), session, body());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      ok: true,
      totals: { subtotal: 1000, shipping: 100, total: 1100 },
      replayed: false,
    });
    expect(r.body).not.toHaveProperty('order');
    expect(store.paths('orders/')).toHaveLength(1);
  });

  it('the customer is the VERIFIED session, whatever the body claims; money fields in the body are ignored', async () => {
    const store = shop();
    const evil = body({
      uid: 'attacker',
      userId: 'attacker',
      totals: { total: 1 },
      lines: [{ key: 'p1', qty: 1, unitPrice: 1, price: 1, lineTotal: 1 }],
    });
    const r = await handlePlaceOrder(deps(store), session, evil);
    expect(r.status).toBe(200);
    expect(r.body['totals']).toMatchObject({ total: 1100 });
    const saved = store.peek(`orders/${String(r.body['orderNumber'])}`);
    expect(saved?.['userId']).toBe('u1');
    expect(saved?.['items']).toMatchObject({ p1: { unitPrice: 1000, lineTotal: 1000 } });
  });

  it('no session → 401 and nothing is read or written', async () => {
    const store = shop();
    const before = store.snapshot();
    expect(await handlePlaceOrder(deps(store), null, body())).toEqual({
      status: 401,
      body: { ok: false, code: 'auth' },
    });
    expect(store.snapshot()).toBe(before);
  });

  it('malformed bodies are 400', async () => {
    for (const bad of [
      null,
      {},
      { lines: [], form },
      { lines: [{ key: 'p1', qty: 0 }], form },
      { lines: [{ key: '../x', qty: 1 }], form },
      { lines: [{ key: 'p1', qty: 1.5 }], form },
      { lines: [{ key: 'p1', qty: 1 }] },
      'text',
    ]) {
      expect((await handlePlaceOrder(deps(), session, bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('an invalid checkout form is 422 with the field codes (so the page can mark the right inputs)', async () => {
    const r = await handlePlaceOrder(
      deps(),
      session,
      body({ form: { ...form, phone: '123', method: 'bkash' } }),
    );
    expect(r).toEqual({
      status: 422,
      body: {
        ok: false,
        code: 'invalid_form',
        fields: { phone: 'phone', trxId: 'trx', senderNumber: 'sender' },
      },
    });
  });

  it('flooding is throttled per customer', async () => {
    const d = deps();
    let last = await handlePlaceOrder(d, session, null);
    for (let i = 0; i < 12; i += 1) last = await handlePlaceOrder(d, session, null);
    expect(last.status).toBe(429);
    expect(last.body['code']).toBe('rate_limited');
    expect(Number(last.body['retryAfterSeconds'])).toBeGreaterThan(0);
    expect((await handlePlaceOrder(d, { uid: 'someone-else', email: null }, null)).status).toBe(
      400,
    ); // another customer is unaffected
  });

  it('every refusal maps to a precise status and carries only safe details', async () => {
    const store = shop();
    const r1 = await handlePlaceOrder(
      deps(store),
      session,
      body({ lines: [{ key: 'p1', qty: 3 }] }),
    );
    expect(r1).toEqual({
      status: 409,
      body: { ok: false, code: 'stock', key: 'p1', available: 2 },
    });

    const cool = shop();
    cool.seed('users/u1', { lastOrderAt: new Date(NOW - 4_000) });
    expect(await handlePlaceOrder(deps(cool), session, body())).toEqual({
      status: 429,
      body: { ok: false, code: 'cooldown', retryAfterSeconds: 11 },
    });

    const restricted = shop();
    restricted.seed('users/u1', { restricted: true });
    expect((await handlePlaceOrder(deps(restricted), session, body())).status).toBe(403);

    const changed = await handlePlaceOrder(deps(), session, body({ expectTotal: 5 }));
    expect(changed).toEqual({ status: 409, body: { ok: false, code: 'changed' } });
  });

  it('a malformed SHOP document: the customer learns only that it cannot be ordered now; the owner finds where in the server log', async () => {
    const store = shop();
    store.seed('inventory/p1', {
      active: true,
      productId: 'p1',
      variantId: null,
      price: 'oops-secret-ish',
      track: false,
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await handlePlaceOrder(deps(store), session, body());
    expect(r).toEqual({ status: 503, body: { ok: false, code: 'data' } });
    expect(JSON.stringify(r)).not.toContain('inventory/p1');
    expect(String(log.mock.calls[0]?.[1])).toContain('inventory/p1');
    expect(String(log.mock.calls[0]?.[1])).not.toContain('secret-ish');
  });

  it('an unexpected failure is a 500 that leaks nothing', async () => {
    const store = shop();
    const boom = {
      ...store,
      listZones: () => Promise.reject(new Error('db password is hunter2')),
      runTransaction: store.runTransaction.bind(store),
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await handlePlaceOrder(deps(boom as unknown as MemoryOrderStore), session, body());
    expect(r).toEqual({ status: 500, body: { ok: false, code: 'server_error' } });
    expect(JSON.stringify(log.mock.calls)).not.toContain('hunter2');
  });
});

describe('handleQuote', () => {
  const qdeps = (store = shop()) => ({
    store,
    nowMs: () => NOW,
    limiter: new MemoryRateLimitStore(),
  });
  const cart = { lines: [{ key: 'p1', qty: 1 }], district: 'Sirajganj' };

  it('a GUEST can ask for a quote (the cart is visible before sign-in)', async () => {
    const r = await handleQuote(qdeps(), null, '203.0.113.9', cart);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      ok: true,
      orderable: true,
      totals: { subtotal: 1000, shipping: 100, total: 1100 },
    });
  });

  it('a quote is a pure read — nothing is written', async () => {
    const store = shop();
    const before = store.snapshot();
    await handleQuote(qdeps(store), session, 'u1', cart);
    expect(store.snapshot()).toBe(before);
  });

  it('malformed bodies are 400; the cart size is bounded', async () => {
    for (const bad of [
      null,
      {},
      { lines: 'x' },
      { lines: [{ key: 'p1', qty: 0 }] },
      { lines: [{ key: 'a b', qty: 1 }] },
      { lines: Array.from({ length: 61 }, (_, i) => ({ key: `k${i}`, qty: 1 })) },
    ]) {
      expect(
        (await handleQuote(qdeps(), null, 'ip', bad)).status,
        JSON.stringify(bad).slice(0, 40),
      ).toBe(400);
    }
  });

  it('is rate-limited per caller', async () => {
    const d = qdeps();
    let last = await handleQuote(d, null, 'ip-1', cart);
    for (let i = 0; i < 90; i += 1) last = await handleQuote(d, null, 'ip-1', cart);
    expect(last.status).toBe(429);
    expect((await handleQuote(d, null, 'ip-2', cart)).status).toBe(200);
  });

  it('a malformed shop document is a 503 that leaks nothing; an unexpected failure is a 500', async () => {
    const store = shop();
    store.seed('inventory/p1', {
      active: true,
      productId: 'p1',
      variantId: null,
      price: 'oops-secret-ish',
      track: false,
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await handleQuote(qdeps(store), null, 'ip', cart)).toEqual({
      status: 503,
      body: { ok: false, code: 'data' },
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-ish');
    const broken = {
      ...qdeps(),
      store: {
        ...store,
        getAll: () => Promise.reject(new Error('db password is hunter2')),
        listZones: () => Promise.resolve([]),
        runTransaction: store.runTransaction.bind(store),
      },
    };
    expect(
      await handleQuote(broken as unknown as ReturnType<typeof qdeps>, null, 'ip2', cart),
    ).toEqual({ status: 500, body: { ok: false, code: 'server_error' } });
    expect(JSON.stringify(log.mock.calls)).not.toContain('hunter2');
  });
});
