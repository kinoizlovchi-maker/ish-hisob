const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
  }).outputText, filename);
};

const publicKeys = new Map();
const privateKeys = new Map();
const load = Module._load;
Module._load = function(request, parent, main) {
  if (request === '@react-native-async-storage/async-storage') {
    return {
      getItem: async key => publicKeys.get(key) ?? null,
      setItem: async (key, value) => { publicKeys.set(key, value); },
      removeItem: async key => { publicKeys.delete(key); },
    };
  }
  if (request === 'expo-secure-store') {
    return {
      isAvailableAsync: async () => true,
      getItemAsync: async key => privateKeys.get(key) ?? null,
      setItemAsync: async (key, value) => { privateKeys.set(key, value); },
      deleteItemAsync: async key => { privateKeys.delete(key); },
    };
  }
  return load.call(this, request.startsWith('@/') ? path.resolve('src', request.slice(2)) : request, parent, main);
};

const { canUseCloud, createAuthSession } = require('../src/services/auth/session');
const { createScopedWorkData } = require('../src/data/state');
const user = (uid, projectId = 'demo-ishhisob') => ({ uid, projectId, displayName: uid, email: null, photoURL: null });
const advance = (id, amount) => ({ mode: 'add', id, amount, note: '' });

test('email registration, verification, reset and sign-in use one session without concurrent submissions', async () => {
  const pending = deferred();
  let current = null;
  let submissions = 0;
  let reset = 0;
  const session = createAuthSession(async () => ({
    observe: listener => { listener(current); return () => {}; },
    current: () => current,
    googleAvailable: false,
    signIn: async () => null,
    emailSignIn: async (email, _password, name) => {
      submissions++;
      if (!name) throw { code: 'auth/user-not-found' };
      await pending.promise;
      return current = { ...user('email-user'), email, displayName: name, providers: ['password'], emailVerified: false };
    },
    refreshVerification: async () => current = { ...current, emailVerified: true },
    resetPassword: async () => { reset++; },
    signOut: async () => { current = null; },
  }));
  await session.initialize();
  assert.equal(session.emailAvailable(), true);
  assert.equal(session.googleAvailable(), false);
  const signUp = session.emailSignIn('test@example.test', 'NotARealPassword', 'Example');
  await session.emailSignIn('test@example.test', 'NotARealPassword', 'Example');
  assert.equal(submissions, 1);
  pending.resolve();
  await signUp;
  assert.equal(session.getSnapshot().mode, 'authenticated');
  assert.equal(canUseCloud(session.getSnapshot().user), false);
  assert.equal(await session.refreshVerification(), true);
  assert.equal(canUseCloud(session.getSnapshot().user), true);
  await session.signOut();
  assert.equal(await session.resetPassword('test@example.test'), true);
  assert.equal(reset, 1);
  await session.emailSignIn('test@example.test', 'NotARealPassword');
  assert.equal(session.getSnapshot().mode, 'choose');
  assert.doesNotMatch(session.getSnapshot().error, /not-found|test@example/);
});

test('expired email session is hidden when the SDK invalidates it', async () => {
  let current = { ...user('expired-email'), providers: ['password'], emailVerified: true };
  const session = createAuthSession(async () => ({
    observe: listener => { listener(current); return () => {}; },
    current: () => current,
    signIn: async () => null,
    signOut: async () => { current = null; },
    refreshVerification: async () => { current = null; throw { code: 'auth/user-token-expired' }; },
  }));
  await session.initialize();
  assert.equal(session.getSnapshot().mode, 'authenticated');
  assert.equal(await session.refreshVerification(), false);
  assert.equal(session.getSnapshot().user, null);
  assert.equal(canUseCloud(session.getSnapshot().user), false);
});

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('restores Firebase state, then hides prior identity synchronously on logout', async () => {
  let observed;
  let current = user('alpha');
  const logout = deferred();
  const auth = createAuthSession(async () => ({
    observe: listener => { observed = listener; return () => {}; },
    current: () => current,
    signIn: async () => current,
    signOut: async () => { await logout.promise; current = null; observed(null); },
  }));
  assert.equal(auth.getSnapshot().mode, 'restoring');
  await auth.initialize();
  assert.equal(auth.getSnapshot().mode, 'restoring');
  observed(current);
  assert.equal(auth.getSnapshot().user.uid, 'alpha');
  const pending = auth.signOut();
  assert.equal(auth.getSnapshot().mode, 'signing-out');
  assert.equal(auth.getSnapshot().user, null);
  logout.resolve();
  await pending;
  assert.equal(auth.getSnapshot().mode, 'choose');
  current = user('beta');
  observed(current);
  assert.equal(auth.getSnapshot().user.uid, 'beta');
  observed(null);
  assert.equal(auth.getSnapshot().mode, 'choose');
});

test('successful logout ignores a delayed cached session for the signed-out user', async () => {
  let observe;
  const previous = user('alpha');
  const auth = createAuthSession(async () => ({
    observe: listener => { observe = listener; listener(previous); return () => {}; },
    current: () => previous,
    signIn: async () => previous,
    signOut: async () => 'Provider sign-out warning.',
  }));
  await auth.initialize();
  await auth.signOut();
  observe(previous);
  assert.equal(auth.getSnapshot().mode, 'choose');
  assert.equal(auth.getSnapshot().user, null);
  assert.equal(auth.getSnapshot().error, 'Provider sign-out warning.');
  await auth.signIn();
  assert.equal(auth.getSnapshot().user.uid, 'alpha');
});

test('guest mode, cancelled sign-in, double taps and retry', async () => {
  let current = null;
  let observed;
  let attempts = 0;
  const picker = deferred();
  const auth = createAuthSession(async () => ({
    observe: listener => { observed = listener; listener(null); return () => {}; },
    current: () => current,
    signIn: async () => {
      attempts++;
      if (attempts === 1) return picker.promise;
      if (attempts === 2) throw { code: 'auth/network-request-failed' };
      current = user('alpha');
      observed(current);
      return current;
    },
    signOut: async () => {},
  }));
  await auth.initialize();
  auth.continueAsGuest();
  const pending = auth.signIn();
  await auth.signIn();
  assert.equal(attempts, 1);
  assert.equal(auth.getSnapshot().busy, true);
  picker.resolve(null);
  await pending;
  assert.equal(auth.getSnapshot().mode, 'guest');
  assert.equal(auth.getSnapshot().error, '');
  await auth.signIn();
  assert.match(auth.getSnapshot().error, /Internet/);
  await auth.signIn();
  assert.equal(auth.getSnapshot().user.uid, 'alpha');
});

test('unconfigured Firebase enters guest and never offers cloud login', async () => {
  const auth = createAuthSession(async () => null);
  await auth.initialize();
  assert.equal(auth.getSnapshot().mode, 'guest');
  assert.equal(auth.getSnapshot().available, false);
});

test('guest and UID/project spaces isolate financial and SecureStore workplace records', async () => {
  const guest = createScopedWorkData(null);
  await guest.saveAdvance(advance('guest-advance', '500'));
  await guest.saveWorkplace('guest-place', { lat: 41, lon: 69, accuracy: 3 });
  const alpha = createScopedWorkData(user('alpha'));
  await alpha.refresh();
  assert.equal(alpha.advances.getSnapshot().data.records.length, 0);
  assert.equal(alpha.workplace.getSnapshot().data.current, null);
  await alpha.saveAdvance(advance('alpha-advance', '300'));
  await alpha.saveWorkplace('alpha-place', { lat: 42, lon: 69, accuracy: 3 });
  const beta = createScopedWorkData(user('beta'));
  const otherProject = createScopedWorkData(user('alpha', 'demo-elsewhere'));
  await Promise.all([beta.refresh(), otherProject.refresh()]);
  assert.equal(beta.advances.getSnapshot().data.records.length, 0);
  assert.equal(beta.workplace.getSnapshot().data.current, null);
  assert.equal(otherProject.advances.getSnapshot().data.records.length, 0);
  const again = createScopedWorkData(user('alpha'));
  assert.equal(again.advances.getSnapshot().data, undefined);
  await again.refresh();
  assert.deepEqual(again.advances.getSnapshot().data.records.map(record => record.id), ['alpha-advance']);
  assert.equal(again.workplace.getSnapshot().data.current.lat, 42);
  const guestAgain = createScopedWorkData(null);
  await guestAgain.refresh();
  assert.deepEqual(guestAgain.advances.getSnapshot().data.records.map(record => record.id), ['guest-advance']);
  assert.equal(guestAgain.workplace.getSnapshot().data.current.lat, 41);
  assert.ok([...privateKeys.keys()].every(key => /^[A-Za-z0-9._-]+$/.test(key)));
});

test('email provider rejection is reported independently of Google OAuth', async () => {
  const session = createAuthSession(async () => ({
    observe: listener => { listener(null); return () => {}; },
    current: () => null,
    googleAvailable: false,
    signIn: async () => null,
    emailSignIn: async () => { throw { code: 'auth/operation-not-allowed' }; },
    resetPassword: async () => { throw { code: 'auth/network-request-failed' }; },
    signOut: async () => {},
  }));
  await session.initialize();
  assert.equal(session.emailAvailable(), true);
  assert.equal(session.googleAvailable(), false);
  await session.emailSignIn('test@example.test', 'not-real');
  assert.equal(session.getSnapshot().errorLabel, 'authProviderDisabled');
  assert.equal(await session.resetPassword('test@example.test'), false);
  assert.equal(session.getSnapshot().errorLabel, 'authNetwork');
});
