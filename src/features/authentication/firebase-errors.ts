/** Maps Firebase Auth error codes to a small set of message keys (the texts live in the dictionaries). Never reveals whether an e-mail exists. */
export type AuthErrorKey =
  | 'invalidCredentials'
  | 'disabled'
  | 'tooMany'
  | 'network'
  | 'popupBlocked'
  | 'cancelled'
  | 'notConfigured'
  | 'generic';

export function firebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

export function authErrorKey(error: unknown): AuthErrorKey {
  switch (firebaseErrorCode(error)) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
    case 'auth/missing-password':
      return 'invalidCredentials';
    case 'auth/user-disabled':
      return 'disabled';
    case 'auth/too-many-requests':
      return 'tooMany';
    case 'auth/network-request-failed':
      return 'network';
    case 'auth/popup-blocked':
      return 'popupBlocked';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'cancelled';
    case 'auth/operation-not-allowed':
    case 'auth/invalid-api-key':
    case 'auth/configuration-not-found':
      return 'notConfigured';
    default:
      return 'generic';
  }
}
