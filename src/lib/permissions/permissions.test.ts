import { describe, expect, it } from 'vitest';
import { PERMISSION_IDS, ROLE_IDS, ROLE_PERMS } from '@/constants/roles';
import {
  isPermissionId,
  isRoleId,
  permissionsOf,
  resolveStaff,
  roleCan,
  roleCanAny,
  staffCan,
  staffMeets,
} from '.';

describe('roleCan', () => {
  it('Super Admin holds every permission, including the two nobody else has', () => {
    for (const p of PERMISSION_IDS) expect(roleCan('super_admin', p), p).toBe(true);
    expect(permissionsOf('super_admin')).toHaveLength(30);
  });

  it('only Super Admin can manage staff or run migrations', () => {
    for (const role of ROLE_IDS.filter((r) => r !== 'super_admin')) {
      expect(roleCan(role, 'staff.manage'), role).toBe(false);
      expect(roleCan(role, 'migrate.run'), role).toBe(false);
    }
  });

  it('a missing role holds nothing', () => {
    expect(roleCan(null, 'products.read')).toBe(false);
    expect(roleCan(undefined, 'products.read')).toBe(false);
  });

  it('each role gets exactly the access its job needs', () => {
    expect(roleCan('inventory_manager', 'inventory.adjust')).toBe(true);
    expect(roleCan('inventory_manager', 'products.write')).toBe(false);
    expect(roleCan('inventory_manager', 'orders.read')).toBe(false);
    expect(roleCan('order_manager', 'payments.verify')).toBe(true);
    expect(roleCan('order_manager', 'orders.refund')).toBe(false);
    expect(roleCan('product_manager', 'costs.read')).toBe(true);
    expect(roleCan('product_manager', 'orders.read')).toBe(false);
    expect(roleCan('customer_support', 'support.reply')).toBe(true);
    expect(roleCan('customer_support', 'customers.write')).toBe(false);
    expect(roleCan('store_admin', 'settings.write')).toBe(true);
  });

  it('the Reporting role is read-only: no write/update/delete/cancel/refund/adjust/verify/manage permission', () => {
    const write =
      /\.(write|update|delete|cancel|refund|adjust|verify|manage|reply|moderate|send|run)$|^payments\./;
    for (const p of ROLE_PERMS.reporting) expect(p, p).not.toMatch(write);
  });

  it('roleCanAny is true when at least one permission matches', () => {
    expect(roleCanAny('reporting', ['orders.update', 'reports.read'])).toBe(true);
    expect(roleCanAny('reporting', ['orders.update', 'products.write'])).toBe(false);
    expect(roleCanAny('reporting', [])).toBe(false);
  });
});

describe('type guards', () => {
  it('accept only known ids', () => {
    expect(isRoleId('store_admin')).toBe(true);
    expect(isRoleId('root')).toBe(false);
    expect(isRoleId(7)).toBe(false);
    expect(isPermissionId('orders.read')).toBe(true);
    expect(isPermissionId('orders.destroy')).toBe(false);
  });
});

describe('resolveStaff — the staff document decides, with the same strictness as the rules', () => {
  const doc = { role: 'order_manager', active: true, email: 'om@shop.test', name: 'Om' };

  it('an active staff document with a known role becomes a context', () => {
    expect(resolveStaff('u1', doc)).toEqual({
      uid: 'u1',
      role: 'order_manager',
      email: 'om@shop.test',
      name: 'Om',
    });
  });

  it('inactive, malformed or unknown-role documents grant nothing', () => {
    expect(resolveStaff('u1', { ...doc, active: false })).toBeNull();
    expect(resolveStaff('u1', { ...doc, active: 'true' })).toBeNull();
    expect(resolveStaff('u1', { ...doc, active: 1 })).toBeNull();
    expect(resolveStaff('u1', { ...doc, role: 'root' })).toBeNull();
    expect(resolveStaff('u1', { ...doc, role: undefined })).toBeNull();
    expect(resolveStaff('u1', null)).toBeNull();
    expect(resolveStaff('u1', undefined)).toBeNull();
    expect(resolveStaff('u1', 'super_admin')).toBeNull();
  });

  it('missing optional text fields default to empty strings', () => {
    expect(resolveStaff('u2', { role: 'reporting', active: true })).toEqual({
      uid: 'u2',
      role: 'reporting',
      email: '',
      name: '',
    });
  });

  it('staffCan / staffMeets never grant access to a null context', () => {
    const staff = resolveStaff('u1', doc);
    expect(staffCan(staff, 'orders.update')).toBe(true);
    expect(staffCan(staff, 'staff.manage')).toBe(false);
    expect(staffCan(null, 'orders.read')).toBe(false);
    expect(staffMeets(staff, null)).toBe(true);
    expect(staffMeets(null, null)).toBe(false);
    expect(staffMeets(staff, ['reports.read', 'orders.read'])).toBe(true);
    expect(staffMeets(staff, 'reports.read')).toBe(false);
  });
});
