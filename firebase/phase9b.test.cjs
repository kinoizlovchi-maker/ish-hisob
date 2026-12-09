const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
process.env.EXPO_PUBLIC_GPS_ENABLED = 'false';
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const load = Module._load;
let nativeLocationImports = 0;
Module._load = function (name, parent, main) {
  if (name === '@react-native-async-storage/async-storage') return {};
  if (name === 'expo-location') { nativeLocationImports++; throw new Error('Unexpected location import'); }
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, parent, main);
};
const { captureLocation } = require('../src/services/location-capture');
const { workplaceSnapshot } = require('../src/core/shifts/gps');
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { summarizePayroll, calendarMonth } = require('../src/core/payroll');
const { createResource } = require('../src/data/state/resource');
const { StorageRuntimeError, withStorageDeadline } = require('../src/data/storage/runtime-error');
const { initialDraft, setupRepository } = require('../src/features/onboarding/storage');
const { setupStepOrder, visibleSetupStep } = require('../src/features/onboarding/steps');
const { readFreshLocation } = require('../src/services/location');
const { canStartShift } = require('../src/config/location');
const { createLocalWorkplaceRepository } = require('../src/data/repositories/localWorkplace');

const clock = 100000;
const fix = (accuracy = 4, timestamp = clock, mocked = false) =>
  ({ coords: { latitude: 0, longitude: 0, accuracy }, timestamp, mocked });
const port = {
  enabled: async () => true,
  permission: async () => ({ granted: true, canAskAgain: true, android: { accuracy: 'fine' } }),
  watch: async () => ({ remove() {} }),
};
const acquire = overrides => captureLocation({ ...port, ...overrides }, 15, () => clock);

test('location reports provider-off, denied, permanently denied and approximate permission', async () => {
  await assert.rejects(acquire({ enabled: async () => false }), { code: 'gpsUnavailable' });
  await assert.rejects(acquire({ permission: async () => ({ granted: false, canAskAgain: true }) }), { code: 'gpsPermission' });
  await assert.rejects(acquire({ permission: async () => ({ granted: false, canAskAgain: false }) }), { code: 'gpsPermissionSettings' });
  await assert.rejects(acquire({ permission: async () => ({ granted: true, android: { accuracy: 'coarse' } }) }), { code: 'gpsPrecise' });
});

test('acquisition waits for a fresh accurate fix and removes its listener', async () => {
  let removed = 0;
  const matched = await acquire({ watch: async sample => {
    sample(fix(1, clock - 11000));
    sample(fix(35));
    sample(fix(4));
    return { remove: () => removed++ };
  } });
  assert.equal(matched.coords.accuracy, 4);
  assert.equal(removed, 1);
});

test('GPS distinguishes timeout, poor accuracy, provider failure and mocked fixes', async () => {
  await assert.rejects(acquire({}), { code: 'gpsTimeout' });
  await assert.rejects(acquire({ watch: async sample => { sample(fix(30)); return { remove() {} }; } }), { code: 'gpsAccuracy' });
  await assert.rejects(acquire({ watch: async sample => { sample(fix(5, clock, true)); return { remove() {} }; } }), { code: 'gpsMocked' });
  await assert.rejects(acquire({ watch: async (_sample, fail) => { fail(); return { remove() {} }; } }), { code: 'gpsProvider' });
  let removed = 0;
  await assert.rejects(acquire({ watch: () => new Promise(resolve => setTimeout(() => resolve({ remove: () => removed++ }), 30)) }), { code: 'gpsTimeout' });
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(removed, 1);
});

test('GPS accuracy, radius and boundary uncertainty retain the strict check', () => {
  assert.throws(() => workplaceSnapshot(fix(12), { id: 'site', lat: 0, lon: 0 }, clock), { code: 'gpsAccuracy' });
  assert.throws(() => workplaceSnapshot(fix(2), { id: 'site', lat: 0.001, lon: 0 }, clock), { code: 'gpsDistance' });
  assert.throws(() => workplaceSnapshot(fix(7), { id: 'site', lat: 0.00005, lon: 0 }, clock), { code: 'gpsBoundary' });
  assert.equal(workplaceSnapshot(fix(), { id: 'site', lat: 0, lon: 0 }, clock).radius, 10);
});

test('a guest setup draft with an unfinished schedule can be reopened', async () => {
  const rows = new Map();
  const storage = setupRepository({ get: async key => rows.get(key) ?? null, set: async (key, value) => { rows.set(key, value); } });
  await storage.save(null, { version: 1, draft: { ...initialDraft, weekdays: [], step: 2 } });
  assert.deepEqual((await storage.load(null)).draft.weekdays, []);
  await storage.save(null, { version: 1, policy: { ...initialDraft, weekdays: [], amount: 500 } });
  await assert.rejects(storage.load(null), { code: 'SETUP_FORMAT' });
});

test('legacy GPS setup resumes at review and Back returns to the period', async () => {
  const rows = new Map();
  const storage = setupRepository({ get: async key => rows.get(key) ?? null, set: async (key, value) => rows.set(key, value) });
  await storage.save(null, { version: 1, draft: { ...initialDraft, step: 5, gps: true } });
  const { draft } = await storage.load(null);
  const order = setupStepOrder(draft.method, false);
  assert.deepEqual(order, [0, 1, 2, 3, 4, 6]);
  assert.equal(visibleSetupStep(draft.step, order), 6);
  assert.equal(order.at(-2), 4);
  assert.equal(draft.gps, true);
  assert.deepEqual(setupStepOrder('variable', false), [0, 1, 3, 4, 6]);
  assert.equal(visibleSetupStep(5, setupStepOrder('hourly', true)), 5);
});

test('GPS-off blocks native import and organization start while allowing personal start', async () => {
  await assert.rejects(readFreshLocation(), { code: 'gpsDisabled' });
  assert.equal(nativeLocationImports, 0);
  assert.equal(canStartShift(false), true);
  assert.equal(canStartShift(true), false);
});

test('GPS-off new shifts have no proof and historical proof survives rewrite', async () => {
  const memory = () => {
    const rows = new Map();
    return { get: async key => rows.get(key) ?? null, set: async (key, value) => rows.set(key, value), remove: async key => rows.delete(key) };
  };
  const local = memory();
  const secure = memory();
  const timestamp = '2026-12-08T07:00:00.000Z';
  const legacy = JSON.stringify({ lat: 0, lon: 0, accuracy: 4, updatedAt: timestamp });
  await local.set('ishhisob:workplace', legacy);
  const workplaces = createLocalWorkplaceRepository(local, async () => secure, undefined, false);
  assert.equal((await workplaces.history()).length, 1);
  assert.equal(await local.get('ishhisob:workplace'), legacy);
  let clock = new Date('2026-12-08T10:00:00.000Z');
  const now = () => clock;
  const records = createLocalRepositories(local, now);
  const proof = { workplaceId: 'site', radius: 10, sampledAt: timestamp, checkedAt: timestamp, accuracy: 4, distance: 0, mocked: false };
  const payroll = { method: 'hourly', currency: 'UZS', amount: 25000 };
  await records.shifts.save({ mode: 'start', id: 'historical', at: new Date(timestamp), workplaceSnapshot: proof, payroll });
  await records.shifts.save({ mode: 'end', id: 'historical', at: new Date('2026-12-08T08:00:00.000Z') });
  clock = new Date(clock.getTime() + 60_000);
  await records.shifts.save({ mode: 'start', id: 'without-gps', at: new Date('2026-12-08T09:00:00.000Z'), payroll });
  await records.shifts.save({ mode: 'end', id: 'without-gps', at: now() });
  const { records: saved } = await createLocalRepositories(local, now).shifts.load();
  assert.deepEqual(saved[0].workplaceSnapshot, proof);
  assert.equal(Object.hasOwn(saved[1], 'workplaceSnapshot'), false);
});

test('guest shift, advance and calendar totals persist with local storage only', async () => {
  const rows = new Map();
  const storage = {
    get: async key => rows.get(key) ?? null,
    set: async (key, value) => { rows.set(key, value); },
    remove: async key => { rows.delete(key); },
  };
  const now = () => new Date('2026-12-08T10:00:00.000Z');
  const local = createLocalRepositories(storage, now);
  const setup = setupRepository(storage);
  await setup.finishWelcome();
  await setup.save(null, { version: 1, completed: true, policy: { ...initialDraft, gps: false, amount: 25000 } });
  await local.shifts.save({ mode: 'start', id: 'offline-shift', at: new Date('2026-12-08T07:00:00.000Z'),
    payroll: { method: 'hourly', currency: 'UZS', amount: 25000 } });
  const reopened = createLocalRepositories(storage, now);
  assert.equal((await reopened.shifts.load()).records[0].endedAt, null);
  await reopened.shifts.save({ mode: 'end', id: 'offline-shift', at: new Date('2026-12-08T09:00:00.000Z') });
  await reopened.advances.save({ mode: 'add', id: 'offline-advance', amount: '7000', note: '' });
  const restored = createLocalRepositories(storage, now);
  const totals = summarizePayroll((await restored.shifts.load()).records, (await restored.advances.load()).records, calendarMonth(2026, 12));
  assert.equal(totals.earningsByDate.get('2026-12-08'), 50000n);
  assert.equal(totals.remaining, 43000n);
  assert.equal((await setupRepository(storage).load(null)).completed, true);
});

test('storage preserves failure category, retries transient failures and bounds a stalled read', async () => {
  let fail = true;
  const resource = createResource(async () => {
    if (fail) throw new StorageRuntimeError('SQLCIPHER_BUILD');
    return { ok: true };
  });
  assert.equal(await resource.refresh(), undefined);
  assert.equal(resource.getSnapshot().errorCode, 'SQLCIPHER_BUILD');
  fail = false;
  assert.deepEqual(await resource.refresh(), { ok: true });
  assert.equal(resource.getSnapshot().errorCode, undefined);
  await assert.rejects(withStorageDeadline(new Promise(() => {}), 5), { code: 'START_TIMEOUT' });
});
