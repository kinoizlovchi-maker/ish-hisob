const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
const { unzipSync, strFromU8 } = require('fflate');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const load = Module._load;
Module._load = function (name, parent, main) {
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, parent, main);
};

const { canUsePaidFeatures } = require('../src/features/billing/model');
const { resolveSubscription, effectiveTier } = require('../functions/src/entitlements');
const { Timestamp } = Module.createRequire(path.resolve(__dirname, '../functions/package.json'))('firebase-admin/firestore');
const { copyAndVerify } = require('../src/data/storage/cipher-migration');
const { payrollTable, reportHtml, reportXlsx } = require('../src/features/reports/report');

test('sandbox verification denies unverified, expired, refunded and production purchases', () => {
  const now = Date.parse('2026-12-06T00:00:00Z');
  const expiresAt = '2026-12-07T00:00:00Z';
  const purchase = { is_sandbox: true, refunded_at: null };
  const payload = { subscriber: {
    entitlements: { business: { product_identifier: 'business_test', expires_date: expiresAt } },
    subscriptions: { business_test: purchase },
  } };
  assert.equal(resolveSubscription(payload, false, now).tier, 'business');
  assert.equal(resolveSubscription(payload, false, Date.parse(expiresAt)).expired, true);
  purchase.refunded_at = expiresAt;
  assert.equal(resolveSubscription(payload, false, now).tier, 'free');
  purchase.refunded_at = null;
  purchase.is_sandbox = false;
  assert.equal(resolveSubscription(payload, false, now).tier, 'free');
  assert.equal(canUsePaidFeatures({ tier: 'business', expiresAt, verified: false }, now), false);
  assert.equal(canUsePaidFeatures({ tier: 'business', expiresAt, verified: true }, now), true);
  assert.equal(effectiveTier({ tier: 'business', expiresAt: Timestamp.fromDate(new Date(expiresAt)), verifiedAt: Timestamp.fromMillis(now - 7 * 3600000) }, now), 'free');
});

test('interrupted encrypted copy can resume while conflicting values are preserved', async () => {
  const rows = [{ key: 'shift', value: 'old-shift' }, { key: 'queue', value: 'pending' }];
  const db = new Map();
  const read = async key => db.get(key) ?? null;
  await assert.rejects(copyAndVerify(rows, async row => {
    if (row.key === 'queue') throw new Error('interrupted');
    db.set(row.key, row.value);
  }, read), /interrupted/);
  const writes = [];
  assert.equal(await copyAndVerify(rows, async row => { writes.push(row.key); db.set(row.key, row.value); }, read), 2);
  assert.deepEqual(writes, ['queue']);
  await assert.rejects(copyAndVerify([{ key: 'shift', value: 'changed' }], async () => {}, read), /Conflicting/);
  assert.equal(db.get('shift'), 'old-shift');
  await assert.rejects(copyAndVerify([{ key: 'missing', value: 'test' }], async () => {}, read), /verification failed/);
});

test('reports preserve Unicode and negative payroll and keep formula-like notes as text', () => {
  const labels = Object.fromEntries(['title', 'date', 'start', 'end', 'rate', 'earned', 'advances', 'balance', 'worked', 'shifts', 'amount', 'note'].map(key => [key, key]));
  labels.title = 'O‘zbekiston · Отчёт <test>';
  const table = payrollTable([], [{ date: '2026-12-06', amount: 5000, note: '=1+1' }], { start: '2026-12-06', end: '2027-01-05' }, labels, 'uz');
  assert.match(reportHtml(table), /O‘zbekiston · Отчёт &lt;test&gt;/);
  const sheet = strFromU8(unzipSync(reportXlsx(table))['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<v>-5000<\/v>/);
  assert.match(sheet, /<t[^>]*>=1\+1<\/t>/);
  assert.doesNotMatch(sheet, /<f>/);
});
