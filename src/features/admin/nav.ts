import type { PermissionId } from '@/constants/roles';
import { staffMeets, type StaffContext } from '@/lib/permissions';
import type { Locale } from '@/lib/i18n';

export interface AdminNavItem {
  id: string;
  href: string;
  label: Record<Locale, string>;
  /** One permission, any-of a list, or `null` = every active staff member. */
  requires: PermissionId | readonly PermissionId[] | null;
  /** Only modules that exist are linked; flipping this to `true` is part of finishing a module. */
  ready: boolean;
}

export const ADMIN_NAV: readonly AdminNavItem[] = [
  {
    id: 'dashboard',
    href: '/admin',
    label: { bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
    requires: null,
    ready: true,
  },
  {
    id: 'orders',
    href: '/admin/orders',
    label: { bn: 'অর্ডার', en: 'Orders' },
    requires: 'orders.read',
    ready: false,
  },
  {
    id: 'products',
    href: '/admin/products',
    label: { bn: 'প্রোডাক্ট', en: 'Products' },
    requires: 'products.read',
    ready: false,
  },
  {
    id: 'categories',
    href: '/admin/categories',
    label: { bn: 'ক্যাটাগরি', en: 'Categories' },
    requires: 'products.read',
    ready: false,
  },
  {
    id: 'brands',
    href: '/admin/brands',
    label: { bn: 'ব্র্যান্ড', en: 'Brands' },
    requires: 'products.read',
    ready: false,
  },
  {
    id: 'inventory',
    href: '/admin/inventory',
    label: { bn: 'ইনভেন্টরি', en: 'Inventory' },
    requires: 'inventory.read',
    ready: false,
  },
  {
    id: 'customers',
    href: '/admin/customers',
    label: { bn: 'কাস্টমার', en: 'Customers' },
    requires: 'customers.read',
    ready: false,
  },
  {
    id: 'coupons',
    href: '/admin/coupons',
    label: { bn: 'কুপন', en: 'Coupons' },
    requires: 'coupons.read',
    ready: false,
  },
  {
    id: 'shipping',
    href: '/admin/shipping',
    label: { bn: 'শিপিং', en: 'Shipping' },
    requires: 'shipping.write',
    ready: false,
  },
  {
    id: 'reviews',
    href: '/admin/reviews',
    label: { bn: 'রিভিউ', en: 'Reviews' },
    requires: 'reviews.moderate',
    ready: false,
  },
  {
    id: 'support',
    href: '/admin/support',
    label: { bn: 'সাপোর্ট', en: 'Support' },
    requires: 'support.read',
    ready: false,
  },
  {
    id: 'content',
    href: '/admin/content',
    label: { bn: 'কনটেন্ট', en: 'Content' },
    requires: 'content.write',
    ready: false,
  },
  {
    id: 'reports',
    href: '/admin/reports',
    label: { bn: 'রিপোর্ট', en: 'Reports' },
    requires: 'reports.read',
    ready: false,
  },
  {
    id: 'audit',
    href: '/admin/audit',
    label: { bn: 'অডিট লগ', en: 'Audit log' },
    requires: 'audit.read',
    ready: false,
  },
  {
    id: 'staff',
    href: '/admin/staff',
    label: { bn: 'স্টাফ ও রোল', en: 'Staff & roles' },
    requires: 'staff.manage',
    ready: false,
  },
  {
    id: 'settings',
    href: '/admin/settings',
    label: { bn: 'সেটিংস', en: 'Settings' },
    requires: 'settings.read',
    ready: false,
  },
];

/** The links this staff member sees: modules that exist AND that their role may use. Hiding a link is cosmetic — every page re-checks on the server. */
export function visibleNav(
  staff: StaffContext,
  nav: readonly AdminNavItem[] = ADMIN_NAV,
): AdminNavItem[] {
  return nav.filter((item) => item.ready && staffMeets(staff, item.requires));
}
