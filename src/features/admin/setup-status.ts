import {
  readFirebaseAdminConfig,
  readImageProviderConfig,
  readSessionConfig,
  type EnvSource,
} from '@/config/env';

export type SetupState = 'ok' | 'missing' | 'incomplete' | 'invalid';
export type ImageSetup = 'none' | 'ok' | 'incomplete';

export interface SetupStatus {
  firebaseAdmin: SetupState;
  sessions: SetupState;
  imageUploads: ImageSetup;
}

/** A configuration health summary for the dashboard. It reports STATES only — never variable names or values. */
export function readSetupStatus(env: EnvSource): SetupStatus {
  let sessions: SetupState = 'ok';
  try {
    readSessionConfig(env);
  } catch {
    sessions = 'invalid';
  }
  let imageUploads: ImageSetup = 'incomplete';
  try {
    const image = readImageProviderConfig(env);
    imageUploads = image.id === 'none' ? 'none' : image.status;
  } catch {
    imageUploads = 'incomplete';
  }
  return { firebaseAdmin: readFirebaseAdminConfig(env).status, sessions, imageUploads };
}
