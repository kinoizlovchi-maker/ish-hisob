const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const configure = require('../app.config');
const { build } = require('../eas.json');
const app = require('../app.json').expo;
const profile = { ...build.preview.env, ...build['preview-online'].env, ...build['preview-online'].android.env };
const local = path.resolve('firebase/local/development/google-services.json');
const secret = path.resolve('google-services-worker-fixture.json');

function evaluate(t, changes = {}, fileOptions = {}) {
  const old = process.env;
  process.env = { ...profile, ...changes };
  t.after(() => { process.env = old; });
  const paths = [];
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, encoding) => {
    if (file !== local && file !== secret) return read(file, encoding);
    paths.push(file);
    if (fileOptions.missing) throw new Error('file unavailable');
    return JSON.stringify({
      project_info: { project_id: fileOptions.projectId ?? profile.EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID },
      client: [{ client_info: { mobilesdk_app_id: 'fixture-native-app-id', android_client_info: {
        package_name: fileOptions.packageName ?? app.android.package,
      } } }],
    });
  });
  return { paths, config: () => configure({ config: app }) };
}

test('EAS first-pass Android config uses profile project ID and local Firebase file with Google off', t => {
  const { paths, config } = evaluate(t, { EXPO_NO_DOTENV: '1' });
  const result = config();
  assert.deepEqual(paths, [local]);
  assert.equal(result.android.package, 'com.ishhisob.app');
  assert.equal(path.resolve(result.android.googleServicesFile), local);
  assert.equal(result.ios.googleServicesFile, undefined);
  assert.equal(result.extra.firebaseGoogle, undefined);
  assert.ok(result.plugins.includes('@react-native-firebase/app'));
  assert.ok(result.plugins.some(plugin => Array.isArray(plugin) && plugin[0] === 'expo-sqlite' && plugin[1].useSQLCipher));
});

test('remote Android validates the materialized Secret File without consulting the local copy', t => {
  const { paths, config } = evaluate(t, { EAS_BUILD: 'true', EAS_BUILD_PLATFORM: 'android',
    FIREBASE_CONFIG_PLATFORM: 'ios', FIREBASE_ANDROID_GOOGLE_SERVICES_FILE: secret });
  assert.equal(config().android.googleServicesFile, secret);
  assert.deepEqual(paths, [secret]);
});

test('remote Android requires the Secret File even if the local copy would be readable', t => {
  const { paths, config } = evaluate(t, { EAS_BUILD: 'true', EAS_BUILD_PLATFORM: 'android' });
  assert.throws(config, /Missing Firebase File variable/);
  assert.deepEqual(paths, []);
});

for (const [label, data] of [
  ['project', { projectId: 'different-project' }],
  ['package', { packageName: 'com.other.app' }],
]) {
  test('email-only configuration still rejects a mismatched Firebase ' + label, t => {
    const { config } = evaluate(t, {}, data);
    assert.throws(config, /does not match/);
  });
}

test('Google OAuth validation requires an explicit opt-in', t => {
  const { config } = evaluate(t, { EXPO_PUBLIC_GOOGLE_AUTH_ENABLED: undefined });
  assert.equal(config().extra.firebaseGoogle, undefined);
  process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED = 'true';
  assert.throws(config, /Missing or invalid Google OAuth configuration.*client_type: 3.*client_type: 1/);
});

test('preview-offline keeps Firebase disabled in the absence of any credentials', t => {
  const { config, paths } = evaluate(t, build['preview-offline'].env, { missing: true });
  assert.ok(!config().plugins.includes('@react-native-firebase/app'));
  assert.deepEqual(paths, []);
});
