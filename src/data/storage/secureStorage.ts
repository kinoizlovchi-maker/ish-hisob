import * as SecureStore from 'expo-secure-store';

import type { KeyValue } from './keyValue';

export async function getSecureStorage(): Promise<KeyValue | null> {
  if (!await SecureStore.isAvailableAsync()) return null;
  return {
    get: (key) => SecureStore.getItemAsync(key),
    set: (key, value) => SecureStore.setItemAsync(key, value),
    remove: (key) => SecureStore.deleteItemAsync(key),
  };
}
