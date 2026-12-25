import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { ConfigError, readFirebaseAdminConfig } from '@/config/env';

// Re-exported so the rest of the code base never imports the Admin SDK directly (ESLint and an architecture test enforce this).
export { FieldValue } from 'firebase-admin/firestore';
export type { Firestore, Transaction } from 'firebase-admin/firestore';

/**
 * Firebase Admin SDK — the trusted server-side connection. It BYPASSES Firestore Security Rules, so every caller must authorise the
 * request itself (src/lib/auth/guards.ts) before touching data. This module is `server-only`: importing it from client code fails
 * the build, and the service-account key can never reach a browser bundle.
 */
const APP_NAME = 'shopverse-admin';

function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const result = readFirebaseAdminConfig(process.env);
  if (result.status === 'missing') {
    throw new ConfigError('Firebase Admin SDK is not configured.', [
      'FIREBASE_ADMIN_PROJECT_ID',
      'FIREBASE_ADMIN_CLIENT_EMAIL',
      'FIREBASE_ADMIN_PRIVATE_KEY',
    ]);
  }
  if (result.status === 'incomplete')
    throw new ConfigError('Firebase Admin SDK configuration is incomplete.', result.missing);
  const { projectId, credentials } = result.config;
  return initializeApp(
    {
      projectId,
      ...(credentials
        ? {
            credential: cert({
              projectId,
              clientEmail: credentials.clientEmail,
              privateKey: credentials.privateKey,
            }),
          }
        : {}),
    },
    APP_NAME,
  );
}

export const isAdminSdkConfigured = (): boolean =>
  readFirebaseAdminConfig(process.env).status === 'ok';

export const adminAuth = (): Auth => getAuth(adminApp());

let firestoreConfigured = false;
export function adminDb(): Firestore {
  const db = getFirestore(adminApp());
  if (!firestoreConfigured) {
    db.settings({ ignoreUndefinedProperties: true });
    firestoreConfigured = true;
  }
  return db;
}
