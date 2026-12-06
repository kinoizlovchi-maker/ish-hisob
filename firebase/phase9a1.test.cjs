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
Module._load = function (name, parent, main) {
  return load.call(this, name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : name, parent, main);
};
const { googleOptions } = require('../src/services/auth/google-config');
const { diagnosticFailure, result, withDiagnosticTimeout } = require('../src/services/firebase/diagnostics-model');
const { runFirebaseDiagnostic } = require('../src/services/firebase/diagnostics');

test('Google uses the active platform OAuth client and rejects a stale project', () => {
  const projectId = 'demo-local';
  const webClientId = '1234-unit-fixture-web.apps.googleusercontent.com';
  const iosClientId = '1234-unit-fixture-ios.apps.googleusercontent.com';
  assert.deepEqual(googleOptions({ projectId, webClientId }, 'android', projectId), { webClientId });
  assert.deepEqual(googleOptions({ projectId, iosClientId }, 'ios', projectId), { iosClientId });
  assert.equal(googleOptions({ projectId, webClientId }, 'ios', projectId), null);
  assert.equal(googleOptions({ projectId, iosClientId }, 'android', projectId), null);
  assert.equal(googleOptions({ projectId, webClientId }, 'android', 'other-project'), null);
  assert.equal(googleOptions({ projectId, webClientId }, 'web', projectId), null);
});

test('diagnostics redact errors and distinguish permission, timeout, and unavailable service', async () => {
  assert.deepEqual(diagnosticFailure({ code: 'firestore/permission-denied', message: 'sensitive' }), result('BLOCKED', 'denied'));
  assert.deepEqual(diagnosticFailure({ code: 'functions/not-found', message: 'sensitive' }), result('BLOCKED', 'endpoint'));
  assert.deepEqual(diagnosticFailure({ code: 'auth/network-request-failed', message: 'sensitive' }), result('FAIL', 'unavailable'));
  assert.deepEqual(await withDiagnosticTimeout(() => new Promise(() => {}), 5), result('NOT TESTED', 'timeout'));
  assert.deepEqual(await withDiagnosticTimeout(async () => { throw new Error('sensitive'); }), result('FAIL', 'failed'));
});

test('web diagnostics do not claim native readiness or online connectivity', async () => {
  assert.deepEqual(await runFirebaseDiagnostic('auth'), result('BLOCKED', 'platform'));
  assert.deepEqual(await runFirebaseDiagnostic('network'), result('NOT TESTED', 'networkUnknown'));
});
