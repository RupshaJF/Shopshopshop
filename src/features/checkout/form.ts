/**
 * Checkout form logic — pure (no DOM, no Firebase). Ported from the legacy `js/store/lib/checkoutForm.js`.
 *
 *   normalizeForm(raw)          → a clean copy of every field (trimmed, phone / TrxID normalised)
 *   validateForm(raw, options)  → { field: code } ({} = valid); the page maps codes to localised text
 *   toOrderInput(raw, extra)    → { customer, address, payment, note } for the order-placement action
 *
 * The server re-validates everything (and recomputes every amount); this only gives early, specific feedback.
 */
import { DISTRICTS, isDistrict } from '@/constants/bd-geo';
import { PAYMENT_METHODS, PAYMENT_METHOD_IDS, type PaymentMethod } from '@/constants/orders';
import { PATTERNS } from '@/constants/patterns';
import { normalizePhone, normalizeTrxId } from '@/lib/utilities/ids';

export const METHODS: readonly PaymentMethod[] = PAYMENT_METHOD_IDS;

/** bKash / Nagad: the customer pays outside the site and must give the TrxID and the number it was sent from. */
export const isMobileMethod = (m: string): m is 'bkash' | 'nagad' =>
  m in PAYMENT_METHODS && PAYMENT_METHODS[m as PaymentMethod].manual;

export interface CheckoutForm {
  name: string;
  phone: string;
  email: string;
  district: string;
  upazila: string;
  area: string;
  postalCode: string;
  line1: string;
  note: string;
  method: PaymentMethod | '';
  trxId: string;
  senderNumber: string;
  saveAddress: boolean;
}

/** What a form submission may contain — values arrive untyped from the browser. */
export type RawCheckoutForm = Partial<Record<keyof CheckoutForm, unknown>>;

export type CheckoutErrorCode =
  'name' | 'phone' | 'email' | 'district' | 'line1' | 'method' | 'trx' | 'sender';
export type CheckoutErrors = Partial<
  Record<
    'name' | 'phone' | 'email' | 'district' | 'line1' | 'method' | 'trxId' | 'senderNumber',
    CheckoutErrorCode
  >
>;

const clip = (v: unknown, n: number): string =>
  String(v ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, n);

export function emptyForm(over: Partial<CheckoutForm> = {}): CheckoutForm {
  return {
    name: '',
    phone: '',
    email: '',
    district: '',
    upazila: '',
    area: '',
    postalCode: '',
    line1: '',
    note: '',
    method: '',
    trxId: '',
    senderNumber: '',
    saveAddress: true,
    ...over,
  };
}

export function normalizeForm(raw: RawCheckoutForm = {}): CheckoutForm {
  const f = { ...emptyForm(), ...raw } as Record<keyof CheckoutForm, unknown>;
  const method =
    typeof f.method === 'string' && (METHODS as readonly string[]).includes(f.method)
      ? (f.method as PaymentMethod)
      : '';
  return {
    name: clip(f.name, 80),
    phone: normalizePhone(f.phone) || clip(f.phone, 20),
    email: clip(f.email, 120).toLowerCase(),
    district: clip(f.district, 40),
    upazila: clip(f.upazila, 60),
    area: clip(f.area, 80),
    postalCode: clip(f.postalCode, 10),
    line1: String(f.line1 ?? '')
      .replace(/[ \t]+/g, ' ')
      .trim()
      .slice(0, 300),
    note: String(f.note ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300),
    method,
    trxId: normalizeTrxId(f.trxId).slice(0, 20),
    senderNumber: normalizePhone(f.senderNumber) || clip(f.senderNumber, 20),
    saveAddress: f.saveAddress !== false,
  };
}

export function validateForm(
  raw: RawCheckoutForm,
  { methods = METHODS }: { methods?: readonly string[] } = {},
): CheckoutErrors {
  const f = normalizeForm(raw);
  const e: CheckoutErrors = {};
  if (f.name.length < 2) e.name = 'name';
  if (!PATTERNS.bdPhone.test(f.phone)) e.phone = 'phone';
  if (f.email && !PATTERNS.email.test(f.email)) e.email = 'email';
  if (!isDistrict(f.district)) e.district = 'district';
  if (f.line1.length < 5) e.line1 = 'line1';
  if (!f.method || !methods.includes(f.method)) e.method = 'method';
  else if (isMobileMethod(f.method)) {
    if (!PATTERNS.trxId.test(f.trxId)) e.trxId = 'trx';
    if (!PATTERNS.bdPhone.test(f.senderNumber)) e.senderNumber = 'sender';
  }
  return e;
}

export interface OrderAddress {
  name: string;
  phone: string;
  district: string;
  upazila: string;
  area: string;
  postalCode: string;
  line1: string;
  notes: string;
}

export function addressFromForm(raw: RawCheckoutForm): OrderAddress {
  const f = normalizeForm(raw);
  return {
    name: f.name,
    phone: f.phone,
    district: f.district,
    upazila: f.upazila,
    area: f.area,
    postalCode: f.postalCode,
    line1: f.line1,
    notes: '',
  };
}

/** A saved address (`users/{uid}/addresses`) → form fields. */
export function formFromAddress(
  a: Partial<Record<keyof OrderAddress, string>> = {},
  base: CheckoutForm = emptyForm(),
): CheckoutForm {
  return {
    ...base,
    name: a.name || base.name,
    phone: a.phone || base.phone,
    district: a.district || '',
    upazila: a.upazila || '',
    area: a.area || '',
    postalCode: a.postalCode || '',
    line1: a.line1 || '',
  };
}

export type OrderPaymentInput =
  | { method: PaymentMethod | '' }
  | { method: 'bkash' | 'nagad'; trxId: string; senderNumber: string };

export function toOrderInput(
  raw: RawCheckoutForm,
  { email = '' }: { email?: string } = {},
): {
  customer: { name: string; phone: string; email: string };
  address: OrderAddress;
  payment: OrderPaymentInput;
  note: string;
} {
  const f = normalizeForm(raw);
  const payment: OrderPaymentInput = isMobileMethod(f.method)
    ? { method: f.method, trxId: f.trxId, senderNumber: f.senderNumber }
    : { method: f.method };
  return {
    customer: { name: f.name, phone: f.phone, email: f.email || String(email || '').toLowerCase() },
    address: addressFromForm(f),
    payment,
    note: f.note,
  };
}

export { DISTRICTS };
