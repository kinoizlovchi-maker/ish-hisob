import AsyncStorage from '@react-native-async-storage/async-storage';

import { eligibleStorageKey } from './cipher-migration';
import type { KeyValue } from './keyValue';

const marker = 'ishhisob-storage-encrypted-authority';
const plain: KeyValue = {
  get: key => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
  remove: key => AsyncStorage.removeItem(key),
};

async function getStore(key: string): Promise<KeyValue> {
  if (!eligibleStorageKey(key)) return plain;
  const enabled = process.env.EXPO_PUBLIC_SQLCIPHER_ENABLED === 'true';
  if (!enabled) {
    if (await AsyncStorage.getItem(marker)) throw new Error('Encrypted storage is required for this device.');
    return plain;
  }
  return (await import('./sqlcipher.native')).encryptedStorage;
}

export const localStorage: KeyValue = {
  get: async key => (await getStore(key)).get(key),
  set: async (key, value) => (await getStore(key)).set(key, value),
  remove: async key => (await getStore(key)).remove(key),
};
