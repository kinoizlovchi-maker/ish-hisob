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
