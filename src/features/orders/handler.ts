/**
 * The customer-facing entry point of order placement, written against injected dependencies so every branch is unit-tested:
 * signed-in? → not flooding? → well-formed body? → valid checkout form? → place the order → a precise answer.
 * (The checkout page will call this through a Server Action; the action itself only supplies the verified session and the real store.)
 */
import { z } from 'zod';
import { LIMITS } from '@/constants/app';
import { toOrderInput, validateForm } from '@/features/checkout/form';
import { checkRateLimit, type RateLimitStore } from '@/lib/security/rate-limit';
import { OrderError, type OrderErrorCode } from './errors';
import { placeOrder, type OrderStore, type PlaceOrderDeps } from './place-order';
import { quoteOrder } from './quote';

export interface PlaceOrderHandlerDeps extends PlaceOrderDeps {
  limiter: RateLimitStore;
}

/** Comes from a VERIFIED session cookie — never from the request body. */
export interface CustomerSession {
  uid: string;
  email: string | null;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const STATUS: Record<OrderErrorCode, number> = {
  auth: 401,
  empty: 422,
  too_many_lines: 422,
  zone: 422,
  phone: 422,
  unavailable: 409,
  qty: 422,
  max_per_order: 422,
  stock: 409,
  key: 409,
  duplicate: 422,
  coupon: 422,
  trx: 422,
  sender: 422,
  method: 422,
  changed: 409,
  cooldown: 429,
  restricted: 403,
  trx_used: 409,
  order_number: 422,
  conflict: 409,
  data: 503,
};

const lineSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_-]{1,130}$/),
  qty: z.number().int().min(1).max(LIMITS.MAX_QTY_PER_LINE),
  name: z.string().max(200).optional(),
  variantLabel: z.string().max(120).optional(),
  image: z.string().max(600).optional(),
  sku: z.string().max(60).optional(),
});

export const placeOrderBodySchema = z.object({
  lines: z.array(lineSchema).min(1).max(LIMITS.MAX_ORDER_LINES),
  form: z.record(z.string(), z.unknown()),
  couponCode: z.string().max(40).optional(),
  orderNumber: z.string().max(40).optional(),
  expectTotal: z.number().int().min(0).optional(),
});

const fail = (status: number, body: Record<string, unknown>): HandlerResult => ({
  status,
  body: { ok: false, ...body },
});

export async function handlePlaceOrder(
  deps: PlaceOrderHandlerDeps,
  session: CustomerSession | null,
  rawBody: unknown,
): Promise<HandlerResult> {
  if (!session) return fail(401, { code: 'auth' });

  const limit = checkRateLimit(
    deps.limiter,
    `order:${session.uid}`,
    { limit: 12, windowMs: 60_000 },
    deps.nowMs(),
  );
  if (!limit.allowed)
    return fail(429, { code: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds });

  const parsed = placeOrderBodySchema.safeParse(rawBody);
  if (!parsed.success) return fail(400, { code: 'bad_request' });
  const body = parsed.data;

  const fields = validateForm(body.form);
  if (Object.keys(fields).length > 0) return fail(422, { code: 'invalid_form', fields });
  const order = toOrderInput(body.form, { email: session.email ?? '' });

  try {
    const result = await placeOrder(deps, {
      uid: session.uid,
      customer: order.customer,
      address: order.address,
      lines: body.lines,
      payment: order.payment,
      ...(order.note ? { note: order.note } : {}),
      ...(body.couponCode ? { couponCode: body.couponCode } : {}),
      ...(body.orderNumber ? { orderNumber: body.orderNumber } : {}),
      ...(body.expectTotal !== undefined ? { expectTotal: body.expectTotal } : {}),
    });
    return {
      status: 200,
      body: {
        ok: true,
        orderNumber: result.orderNumber,
        totals: result.totals,
        replayed: result.replayed,
      },
    };
  } catch (error) {
    if (error instanceof OrderError) {
      const { key, max, available, reason, min, retryAfterSeconds, issues } = error.details;
      // A malformed SHOP document is the owner's problem: log where (never the values), tell the customer only that it cannot be ordered now.
      if (error.code === 'data')
        console.error('order: malformed shop data', JSON.stringify(issues ?? []));
      return fail(STATUS[error.code], {
        code: error.code,
        ...(key !== undefined ? { key } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(available !== undefined ? { available } : {}),
        ...(reason !== undefined ? { reason } : {}),
        ...(min !== undefined ? { min } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      });
    }
    console.error('order: unexpected failure', error instanceof Error ? error.name : 'unknown');
    return fail(500, { code: 'server_error' });
  }
}

/* ───────────────────────── quotes ───────────────────────── */

export const quoteBodySchema = z.object({
  lines: z
    .array(
      z.object({
        key: z.string().regex(/^[A-Za-z0-9_-]{1,130}$/),
        qty: z.number().int().min(1).max(LIMITS.MAX_QTY_PER_LINE),
      }),
    )
    .max(LIMITS.MAX_CART_LINES),
  district: z.string().max(40).optional(),
  couponCode: z.string().max(40).optional(),
});

export interface QuoteHandlerDeps {
  store: OrderStore;
  nowMs: () => number;
  limiter: RateLimitStore;
}

/**
 * Price quote for the cart / checkout page. Guests may ask (the storefront shows these prices to everyone anyway); the answer is a
 * pure read. `rateKey` identifies the caller (the customer id, or the network address of a guest).
 */
export async function handleQuote(
  deps: QuoteHandlerDeps,
  session: CustomerSession | null,
  rateKey: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  const limit = checkRateLimit(
    deps.limiter,
    `quote:${rateKey}`,
    { limit: 90, windowMs: 60_000 },
    deps.nowMs(),
  );
  if (!limit.allowed)
    return fail(429, { code: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds });

  const parsed = quoteBodySchema.safeParse(rawBody);
  if (!parsed.success) return fail(400, { code: 'bad_request' });
  const { lines, district, couponCode } = parsed.data;

  try {
    const quote = await quoteOrder(deps, {
      uid: session?.uid ?? null,
      lines,
      ...(district ? { district } : {}),
      ...(couponCode ? { couponCode } : {}),
    });
    return { status: 200, body: { ok: true, ...quote } };
  } catch (error) {
    if (error instanceof OrderError) {
      if (error.code === 'data')
        console.error('quote: malformed shop data', JSON.stringify(error.details.issues ?? []));
      return fail(STATUS[error.code], { code: error.code });
    }
    console.error('quote: unexpected failure', error instanceof Error ? error.name : 'unknown');
    return fail(500, { code: 'server_error' });
  }
}
