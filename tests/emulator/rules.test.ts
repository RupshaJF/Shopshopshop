/**
 * Firestore Security Rules against the real Firebase Emulator.
 *
 * NOT RUN in the environment this was written in (the emulator cannot be downloaded there): these tests are skipped unless a Firestore
 * emulator is running, and then they execute for real. Run them on a machine with internet access and Java:
 *
 *     npm run test:emulator
 *
 * Every actor — signed out, a customer, even a Super Admin — must be refused every direct read and write, because all data access
 * happens on the server through the Admin SDK (see firebase/firestore.rules).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

const emulatorRunning = Boolean(process.env['FIRESTORE_EMULATOR_HOST']);
const RULES = fileURLToPath(new URL('../../firebase/firestore.rules', import.meta.url));

const DOCS = [
  'products/p1',
  'inventory/p1',
  'productPrivate/p1',
  'orders/o1',
  'orderPrivate/o1',
  'users/u1',
  'userPrivate/u1',
  'users/u1/addresses/a1',
  'settings/public',
  'settings/private',
  'staff/staff1',
  'auditLogs/a1',
  'coupons/SAVE10',
  'couponUsage/SAVE10__u1',
  'paymentTrx/ABC123',
  'content/home',
  'pages/about',
  'shippingZones/z1',
  'categories/c1',
  'brands/b1',
  'reviews/r1',
  'supportTickets/t1',
  'mail/m1',
] as const;

describe.skipIf(!emulatorRunning)('Firestore rules: clients get nothing (emulator)', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-shopverse',
      firestore: { rules: readFileSync(RULES, 'utf8') },
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const path of DOCS)
        await setDoc(doc(db, path), { seeded: true, role: 'super_admin', active: true });
    });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  const actors = {
    'a signed-out visitor': () => env.unauthenticatedContext(),
    'a signed-in customer': () =>
      env.authenticatedContext('u1', { email: 'customer@example.com', email_verified: true }),
    'an active Super Admin (even with a staff document)': () =>
      env.authenticatedContext('staff1', { email: 'admin@example.com', email_verified: true }),
  } as const;

  for (const [who, context] of Object.entries(actors)) {
    describe(who, () => {
      it.each(DOCS)('cannot read %s', async (path) => {
        await assertFails(getDoc(doc(context().firestore(), path)));
      });

      it('cannot list collections', async () => {
        for (const name of ['products', 'orders', 'users', 'inventory', 'staff', 'coupons']) {
          await assertFails(getDocs(collection(context().firestore(), name)));
        }
      });

      it('cannot place an order directly (orders are written by the server in one transaction)', async () => {
        await assertFails(
          setDoc(doc(context().firestore(), 'orders/SV-260601-ABC123'), {
            userId: 'u1',
            status: 'pending',
            totals: { total: 1 },
          }),
        );
      });

      it('cannot change prices, stock, roles or audit logs, and cannot delete anything', async () => {
        const db = context().firestore();
        await assertFails(updateDoc(doc(db, 'inventory/p1'), { price: 1, stock: 99_999 }));
        await assertFails(setDoc(doc(db, 'staff/u1'), { role: 'super_admin', active: true })); // self-promotion
        await assertFails(updateDoc(doc(db, 'staff/staff1'), { role: 'reporting' }));
        await assertFails(setDoc(doc(db, 'auditLogs/forged'), { action: 'nothing happened' }));
        await assertFails(
          setDoc(doc(db, 'coupons/FREE100'), { type: 'percent', value: 100, active: true }),
        );
        await assertFails(deleteDoc(doc(db, 'orders/o1')));
        await assertFails(deleteDoc(doc(db, 'products/p1')));
      });
    });
  }
});
