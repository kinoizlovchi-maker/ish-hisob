const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const load = Module._load;
Module._load = function (name, parent, main) {
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, parent, main);
};
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { scopeStorage } = require('../src/data/storage/scoped');
const { ShiftOverlapError, shiftCooldownSeconds, shiftCooldownUntil, startShift, finishShift } = require('../src/core/shifts');
const { shiftEarnings } = require('../src/core/payroll');
const at = clock => new Date('2026-12-08T' + clock + 'Z');
function memory() {
  const rows = new Map();
  return { get: async key => rows.get(key) ?? null, set: async (key, value) => { rows.set(key, value); },
    remove: async key => { rows.delete(key); } };
}

test('rejects past, future and overlap but allows touching endpoints and overnight close', () => {
  const old = { id: 'old', startedAt: at('07:00:00').toISOString(), endedAt: at('08:00:00').toISOString(), hourlyRate: 25000 };
  assert.throws(() => startShift([old], at('07:10:00'), at('10:00:00')), ShiftOverlapError);
  assert.throws(() => startShift([], new Date('2026-12-07T18:59:59Z'), at('10:00:00')));
  assert.throws(() => startShift([], at('11:00:00'), at('10:00:00')));
  assert.doesNotThrow(() => startShift([old], at('08:00:00'), at('10:00:00')));
  const active = startShift([], at('18:30:00'), at('18:40:00'));
  assert.doesNotThrow(() => finishShift([active], active.id, at('19:01:00'), at('19:01:00')));
});

test('concurrent repositories, restart cooldown, account isolation and idempotent extension', async () => {
  const storage = memory();
  let now = at('10:00:00');
  const a = createLocalRepositories(storage, () => now);
  const b = createLocalRepositories(storage, () => now);
  const first = { mode: 'start', id: 'one', at: at('07:00:00') };
  const outcomes = await Promise.allSettled([a.shifts.save(first), b.shifts.save({ ...first, id: 'two' })]);
  assert.deepEqual(outcomes.map(result => result.status), ['fulfilled', 'rejected']);
  await a.shifts.save(first);
  await assert.rejects(a.shifts.save({ mode: 'end', id: 'one', at: at('11:00:00') }));
  assert.equal(shiftCooldownUntil((await a.shifts.load()).records), 0);
  const end = at('08:00:00');
  await a.shifts.save({ mode: 'end', id: 'one', at: end });
  const reopened = createLocalRepositories(storage, () => now);
  const until = shiftCooldownUntil((await reopened.shifts.load()).records);
  assert.equal(until, now.getTime() + 60_000);
  assert.equal(shiftCooldownSeconds(until, now.getTime() + 1000), 59);
  assert.equal(shiftCooldownSeconds(until, now.getTime() + 60000), 0);
  await assert.rejects(reopened.shifts.save({ ...first, id: 'two', at: at('09:00:00') }), /60/);
  await createLocalRepositories(scopeStorage(storage, 'other.'), () => now).shifts.save(first);
  now = at('10:01:00');
  await reopened.shifts.save({ ...first, id: 'two', at: at('09:00:00') });
  const edit = { mode: 'extend', id: 'one', at: at('08:30:00'), expectedEnd: end.toISOString() };
  await assert.rejects(reopened.shifts.save({ ...edit, at: at('09:30:00') }), ShiftOverlapError);
  await assert.rejects(reopened.shifts.save({ ...edit, at: at('11:00:00') }));
  await Promise.all([reopened.shifts.save(edit), b.shifts.save(edit)]);
  const [updated] = (await reopened.shifts.load()).records;
  assert.equal(shiftEarnings(updated), 37500n);
  assert.deepEqual(updated.extensions, [{ previousEnd: end.toISOString(), newEnd: edit.at.toISOString(), editedAt: now.toISOString() }]);
  assert.equal(updated.closedAt, at('10:00:00').toISOString());
  await assert.rejects(reopened.shifts.save({ ...edit, at: at('08:45:00') }), /o‘zgargan/);
});

test('atomic compare-and-set prevents stale writes and preserves old duplicate records', async () => {
  const storage = memory();
  const key = 'ishhisob:data:shifts';
  const historical = { schemaVersion: 1, createdAt: null, updatedAt: null, startedAt: at('07:00:00').toISOString(),
    endedAt: at('08:00:00').toISOString(), hourlyRate: 25000 };
  await storage.set(key, JSON.stringify({ schemaVersion: 1, records: [
    { ...historical, id: 'old-one' }, { ...historical, id: 'old-two' },
  ], recovery: [] }));
  const adapter = () => ({
    ...storage,
    compareAndSet: async (key, expected, value) => {
      const current = await storage.get(key);
      if (current !== expected) return false;
      await storage.set(key, value);
      return true;
    },
  });
  // Serialize the mock atomic operation without sharing the repository adapter identity.
  let pending = Promise.resolve();
  const make = () => {
    const atomic = adapter();
    return { ...atomic, compareAndSet: (...args) => {
      const result = pending.then(() => atomic.compareAndSet(...args));
      pending = result.catch(() => undefined);
      return result;
    } };
  };
  const a = createLocalRepositories(make(), () => at('10:00:00'));
  const b = createLocalRepositories(make(), () => at('10:00:00'));
  const result = await Promise.allSettled([
    a.shifts.save({ mode: 'start', id: 'new-a', at: at('09:00:00') }),
    b.shifts.save({ mode: 'start', id: 'new-b', at: at('09:00:00') }),
  ]);
  assert.equal(result.filter(item => item.status === 'fulfilled').length, 1);
  const loaded = (await a.shifts.load()).records;
  assert.deepEqual(loaded.slice(0, 2), [{ ...historical, id: 'old-one' }, { ...historical, id: 'old-two' }]);
});
