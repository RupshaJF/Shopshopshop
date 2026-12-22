import { NextResponse } from 'next/server';
import {
  readFirebaseAdminConfig,
  readFirebaseWebConfig,
  readImageProviderConfig,
  readSessionConfig,
} from '@/config/env';
import { PUBLIC_ENV } from '@/config/public-env';

export const dynamic = 'force-dynamic';

type Check = 'ok' | 'missing' | 'incomplete' | 'invalid';

/** Deployment readiness probe. States only — no variable names, no values, nothing an outsider could use. */
export function GET() {
  let sessions: Check = 'ok';
  try {
    readSessionConfig(process.env);
  } catch {
    sessions = 'invalid';
  }
  let images: Check = 'ok';
  try {
    const image = readImageProviderConfig(process.env);
    images = image.id === 'none' ? 'ok' : image.status;
  } catch {
    images = 'invalid';
  }
  const checks = {
    firebaseWeb: readFirebaseWebConfig(PUBLIC_ENV).status,
    firebaseAdmin: readFirebaseAdminConfig(process.env).status,
    sessions,
    images,
  } satisfies Record<string, Check>;
  const ok = Object.values(checks).every((v) => v === 'ok');
  return NextResponse.json(
    { ok, checks },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
