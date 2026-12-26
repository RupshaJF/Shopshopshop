import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PermissionId } from '@/constants/roles';
import { adminAuth, adminDb, isAdminSdkConfigured } from '@/lib/firebase/admin';
import type { StaffContext } from '@/lib/permissions';
import { sessionCookieName, type SessionKind } from './cookies';
import { decideAdminAccess, type AdminAccessDecision } from './decide';

/**
 * Server-side authorisation. The Admin SDK bypasses Firestore Security Rules, so EVERY admin page, server action and route
 * handler must authorise itself here — a layout's check is not enough (Next.js renders layouts and pages independently, and a
 * server action can be invoked directly). `src/app/admin-guard.test.ts` fails the build if an admin page forgets to.
 */
const IS_PROD = process.env.NODE_ENV === 'production';

export type Requirement = PermissionId | readonly PermissionId[] | null;

export interface VerifiedSession {
  uid: string;
  email: string | null;
}

/** Verifies the session cookie with Firebase (signature, expiry AND revocation). Memoised for the duration of one request. */
export const getVerifiedSession = cache(
  async (kind: SessionKind): Promise<VerifiedSession | null> => {
    if (!isAdminSdkConfigured()) return null;
    const jar = await cookies();
    const value = jar.get(sessionCookieName(kind, IS_PROD))?.value;
    if (!value) return null;
    try {
      const decoded = await adminAuth().verifySessionCookie(value, true);
      return { uid: decoded.uid, email: decoded.email ?? null };
    } catch {
      return null;
    }
  },
);

const readStaffDoc = cache(async (uid: string): Promise<unknown> =>
  (await adminDb().doc(`staff/${uid}`).get()).data(),
);

/** The decision, without any side effect. */
export async function resolveAdminAccess(requirement: Requirement): Promise<AdminAccessDecision> {
  const session = await getVerifiedSession('admin');
  const staffDoc = session ? await readStaffDoc(session.uid) : undefined;
  return decideAdminAccess({ uid: session?.uid ?? null, staffDoc, requirement });
}

/** For pages and layouts: sends the visitor to the right place when access is not granted. */
export async function requireStaff(requirement: Requirement = null): Promise<StaffContext> {
  const decision = await resolveAdminAccess(requirement);
  switch (decision.kind) {
    case 'ok':
      return decision.staff;
    case 'forbidden':
      return redirect('/admin/forbidden');
    case 'not_staff':
      return redirect('/admin/login?reason=revoked');
    case 'unauthenticated':
      return redirect('/admin/login');
  }
}

export class AuthorizationError extends Error {
  readonly status: 401 | 403;
  constructor(status: 401 | 403) {
    super(status === 401 ? 'Not signed in' : 'Not allowed');
    this.name = 'AuthorizationError';
    this.status = status;
  }
}

/** For server actions and route handlers: throws instead of redirecting, so the caller can answer with 401/403. */
export async function assertStaff(requirement: Requirement = null): Promise<StaffContext> {
  const decision = await resolveAdminAccess(requirement);
  if (decision.kind === 'ok') return decision.staff;
  throw new AuthorizationError(decision.kind === 'forbidden' ? 403 : 401);
}

/** For customer Server Actions: the verified customer session (signature, expiry AND revocation checked), or a 401. */
export async function assertCustomer(): Promise<VerifiedSession> {
  const session = await getVerifiedSession('store');
  if (!session) throw new AuthorizationError(401);
  return session;
}
