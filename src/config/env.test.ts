import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  readAppEnvironment,
  readAppUrl,
  readFirebaseAdminConfig,
  readFirebaseWebConfig,
  readImageProviderConfig,
  readSessionConfig,
} from './env';

const WEB = {
  NEXT_PUBLIC_FIREBASE_API_KEY: 'key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:123:web:abc',
};

describe('readFirebaseWebConfig', () => {
  it('nothing set → missing; some set → incomplete (names only); all set → ok', () => {
    expect(readFirebaseWebConfig({})).toEqual({ status: 'missing' });
    expect(readFirebaseWebConfig({ NEXT_PUBLIC_FIREBASE_API_KEY: '  ' })).toEqual({
      status: 'missing',
    });
    const partial = readFirebaseWebConfig({
      NEXT_PUBLIC_FIREBASE_API_KEY: 'key',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo',
    });
    expect(partial).toEqual({
      status: 'incomplete',
      missing: ['NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_APP_ID'],
    });
    expect(
      readFirebaseWebConfig({ ...WEB, NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: ' 99 ' }),
    ).toEqual({
      status: 'ok',
      config: {
        apiKey: 'key',
        authDomain: 'demo.firebaseapp.com',
        projectId: 'demo',
        appId: '1:123:web:abc',
        messagingSenderId: '99',
      },
    });
    const ok = readFirebaseWebConfig(WEB);
    expect(ok.status === 'ok' && 'messagingSenderId' in ok.config).toBe(false);
  });

  it('has no storage-bucket setting at all (this app does not use Firebase Storage)', () => {
    const ok = readFirebaseWebConfig({
      ...WEB,
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
    });
    expect(ok.status === 'ok' && Object.keys(ok.config)).not.toContain('storageBucket');
  });
});

describe('readFirebaseAdminConfig', () => {
  const ADMIN = {
    FIREBASE_ADMIN_PROJECT_ID: 'demo',
    FIREBASE_ADMIN_CLIENT_EMAIL: 'sa@demo.iam.gserviceaccount.com',
  };

  it('missing / incomplete / ok', () => {
    expect(readFirebaseAdminConfig({})).toEqual({ status: 'missing' });
    expect(readFirebaseAdminConfig(ADMIN)).toEqual({
      status: 'incomplete',
      missing: ['FIREBASE_ADMIN_PRIVATE_KEY'],
    });
    const ok = readFirebaseAdminConfig({ ...ADMIN, FIREBASE_ADMIN_PRIVATE_KEY: 'KEY' });
    expect(ok).toEqual({
      status: 'ok',
      config: {
        projectId: 'demo',
        credentials: { clientEmail: 'sa@demo.iam.gserviceaccount.com', privateKey: 'KEY' },
      },
    });
  });

  it('turns literal \\n sequences and surrounding quotes of a pasted private key into a real PEM', () => {
    const r = readFirebaseAdminConfig({
      ...ADMIN,
      FIREBASE_ADMIN_PRIVATE_KEY:
        '"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n"',
    });
    expect(r.status === 'ok' && r.config.credentials?.privateKey).toBe(
      '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    );
  });

  it('the local Emulator Suite needs only a project id; real credentials still win when present', () => {
    const emu = readFirebaseAdminConfig({
      FIREBASE_ADMIN_PROJECT_ID: 'demo-shop',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    });
    expect(emu).toEqual({ status: 'ok', config: { projectId: 'demo-shop', credentials: null } });
    const both = readFirebaseAdminConfig({
      ...ADMIN,
      FIREBASE_ADMIN_PRIVATE_KEY: 'K',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    });
    expect(both.status === 'ok' && both.config.credentials).not.toBeNull();
    expect(readFirebaseAdminConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toEqual({
      status: 'missing',
    });
  });
});

describe('readSessionConfig', () => {
  it('defaults: store 5 days, admin 8 hours (in seconds)', () => {
    expect(readSessionConfig({})).toEqual({ storeSeconds: 5 * 86_400, adminSeconds: 8 * 3600 });
    expect(readSessionConfig({ STORE_SESSION_DAYS: '14', ADMIN_SESSION_HOURS: '1' })).toEqual({
      storeSeconds: 14 * 86_400,
      adminSeconds: 3600,
    });
  });

  it('rejects values outside what Firebase allows, naming the variable but never echoing the value', () => {
    for (const bad of [
      { STORE_SESSION_DAYS: '15' },
      { STORE_SESSION_DAYS: '0' },
      { ADMIN_SESSION_HOURS: '25' },
      { ADMIN_SESSION_HOURS: 'p@ssw0rd-like-secret' },
    ]) {
      let error: unknown;
      try {
        readSessionConfig(bad);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ConfigError);
      const message = (error as ConfigError).message;
      expect(message).not.toContain('p@ssw0rd-like-secret');
      expect((error as ConfigError).missing.length).toBe(1);
    }
  });
});

describe('readImageProviderConfig', () => {
  it('defaults to "none" (uploads disabled; the Image URL field keeps working)', () => {
    expect(readImageProviderConfig({})).toEqual({ id: 'none' });
    expect(readImageProviderConfig({ IMAGE_PROVIDER: 'NONE' })).toEqual({ id: 'none' });
  });

  it('cloudinary needs all three credentials; otherwise it is reported incomplete, never half-used', () => {
    expect(readImageProviderConfig({ IMAGE_PROVIDER: 'cloudinary' })).toEqual({
      id: 'cloudinary',
      status: 'incomplete',
      missing: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
    });
    expect(
      readImageProviderConfig({
        IMAGE_PROVIDER: 'cloudinary',
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'k',
      }),
    ).toEqual({
      id: 'cloudinary',
      status: 'incomplete',
      missing: ['CLOUDINARY_API_SECRET'],
    });
    const ok = readImageProviderConfig({
      IMAGE_PROVIDER: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'k',
      CLOUDINARY_API_SECRET: 's',
      CLOUDINARY_UPLOAD_FOLDER: '/my/shop/',
    });
    expect(ok).toEqual({
      id: 'cloudinary',
      status: 'ok',
      config: { cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'my/shop' },
    });
  });

  it('an unknown provider is a configuration error (e.g. firebase-storage is not an option)', () => {
    expect(() => readImageProviderConfig({ IMAGE_PROVIDER: 'firebase-storage' })).toThrow(
      ConfigError,
    );
  });
});

describe('app settings', () => {
  it('environment name and canonical origin', () => {
    expect(readAppEnvironment({})).toBe('development');
    expect(readAppEnvironment({ NEXT_PUBLIC_APP_ENV: 'staging' })).toBe('staging');
    expect(readAppEnvironment({ NEXT_PUBLIC_APP_ENV: 'production' })).toBe('production');
    expect(readAppEnvironment({ NEXT_PUBLIC_APP_ENV: 'prod' })).toBe('development');
    expect(readAppUrl({})).toBe('http://localhost:3000');
    expect(readAppUrl({ NEXT_PUBLIC_APP_URL: 'https://shop.example.com/some/path/' })).toBe(
      'https://shop.example.com',
    );
    expect(() => readAppUrl({ NEXT_PUBLIC_APP_URL: 'not a url' })).toThrow(ConfigError);
  });
});
