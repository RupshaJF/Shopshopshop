/** The checkout form: early, specific feedback before the server re-validates. Ported from the legacy tests/unit/checkout-form.test.mjs. */
import { describe, expect, it } from 'vitest';
import {
  addressFromForm,
  emptyForm,
  formFromAddress,
  METHODS,
  normalizeForm,
  toOrderInput,
  validateForm,
} from './form';

const good = emptyForm({
  name: 'Rahim Uddin',
  phone: '01712345678',
  district: 'Sirajganj',
  line1: 'House 12, Road 3',
  method: 'cod',
});

describe('validateForm', () => {
  it('a complete COD form is valid', () => {
    expect(validateForm(good)).toEqual({});
  });

  it('every required field reports its own code', () => {
    expect(validateForm(emptyForm())).toEqual({
      name: 'name',
      phone: 'phone',
      district: 'district',
      line1: 'line1',
      method: 'method',
    });
    expect(validateForm({ ...good, name: 'A' }).name).toBe('name');
    expect(validateForm({ ...good, district: 'Atlantis' }).district).toBe('district');
    expect(validateForm({ ...good, line1: 'abc' }).line1).toBe('line1');
    expect(validateForm({ ...good, email: 'not-an-email' }).email).toBe('email');
    expect(validateForm({ ...good, email: 'ok@example.com' }).email).toBeUndefined();
  });

  it('phone numbers are normalised first: +880, 880, Bengali digits, spaces', () => {
    for (const p of [
      '01712345678',
      '+8801712345678',
      '8801712345678',
      '1712345678',
      '017 1234-5678',
      '০১৭১২৩৪৫৬৭৮',
    ]) {
      expect(normalizeForm({ ...good, phone: p }).phone, p).toBe('01712345678');
      expect(validateForm({ ...good, phone: p }), p).toEqual({});
    }
    for (const p of ['0171234567', '01212345678', '12345', 'abc'])
      expect(validateForm({ ...good, phone: p }).phone, p).toBe('phone');
  });

  it('bKash / Nagad need a TrxID (6–20 letters or digits) and the sender number; COD ignores both', () => {
    const b = { ...good, method: 'bkash' };
    expect(validateForm(b)).toEqual({ trxId: 'trx', senderNumber: 'sender' });
    expect(validateForm({ ...b, trxId: '9c4a7b2d10', senderNumber: '01812345678' })).toEqual({});
    expect(validateForm({ ...b, trxId: 'ab12', senderNumber: '01812345678' }).trxId).toBe('trx');
    expect(
      validateForm({ ...b, trxId: 'X'.repeat(21), senderNumber: '01812345678' }).trxId,
    ).toBeUndefined(); // overlong input is clipped to 20 before checking
    expect(
      validateForm({ ...b, method: 'nagad', trxId: 'ABC123', senderNumber: '123' }).senderNumber,
    ).toBe('sender');
    expect(validateForm({ ...good, trxId: '', senderNumber: '' })).toEqual({});
  });

  it('a payment method the store disabled, or an unknown one, is refused', () => {
    expect(
      validateForm(
        { ...good, method: 'bkash', trxId: 'ABC123', senderNumber: '01812345678' },
        { methods: ['cod'] },
      ).method,
    ).toBe('method');
    expect(validateForm({ ...good, method: 'paypal' }).method).toBe('method');
    expect([...METHODS]).toEqual(['cod', 'bkash', 'nagad']);
  });
});

describe('normalizeForm', () => {
  it('TrxIDs are upper-cased and stripped of spaces and punctuation', () => {
    expect(normalizeForm({ trxId: ' 9c4a-7b2d 10 ' }).trxId).toBe('9C4A7B2D10');
  });

  it('every field is clipped to a sane length, so a hostile payload cannot bloat an order', () => {
    const f = normalizeForm({
      name: 'n'.repeat(500),
      line1: 'l'.repeat(900),
      note: 'x'.repeat(900),
      email: 'e'.repeat(500),
      area: 'a'.repeat(500),
    });
    expect([f.name.length, f.line1.length, f.note.length, f.email.length, f.area.length]).toEqual([
      80, 300, 300, 120, 80,
    ]);
  });

  it('values that are not text cannot break it', () => {
    const f = normalizeForm({
      name: 42,
      phone: { evil: true },
      method: ['cod'],
      saveAddress: 'no',
    });
    expect(f.method).toBe('');
    expect(typeof f.name).toBe('string');
    expect(f.saveAddress).toBe(true); // only an explicit `false` turns it off, as before
    expect(normalizeForm({ saveAddress: false }).saveAddress).toBe(false);
  });
});

describe('toOrderInput', () => {
  it('builds the order payload (COD has no TrxID, mobile money has)', () => {
    const cod = toOrderInput(
      { ...good, trxId: 'LEFTOVER', note: '  please   call  ' },
      { email: 'Rahim@Example.com' },
    );
    expect(cod.payment).toEqual({ method: 'cod' });
    expect(cod.customer.email).toBe('rahim@example.com');
    expect(cod.note).toBe('please call');
    expect(cod.address).toEqual({
      name: 'Rahim Uddin',
      phone: '01712345678',
      district: 'Sirajganj',
      upazila: '',
      area: '',
      postalCode: '',
      line1: 'House 12, Road 3',
      notes: '',
    });
    const mm = toOrderInput({
      ...good,
      method: 'nagad',
      trxId: 'abc 123',
      senderNumber: '+8801812345678',
    });
    expect(mm.payment).toEqual({ method: 'nagad', trxId: 'ABC123', senderNumber: '01812345678' });
  });
});

describe('saved addresses', () => {
  it('fill the form, and the form gives the address back', () => {
    const saved = {
      name: 'Karim',
      phone: '01822222222',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      area: 'Road 5',
      postalCode: '1205',
      line1: 'Flat 4B',
    };
    const f = formFromAddress(saved, emptyForm({ name: 'Ignored', email: 'k@example.com' }));
    expect(f.name).toBe('Karim');
    expect(f.email).toBe('k@example.com');
    expect(addressFromForm(f)).toEqual({ ...saved, notes: '' });
  });
});
