import 'server-only';
import type { OrderStore, OrderTx } from '@/features/orders/place-order';
import { convertSentinels, type WriteData } from '@/features/orders/write-values';
import { adminDb, FieldValue, type Firestore, type Transaction } from '@/lib/firebase/admin';

/** Symbolic write values → the Admin SDK's own server-timestamp and increment transforms. */
const firestoreValues = {
  serverTime: () => FieldValue.serverTimestamp(),
  increment: (by: number) => FieldValue.increment(by),
};

export function toFirestoreData(data: WriteData): Record<string, unknown> {
  return convertSentinels(data, firestoreValues) as Record<string, unknown>; // a top-level object stays an object
}

function adaptTransaction(db: Firestore, t: Transaction): OrderTx {
  return {
    get: async (path) => {
      const snap = await t.get(db.doc(path));
      return snap.exists ? (snap.data() ?? null) : null;
    },
    set: (path, data) => void t.set(db.doc(path), toFirestoreData(data)),
    merge: (path, data) => void t.set(db.doc(path), toFirestoreData(data), { merge: true }),
    update: (path, data) => void t.update(db.doc(path), toFirestoreData(data)),
    create: (path, data) => void t.create(db.doc(path), toFirestoreData(data)),
  };
}

/**
 * The order store on the real Firestore (Admin SDK). Firestore re-runs the callback when another writer touches a document it read,
 * which is why `placeOrder`'s callback has no side effects.
 * NOTE: exercised in unit tests against a fake Firestore for wiring only; it has not been run against a real or emulated database.
 */
export function createFirestoreOrderStore(db: Firestore = adminDb()): OrderStore {
  return {
    getAll: async (paths) => {
      if (paths.length === 0) return [];
      const snaps = await db.getAll(...paths.map((p) => db.doc(p)));
      return snaps.map((snap) => (snap.exists ? (snap.data() ?? null) : null));
    },
    listZones: async () =>
      (await db.collection('shippingZones').get()).docs.map((d) => ({ id: d.id, data: d.data() })),
    runTransaction: (fn) => db.runTransaction((t) => fn(adaptTransaction(db, t))),
  };
}
