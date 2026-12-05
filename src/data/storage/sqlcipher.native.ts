import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { getSecureStorage } from './secureStorage';
import { copyAndVerify, eligibleStorageKey, type Entry } from './cipher-migration';
import { serialQueue, type KeyValue } from './keyValue';

const filename = 'ishhisob-cipher-v1.db';
const keyName = 'ishhisob.sqlcipher.key.v1';
const authority = 'ishhisob-storage-encrypted-authority';
const run = serialQueue();
let connection: Promise<SQLite.SQLiteDatabase> | undefined;

async function open() {
  const secure = await getSecureStorage();
  if (!secure) throw new Error('Secure key storage unavailable.');
  let key = await secure.get(keyName);
  if (!key) {
    const file = new File(SQLite.defaultDatabaseDirectory, filename);
    if (file.exists || await AsyncStorage.getItem(authority)) throw new Error('Encryption key missing. Recovery required.');
    key = [...await Crypto.getRandomBytesAsync(32)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    await secure.set(keyName, key);
  }
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid database key.');
  const db = await SQLite.openDatabaseAsync(filename, { useNewConnection: true });
  try {
    await db.execAsync("PRAGMA key = \"x'" + key + "'\"");
    const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
    if (!cipher?.cipher_version) throw new Error('SQLCipher unavailable in this build.');
    await db.execAsync('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS migration (version INTEGER PRIMARY KEY, count INTEGER NOT NULL);');
    if (!await db.getFirstAsync('SELECT count FROM migration WHERE version = 1')) {
      const keys = (await AsyncStorage.getAllKeys()).filter(eligibleStorageKey);
      const entries: Entry[] = (await AsyncStorage.multiGet(keys)).flatMap(([item, value]) =>
        value === null ? [] : [{ key: item, value }]);
      // A pre-commit manifest is part of the same encrypted transaction.
      await db.withExclusiveTransactionAsync(async tx => {
        const copied = await copyAndVerify(entries,
          async row => { await tx.runAsync('INSERT INTO kv(key, value) VALUES (?, ?)', row.key, row.value); },
          async item => (await tx.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', item))?.value ?? null);
        if (copied !== entries.length) throw new Error('Encrypted record count mismatch.');
        await tx.runAsync('INSERT INTO migration(version, count) VALUES (1, ?)', copied);
      });
    }
    // From this point the legacy adapter must fail closed if a future build disables SQLCipher.
    await AsyncStorage.setItem(authority, '1');
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

function database() {
  connection ??= open().catch(error => { connection = undefined; throw error; });
  return connection;
}

export const encryptedStorage: KeyValue = {
  get: key => run(async () => (await (await database()).getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key))?.value ?? null),
  set: (key, value) => run(async () => { await (await database()).runAsync('INSERT OR REPLACE INTO kv(key, value) VALUES (?, ?)', key, value); }),
  remove: key => run(async () => { await (await database()).runAsync('DELETE FROM kv WHERE key = ?', key); }),
};

export async function removeEncryptedPrefix(prefix: string) {
  await run(async () => {
    await (await database()).runAsync('DELETE FROM kv WHERE substr(key, 1, length(?)) = ?', prefix, prefix);
  });
}
