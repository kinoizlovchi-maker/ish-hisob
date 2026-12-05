import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValue } from './keyValue';

export const localStorage: KeyValue = {
  get: (key) => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
  remove: (key) => AsyncStorage.removeItem(key),
};
