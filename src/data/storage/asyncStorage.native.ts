import { eligibleStorageKey } from './cipher-migration';
import type { KeyValue } from './keyValue';
import { StorageRuntimeError } from './runtime-error';

async function asyncStorage() {
  return (await import('@react-native-async-storage/async-storage').catch(() => {
    throw new StorageRuntimeError('LOCAL_STORAGE');
  })).default;
}

const marker = 'ishhisob-storage-encrypted-authority';
const plain: KeyValue = {
  get: async key => (await asyncStorage()).getItem(key),
  set: async (key, value) => (await asyncStorage()).setItem(key, value),
  remove: async key => (await asyncStorage()).removeItem(key),
};

async function getStore(key: string): Promise<KeyValue> {
  if (!eligibleStorageKey(key)) return plain;
  const enabled = process.env.EXPO_PUBLIC_SQLCIPHER_ENABLED === 'true';
  if (!enabled) {
    if (await plain.get(marker)) throw new StorageRuntimeError('SQLCIPHER_BUILD');
    return plain;
  }
  return (await import('./sqlcipher.native').catch(() => { throw new StorageRuntimeError('SQLCIPHER_BUILD'); })).encryptedStorage;
}

export const localStorage: KeyValue = {
  get: async key => (await getStore(key)).get(key),
  set: async (key, value) => (await getStore(key)).set(key, value),
  remove: async key => (await getStore(key)).remove(key),
};
