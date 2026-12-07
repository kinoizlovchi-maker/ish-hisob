import { StorageRuntimeError } from './runtime-error';

import type { KeyValue } from './keyValue';

export async function getSecureStorage(): Promise<KeyValue | null> {
  const SecureStore = await import('expo-secure-store').catch(() => { throw new StorageRuntimeError('SECURE_WORKPLACE'); });
  if (!await SecureStore.isAvailableAsync()) return null;
  function nativeError(): never { throw new StorageRuntimeError('SECURE_WORKPLACE'); }
  return {
    get: (key) => SecureStore.getItemAsync(key).catch(nativeError),
    set: (key, value) => SecureStore.setItemAsync(key, value).catch(nativeError),
    remove: (key) => SecureStore.deleteItemAsync(key).catch(nativeError),
  };
}
