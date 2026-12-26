import { describe, expect, it } from 'vitest';
import { increment, SERVER_TIME } from '@/features/orders/write-values';
import { FieldValue, type Firestore } from '@/lib/firebase/admin';
import { createFirestoreOrderStore, toFirestoreData } from './firestore-order-store';

/**
 * The adapter is checked against the REAL Admin SDK value classes (FieldValue) and a fake Firestore for wiring only.
 * It has not been run against a real or emulated database — see docs/modernization/04-VERIFICATION-LOG.md.
 */
function fakeDb() {
  const calls: unknown[][] = [];
  const ref = (path: string) => ({ path });
  const transaction = {
    get: (r: { path: string }) =>
      Promise.resolve({ exists: r.path === 'orders/there', data: () => ({ hello: 'world' }) }),
    set: (r: { path: string }, data: unknown, opts?: unknown) =>
      calls.push(opts ? ['set', r.path, data, opts] : ['set', r.path, data]),
    update: (r: { path: string }, data: unknown) => calls.push(['update', r.path, data]),
    create: (r: { path: string }, data: unknown) => calls.push(['create', r.path, data]),
  };
  const db = {
    doc: ref,
    getAll: (...refs: { path: string }[]) =>
      Promise.resolve(
        refs.map((r) => ({ exists: r.path !== 'missing/doc', data: () => ({ at: r.path }) })),
      ),
    collection: (name: string) => ({
      get: () =>
        Promise.resolve({
          docs: name === 'shippingZones' ? [{ id: 'z1', data: () => ({ name: 'Z' }) }] : [],
        }),
    }),
    runTransaction: <T>(fn: (t: typeof transaction) => Promise<T>) => fn(transaction),
  };
  return { db: db as unknown as Firestore, calls };
}

describe('toFirestoreData', () => {
  it("turns the symbolic values into the Admin SDK's own transforms, at any depth, and leaves the rest alone", () => {
    const out = toFirestoreData({
      at: SERVER_TIME,
      n: increment(3),
      when: new Date(0),
      plain: 'x',
      nested: { at: SERVER_TIME, list: [increment(1), 'y'] },
    }) as Record<string, unknown>;
    expect((out['at'] as FieldValue).isEqual(FieldValue.serverTimestamp())).toBe(true);
    expect((out['n'] as FieldValue).isEqual(FieldValue.increment(3))).toBe(true);
    expect((out['n'] as FieldValue).isEqual(FieldValue.increment(4))).toBe(false);
    expect(out['when']).toEqual(new Date(0));
    expect(out['plain']).toBe('x');
    const nested = out['nested'] as { at: FieldValue; list: [FieldValue, string] };
    expect(nested.at.isEqual(FieldValue.serverTimestamp())).toBe(true);
    expect(nested.list[0].isEqual(FieldValue.increment(1))).toBe(true);
    expect(nested.list[1]).toBe('y');
  });
});

describe('createFirestoreOrderStore', () => {
  it('maps each transaction operation to the right Admin SDK call', async () => {
    const { db, calls } = fakeDb();
    const store = createFirestoreOrderStore(db);
    const result = await store.runTransaction(async (tx) => {
      const there = await tx.get('orders/there');
      const missing = await tx.get('orders/missing');
      tx.set('a/1', { x: 1 });
      tx.merge('users/u1', { lastOrderAt: SERVER_TIME });
      tx.update('inventory/p1', { reserved: increment(2) });
      tx.create('orders/new', { y: 2 });
      return { there, missing };
    });
    expect(result).toEqual({ there: { hello: 'world' }, missing: null });
    expect(calls.map((c) => c.slice(0, 2))).toEqual([
      ['set', 'a/1'],
      ['set', 'users/u1'],
      ['update', 'inventory/p1'],
      ['create', 'orders/new'],
    ]);
    expect(calls[0]).toHaveLength(3); // a plain set has no options …
    expect(calls[1]?.[3]).toEqual({ merge: true }); // … while merge is a set with { merge: true }
    expect(
      ((calls[1]?.[2] as Record<string, FieldValue>)['lastOrderAt'] as FieldValue).isEqual(
        FieldValue.serverTimestamp(),
      ),
    ).toBe(true);
  });

  it('batch-reads documents, in order, with null for the missing ones (and nothing at all for an empty list)', async () => {
    const store = createFirestoreOrderStore(fakeDb().db);
    expect(await store.getAll(['a/1', 'missing/doc', 'b/2'])).toEqual([
      { at: 'a/1' },
      null,
      { at: 'b/2' },
    ]);
    expect(await store.getAll([])).toEqual([]);
  });

  it('lists the shipping zones with their ids', async () => {
    expect(await createFirestoreOrderStore(fakeDb().db).listZones()).toEqual([
      { id: 'z1', data: { name: 'Z' } },
    ]);
  });
});
