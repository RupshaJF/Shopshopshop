import type { PermissionId } from '@/constants/roles';
import { resolveStaff, staffMeets, type StaffContext } from '@/lib/permissions';

export type AdminAccessDecision =
  | { kind: 'ok'; staff: StaffContext }
  | { kind: 'unauthenticated' }
  | { kind: 'not_staff' }
  | { kind: 'forbidden'; staff: StaffContext };

/**
 * The single place that decides whether a request may use an admin feature. It is pure: the caller supplies the verified uid
 * (from a verified session cookie) and the `staff/{uid}` document read on the server — never anything the browser claims.
 */
export function decideAdminAccess(input: {
  uid: string | null;
  staffDoc: unknown;
  /** One permission, any-of a list, or `null` for "any active staff member". */
  requirement: PermissionId | readonly PermissionId[] | null;
}): AdminAccessDecision {
  if (input.uid === null) return { kind: 'unauthenticated' };
  const staff = resolveStaff(input.uid, input.staffDoc);
  if (!staff) return { kind: 'not_staff' };
  return staffMeets(staff, input.requirement)
    ? { kind: 'ok', staff }
    : { kind: 'forbidden', staff };
}

/** Firebase advises minting a session cookie only for a sign-in that happened moments ago. */
export function isRecentSignIn(
  authTimeSeconds: number,
  nowMs: number,
  maxAgeSeconds = 300,
): boolean {
  return (
    Number.isFinite(authTimeSeconds) &&
    nowMs / 1000 - authTimeSeconds <= maxAgeSeconds &&
    authTimeSeconds * 1000 <= nowMs + 60_000
  );
}
