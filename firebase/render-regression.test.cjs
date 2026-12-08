const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText, file);

const { formatMoney } = require('../src/localization/money');
const { describeRenderFailure } = require('../src/features/onboarding/render-diagnostics');

test('startup and setup money format without passing BigInt to Hermes Intl', t => {
  const format = Intl.NumberFormat.prototype.formatToParts;
  const cases = [
    ['uz-UZ', 'UZS', 0n],
    ['ru-RU', 'UZS', -25000n],
    ['en-US', 'USD', -1n],
    ['en-US', 'EUR', 142056n],
    ['en-US', 'USD', 99999999999999999999n],
    ['ru-RU', 'UZS', 9007199254740993n],
    ['uz-UZ', 'UZS', 9007199254740993n],
  ];
  const expected = cases.map(([locale, currency, amount]) => {
    if (currency === 'UZS') return new Intl.NumberFormat(locale, {
      style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0,
    }).format(amount);
    if (amount === 99999999999999999999n) return '$999,999,999,999,999,999.99';
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(amount) / 100);
  });
  t.mock.method(Intl.NumberFormat.prototype, 'formatToParts', function (value) {
    if (typeof value === 'bigint') throw new TypeError('Cannot convert BigInt to number');
    return format.call(this, value);
  });
  assert.deepEqual(cases.map(([locale, currency, amount]) => formatMoney(amount, locale, currency)), expected);
});

test('render diagnostics expose the safe cause and component chain without values or paths', () => {
  const failure = describeRenderFailure(
    new TypeError('Cannot convert BigInt to number: confidential amount'),
    '\n at UserValue (private-path:81:5)\n at HomeScreen (private-path:99:4)\n at WorkDataProvider (private-path:12:3)',
  );
  assert.deepEqual(failure, { kind: 'bigint-number', stage: 'home', components: ['HomeScreen', 'WorkDataProvider'], frameCount: 3 });
  assert.doesNotMatch(JSON.stringify(failure), /confidential|private-path|UserValue/);
  assert.deepEqual(describeRenderFailure(new RangeError('private payload'), '', 'router'),
    { kind: 'range', stage: 'router', components: [], frameCount: 0 });
});
