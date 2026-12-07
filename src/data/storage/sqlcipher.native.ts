import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { getSecureStorage } from './secureStorage';
import { copyAndVerify, eligibleStorageKey, type Entry } from './cipher-migration';
import { StorageRuntimeError, storageCode } from './runtime-error';
import { serialQueue, type KeyValue } from './keyValue';

const filename = 'ishhisob-cipher-v1.db';
const keyName = 'ishhisob.sqlcipher.key.v1';
const authority = 'ishhisob-storage-encrypted-authority';
const run = serialQueue();
let connection: Promise<SQLite.SQLiteDatabase> | undefined;

async function open() {
  const keyFailure = (): never => { throw new StorageRuntimeError('SQLCIPHER_KEY'); };
  const secure = await getSecureStorage().catch(keyFailure);
  if (!secure) throw new StorageRuntimeError('SQLCIPHER_KEY');
  let key = await secure.get(keyName).catch(keyFailure);
  if (!key) {
    const file = new File(SQLite.defaultDatabaseDirectory, filename);
    if (file.exists || await AsyncStorage.getItem(authority)) throw new StorageRuntimeError('SQLCIPHER_KEY');
    key = [...await Crypto.getRandomBytesAsync(32)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    await secure.set(keyName, key).catch(keyFailure);
  }
  if (!/^[a-f0-9]{64}$/.test(key)) throw new StorageRuntimeError('SQLCIPHER_KEY');
  const db = await SQLite.openDatabaseAsync(filename, { useNewConnection: true });
  try {
    await db.execAsync("PRAGMA key = \"x'" + key + "'\"");
    const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
    if (!cipher?.cipher_version) throw new StorageRuntimeError('SQLCIPHER_BUILD');
    await db.execAsync('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS migration (version INTEGER PRIMARY KEY, count INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS legacy_manifest (key TEXT PRIMARY KEY, digest TEXT NOT NULL);');
    if (!await db.getFirstAsync('SELECT count FROM migration WHERE version = 1')) {
      const keys = (await AsyncStorage.getAllKeys()).filter(eligibleStorageKey);
      const entries: Entry[] = (await AsyncStorage.multiGet(keys)).flatMap(([item, value]) =>
        value === null ? [] : [{ key: item, value }]);
      const manifest = await Promise.all(entries.map(async row => ({ key: row.key,
        digest: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, row.value) })));
      // A pre-commit manifest is part of the same encrypted transaction.
      await db.withTransactionAsync(async () => {
        const tx = db;
        const copied = await copyAndVerify(entries,
          async row => { await tx.runAsync('INSERT INTO kv(key, value) VALUES (?, ?)', row.key, row.value); },
          async item => (await tx.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', item))?.value ?? null);
        if (copied !== entries.length) throw new Error('Encrypted record count mismatch.');
        for (const row of manifest) await tx.runAsync('INSERT INTO legacy_manifest(key, digest) VALUES (?, ?)', row.key, row.digest);
        await tx.runAsync('INSERT INTO migration(version, count) VALUES (1, ?)', copied);
      });
    }
    // From this point the legacy adapter must fail closed if a future build disables SQLCipher.
    await AsyncStorage.setItem(authority, '1');
    if (process.env.EXPO_PUBLIC_SQLCIPHER_CLEANUP_ENABLED === 'true') {
      await cleanupLegacy(db).catch(() => undefined);
    }
    return db;
  } catch (error) {
    await db.closeAsync().catch(() => undefined);
    throw error;
  }
}

async function cleanupLegacy(db: SQLite.SQLiteDatabase) {
  const manifest = await db.getAllAsync<{ key: string; digest: string }>('SELECT key, digest FROM legacy_manifest');
  for (const row of manifest) {
    if (!eligibleStorageKey(row.key)) continue;
    const original = await AsyncStorage.getItem(row.key);
    if (original !== null && await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, original) === row.digest) {
      await AsyncStorage.removeItem(row.key);
    }
    if (await AsyncStorage.getItem(row.key) === null) await db.runAsync('DELETE FROM legacy_manifest WHERE key = ?', row.key);
  }
}

function database() {
  connection ??= open().catch(error => {
    connection = undefined;
    throw new StorageRuntimeError(storageCode(error, 'SQLCIPHER_OPEN'));
  });
  return connection;
}

export const encryptedStorage: KeyValue = {
  get: key => run(async () => (await (await database()).getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key))?.value ?? null),
  set: (key, value) => run(async () => { await (await database()).runAsync('INSERT OR REPLACE INTO kv(key, value) VALUES (?, ?)', key, value); }),
  remove: key => run(async () => { await (await database()).runAsync('DELETE FROM kv WHERE key = ?', key); }),
};

export async function removeEncryptedPrefix(prefix: string) {
  await run(async () => {
    const db = await database();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM kv WHERE substr(key, 1, length(?)) = ?', prefix, prefix);
      await db.runAsync('DELETE FROM legacy_manifest WHERE substr(key, 1, length(?)) = ?', prefix, prefix);
    });
  });
}
