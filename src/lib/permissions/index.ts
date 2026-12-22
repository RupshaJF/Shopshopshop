import {
  PERMISSION_IDS,
  ROLE_IDS,
  ROLE_PERMS,
  type PermissionId,
  type RoleId,
} from '@/constants/roles';

export type { PermissionId, RoleId };

export function isRoleId(value: unknown): value is RoleId {
  return typeof value === 'string' && (ROLE_IDS as readonly string[]).includes(value);
}

export function isPermissionId(value: unknown): value is PermissionId {
  return typeof value === 'string' && (PERMISSION_IDS as readonly string[]).includes(value);
}

/** Every permission a role holds. `super_admin` holds all of them. */
export function permissionsOf(role: RoleId): readonly PermissionId[] {
  return role === 'super_admin' ? PERMISSION_IDS : ROLE_PERMS[role];
}

export function roleCan(role: RoleId | null | undefined, permission: PermissionId): boolean {
  if (!role) return false;
  return role === 'super_admin' || ROLE_PERMS[role].includes(permission);
}

export function roleCanAny(
  role: RoleId | null | undefined,
  permissions: readonly PermissionId[],
): boolean {
  return permissions.some((p) => roleCan(role, p));
}

/** What the server knows about an active staff member (built from `staff/{uid}` — never from anything the browser sends). */
export interface StaffContext {
  uid: string;
  role: RoleId;
  email: string;
  name: string;
}

/**
 * Turns a `staff/{uid}` document into a context, or `null` when it grants nothing.
 * Same strictness as the legacy rules: `active` must be the boolean `true` (the string "true" does not count) and the
 * role must be one of the seven known roles.
 */
export function resolveStaff(uid: string, doc: unknown): StaffContext | null {
  if (typeof doc !== 'object' || doc === null) return null;
  const d = doc as Record<string, unknown>;
  if (d['active'] !== true || !isRoleId(d['role'])) return null;
  return {
    uid,
    role: d['role'],
    email: typeof d['email'] === 'string' ? d['email'] : '',
    name: typeof d['name'] === 'string' ? d['name'] : '',
  };
}

export function staffCan(
  staff: StaffContext | null | undefined,
  permission: PermissionId,
): boolean {
  return staff ? roleCan(staff.role, permission) : false;
}

/** `null` permission = any active staff member. */
export function staffMeets(
  staff: StaffContext | null | undefined,
  requirement: PermissionId | readonly PermissionId[] | null,
): boolean {
  if (!staff) return false;
  if (requirement === null) return true;
  return typeof requirement === 'string'
    ? roleCan(staff.role, requirement)
    : roleCanAny(staff.role, requirement);
}
