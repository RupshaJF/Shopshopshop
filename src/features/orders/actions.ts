'use server';

import { headers } from 'next/headers';
import { AuthorizationError, assertCustomer, getVerifiedSession } from '@/lib/auth/guards';
import { createFirestoreOrderStore } from '@/lib/services/firestore-order-store';
import { MemoryRateLimitStore, clientKey } from '@/lib/security/rate-limit';
import { makeOrderNumber } from '@/lib/utilities/ids';
import { handlePlaceOrder, handleQuote, type HandlerResult } from './handler';

// One limiter per server instance — see the limitation documented in src/lib/security/rate-limit.ts.
const limiter = new MemoryRateLimitStore();

/**
 * Price quote for the cart and checkout pages.
 * @public-action — read-only and rate-limited; guests may call it (the storefront shows these prices to everyone anyway).
 */
export async function quoteOrderAction(body: unknown): Promise<HandlerResult> {
  const session = await getVerifiedSession('store');
  const rateKey = session ? session.uid : clientKey(await headers());
  return handleQuote(
    { store: createFirestoreOrderStore(), nowMs: Date.now, limiter },
    session,
    rateKey,
    body,
  );
}

/** Places the order of the signed-in customer. The customer is the verified session cookie — never anything in `body`. */
export async function placeOrderAction(body: unknown): Promise<HandlerResult> {
  try {
    const session = await assertCustomer();
    return await handlePlaceOrder(
      // The order-number prefix will come from the store settings once the settings service exists (Phase 5); "SV" is the legacy default.
      {
        store: createFirestoreOrderStore(),
        nowMs: Date.now,
        newOrderNumber: () => makeOrderNumber('SV'),
        limiter,
      },
      session,
      body,
    );
  } catch (error) {
    if (error instanceof AuthorizationError)
      return { status: error.status, body: { ok: false, code: 'auth' } };
    throw error;
  }
}
