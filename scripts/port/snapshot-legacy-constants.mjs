/**
 * One-off porting aid. Reads the constants of the legacy ShopVerse v2.0.1 code base and writes a JSON snapshot that the
 * new TypeScript constants are tested against (src/constants/legacy-parity.test.ts), so a typo can never change business rules.
 *
 *   node scripts/port/snapshot-legacy-constants.mjs ../ShopVerse-v2.0.1
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const legacyRoot = resolve(process.argv[2] ?? '../ShopVerse-v2.0.1');
const m = await import(pathToFileURL(resolve(legacyRoot, 'js/shared/constants.js')).href);

const pick = [
  'APP',
  'LIMITS',
  'ROLES',
  'PERMISSIONS',
  'ROLE_PERMS',
  'ORDER_STATUS',
  'ORDER_TRANSITIONS',
  'RESERVED_STATUSES',
  'REVENUE_STATUSES',
  'OPEN_STATUSES',
  'PAYMENT_METHODS',
  'PAYMENT_STATUS',
  'TICKET_STATUS',
  'TICKET_PRIORITY',
  'PRODUCT_STATUS',
  'PRODUCT_TYPES',
  'COUPON_TYPES',
  'COUPON_APPLIES',
  'INVENTORY_MOVEMENT_TYPES',
  'DIVISIONS',
  'DISTRICT_BN',
];
const snapshot = { source: 'ShopVerse v2.0.1 js/shared/constants.js', constants: {}, patterns: {} };
for (const k of pick) snapshot.constants[k] = m[k];
for (const [k, re] of Object.entries(m.PATTERNS))
  snapshot.patterns[k] = { source: re.source, flags: re.flags };

const out = resolve('firebase/legacy/constants.v2.0.1.json');
writeFileSync(out, JSON.stringify(snapshot, null, 2) + '\n');
console.log(
  'wrote',
  out,
  '—',
  pick.length,
  'constant groups,',
  Object.keys(snapshot.patterns).length,
  'patterns',
);
