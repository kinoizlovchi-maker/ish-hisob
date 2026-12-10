const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const load = Module._load;
Module._load = function(name, ...args) {
  if (name === '@react-native-async-storage/async-storage') return {};
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, ...args);
};

const { allocatePayment, ledgerSummary, minorCommission, monthlyAttendance, paymentPeriod } = require('../src/core/payroll/ledger');
const { createPayrollLedger } = require('../src/data/repositories/payrollLedger');
const { scopeStorage } = require('../src/data/storage/scoped');
const { initialEmailMode, leaveAuthScreen } = require('../src/services/auth/navigation');
const Jan = { start: '2026-01-01', end: '2026-01-31' };
const Feb = { start: '2026-02-01', end: '2026-02-28' };

function memory() {
  const values = new Map();
  return { values, get: async key => values.get(key) ?? null, set: async (key, value) => values.set(key, value),
    remove: async key => values.delete(key), compareAndSet: async (key, prior, next) => {
      if ((values.get(key) ?? null) !== prior) return false;
      values.set(key, next); return true;
    } };
}

function daily(date, amount = 100, currency = 'UZS') {
  return { id: 'attendance-' + date, date, currency, amount, at: date + 'T09:00:00.000Z', revision: 1, method: 'daily', snapshot: { rate: amount } };
}

test('Profile guest registration, login and reset use the registered route without redirecting guests', () => {
  const profile = fs.readFileSync('src/app/(main)/profile.tsx', 'utf8');
  const login = fs.readFileSync('src/app/login.tsx', 'utf8');
  assert.match(profile, /pathname: '\/login'/);
  assert.match(profile, /intent: 'register'/);
  assert.match(login, /<EmailForm/);
  assert.equal(initialEmailMode('account'), 'login');
  assert.equal(initialEmailMode('register'), 'register');
  assert.equal(initialEmailMode('reset'), 'reset');
  assert.equal(leaveAuthScreen('guest', false), false);
  assert.equal(leaveAuthScreen('guest', true), true);
  assert.equal(leaveAuthScreen('authenticated', false), true);
});

test('weekly, 15-day anchored and short monthly periods cross month and year boundaries', () => {
  assert.deepEqual(paymentPeriod('2026-01-01', { frequency: 'weekly', payday: 5 }), { start: '2025-12-27', end: '2026-01-02' });
  assert.deepEqual(paymentPeriod('2026-01-08', { frequency: 'fortnight', anchor: '2026-01-10' }), { start: '2025-12-26', end: '2026-01-09' });
  assert.deepEqual(paymentPeriod('2026-02-05', { frequency: 'monthly', payday: 31 }), Feb);
});

test('monthly cumulative rounding pays the exact salary, and rest days require confirmation', () => {
  const period = { start: '2026-02-02', end: '2026-02-05' };
  const amount = ['02', '03', '04'].map((day, index) => monthlyAttendance('2026-02-' + day, period, [1, 2, 3], 100, index + 1, false).amount);
  assert.deepEqual(amount, [33, 33, 34]);
  assert.throws(() => monthlyAttendance('2026-02-05', period, [1, 2, 3], 100, 2, false), /ATTENDANCE/);
  assert.equal(monthlyAttendance('2026-02-05', period, [1, 2, 3], 100, 2, true).amount, 0);
  assert.throws(() => monthlyAttendance('2026-02-05', period, [], 100, 1, false), /ATTENDANCE/);
});

test('integer commission validates sales and rate without floating-point rounding', () => {
  assert.equal(minorCommission(999, 1250), 125);
  assert.equal(minorCommission(0, 10000), 0);
  assert.equal(minorCommission(1, 5000), 1);
  assert.throws(() => minorCommission(-1, 10), /AMOUNT/);
  assert.throws(() => minorCommission(100, 10001), /AMOUNT/);
});

test('partial then full FIFO payment carries prior periods and deducts advances once', async () => {
  const repo = createPayrollLedger(memory());
  let ledger = await repo.mutate(row => {
    row.credits.push(daily('2025-12-31', 40), daily('2026-01-01'), daily('2026-02-01'), daily('2026-02-02', 300, 'USD'));
    return true;
  });
  const advances = [{ date: '2026-01-01', amount: 30 }];
  let summary = ledgerSummary(ledger, [], advances, Feb, 'UZS');
  assert.equal(summary.previous, 110n);
  assert.equal(summary.outstanding, 210n);
  assert.equal(ledgerSummary(ledger, [], advances, Feb, 'USD').outstanding, 300n);
  const allocations = allocatePayment(80, summary.available);
  assert.deepEqual(allocations, [{ date: '2025-12-31', amount: 10 }, { date: '2026-01-01', amount: 70 }]);
  ledger = await repo.mutate(row => { row.payments.push({ id: 'p1', at: '2026-02-02T08:00:00Z', currency: 'UZS', revision: 1, amount: 80, allocations }); return true; });
  summary = ledgerSummary(ledger, [], advances, Feb, 'UZS');
  assert.equal(summary.earned, 100n);
  assert.equal(summary.received, 80n);
  assert.equal(summary.previous, 30n);
  assert.equal(summary.outstanding, 130n);
  assert.throws(() => allocatePayment(131, summary.available), /EXCEEDS_BALANCE/);
  assert.equal(allocatePayment(130, summary.available).length, 2);
});

test('daily earnings include shifts and ledger credits before payment allocations', () => {
  const ledger = {
    version: 1,
    credits: [
      daily('2026-01-31'),
      daily('2026-02-01'),
      { ...daily('2026-02-02', 60), method: 'commission', snapshot: { rate: 1000, sales: 600 } },
      { ...daily('2026-02-03', 0), method: 'monthly', snapshot: { rate: 500, period: Feb, planned: 20, ordinal: 1, restDay: true } },
      { ...daily('2026-02-04'), voided: true },
      daily('2026-02-05', 900, 'USD'),
      { ...daily('2026-02-06', 0), method: 'commission', snapshot: { rate: 1000, sales: 0 } },
      { ...daily('2026-02-07', 20), method: 'monthly', snapshot: { rate: 400, period: Feb, planned: 20, ordinal: 1 } },
    ],
    payments: [{ id: 'p1', currency: 'UZS', amount: 30, at: '2026-02-02T10:00:00Z', revision: 1,
      allocations: [{ date: '2026-02-01', amount: 30 }] }],
    reminders: {},
    audit: [],
  };
  const shifts = [{ id: 'shift-one', startedAt: '2026-02-01T10:00:00Z', endedAt: '2026-02-01T11:00:00Z', hourlyRate: 40 }];
  const result = ledgerSummary(ledger, shifts, [], Feb, 'UZS');

  assert.deepEqual(result.earningsByDate, new Map([
    ['2026-02-01', 140n], ['2026-02-02', 60n], ['2026-02-03', 0n], ['2026-02-06', 0n],
    ['2026-02-07', 20n],
  ]));
  assert.equal(result.days, 4);
  assert.equal(result.earned, 220n);
  assert.equal(result.currentOutstanding, 190n);
});

test('duplicate concurrent attendance is idempotent, reminders survive reopen and accounts remain isolated', async () => {
  const raw = memory();
  await raw.set('legacy', 'preserved');
  const scope = scopeStorage(raw, 'one.');
  const first = createPayrollLedger(scope);
  const second = createPayrollLedger(scope);
  const row = daily(Jan.start);
  function mark(ledger) {
    if (ledger.credits.some(entry => entry.id === row.id)) return false;
    ledger.credits.push(row); ledger.reminders.UZS = Jan.start; return true;
  }
  assert.equal((await first.load()).payments.length, 0);
  await Promise.all([first.mutate(mark), second.mutate(mark)]);
  const restored = await createPayrollLedger(scope).load();
  assert.equal(restored.credits.length, 1);
  assert.equal(restored.reminders.UZS, Jan.start);
  assert.equal((await createPayrollLedger(scopeStorage(raw, 'two.')).load()).credits.length, 0);
  assert.equal(await raw.get('legacy'), 'preserved');
});

test('invalid ledger data is preserved when reads and writes fail closed', async () => {
  const store = memory();
  const key = 'ishhisob:payroll-ledger:v1';
  await store.set(key, '{broken');
  const repo = createPayrollLedger(store);
  await assert.rejects(repo.load(), /LEDGER_FORMAT/);
  await assert.rejects(repo.mutate(() => true), /LEDGER_FORMAT/);
  assert.equal(await store.get(key), '{broken');
});

const { recordCredit, recordPayment } = require('../src/core/payroll/operations');
const { parseCommissionSales } = require('../src/core/payroll/ledger');
const { snapshotFor, policyPeriod } = require('../src/core/payroll/policy');
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { setupRepository } = require('../src/features/onboarding/storage');
const { payrollTable, reportHtml, reportXlsx } = require('../src/features/reports/report');
const { payrollFailure } = require('../src/core/payroll/errors');
const { StorageRuntimeError } = require('../src/data/storage/runtime-error');

test('a current-period payment leaves older and later earnings untouched', () => {
  const ledger = {
    version: 1,
    credits: [daily('2026-01-31'), daily('2026-02-01'), daily('2026-02-28'), daily('2026-03-01')],
    payments: [],
    reminders: {},
    audit: [],
  };
  const records = { shifts: [], advances: [] };
  const payment = { id: 'period-payment', currency: 'UZS', amount: 200, at: '2026-02-28T10:00:00Z' };

  assert.equal(recordPayment(ledger, payment, records, Feb, 'today'), true);
  assert.deepEqual(ledger.payments[0].allocations, [
    { date: '2026-02-01', amount: 100 },
    { date: '2026-02-28', amount: 100 },
  ]);
  const summary = ledgerSummary(ledger, records.shifts, records.advances, Feb, 'UZS');
  assert.equal(summary.previous, 100n);
  assert.equal(summary.currentOutstanding, 0n);
  assert.equal(summary.outstanding, 200n);
});

for (const method of ['hourly', 'daily', 'monthly', 'commission', 'shift', 'variable']) {
  test('offline ' + method + ' setup, production writes, payment and restarted earnings', async () => {
    const storage = memory();
    const accountStore = scopeStorage(storage, 'guest.');
    let clock = new Date('2026-02-02T18:00:00Z');
    const local = createLocalRepositories(accountStore, () => clock);
    const repo = createPayrollLedger(accountStore);
    const policy = {
      name: 'Test', method, currency: 'UZS', amount: method === 'commission' ? 500 : 120000,
      minutes: 480, weekdays: [1, 2, 3, 4, 5], startDay: 1, payday: 28, gps: false,
    };
    const setup = setupRepository(storage);
    await setup.save(null, { version: 1, completed: true, policy });
    const { policy: saved } = await setup.load(null);
    assert.equal(saved.method, method);
    const day = '2026-02-02';
    const period = policyPeriod(day, saved);
    if (method === 'daily' || method === 'monthly' || method === 'commission') {
      const sales = method === 'commission' ? parseCommissionSales('30 000 000', 'UZS') : null;
      const options = { sales, restDay: false };
      await Promise.all([1, 2].map(() => repo.mutate(draft => recordCredit(draft, saved, day, clock.toISOString(), [], options))));
      assert.equal((await repo.load()).credits.length, 1);
      if (method === 'commission') {
        assert.equal((await repo.load()).credits[0].amount, 1500000);
        await repo.mutate(draft => recordCredit(draft, { ...saved, amount: 750 }, day, clock.toISOString(), [],
          { ...options, sales: parseCommissionSales('5 000 000', 'UZS'), expectedRevision: 1 }));
        assert.equal((await repo.load()).credits[0].amount, 250000);
        await repo.mutate(draft => recordCredit(draft, saved, day, clock.toISOString(), [], { ...options, expectedRevision: 2 }));
      }
    } else {
      const payroll = snapshotFor(saved, day, 40000);
      const begin = { mode: 'start', id: 's1', at: clock, payroll };
      await local.shifts.save(begin);
      await local.shifts.save(begin);
      await assert.rejects(local.shifts.save({ ...begin, id: 'overlap' }));
      // Close on the next Tashkent day.
      clock = new Date('2026-02-02T20:00:00Z');
      await local.shifts.save({ mode: 'end', id: 's1', at: clock });
      assert.equal((await local.shifts.load()).records.length, 1);
      await assert.rejects(local.shifts.save({ mode: 'start', id: 'cooldown', at: clock, payroll }));
      if (method === 'hourly') {
        const expectedEnd = clock.toISOString();
        clock = new Date('2026-02-02T21:00:00Z');
        await local.shifts.save({ mode: 'extend', id: 's1', at: clock, expectedEnd });
      }
    }
    const records = { shifts: (await local.shifts.load()).records, advances: (await local.advances.load()).records };
    const earned = { hourly: 360000n, daily: 120000n, monthly: 6000n, commission: 1500000n, shift: 120000n, variable: 40000n }[method];
    assert.equal(ledgerSummary(await repo.load(), records.shifts, [], period, 'UZS').outstanding, earned);
    const payment = { id: 'pay-one', currency: 'UZS', at: clock.toISOString(), amount: method === 'commission' ? 500000 : Number(earned / 2n) };
    const realSet = accountStore.compareAndSet;
    accountStore.compareAndSet = async () => { throw new Error('Injected failure'); };
    await assert.rejects(repo.mutate(draft => recordPayment(draft, payment, records, period, 'all')), /Injected failure/);
    accountStore.compareAndSet = realSet;
    assert.equal((await repo.load()).payments.length, 0);
    await repo.mutate(draft => recordPayment(draft, payment, records, period, 'all'));
    await repo.mutate(draft => recordPayment(draft, payment, records, period, 'all'));
    const restarted = await createPayrollLedger(scopeStorage(storage, 'guest.')).load();
    assert.equal(restarted.payments.length, 1);
    assert.equal(ledgerSummary(restarted, records.shifts, [], period, 'UZS').outstanding, earned - BigInt(payment.amount));
    assert.equal((await createPayrollLedger(scopeStorage(storage, 'other.')).load()).payments.length, 0);
    const labels = { title: 'Earnings', date: 'Date', start: 'Start', end: 'End', rate: 'Rate', earned: 'Earned',
      advances: 'Advances', balance: 'Balance', worked: 'Worked', shifts: 'Shifts', amount: 'Amount', note: 'Note' };
    const rows = payrollTable(records.shifts, [], period, labels, 'en-US', 'UZS',
      { ledger: restarted, paymentLabel: 'Received', creditLabel: 'Attendance', previousLabel: 'Prior' });
    assert.match(reportHtml(rows), /Received/);
    assert.equal(Buffer.from(reportXlsx(rows)).subarray(0, 2).toString(), 'PK');
    assert.equal(JSON.parse(JSON.stringify(restarted)).payments[0].amount, payment.amount);
  });
}

test('build configurations preserve SQLCipher and isolate auth readiness', () => {
  const { build } = require('../eas.json');
  for (const profile of ['preview', 'preview-offline', 'preview-online']) {
    const flags = { ...build.preview.env, ...build[profile].env };
    for (const key of ['GPS_ENABLED', 'SQLCIPHER_CLEANUP_ENABLED', 'BILLING_TEST_ENABLED', 'ADS_TEST_ENABLED', 'CLOUD_SYNC_ENABLED']) {
      assert.equal(flags['EXPO_PUBLIC_' + key], 'false');
    }
    assert.equal(flags.EXPO_PUBLIC_SQLCIPHER_ENABLED, 'true');
  }
  assert.equal(build['preview-offline'].env.EXPO_PUBLIC_FIREBASE_ENABLED, 'false');
  assert.equal(build['preview-online'].env.EXPO_PUBLIC_FIREBASE_ENABLED, 'true');
  assert.equal(build['preview-online'].env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED, 'false');
  assert.equal(payrollFailure(new StorageRuntimeError('SQLCIPHER_BUILD')), 'SQLCIPHER_BUILD');
});

test('legacy ledger fills recoverable optional metadata and retains malformed financial records', async () => {
  const store = memory();
  const repo = createPayrollLedger(store);
  const key = 'ishhisob:payroll-ledger:v1';
  const old = JSON.stringify({ version: 1, credits: [daily(Jan.start)], payments: [] });
  await store.set(key, old);
  assert.deepEqual((await repo.load()).audit, []);
  assert.equal(await store.get(key), old);
  const bad = JSON.stringify({ version: 1, credits: [{ ...daily(Jan.start), revision: 2 }], payments: [] });
  await store.set(key, bad);
  await assert.rejects(repo.load(), /LEDGER_FORMAT/);
  assert.equal(await store.get(key), bad);
});

test('completed variable shift correction preserves the snapshot, audits revisions and refuses allocated earnings', async () => {
  const store = memory();
  let clock = new Date('2026-02-02T09:00:00Z');
  const local = createLocalRepositories(store, () => clock);
  const id = 'variable-one';
  await local.shifts.save({ id, mode: 'start', at: clock, payroll: { method: 'variable', currency: 'UZS', amount: 100000 } });
  clock = new Date('2026-02-02T10:00:00Z');
  const edit = { shiftId: id, id: 'edit-one', expectedRevision: 0, amount: 140000 };
  await assert.rejects(local.adjustVariableAmount(edit, []), /LEDGER_CONFLICT/);
  await local.shifts.save({ id, mode: 'end', at: clock });
  await local.adjustVariableAmount(edit, []);
  await local.adjustVariableAmount(edit, []);
  await assert.rejects(local.adjustVariableAmount({ ...edit, id: 'stale' }, []), /LEDGER_CONFLICT/);
  const reopened = createLocalRepositories(store, () => clock);
  const { records, recovery } = await reopened.shifts.load();
  assert.equal(recovery.length, 0);
  const [saved] = records;
  assert.equal(saved.payroll.amount, 100000);
  assert.equal(saved.variableAmountEdits.length, 1);
  assert.equal(saved.variableAmountEdits[0].previousAmount, 100000);
  const repo = createPayrollLedger(store);
  const summary = ledgerSummary(await repo.load(), records, [], Feb, 'UZS');
  assert.equal(summary.outstanding, 140000n);
  await repo.mutate(draft => recordPayment(draft, { id: 'paid', currency: 'UZS', amount: 50000, at: clock.toISOString() },
    { shifts: records, advances: [] }, Feb, 'all'));
  const second = { shiftId: id, id: 'edit-two', expectedRevision: 1, amount: 160000 };
  await assert.rejects(reopened.adjustVariableAmount(second, (await repo.load()).payments), /ALLOCATED/);
  clock = new Date('2026-02-03T10:00:00Z');
  await assert.rejects(reopened.adjustVariableAmount(second, []), /DATE_CHANGED/);
});
