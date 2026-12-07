export type StorageCode = 'LOCAL_STORAGE' | 'SQLCIPHER_BUILD' | 'SQLCIPHER_KEY' | 'SQLCIPHER_OPEN' | 'SETUP_FORMAT' | 'START_TIMEOUT' | 'SECURE_WORKPLACE';

export class StorageRuntimeError extends Error {
  constructor(readonly code: StorageCode) {
    super(code);
  }
}

export function storageCode(error: unknown, fallback: StorageCode = 'LOCAL_STORAGE') {
  return error instanceof StorageRuntimeError ? error.code : fallback;
}

export function withStorageDeadline<T>(work: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new StorageRuntimeError('START_TIMEOUT')), milliseconds); }),
  ]).finally(() => clearTimeout(timer));
}
