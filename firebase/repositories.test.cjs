const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
  }).outputText, filename);
};

const local = new Map();
const load = Module._load;
Module._load = function (request, parent, main) {
  if (request === '@react-native-async-storage/async-storage') {
    return {
      getItem: async (key) => local.get(key) ?? null,
      setItem: async (key, value) => { local.set(key, value); },
      removeItem: async (key) => { local.delete(key); },
    };
  }
  if (request === 'expo-secure-store') return { isAvailableAsync: async () => false };
  if (request.startsWith('@react-native-firebase/')) throw new Error('Native Firebase import was not expected');
  return load.call(this, request.startsWith('@/') ? path.resolve('src', request.slice(2)) : request, parent, main);
};

const { validateFirebaseConfig } = require('../src/config/firebase');
const { connectFirebaseRepositories, createFirebaseRepositories } = require('../src/data/repositories/firebase');
const { workData } = require('../src/data/state');

test('disabled or unconfigured Firebase keeps local reads and writes available', async () => {
  const flag = process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
  delete process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
  try {
    assert.equal(await connectFirebaseRepositories({ kind: 'personal', uid: 'ali' }), null);
    await workData.refresh();
    await workData.saveAdvance({ mode: 'add', id: 'local-probe', amount: '300', note: 'local test' });
    assert.equal(workData.advances.getSnapshot().data.records[0].amount, 300);
    assert.ok(local.has('ishhisob:data:advances'));
  } finally {
    if (flag === undefined) delete process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
    else process.env.EXPO_PUBLIC_FIREBASE_ENABLED = flag;
  }
});

test('configuration rejects missing or shared project IDs', () => {
  const environment = { enabled: 'true', environment: 'development' };
  assert.equal(validateFirebaseConfig(environment).status, 'invalid');
  assert.equal(validateFirebaseConfig({ ...environment, developmentProjectId: 'demo-ishhisob' }).status, 'ready');
  assert.equal(validateFirebaseConfig({ ...environment, developmentProjectId: 'demo-ishhisob', productionProjectId: 'demo-ishhisob' }).status, 'invalid');
});

test('cloud adapters scope reads, validate documents and deny every write', async () => {
  const accountId = 'org_demo';
  const root = 'accounts/' + accountId;
  const createdAt = { toDate: () => new Date('2026-12-06T03:00:00.000Z') };
  const metadata = { accountId, schemaVersion: 1, revision: 1, createdAt, updatedAt: createdAt, timeZone: 'Asia/Tashkent', currency: 'UZS' };
  const calls = [];
  const docs = {
    [root + '/settings/settings']: { id: 'settings', data: { ...metadata, id: 'settings', payday: 5, workplaceId: 'w1' } },
    [root + '/workplaces/w1']: { id: 'w1', data: { ...metadata, id: 'w1', lat: 41.31, lon: 69.27, accuracy: 3 } },
    [root + '/shifts']: [
      { id: 's1', data: { ...metadata, id: 's1', subjectUid: 'ali', startedAt: createdAt, endedAt: null, hourlyRate: 25000 } },
      { id: 's2', data: { ...metadata, id: 's2', subjectUid: 'other', startedAt: createdAt, endedAt: null, hourlyRate: 25000 } },
    ],
    [root + '/advances']: [
      { id: 'a1', data: { ...metadata, id: 'a1', subjectUid: 'ali', amount: 10000, date: '2026-12-06', note: '', deletedAt: null } },
      { id: 'bad', data: { ...metadata, id: 'bad', subjectUid: 'ali', amount: 0, deletedAt: null } },
    ],
  };
  const reader = {
    get: async (name) => { calls.push(name); return docs[name] ?? null; },
    list: async (name, filters) => { calls.push([name, filters]); return docs[name] ?? []; },
  };
  const repositories = createFirebaseRepositories(reader, { kind: 'organization', uid: 'ali', accountId });
  const shifts = await repositories.shifts.load();
  assert.equal(shifts.records[0].startedAt, '2026-12-06T03:00:00.000Z');
  assert.equal(shifts.recovery.length, 1);
  assert.deepEqual(calls[0], [root + '/shifts', [{ field: 'subjectUid', value: 'ali' }]]);
  assert.equal((await repositories.advances.load()).records[0].amount, 10000);
  assert.deepEqual(calls[1], [root + '/advances', [{ field: 'subjectUid', value: 'ali' }, { field: 'deletedAt', value: null }]]);
  assert.equal((await repositories.workplace.load()).current.id, 'w1');
  assert.equal((await repositories.settings.load()).current.payday, 5);
  const callsBeforeWrites = calls.length;
  const disabled = { code: 'writes-disabled' };
  await assert.rejects(repositories.shifts.save({ mode: 'start', id: 'probe', at: new Date() }), disabled);
  await assert.rejects(repositories.advances.save({ mode: 'remove', id: 'probe' }), disabled);
  await assert.rejects(repositories.workplace.save('probe', { lat: 0, lon: 0, accuracy: 1 }), disabled);
  await assert.rejects(repositories.settings.setPayday(6), disabled);
  assert.equal(calls.length, callsBeforeWrites);
  assert.throws(() => createFirebaseRepositories(reader, { kind: 'organization', uid: 'ali', accountId: 'personal_ali' }), { code: 'invalid-scope' });
});
