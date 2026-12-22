/**
 * The legacy Security Rules (firebase/legacy/firestore.rules.v2.0.1) hold their own copy of the role → permission table.
 * This test parses that copy and proves it equals the TypeScript table, and that every permission the rules mention exists.
 * If the two ever drift, a role would be able to do something in one layer that the other forbids.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PERMISSION_IDS, ROLE_PERMS } from '@/constants/roles';

const rules = readFileSync(
  fileURLToPath(new URL('../../../firebase/legacy/firestore.rules.v2.0.1', import.meta.url)),
  'utf8',
);

function parseRolePerms(): Record<string, string[]> {
  const start = rules.indexOf('function rolePerms(r)');
  const end = rules.indexOf('match /staff/{uid}', start);
  expect(start, 'rolePerms() not found in the legacy rules').toBeGreaterThan(-1);
  const body = rules.slice(start, end);
  const out: Record<string, string[]> = {};
  for (const m of body.matchAll(/r == '([a-z_]+)' \? \[([^\]]*)\]/g)) {
    const role = m[1] ?? '';
    out[role] = [...(m[2] ?? '').matchAll(/'([a-z.]+)'/g)].map((x) => x[1] ?? '');
  }
  return out;
}

describe('TypeScript permissions agree with the legacy firestore.rules', () => {
  it('rolePerms() lists exactly the same permissions for each of the six non-super roles', () => {
    const fromRules = parseRolePerms();
    expect(Object.keys(fromRules).sort()).toEqual(Object.keys(ROLE_PERMS).sort());
    for (const [role, perms] of Object.entries(ROLE_PERMS)) {
      expect([...perms].sort(), role).toEqual([...(fromRules[role] ?? [])].sort());
    }
  });

  it('every permission string the rules mention is a known permission', () => {
    const mentioned = new Set([...rules.matchAll(/'([a-z]+\.[a-z]+)'/g)].map((m) => m[1] ?? ''));
    expect(mentioned.size).toBeGreaterThan(20);
    for (const p of mentioned) expect(PERMISSION_IDS as readonly string[], p).toContain(p);
  });

  it('every permission in the TypeScript table is used by at least one role or by Super Admin only (never orphaned silently)', () => {
    const held = new Set(Object.values(ROLE_PERMS).flat());
    const superOnly = PERMISSION_IDS.filter((p) => !held.has(p));
    expect(superOnly.sort()).toEqual(['migrate.run', 'staff.manage']);
  });
});
