/**
 * Staff roles and permissions — the single definition used by route guards, server actions, UI gating and tests.
 * Mirrors the legacy `rolePerms()` of firestore.rules (src/lib/permissions/rules-parity.test.ts proves they agree).
 * `super_admin` implicitly holds every permission.
 */
export const ROLE_IDS = [
  'super_admin',
  'store_admin',
  'product_manager',
  'order_manager',
  'inventory_manager',
  'customer_support',
  'reporting',
] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export interface RoleInfo {
  label: string;
  bn: string;
  about: string;
  aboutBn: string;
}

export const ROLES: Record<RoleId, RoleInfo> = {
  super_admin: {
    label: 'Super Admin',
    bn: 'সুপার অ্যাডমিন',
    about: 'Full access, including staff management and migrations.',
    aboutBn: 'সব অ্যাক্সেস — স্টাফ ম্যানেজমেন্ট ও মাইগ্রেশনসহ।',
  },
  store_admin: {
    label: 'Store Admin',
    bn: 'স্টোর অ্যাডমিন',
    about: 'Runs the store day to day; cannot manage staff.',
    aboutBn: 'দৈনন্দিন স্টোর পরিচালনা; স্টাফ ম্যানেজ করতে পারে না।',
  },
  product_manager: {
    label: 'Product Manager',
    bn: 'প্রোডাক্ট ম্যানেজার',
    about: 'Catalog, categories, brands, content, reviews.',
    aboutBn: 'ক্যাটালগ, ক্যাটাগরি, ব্র্যান্ড, কনটেন্ট, রিভিউ।',
  },
  order_manager: {
    label: 'Order Manager',
    bn: 'অর্ডার ম্যানেজার',
    about: 'Orders, payment verification, shipping, customers.',
    aboutBn: 'অর্ডার, পেমেন্ট যাচাই, শিপিং, কাস্টমার।',
  },
  inventory_manager: {
    label: 'Inventory Manager',
    bn: 'ইনভেন্টরি ম্যানেজার',
    about: 'Stock levels, adjustments, imports.',
    aboutBn: 'স্টক, সমন্বয়, ইমপোর্ট।',
  },
  customer_support: {
    label: 'Customer Support',
    bn: 'কাস্টমার সাপোর্ট',
    about: 'Tickets, customer lookup, review moderation.',
    aboutBn: 'টিকিট, কাস্টমার খোঁজা, রিভিউ মডারেশন।',
  },
  reporting: {
    label: 'Reporting',
    bn: 'রিপোর্টিং',
    about: 'Read-only reports and exports.',
    aboutBn: 'শুধু রিপোর্ট ও এক্সপোর্ট (দেখা)।',
  },
};

export const PERMISSION_IDS = [
  'products.read',
  'products.write',
  'products.delete',
  'costs.read',
  'categories.write',
  'brands.write',
  'inventory.read',
  'inventory.adjust',
  'orders.read',
  'orders.update',
  'orders.cancel',
  'orders.refund',
  'payments.verify',
  'customers.read',
  'customers.write',
  'coupons.read',
  'coupons.write',
  'shipping.write',
  'content.write',
  'reviews.moderate',
  'support.read',
  'support.reply',
  'reports.read',
  'reports.export',
  'settings.read',
  'settings.write',
  'audit.read',
  'mail.send',
  'staff.manage',
  'migrate.run',
] as const;
export type PermissionId = (typeof PERMISSION_IDS)[number];

export type PermissionGroup =
  | 'catalog'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'marketing'
  | 'content'
  | 'support'
  | 'reports'
  | 'system';

export const PERMISSIONS: Record<PermissionId, { group: PermissionGroup; label: string }> = {
  'products.read': { group: 'catalog', label: 'View products (incl. drafts)' },
  'products.write': { group: 'catalog', label: 'Create / edit products' },
  'products.delete': { group: 'catalog', label: 'Delete products' },
  'costs.read': { group: 'catalog', label: 'See cost prices' },
  'categories.write': { group: 'catalog', label: 'Manage categories' },
  'brands.write': { group: 'catalog', label: 'Manage brands' },
  'inventory.read': { group: 'inventory', label: 'View inventory & movements' },
  'inventory.adjust': { group: 'inventory', label: 'Adjust stock' },
  'orders.read': { group: 'orders', label: 'View orders' },
  'orders.update': { group: 'orders', label: 'Update order status' },
  'orders.cancel': { group: 'orders', label: 'Cancel orders' },
  'orders.refund': { group: 'orders', label: 'Refund orders' },
  'payments.verify': { group: 'orders', label: 'Verify / reject payments' },
  'customers.read': { group: 'customers', label: 'View customers' },
  'customers.write': { group: 'customers', label: 'Edit customers (notes, restrictions)' },
  'coupons.read': { group: 'marketing', label: 'View coupons' },
  'coupons.write': { group: 'marketing', label: 'Manage coupons' },
  'shipping.write': { group: 'marketing', label: 'Manage shipping zones' },
  'content.write': { group: 'content', label: 'Edit homepage & pages' },
  'reviews.moderate': { group: 'content', label: 'Moderate reviews' },
  'support.read': { group: 'support', label: 'View support tickets' },
  'support.reply': { group: 'support', label: 'Reply to tickets' },
  'reports.read': { group: 'reports', label: 'View reports' },
  'reports.export': { group: 'reports', label: 'Export CSV' },
  'settings.read': { group: 'system', label: 'View settings' },
  'settings.write': { group: 'system', label: 'Change settings' },
  'audit.read': { group: 'system', label: 'View audit log' },
  'mail.send': { group: 'system', label: 'Queue customer e-mails' },
  'staff.manage': { group: 'system', label: 'Manage staff & roles' },
  'migrate.run': { group: 'system', label: 'Run data migrations' },
};

/** Explicit permissions of every role except `super_admin` (who holds all of them). */
export const ROLE_PERMS: Record<Exclude<RoleId, 'super_admin'>, readonly PermissionId[]> = {
  store_admin: [
    'products.read',
    'products.write',
    'products.delete',
    'costs.read',
    'categories.write',
    'brands.write',
    'inventory.read',
    'inventory.adjust',
    'orders.read',
    'orders.update',
    'orders.cancel',
    'orders.refund',
    'payments.verify',
    'customers.read',
    'customers.write',
    'coupons.read',
    'coupons.write',
    'shipping.write',
    'content.write',
    'reviews.moderate',
    'support.read',
    'support.reply',
    'reports.read',
    'reports.export',
    'settings.read',
    'settings.write',
    'audit.read',
    'mail.send',
  ],
  product_manager: [
    'products.read',
    'products.write',
    'products.delete',
    'costs.read',
    'categories.write',
    'brands.write',
    'inventory.read',
    'content.write',
    'reviews.moderate',
    'coupons.read',
  ],
  order_manager: [
    'orders.read',
    'orders.update',
    'orders.cancel',
    'payments.verify',
    'customers.read',
    'shipping.write',
    'support.read',
    'inventory.read',
    'products.read',
    'mail.send',
    'coupons.read',
  ],
  inventory_manager: ['products.read', 'costs.read', 'inventory.read', 'inventory.adjust'],
  customer_support: [
    'orders.read',
    'customers.read',
    'support.read',
    'support.reply',
    'reviews.moderate',
    'mail.send',
    'products.read',
  ],
  reporting: ['reports.read', 'reports.export', 'products.read', 'inventory.read', 'orders.read'],
};
