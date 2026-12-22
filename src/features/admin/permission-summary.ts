import { PERMISSIONS, type PermissionGroup, type RoleId } from '@/constants/roles';
import { permissionsOf } from '@/lib/permissions';

export interface PermissionGroupSummary {
  group: PermissionGroup;
  count: number;
}

/** How many permissions a role holds in each area (only areas with at least one), for the dashboard's "your access" card. */
export function summarizePermissions(role: RoleId): {
  total: number;
  groups: PermissionGroupSummary[];
} {
  const perms = permissionsOf(role);
  const counts = new Map<PermissionGroup, number>();
  for (const p of perms)
    counts.set(PERMISSIONS[p].group, (counts.get(PERMISSIONS[p].group) ?? 0) + 1);
  return { total: perms.length, groups: [...counts].map(([group, count]) => ({ group, count })) };
}
