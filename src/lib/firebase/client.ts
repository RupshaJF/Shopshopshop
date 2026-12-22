/**
 * Browser-side Firebase: Authentication ONLY (sign-in). Firestore and Storage are deliberately not imported here — all data access
 * runs on the server — which keeps the bundle small and the browser out of the database.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { readAppEnvironment, readFirebaseWebConfig } from '@/config/env';
import { PUBLIC_ENV } from '@/config/public-env';

export type ClientAuthResult =
  { ok: true; auth: Auth } | { ok: false; reason: 'missing' | 'incomplete' };

let emulatorConnected = false;

export function getClientAuth(): ClientAuthResult {
  const cfg = readFirebaseWebConfig(PUBLIC_ENV);
  if (cfg.status !== 'ok') return { ok: false, reason: cfg.status };
  const app = getApps().length > 0 ? getApp() : initializeApp(cfg.config);
  const auth = getAuth(app);
  const useEmulator =
    PUBLIC_ENV.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true' &&
    readAppEnvironment(PUBLIC_ENV) !== 'production';
  if (useEmulator && !emulatorConnected) {
    connectAuthEmulator(
      auth,
      PUBLIC_ENV.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ?? 'http://127.0.0.1:9099',
      { disableWarnings: true },
    );
    emulatorConnected = true;
  }
  return { ok: true, auth };
}
