/**
 * Proves the TypeScript constants equal the legacy ShopVerse v2.0.1 constants (snapshot generated from the legacy source by
 * scripts/port/snapshot-legacy-constants.mjs). A typo in a role, status transition, payment method or district can never
 * silently change a business rule. The only intentional differences are listed explicitly below.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as C from '@/constants';

interface Snapshot {
  constants: Record<string, unknown>;
  patterns: Record<string, { source: string; flags: string }>;
}
const snapshot = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../firebase/legacy/constants.v2.0.1.json', import.meta.url)),
    'utf8',
  ),
) as Snapshot;
const legacy = snapshot.constants;

describe('constants equal the legacy v2.0.1 constants', () => {
  it('roles, permissions and the role → permission table', () => {
    expect(C.ROLES).toEqual(legacy['ROLES']);
    expect(C.ROLE_IDS).toEqual(Object.keys(legacy['ROLES'] as object));
    expect(C.PERMISSIONS).toEqual(legacy['PERMISSIONS']);
    expect(C.PERMISSION_IDS).toEqual(Object.keys(legacy['PERMISSIONS'] as object));
    expect(C.ROLE_PERMS).toEqual(legacy['ROLE_PERMS']);
    expect(C.PERMISSION_IDS).toHaveLength(30);
  });

  it('order lifecycle, status sets, payment methods and statuses', () => {
    expect(C.ORDER_STATUS).toEqual(legacy['ORDER_STATUS']);
    expect(C.ORDER_STATUS_IDS).toEqual(Object.keys(legacy['ORDER_STATUS'] as object));
    expect(C.ORDER_TRANSITIONS).toEqual(legacy['ORDER_TRANSITIONS']);
    expect(C.RESERVED_STATUSES).toEqual(legacy['RESERVED_STATUSES']);
    expect(C.REVENUE_STATUSES).toEqual(legacy['REVENUE_STATUSES']);
    expect(C.OPEN_STATUSES).toEqual(legacy['OPEN_STATUSES']);
    expect(C.PAYMENT_METHODS).toEqual(legacy['PAYMENT_METHODS']);
    expect(C.PAYMENT_METHOD_IDS).toEqual(Object.keys(legacy['PAYMENT_METHODS'] as object));
    expect(C.PAYMENT_STATUS).toEqual(legacy['PAYMENT_STATUS']);
    expect(C.PAYMENT_STATUS_IDS).toEqual(Object.keys(legacy['PAYMENT_STATUS'] as object));
  });

  it('support, catalog and coupon constants', () => {
    expect(C.TICKET_STATUS).toEqual(legacy['TICKET_STATUS']);
    expect(C.TICKET_PRIORITY).toEqual(legacy['TICKET_PRIORITY']);
    expect(C.PRODUCT_STATUS).toEqual(legacy['PRODUCT_STATUS']);
    expect(C.PRODUCT_TYPES).toEqual(legacy['PRODUCT_TYPES']);
    expect(C.COUPON_TYPES).toEqual(legacy['COUPON_TYPES']);
    expect(C.COUPON_APPLIES).toEqual(legacy['COUPON_APPLIES']);
    expect(C.INVENTORY_MOVEMENT_TYPES).toEqual(legacy['INVENTORY_MOVEMENT_TYPES']);
    expect(C.INVENTORY_MOVEMENT_IDS).toEqual(
      Object.keys(legacy['INVENTORY_MOVEMENT_TYPES'] as object),
    );
  });

  it('every status in the transition table is a known status, and terminal statuses lead nowhere', () => {
    for (const [from, tos] of Object.entries(C.ORDER_TRANSITIONS)) {
      expect(C.ORDER_STATUS_IDS).toContain(from);
      for (const to of tos) expect(C.ORDER_STATUS_IDS).toContain(to);
    }
    expect(C.ORDER_TRANSITIONS.cancelled).toEqual([]);
    expect(C.ORDER_TRANSITIONS.refunded).toEqual([]);
    expect(C.canTransition('pending', 'confirmed')).toBe(true);
    expect(C.canTransition('delivered', 'pending')).toBe(false);
  });

  it('Bangladesh geography: 8 divisions, 64 districts, a Bengali name for each', () => {
    expect(C.DIVISIONS).toEqual(legacy['DIVISIONS']);
    expect(Object.keys(C.DIVISIONS)).toHaveLength(8);
    expect(C.DISTRICTS).toHaveLength(64);
    expect(new Set(C.DISTRICTS).size).toBe(64);
    expect(C.DISTRICT_BN).toEqual(legacy['DISTRICT_BN']);
    for (const d of C.DISTRICTS) expect(C.DISTRICT_BN[d], d).toBeTruthy();
    expect(C.isDistrict('Sirajganj')).toBe(true);
    expect(C.isDistrict('Atlantis')).toBe(false);
  });

  it('input patterns have the same source and flags', () => {
    for (const [key, re] of Object.entries(C.PATTERNS)) {
      expect({ source: re.source, flags: re.flags }, key).toEqual(snapshot.patterns[key]);
    }
    expect(Object.keys(C.PATTERNS).sort()).toEqual(Object.keys(snapshot.patterns).sort());
    expect(C.PATTERNS.bdPhone.test('01712345678')).toBe(true);
    expect(C.PATTERNS.bdPhone.test('01212345678')).toBe(false);
  });

  it('APP and LIMITS agree, except the documented differences', () => {
    const app = legacy['APP'] as Record<string, unknown>;
    for (const key of [
      'name',
      'schemaVersion',
      'currency',
      'currencySymbol',
      'timezone',
      'utcOffsetMinutes',
    ] as const) {
      expect(C.APP[key], key).toEqual(app[key]);
    }
    const lim = legacy['LIMITS'] as Record<string, unknown>;
    for (const key of [
      'MAX_QTY_PER_LINE',
      'ORDER_COOLDOWN_SECONDS',
      'MAX_PRICE',
      'MAX_CART_LINES',
      'MAX_IMAGES',
      'MAX_VARIANTS',
      'MAX_OPTIONS',
      'MAX_IMAGE_BYTES',
      'IMAGE_TYPES',
    ] as const) {
      expect(C.LIMITS[key], key).toEqual(lim[key]);
    }
    // Intentional: the legacy 5-line cap was a Security-Rules budget limit that no longer exists (documented in constants/app.ts).
    expect(lim['MAX_LINES']).toBe(5);
    expect(C.LIMITS.MAX_ORDER_LINES).toBeGreaterThan(5);
    expect(C.LIMITS.MAX_ORDER_LINES).toBeLessThanOrEqual(C.LIMITS.MAX_CART_LINES);
  });
});
