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

function databaseFileUri(directory: string) {
  if (directory.startsWith('file:///')) return directory;
  if (!directory.startsWith('/')) throw new Error('Invalid database directory.');
  return 'file://' + directory.split('/').map(encodeURIComponent).join('/');
}

function failureKind(cause: unknown) {
  const message = cause instanceof Error ? cause.message : '';
  if (/URI is not absolute|Invalid database directory/i.test(message)) return 'invalid-file-uri';
  if (/not a database|file is encrypted/i.test(message)) return 'unreadable-db';
  if (/database is (locked|busy)/i.test(message)) return 'locked';
  if (/unable to open|cannot open|could not open/i.test(message)) return 'cannot-open';
  if (/disk is full|SQLITE_FULL/i.test(message)) return 'disk-full';
  return 'operation-failed';
}

async function open() {
  let stage = 'secure-read';
  let db: SQLite.SQLiteDatabase | undefined;
  try {
    const secure = await getSecureStorage();
    if (!secure) throw new StorageRuntimeError('SQLCIPHER_KEY');
    let key = await secure.get(keyName);
    if (key === null) {
      stage = 'existing-db-check';
      const file = new File(databaseFileUri(SQLite.defaultDatabaseDirectory), filename);
      if (file.exists || await AsyncStorage.getItem(authority)) throw new StorageRuntimeError('SQLCIPHER_KEY');
      stage = 'secure-write';
      key = [...await Crypto.getRandomBytesAsync(32)].map(byte => byte.toString(16).padStart(2, '0')).join('');
      await secure.set(keyName, key);
      if (await secure.get(keyName) !== key) throw new StorageRuntimeError('SQLCIPHER_KEY');
    }
    if (!/^[a-f0-9]{64}$/.test(key)) throw new StorageRuntimeError('SQLCIPHER_KEY');
    stage = 'sqlite-open';
    db = await SQLite.openDatabaseAsync(filename, { useNewConnection: true });
    stage = 'cipher-version';
    const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
    if (!cipher?.cipher_version) throw new StorageRuntimeError('SQLCIPHER_BUILD');
    stage = 'cipher-key';
    await db.execAsync("PRAGMA key = \"x'" + key + "'\"");
    stage = 'schema';
    await db.execAsync('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS migration (version INTEGER PRIMARY KEY, count INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS legacy_manifest (key TEXT PRIMARY KEY, digest TEXT NOT NULL);');
    stage = 'migration';
    if (!await db.getFirstAsync('SELECT count FROM migration WHERE version = 1')) {
      const keys = (await AsyncStorage.getAllKeys()).filter(eligibleStorageKey);
      const rows = keys.length ? await AsyncStorage.multiGet(keys) : [];
      const entries: Entry[] = rows.map(([item, value], index) => {
        if (item !== keys[index] || typeof value !== 'string') throw new Error('Legacy storage snapshot changed.');
        return { key: item, value };
      });
      if (entries.length !== keys.length) throw new Error('Legacy storage snapshot incomplete.');
      const manifest = await Promise.all(entries.map(async row => ({ key: row.key,
        digest: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, row.value) })));
      // A pre-commit manifest is part of the same encrypted transaction.
      const tx = db;
      await tx.withTransactionAsync(async () => {
        const copied = await copyAndVerify(entries,
          async row => { await tx.runAsync('INSERT INTO kv(key, value) VALUES (?, ?)', row.key, row.value); },
          async item => (await tx.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', item))?.value ?? null);
        if (copied !== entries.length) throw new Error('Encrypted record count mismatch.');
        for (const row of manifest) await tx.runAsync('INSERT INTO legacy_manifest(key, digest) VALUES (?, ?)', row.key, row.digest);
        await tx.runAsync('INSERT INTO migration(version, count) VALUES (1, ?)', copied);
      });
    }
    // From this point the legacy adapter must fail closed if a future build disables SQLCipher.
    stage = 'authority';
    await AsyncStorage.setItem(authority, '1');
    if (process.env.EXPO_PUBLIC_SQLCIPHER_CLEANUP_ENABLED === 'true') {
      await cleanupLegacy(db).catch(() => undefined);
    }
    return db;
  } catch (error) {
    const code = stage.startsWith('secure-') ? 'SQLCIPHER_KEY' : storageCode(error, 'SQLCIPHER_OPEN');
    // Native rejections can include SQL text, paths or values. Log only fixed diagnostics.
    console.warn('[IshHisob SQLCipher]', code, stage, failureKind(error));
    await db?.closeAsync().catch(() => undefined);
    throw new StorageRuntimeError(code);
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
    throw error;
  });
  return connection;
}

export const encryptedStorage: KeyValue = {
  transaction: operation => run(async () => {
    const db = await database();
    let result: Awaited<ReturnType<typeof operation>> | undefined;
    await db.withTransactionAsync(async () => {
      result = await operation({
        get: async key => (await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key))?.value ?? null,
        set: async (key, value) => { await db.runAsync('INSERT OR REPLACE INTO kv(key, value) VALUES (?, ?)', key, value); },
        remove: async key => { await db.runAsync('DELETE FROM kv WHERE key = ?', key); },
      });
    });
    return result as Awaited<ReturnType<typeof operation>>;
  }),
  compareAndSet: (key, expected, value) => run(async () => {
    const db = await database();
    const result = expected === null
      ? await db.runAsync('INSERT OR IGNORE INTO kv(key, value) VALUES (?, ?)', key, value)
      : await db.runAsync('UPDATE kv SET value = ? WHERE key = ? AND value = ?', value, key, expected);
    return result.changes === 1;
  }),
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
