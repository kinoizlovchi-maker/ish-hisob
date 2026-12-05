export type FirebaseErrorCode =
  | 'disabled' | 'invalid-config' | 'unsupported-platform' | 'native-unavailable'
  | 'invalid-scope' | 'unauthenticated' | 'permission-denied' | 'unavailable'
  | 'writes-disabled' | 'read-failed';

export class FirebaseFoundationError extends Error {
  constructor(readonly code: FirebaseErrorCode, message: string) {
    super(message);
    this.name = 'FirebaseFoundationError';
  }
}

export function firebaseReadError(error: unknown): FirebaseFoundationError {
  if (error instanceof FirebaseFoundationError) return error;
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code.split('/').at(-1) : undefined;
  switch (code) {
    case 'unauthenticated':
      return new FirebaseFoundationError('unauthenticated', 'Firebase sessiyasi talab qilinadi.');
    case 'permission-denied':
      return new FirebaseFoundationError('permission-denied', 'Bu ma’lumotni o‘qishga ruxsat berilmagan.');
    case 'unavailable':
    case 'deadline-exceeded':
      return new FirebaseFoundationError('unavailable', 'Firebase bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.');
    default:
      return new FirebaseFoundationError('read-failed', 'Firebase ma’lumotini o‘qib bo‘lmadi.');
  }
}

export function rejectCloudWrite(): Promise<never> {
  return Promise.reject(new FirebaseFoundationError(
    'writes-disabled', 'Firebase orqali yozish autentifikatsiya va server amallari tayyorlanguncha yopiq.',
  ));
}
