/**
 * Environment readers. Pure functions over an env-like object so they can be tested without touching `process.env`.
 * Nothing here ever echoes a VALUE into an error — only variable NAMES — so a misconfiguration can never leak a secret into logs.
 */
import { z } from 'zod';

export type EnvSource = Readonly<Record<string, string | undefined>>;

export class ConfigError extends Error {
  readonly missing: readonly string[];
  constructor(message: string, missing: readonly string[] = []) {
    super(message);
    this.name = 'ConfigError';
    this.missing = missing;
  }
}

const present = (v: string | undefined): v is string => typeof v === 'string' && v.trim() !== '';

export type ConfigResult<T> =
  { status: 'missing' } | { status: 'incomplete'; missing: string[] } | { status: 'ok'; config: T };

/** All-or-nothing group: none set → `missing`; some set → `incomplete` (a half-configured service must never be used silently). */
function readGroup<K extends string>(
  env: EnvSource,
  required: readonly K[],
): ConfigResult<Record<K, string>> {
  const missing = required.filter((k) => !present(env[k]));
  if (missing.length === required.length) return { status: 'missing' };
  if (missing.length > 0) return { status: 'incomplete', missing: [...missing] };
  const config = Object.fromEntries(required.map((k) => [k, (env[k] as string).trim()])) as Record<
    K,
    string
  >;
  return { status: 'ok', config };
}

/* ───────────────────────── Firebase web app (public identifiers) ───────────────────────── */

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  messagingSenderId?: string;
}

export function readFirebaseWebConfig(env: EnvSource): ConfigResult<FirebaseWebConfig> {
  const r = readGroup(env, [
    'NEXT_PUBLIC_FIREBASE_API_KEY',
    'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    'NEXT_PUBLIC_FIREBASE_APP_ID',
  ] as const);
  if (r.status !== 'ok') return r;
  const sender = env['NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'];
  return {
    status: 'ok',
    config: {
      apiKey: r.config.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: r.config.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: r.config.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      appId: r.config.NEXT_PUBLIC_FIREBASE_APP_ID,
      ...(present(sender) ? { messagingSenderId: sender.trim() } : {}),
    },
  };
}

/* ───────────────────────── Firebase Admin SDK (server only) ───────────────────────── */

export interface FirebaseAdminConfig {
  projectId: string;
  /** `null` only when running against the local Emulator Suite, which needs no credentials. */
  credentials: { clientEmail: string; privateKey: string } | null;
}

/** The private key is usually pasted with literal "\n" sequences; turn them into real newlines. */
export const normalizePrivateKey = (key: string): string =>
  key.trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n').trim();

export function readFirebaseAdminConfig(env: EnvSource): ConfigResult<FirebaseAdminConfig> {
  const usingEmulator =
    present(env['FIRESTORE_EMULATOR_HOST']) || present(env['FIREBASE_AUTH_EMULATOR_HOST']);
  if (
    usingEmulator &&
    present(env['FIREBASE_ADMIN_PROJECT_ID']) &&
    !present(env['FIREBASE_ADMIN_PRIVATE_KEY'])
  ) {
    return {
      status: 'ok',
      config: { projectId: (env['FIREBASE_ADMIN_PROJECT_ID'] as string).trim(), credentials: null },
    };
  }
  const r = readGroup(env, [
    'FIREBASE_ADMIN_PROJECT_ID',
    'FIREBASE_ADMIN_CLIENT_EMAIL',
    'FIREBASE_ADMIN_PRIVATE_KEY',
  ] as const);
  if (r.status !== 'ok') return r;
  return {
    status: 'ok',
    config: {
      projectId: r.config.FIREBASE_ADMIN_PROJECT_ID,
      credentials: {
        clientEmail: r.config.FIREBASE_ADMIN_CLIENT_EMAIL,
        privateKey: normalizePrivateKey(r.config.FIREBASE_ADMIN_PRIVATE_KEY),
      },
    },
  };
}

/* ───────────────────────── sessions ───────────────────────── */

export interface SessionConfig {
  storeSeconds: number;
  adminSeconds: number;
}

const sessionSchema = z.object({
  STORE_SESSION_DAYS: z.coerce.number().int().min(1).max(14).default(5),
  ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(24).default(8),
});

/** Firebase accepts session cookies from 5 minutes to 14 days; the admin cookie is deliberately much shorter than the store's. */
export function readSessionConfig(env: EnvSource): SessionConfig {
  const parsed = sessionSchema.safeParse({
    STORE_SESSION_DAYS: present(env['STORE_SESSION_DAYS']) ? env['STORE_SESSION_DAYS'] : undefined,
    ADMIN_SESSION_HOURS: present(env['ADMIN_SESSION_HOURS'])
      ? env['ADMIN_SESSION_HOURS']
      : undefined,
  });
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '')))].filter(
      Boolean,
    );
    throw new ConfigError(
      `Invalid session settings: ${names.join(', ')} (store: 1–14 days, admin: 1–24 hours).`,
      names,
    );
  }
  return {
    storeSeconds: parsed.data.STORE_SESSION_DAYS * 86_400,
    adminSeconds: parsed.data.ADMIN_SESSION_HOURS * 3600,
  };
}

/* ───────────────────────── image provider ───────────────────────── */

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

export type ImageProviderConfig =
  | { id: 'none' }
  | { id: 'cloudinary'; status: 'incomplete'; missing: string[] }
  | { id: 'cloudinary'; status: 'ok'; config: CloudinaryConfig };

export function readImageProviderConfig(env: EnvSource): ImageProviderConfig {
  const which = (env['IMAGE_PROVIDER'] ?? 'none').trim().toLowerCase();
  if (which === '' || which === 'none') return { id: 'none' };
  if (which !== 'cloudinary')
    throw new ConfigError('IMAGE_PROVIDER must be "none" or "cloudinary".', ['IMAGE_PROVIDER']);
  const r = readGroup(env, [
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
  ] as const);
  if (r.status === 'missing')
    return {
      id: 'cloudinary',
      status: 'incomplete',
      missing: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
    };
  if (r.status === 'incomplete')
    return { id: 'cloudinary', status: 'incomplete', missing: r.missing };
  const folder =
    (env['CLOUDINARY_UPLOAD_FOLDER'] ?? '').trim().replace(/^\/+|\/+$/g, '') || 'shopverse';
  return {
    id: 'cloudinary',
    status: 'ok',
    config: {
      cloudName: r.config.CLOUDINARY_CLOUD_NAME,
      apiKey: r.config.CLOUDINARY_API_KEY,
      apiSecret: r.config.CLOUDINARY_API_SECRET,
      folder,
    },
  };
}

/* ───────────────────────── app ───────────────────────── */

export type AppEnvironment = 'development' | 'staging' | 'production';

export function readAppEnvironment(env: EnvSource): AppEnvironment {
  const v = env['NEXT_PUBLIC_APP_ENV'];
  return v === 'staging' || v === 'production' ? v : 'development';
}

/** The canonical site origin, without a trailing slash. Falls back to localhost for development only. */
export function readAppUrl(env: EnvSource): string {
  const raw = env['NEXT_PUBLIC_APP_URL'];
  if (!present(raw)) return 'http://localhost:3000';
  try {
    return new URL(raw).origin;
  } catch {
    throw new ConfigError('NEXT_PUBLIC_APP_URL is not a valid URL.', ['NEXT_PUBLIC_APP_URL']);
  }
}
