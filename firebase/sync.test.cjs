const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const load = Module._load;
const financial = new Map();
const secure = new Map();
Module._load = function(name, parent, main) {
  if (name === '@react-native-async-storage/async-storage') return {
    getItem: async key => financial.get(key) ?? null, setItem: async (key, value) => financial.set(key, value),
    removeItem: async key => financial.delete(key),
  };
  if (name === 'expo-secure-store') return {
    isAvailableAsync: async () => true, getItemAsync: async key => secure.get(key) ?? null,
    setItemAsync: async (key, value) => secure.set(key, value), deleteItemAsync: async key => secure.delete(key),
  };
  return load.call(this, name.startsWith('@/') ? path.resolve('src', name.slice(2)) : name, parent, main);
};
const { createSyncEngine } = require('../src/data/sync/engine');
const { SyncError } = require('../src/data/sync/model');
const { checkPosition, workplaceSnapshot } = require('../src/core/shifts/gps');
const { createScopedWorkData, createWorkData } = require('../src/data/state');
const { createProjection } = require('../src/data/sync/projection');
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { createLocalWorkplaceRepository } = require('../src/data/repositories/localWorkplace');

const base = 'personal_demo';
const key = 'ishhisob.sync.v1.' + base;
const draft = { entity: 'advances', id: 'a1', action: 'put', payload: { amount: 100, note: '' } };

function memory() {
  const map = new Map();
  return { map, get: async key => map.get(key) ?? null, set: async (key, value) => map.set(key, value), remove: async key => map.delete(key) };
}

async function until(condition) {
  for (let retry = 0; retry < 200; retry++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('Expected synchronization state was not reached');
}

function projection(overrides = {}) {
  return { recover: async job => job.payload, wire: async job => job.payload, current: async () => null,
    apply: async () => true, refresh: async () => {}, ...overrides };
}

function client(overrides = {}) {
  return { provision: async () => {}, mutate: async () => ({kind: 'applied', revision: 1}),
    read: async () => ({rows: [], next: null, profile: null, account: null}), ...overrides };
}

test('confirmed organization read denial signals scope exit and preserves local storage', async () => {
  const storage = memory();
  await storage.set('ledger', 'preserved');
  let denied = 0;
  const engine = createSyncEngine(storage, 'org_demo', projection(), async () => client({
    read: async () => { throw new SyncError('denied'); },
  }), () => { denied += 1; });
  engine.start();
  try {
    await until(() => engine.getSnapshot().mode === 'failed');
    assert.equal(denied, 1);
    assert.equal(await storage.get('ledger'), 'preserved');
  } finally { engine.stop(); }
});

test('outbox survives restart, uses same operation ID after backoff', async () => {
  const storage = memory();
  const sent = [];
  const first = createSyncEngine(storage, base, projection(), async () => client({
    mutate: async op => { sent.push(op); throw new SyncError('offline'); },
  }));
  await first.capture(draft, async () => {});
  first.start();
  try {
    await until(() => first.getSnapshot().mode === 'offline');
  } finally { first.stop(); }
  const persisted = JSON.parse(storage.map.get(key));
  assert.equal(persisted.jobs[0].attempts, 1);
  assert.ok(persisted.jobs[0].retryAt > Date.now());
  persisted.jobs[0].retryAt = 0;
  storage.map.set(key, JSON.stringify(persisted));
  const second = createSyncEngine(storage, base, projection(), async () => client({
    mutate: async op => { sent.push(op); return {kind: 'applied', revision: 1}; },
  }));
  second.start();
  try {
    await until(() => second.getSnapshot().mode === 'synced');
    assert.equal(sent[0].operationId, sent[1].operationId);
    assert.equal(second.getSnapshot().pending, 0);
  } finally { second.stop(); }
});

test('real repository commit arms the intent and a staged intent recovers from local disk', {timeout: 2500}, async () => {
  const storage = memory();
  const local = createLocalRepositories(storage);
  const workplace = createLocalWorkplaceRepository(storage, async () => memory());
  let sync;
  const data = createWorkData({...local, workplace}, () => sync);
  const state = createProjection(data, {...local, workplace,
    applyWorkplace: workplace.applyCloud, workplaceHistory: workplace.history});
  let sent;
  sync = createSyncEngine(storage, base, state, async () => client({
    mutate: async op => { sent = op; return {kind:'applied',revision:1}; },
  }));
  await data.saveAdvance({mode:'add',id:'real-local',amount:'600',note:''});
  const persisted = JSON.parse(storage.map.get(key));
  assert.equal(persisted.jobs[0].armed, true);
  persisted.jobs[0].armed = false;
  persisted.jobs[0].payload = {amount:600,note:''};
  storage.map.set(key, JSON.stringify(persisted));
  sync.start();
  try {
    await until(() => sync.getSnapshot().mode === 'synced');
    assert.equal(sent.payload.amount, 600);
    assert.ok(sent.payload.occurredAt);
    assert.equal(sent.operationId, persisted.jobs[0].operationId);
  } finally { sync.stop(); }
});

test('logout invalidates an in-flight result so the old scope does not pull', async () => {
  let finish;
  let pulls = 0;
  const storage = memory();
  const sync = createSyncEngine(storage, base, projection(), async () => client({
    mutate: async () => new Promise(resolve => { finish = resolve; }),
    read: async () => { pulls++; throw new Error('Stopped scope pulled data'); },
  }));
  await sync.capture(draft, async () => {});
  sync.start();
  await until(() => typeof finish === 'function');
  sync.stop();
  finish({kind: 'applied', revision: 1});
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(pulls, 0);
  assert.equal(JSON.parse(storage.map.get(key)).jobs[0].state, 'syncing');
});

test('financial collision keeps local copy and awaits explicit resolution', async () => {
  let selected = false;
  const row = {id: 'a1', revision: 3, amount: 500, note: 'remote', date: '2026-12-06'};
  const local = JSON.stringify([100, 'local', '2026-12-06']);
  const sync = createSyncEngine(memory(), base, projection({
    current: async () => local,
    apply: async (entity, candidate, expected, archive) => {
      assert.equal(entity, 'advances');
      assert.deepEqual(candidate, row);
      assert.equal(expected, local);
      assert.equal(archive, true);
      selected = true;
      return true;
    },
  }), async () => client({
    read: async (_, collection) => ({rows: collection === 'advances' ? [row] : [], next: null, profile: null, account: null}),
  }));
  sync.start();
  try {
    await until(() => sync.getSnapshot().mode === 'conflict');
    assert.equal(selected, false);
    await sync.acceptRemote('advances', 'a1', 3);
    assert.equal(selected, true);
  } finally { sync.stop(); }
});

test('guest transfer is repeatable and original scope stays intact', async () => {
  const guest = createScopedWorkData(null);
  await guest.saveAdvance({ mode: 'add', id: 'guest-adv', amount: '500', note: '' });
  const target = createScopedWorkData({ projectId: 'demo-ishhisob', uid: 'person' });
  const plan = await target.guestTransfer();
  assert.equal(plan.advances.length, 1);
  await target.transferGuest(plan, () => true);
  await target.transferGuest(plan, () => true);
  assert.equal((await target.advances.refresh()).records.length, 1);
  assert.equal((await guest.advances.refresh()).records[0].id, 'guest-adv');
  const different = createScopedWorkData({ projectId: 'demo-ishhisob', uid: 'other' });
  await assert.rejects(different.transferGuest(plan, () => false), /Hisob/);
  assert.equal((await different.advances.refresh()).records.length, 0);
});

test('offline guest import rolls back ledger and payroll policy together on failure', async () => {
  const { localStorage } = require('../src/data/storage/asyncStorage');
  const { setupRepository, initialDraft } = require('../src/features/onboarding/storage');
  const policy = { ...initialDraft, amount: 25000 };
  await createScopedWorkData(null).saveAdvance({ mode: 'add', id: 'atomic-source', amount: '900', note: '' });
  const account = { projectId: 'demo-ishhisob', uid: 'import-atomic' };
  const target = createScopedWorkData(account, undefined, undefined, false);
  const plan = await target.guestTransfer();
  let fail = true;
  localStorage.transaction = async action => {
    const copy = new Map(financial);
    const result = await action({
      get: async key => copy.get(key) ?? null,
      set: async (key, value) => {
        if (fail && key.endsWith('personal-setup.v1')) throw new Error('Injected storage failure');
        copy.set(key, value);
      },
      remove: async key => copy.delete(key),
    });
    for (const [key, value] of copy) financial.set(key, value);
    return result;
  };
  try {
    await assert.rejects(target.transferGuest(plan, () => true, policy), /Injected/);
    assert.equal((await target.advances.refresh()).records.length, 0);
    assert.equal((await setupRepository(localStorage).load(account)).policy, undefined);
    fail = false;
    await target.transferGuest(plan, () => true, policy);
    await target.transferGuest(plan, () => true, policy);
    assert.ok((await target.advances.refresh()).records.some(row => row.id === 'guest-atomic-source'));
    assert.equal((await setupRepository(localStorage).load(account)).policy.amount, 25000);
  } finally { delete localStorage.transaction; }
});

test('GPS radius, accuracy, age, mock and summary privacy', () => {
  const now = Date.now();
  const sample = { timestamp: now, coords: { latitude: 41, longitude: 69, accuracy: 4 }, mocked: false };
  const point = { id: 'office', lat: 41, lon: 69 };
  const proof = workplaceSnapshot(sample, point, now);
  assert.equal(proof.radius, 10);
  assert.equal(proof.distance, 0);
  assert.equal('latitude' in proof || 'coords' in proof, false);
  assert.throws(() => checkPosition({...sample, mocked: true}, now));
  assert.throws(() => checkPosition({...sample, timestamp: now - 10001}, now));
  assert.throws(() => checkPosition({...sample, coords: {...sample.coords, accuracy: NaN}}, now));
  assert.throws(() => workplaceSnapshot(sample, {...point, lat: 41.0002}, now));
});
