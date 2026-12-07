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
Module._load = function(name, parent, main) {
  if (name === '@react-native-async-storage/async-storage') return {};
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, parent, main);
};

const { parseMinor, validPayroll } = require('../functions/src/payroll');
const { payrollPeriod, summarizePayroll } = require('../src/core/payroll');
const { roundToHalfHour, workDate, workInstant } = require('../src/core/datetime');
const { policyPeriod, snapshotFor } = require('../src/core/payroll/policy');
const { setupRepository, initialDraft, hasExistingRecords, needsPersonalSetup } = require('../src/features/onboarding/storage');
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { accountStoragePrefix } = require('../src/data/storage/scoped');

function memory() {
  const data = new Map();
  return { get: async key => data.get(key) ?? null, set: async (key, value) => { data.set(key, value); }, remove: async key => { data.delete(key); } };
}
const range = { start: '2026-12-01', end: '2026-12-31' };
const record = (id, start, end, payroll) => ({ id, startedAt: start, endedAt: end, payroll, hourlyRate: 25000 });

test('Tashkent midnight separates the fifth and sixth, including leap-month cutoffs', () => {
  const midnight = workInstant('2028-03-06', '00:00');
  assert.deepEqual(payrollPeriod(workDate(midnight.getTime() - 1), 5), { start: '2028-02-06', end: '2028-03-05' });
  assert.deepEqual(payrollPeriod(workDate(midnight), 5), { start: '2028-03-06', end: '2028-04-05' });
  assert.deepEqual(payrollPeriod('2028-02-29', 31), { start: '2028-02-01', end: '2028-02-29' });
  assert.equal(roundToHalfHour(workInstant('2028-03-05', '23:44')).getTime(), midnight.getTime() - 1800000);
  assert.equal(roundToHalfHour(workInstant('2028-03-05', '23:45')).getTime(), midnight.getTime());
});

test('hourly, per shift and variable credit exact snapshots including an overnight shift', () => {
  const overnight = record('night', '2026-12-01T18:30:00.000Z', '2026-12-01T21:00:00.000Z', { method: 'hourly', currency: 'UZS', amount: 12000 });
  const later = record('later', '2026-12-02T07:00:00.000Z', '2026-12-02T08:00:00.000Z', { method: 'hourly', currency: 'UZS', amount: 21000 });
  assert.equal(summarizePayroll([overnight, later], [], range).earnings, 51000n);
  for (const method of ['shift', 'variable']) {
    const first = { ...overnight, payroll: { method, currency: 'UZS', amount: 15600 } };
    assert.equal(summarizePayroll([first], [], range).earnings, 15600n);
  }
});

test('daily pays one completed Tashkent day and ignores active rows', () => {
  const policy = { method: 'daily', currency: 'UZS', amount: 7650 };
  const first = record('a', '2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', policy);
  const second = record('b', '2026-12-01T10:00:00.000Z', '2026-12-01T11:00:00.000Z', { ...policy, amount: 9999 });
  const active = record('c', '2026-12-02T10:00:00.000Z', null, policy);
  const total = summarizePayroll([second, active, first], [], range);
  assert.equal(total.earnings, 7650n);
  assert.equal(total.earningsByShift.get('b'), 0n);
});

test('monthly applies confirmed scheduled days for partial and full periods, with a short month', () => {
  const policy = { ...initialDraft, method: 'monthly', amount: 1001, startDay: 31, weekdays: [1] };
  const snapshot = snapshotFor(policy, '2027-03-01');
  assert.equal(validPayroll(snapshot), true);
  assert.deepEqual(policyPeriod('2027-03-01', policy), { start: '2027-02-28', end: '2027-03-30' });
  const full = ['01','08','15','22','29'].map(day => record(day, '2027-03-' + day + 'T07:00:00.000Z', '2027-03-' + day + 'T08:00:00.000Z', snapshot));
  assert.equal(summarizePayroll(full, [], snapshot.monthly).earnings, 1001n);
  assert.equal(summarizePayroll(full.slice(0, 2), [], snapshot.monthly).earnings, 400n);
  assert.equal(validPayroll({ ...snapshot, monthly: { ...snapshot.monthly, scheduledDays: 3 } }), false);
});

test('integer minor units, advances and negative balances are isolated by currency', () => {
  assert.equal(parseMinor('12.01', 'USD'), 1201);
  assert.equal(parseMinor('12,01', 'EUR'), 1201);
  for (const invalid of ['Infinity','NaN','1e4','1.001','-1']) assert.equal(parseMinor(invalid, 'USD'), null);
  assert.equal(parseMinor('1.01', 'UZS'), null);
  const shifts = [record('a', '2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', { method: 'shift', currency: 'USD', amount: 1201 })];
  const advances = [{ date: '2026-12-01', currency: 'USD', amount: 1500 }, { date: '2026-12-01', amount: 5000 }];
  assert.equal(summarizePayroll(shifts, advances, range, 'USD').remaining, -299n);
  assert.equal(summarizePayroll(shifts, advances, range).remaining, -5000n);
});

test('existing hourly rows load without financial rewriting; setup drafts and completion stay scoped', async () => {
  const storage = memory();
  const legacy = record('old', '2026-12-01T07:00:00.000Z', '2026-12-01T09:00:00.000Z');
  await storage.set('ishhisob:shifts:v2', JSON.stringify({ shifts: [legacy], issues: [] }));
  const scope = await createLocalRepositories(storage).shifts.load();
  assert.equal(hasExistingRecords([scope], null), true);
  assert.equal(summarizePayroll(scope.records, [], range).earnings, 50000n);
  assert.equal(JSON.parse(await storage.get('ishhisob:shifts:v2')).shifts[0].id, 'old');
  const first = { uid: 'a', projectId: 'demo' };
  const other = { uid: 'b', projectId: 'demo' };
  const state = setupRepository(storage);
  await state.finishWelcome();
  await state.rememberGuest();
  await state.save(first, { version: 1, draft: { ...initialDraft, step: 4 } });
  const restart = setupRepository(storage);
  assert.equal(await restart.welcome(), true);
  assert.equal(await restart.guest(), true);
  const draft = await restart.load(first);
  assert.equal(draft.draft.step, 4);
  assert.equal(needsPersonalSetup(draft, true), true);
  assert.equal(needsPersonalSetup({version: 1}, true), false);
  assert.equal((await restart.load(other)).draft, undefined);
  assert.equal((await restart.load(null)).draft, undefined);
  assert.equal((await restart.load({ ...first, projectId: 'other' })).draft, undefined);
  await restart.forgetGuest();
  assert.equal(await restart.guest(), false);
  await storage.set(accountStoragePrefix(first) + 'personal-setup.v1', '{invalid');
  await assert.rejects(restart.load(first), { code: 'SETUP_FORMAT' });
});
