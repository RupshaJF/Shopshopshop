import { describe, expect, it } from 'vitest';
import { PERMISSION_IDS } from '@/constants/roles';
import type { StaffContext } from '@/lib/permissions';
import { ADMIN_NAV, visibleNav } from './nav';
import { summarizePermissions } from './permission-summary';
import { readSetupStatus } from './setup-status';

const staff = (role: StaffContext['role']): StaffContext => ({
  uid: 'u',
  role,
  email: '',
  name: '',
});

describe('admin navigation', () => {
  it('ids and hrefs are unique and every href lives under /admin', () => {
    expect(new Set(ADMIN_NAV.map((i) => i.id)).size).toBe(ADMIN_NAV.length);
    expect(new Set(ADMIN_NAV.map((i) => i.href)).size).toBe(ADMIN_NAV.length);
    for (const item of ADMIN_NAV)
      expect(item.href === '/admin' || item.href.startsWith('/admin/'), item.href).toBe(true);
  });

  it('every required permission exists', () => {
    for (const item of ADMIN_NAV) {
      const list =
        item.requires === null
          ? []
          : typeof item.requires === 'string'
            ? [item.requires]
            : item.requires;
      for (const p of list) expect(PERMISSION_IDS as readonly string[], item.id).toContain(p);
    }
  });

  it('never links a module that does not exist yet (no dead links) and always offers the dashboard', () => {
    for (const role of ['super_admin', 'reporting', 'inventory_manager'] as const) {
      const links = visibleNav(staff(role));
      expect(links.every((l) => l.ready)).toBe(true);
      expect(links.map((l) => l.id)).toContain('dashboard');
    }
  });

  it('once every module is ready, each role sees exactly the modules its permissions allow', () => {
    const allReady = ADMIN_NAV.map((i) => ({ ...i, ready: true }));
    const ids = (role: StaffContext['role']) =>
      visibleNav(staff(role), allReady)
        .map((i) => i.id)
        .sort();

    expect(ids('super_admin')).toEqual(ADMIN_NAV.map((i) => i.id).sort());
    expect(ids('store_admin')).not.toContain('staff'); // only Super Admin manages staff
    expect(ids('store_admin')).toContain('settings');
    expect(ids('reporting')).toEqual([
      'brands',
      'categories',
      'dashboard',
      'inventory',
      'orders',
      'products',
      'reports',
    ]);
    expect(ids('inventory_manager')).toEqual([
      'brands',
      'categories',
      'dashboard',
      'inventory',
      'products',
    ]);
    expect(ids('customer_support')).toEqual([
      'brands',
      'categories',
      'customers',
      'dashboard',
      'orders',
      'products',
      'reviews',
      'support',
    ]);
    for (const role of [
      'reporting',
      'inventory_manager',
      'customer_support',
      'order_manager',
      'product_manager',
    ] as const) {
      expect(ids(role), role).not.toContain('staff');
      expect(ids(role), role).not.toContain('audit');
    }
  });
});

describe('permission summary', () => {
  it('Super Admin: all 30 permissions across the nine areas', () => {
    const s = summarizePermissions('super_admin');
    expect(s.total).toBe(30);
    expect(s.groups.reduce((n, g) => n + g.count, 0)).toBe(30);
    expect(s.groups).toHaveLength(9);
  });

  it('a narrow role lists only its own areas', () => {
    const s = summarizePermissions('inventory_manager');
    expect(s.total).toBe(4);
    expect(s.groups.map((g) => g.group).sort()).toEqual(['catalog', 'inventory']);
  });
});

describe('setup status', () => {
  it('an empty environment: nothing is configured, uploads are off, sessions use their defaults', () => {
    expect(readSetupStatus({})).toEqual({
      firebaseAdmin: 'missing',
      sessions: 'ok',
      imageUploads: 'none',
    });
  });

  it('reports states only, never names or values', () => {
    const status = readSetupStatus({
      FIREBASE_ADMIN_PROJECT_ID: 'my-secret-project',
      IMAGE_PROVIDER: 'cloudinary',
      CLOUDINARY_API_KEY: 'k',
      STORE_SESSION_DAYS: '99',
    });
    expect(status).toEqual({
      firebaseAdmin: 'incomplete',
      sessions: 'invalid',
      imageUploads: 'incomplete',
    });
    expect(JSON.stringify(status)).not.toContain('my-secret-project');
  });

  it('a fully configured environment', () => {
    const env = {
      FIREBASE_ADMIN_PROJECT_ID: 'p',
      FIREBASE_ADMIN_CLIENT_EMAIL: 'e@p.iam',
      FIREBASE_ADMIN_PRIVATE_KEY: 'K',
      IMAGE_PROVIDER: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'c',
      CLOUDINARY_API_KEY: 'k',
      CLOUDINARY_API_SECRET: 's',
    };
    expect(readSetupStatus(env)).toEqual({
      firebaseAdmin: 'ok',
      sessions: 'ok',
      imageUploads: 'ok',
    });
  });
});
