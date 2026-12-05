const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
}).outputText, file);
const originalLoad = Module._load;
Module._load = function(name, parent, main) {
  return originalLoad.call(this, name.startsWith('@/') ? path.resolve('src', name.slice(2)) : name, parent, main);
};
const { createLocalRepositories } = require('../src/data/repositories/localRecords');
const { createAuthSession } = require('../src/services/auth/session');
const { strings } = require('../src/localization/strings');

test('explicit advance date persists, including a date-only edit, and cannot cross pay boundaries', async () => {
  const map = new Map();
  const repositories = createLocalRepositories({
    get: async key => map.get(key) ?? null,
    set: async (key, value) => { map.set(key, value); },
    remove: async key => { map.delete(key); },
  }, () => new Date('2026-12-12T12:00:00.000Z'));
  const add = { mode:'add', id:'a1', amount:'1000', note:'', date:'2026-12-08' };
  assert.equal((await repositories.advances.save(add)).records[0].date, '2026-12-08');
  assert.equal((await repositories.advances.save({ ...add, mode:'edit', date:'2026-12-09' })).records[0].date, '2026-12-09');
  await assert.rejects(repositories.advances.save({ ...add, mode:'edit', date:'2026-12-13' }));
  await assert.rejects(repositories.advances.save({ ...add, mode:'edit', date:'2026-12-05' }));
  assert.equal((await repositories.advances.load()).records[0].date, '2026-12-09');
});

test('reauthentication does not authorize deletion after a session changes', async () => {
  const profile = uid => ({ uid, projectId:'test', displayName:null, email:null, photoURL:null });
  let user = profile('original');
  let observer;
  const session = createAuthSession(async () => ({
    observe: callback => { observer = callback; callback(user); return () => {}; },
    current: () => user,
    signIn: async () => null,
    signOut: async () => {},
    reauthenticate: async () => { user = profile('different'); observer(user); return true; },
  }));
  await session.initialize();
  assert.equal(await session.reauthenticate(), false);
});

test('all UI labels provide Uzbek, Russian and English text', () => {
  for (const [key, messages] of Object.entries(strings)) {
    assert.equal(messages.length, 3, key);
    assert.ok(messages.every(value => typeof value === 'string' && value.trim()), key);
  }
});
