import type { KeyValue } from './keyValue';

export interface AccountIdentity {
  projectId: string;
  uid: string;
}

function encode(value: string) {
  return Array.from(value, (letter) => letter.codePointAt(0)?.toString(16)).join('-');
}

export function accountStoragePrefix(account: AccountIdentity) {
  if (!account.projectId || !account.uid) throw new Error('Mahalliy hisob identifikatori mavjud emas.');
  return 'ishhisob.account.' + encode(account.projectId) + '.' + encode(account.uid) + '.';
}

export function scopeStorage(storage: KeyValue, prefix: string): KeyValue {
  const scoped = (key: string) => prefix + key.replaceAll(':', '.');
  return {
    get: (key) => storage.get(scoped(key)),
    set: (key, value) => storage.set(scoped(key), value),
    remove: (key) => storage.remove(scoped(key)),
  };
}
