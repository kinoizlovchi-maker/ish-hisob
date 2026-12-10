const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);

const modulePath = require.resolve('../src/data/storage/sqlcipher.native');
const keyName = 'ishhisob.sqlcipher.key.v1';
const marker = 'ishhisob-storage-encrypted-authority';
const legacyKey = 'ishhisob:test';

function harness({ legacy = [], existing = false, missingCipher = false } = {}) {
  let opened = 0;
  let generated = 0;
  let closed = 0;
  let migrated = false;
  let failOpen = false;
  let incomplete = false;
  const secure = new Map();
  const plain = new Map(legacy);
  const rows = new Map();
  const phases = [];
  const db = {
    async getFirstAsync(sql, key) {
      if (sql === 'PRAGMA cipher_version') { phases.push('version'); return missingCipher ? null : { cipher_version: '4' }; }
      if (sql.includes('FROM migration')) return migrated ? { count: rows.size } : null;
      return rows.has(key) ? { value: rows.get(key) } : null;
    },
    async execAsync(sql) { phases.push(sql.startsWith('PRAGMA key') ? 'key' : 'schema'); },
    async runAsync(sql, key, value, expected) {
      if (sql.startsWith('INSERT OR IGNORE INTO kv')) {
        if (rows.has(key)) return { changes: 0 };
        rows.set(key, value);
        return { changes: 1 };
      }
      if (sql.startsWith('UPDATE kv')) {
        if (rows.get(value) !== expected) return { changes: 0 };
        rows.set(value, key);
        return { changes: 1 };
      }
      if (sql.includes('INTO kv')) rows.set(key, value);
      if (sql.includes('INTO migration')) migrated = true;
    },
    async withTransactionAsync(action) { await action(); },
    async closeAsync() { closed++; },
  };
  const mocks = {
    '@react-native-async-storage/async-storage': {
      getItem: async key => plain.get(key) ?? null,
      setItem: async (key, value) => plain.set(key, value),
      getAllKeys: async () => [...plain.keys()],
      multiGet: async keys => {
        assert.ok(keys.length);
        return incomplete ? [] : keys.map(key => [key, plain.get(key) ?? null]);
      },
    },
    'expo-file-system': { File: class {
      constructor(dir, file) {
        assert.equal(dir, 'file:///data/user/0/com.ishhisob.app/files/SQLite');
        assert.equal(file, 'ishhisob-cipher-v1.db');
      }
      get exists() { return existing; }
    } },
    'expo-crypto': {
      getRandomBytesAsync: async size => { generated++; return new Uint8Array(size).fill(17); },
      digestStringAsync: async () => 'digest',
      CryptoDigestAlgorithm: { SHA256: 'sha256' },
    },
    'expo-sqlite': {
      defaultDatabaseDirectory: '/data/user/0/com.ishhisob.app/files/SQLite',
      async openDatabaseAsync(_filename, options) {
        assert.equal(options.useNewConnection, true);
        opened++;
        if (failOpen) throw new Error('unable to open: sensitive details');
        return db;
      },
    },
    './secureStorage': { getSecureStorage: async () => ({
      get: async key => secure.get(key) ?? null,
      set: async (key, value) => secure.set(key, value),
    }) },
  };
  function restart() {
    const load = Module._load;
    delete require.cache[modulePath];
    Module._load = function (name, ...args) { return mocks[name] ?? load.call(this, name, ...args); };
    try { return require(modulePath).encryptedStorage; } finally { Module._load = load; }
  }
  return { restart, plain, secure, phases,
    fail: value => { failOpen = value; },
    incomplete: value => { incomplete = value; },
    stats: () => ({ opened, generated, closed }),
  };
}

test('Phase 13 ledger key migrates byte-for-byte and reopens without changing original records', async () => {
  const ledgerKey = 'ishhisob:payroll-ledger:v1';
  const raw = JSON.stringify({ version: 1, credits: [], payments: [], reminders: {}, audit: [] });
  const device = harness({ legacy: [[ledgerKey, raw], [legacyKey, 'original']] });
  const storage = device.restart();
  assert.equal(await storage.get(ledgerKey), raw);
  assert.equal(await storage.get(legacyKey), 'original');
  assert.equal(await device.restart().get(ledgerKey), raw);
  assert.equal(device.plain.get(ledgerKey), raw);
  assert.equal(device.plain.size, 3);
});

test('fresh Android path, cipher validation before schema, single init and persistent key on reopen', async () => {
  const h = harness();
  const store = h.restart();
  await Promise.all([store.get(legacyKey), store.get(legacyKey), store.set(legacyKey, 'saved')]);
  assert.equal(await store.get(legacyKey), 'saved');
  assert.deepEqual(h.phases, ['version', 'key', 'schema']);
  assert.equal(h.plain.get(marker), '1');
  assert.equal(await h.restart().get(legacyKey), 'saved');
  assert.deepEqual(h.stats(), { opened: 2, generated: 1, closed: 0 });
});

test('upgrade copies legacy once and preserves original values', async () => {
  const h = harness({ legacy: [[legacyKey, 'old']] });
  assert.equal(await h.restart().get(legacyKey), 'old');
  assert.equal(h.plain.get(legacyKey), 'old');
  h.plain.set(legacyKey, 'later legacy value');
  assert.equal(await h.restart().get(legacyKey), 'old');
});

test('missing key with an existing database blocks regeneration', async t => {
  t.mock.method(console, 'warn', () => {});
  const h = harness({ existing: true });
  await assert.rejects(h.restart().get(legacyKey), { code: 'SQLCIPHER_KEY' });
  assert.deepEqual(h.stats(), { opened: 0, generated: 0, closed: 0 });
});

test('incomplete legacy read preserves the source and can be retried', async t => {
  t.mock.method(console, 'warn', () => {});
  const h = harness({ legacy: [[legacyKey, 'keep']] });
  const store = h.restart();
  h.incomplete(true);
  await assert.rejects(store.get(legacyKey), { code: 'SQLCIPHER_OPEN' });
  assert.equal(h.plain.get(marker), undefined);
  assert.equal(h.plain.get(legacyKey), 'keep');
  h.incomplete(false);
  assert.equal(await store.get(legacyKey), 'keep');
  assert.deepEqual(h.stats(), { opened: 2, generated: 1, closed: 1 });
});

test('open failure is redacted and retry reuses the verified key', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const h = harness();
  const store = h.restart();
  h.fail(true);
  await assert.rejects(store.get(legacyKey), { code: 'SQLCIPHER_OPEN' });
  assert.deepEqual(warn.mock.calls[0].arguments, ['[IshHisob SQLCipher]', 'SQLCIPHER_OPEN', 'sqlite-open', 'cannot-open']);
  assert.ok(h.secure.has(keyName));
  h.fail(false);
  assert.equal(await store.get(legacyKey), null);
  assert.deepEqual(h.stats(), { opened: 2, generated: 1, closed: 0 });
});

test('encrypted atomic writes reject stale value without overwriting it', async () => {
  const store = harness().restart();
  assert.equal(await store.compareAndSet(legacyKey, null, 'first'), true);
  assert.equal(await store.compareAndSet(legacyKey, null, 'duplicate'), false);
  assert.equal(await store.compareAndSet(legacyKey, 'first', 'second'), true);
  assert.equal(await store.compareAndSet(legacyKey, 'first', 'stale'), false);
  assert.equal(await store.get(legacyKey), 'second');
});

test('build without cipher closes the handle before key or schema statements', async t => {
  t.mock.method(console, 'warn', () => {});
  const h = harness({ missingCipher: true });
  await assert.rejects(h.restart().get(legacyKey), { code: 'SQLCIPHER_BUILD' });
  assert.deepEqual(h.phases, ['version']);
  assert.equal(h.stats().closed, 1);
});

test('native adapter reproduces disabled-profile transaction failure and commits with SQLCipher configured', async () => {
  const name = 'EXPO_PUBLIC_SQLCIPHER_ENABLED';
  const previous = process.env[name];
  const load = Module._load;
  const model = harness();
  const encryptedStorage = model.restart();
  Module._load = function (request, ...args) {
    if (request === '@react-native-async-storage/async-storage') return { getItem: async () => null };
    if (request === './sqlcipher.native') return { encryptedStorage };
    return load.call(this, request, ...args);
  };
  try {
    const { localStorage } = require('../src/data/storage/asyncStorage.native');
    const write = tx => tx.set('ishhisob:payroll-ledger:v1', 'encrypted adapter fixture');
    process.env[name] = 'false';
    await assert.rejects(localStorage.transaction(write), { code: 'SQLCIPHER_BUILD' });
    process.env[name] = 'true';
    await localStorage.transaction(write);
    assert.equal(await model.restart().get('ishhisob:payroll-ledger:v1'), 'encrypted adapter fixture');
    assert.equal(model.plain.has('ishhisob:payroll-ledger:v1'), false);
  } finally {
    Module._load = load;
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
});
