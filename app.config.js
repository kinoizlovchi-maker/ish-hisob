const fs = require('node:fs');
const path = require('node:path');

function readClientFile(file, label) {
  if (!file) throw new Error('Missing Firebase File variable for ' + label + '.');
  try { return fs.readFileSync(path.resolve(__dirname, file), 'utf8'); }
  catch { throw new Error('Cannot read ' + label + '. Check the local path or EAS File variable.'); }
}

module.exports = ({ config }) => {
  const phase8Plugins = [];
  const gps = process.env.EXPO_PUBLIC_GPS_ENABLED === 'true';
  if (gps) phase8Plugins.push('expo-location');
  else config = {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: [...new Set([
        ...(config.android?.blockedPermissions ?? []),
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
        'android.permission.FOREGROUND_SERVICE_LOCATION',
      ])],
    },
  };
  if (process.env.EXPO_PUBLIC_SQLCIPHER_ENABLED === 'true') phase8Plugins.push(['expo-sqlite', { useSQLCipher: true }]);
  const testAds = process.env.EXPO_PUBLIC_ADS_TEST_ENABLED === 'true';
  if (testAds || process.env.EXPO_PUBLIC_ADMOB_BUILD_CONFIGURED === 'true') {
    const androidAppId = testAds ? 'ca-app-pub-3940256099942544~3347511713' : process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID;
    const iosAppId = testAds ? 'ca-app-pub-3940256099942544~1458002511' : process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID;
    if (![androidAppId, iosAppId].every(value => /^ca-app-pub-\d{16}~\d{10}$/.test(value ?? ''))) throw new Error('AdMob application IDs are required.');
    phase8Plugins.push(['react-native-google-mobile-ads', { androidAppId, iosAppId, delayAppMeasurementInit: true }]);
  }
  const telemetry = process.env.EXPO_PUBLIC_DIAGNOSTICS_ENABLED === 'true';
  const apple = process.env.EXPO_PUBLIC_APPLE_AUTH_ENABLED === 'true';
  config = { ...config, plugins: [...(config.plugins ?? []), ...phase8Plugins] };
  const enabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
  if (!enabled || enabled === 'false') return config;
  if (enabled !== 'true') throw new Error('EXPO_PUBLIC_FIREBASE_ENABLED must be true or false.');

  const stage = process.env.EXPO_PUBLIC_FIREBASE_ENV;
  const developmentProject = process.env.EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID;
  const productionProject = process.env.EXPO_PUBLIC_FIREBASE_PROD_PROJECT_ID;
  const projectId = stage === 'development' ? developmentProject : stage === 'production' ? productionProject : undefined;
  if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) throw new Error('Set a Firebase project ID for the selected environment.');
  if (developmentProject && developmentProject === productionProject) throw new Error('Use separate Firebase projects for development and production.');

  // The worker supplies the native platform. During EAS CLI's first config read,
  // the platform-specific profile env is available before the Preview environment is fetched.
  const target = process.env.EAS_BUILD_PLATFORM || process.env.FIREBASE_CONFIG_PLATFORM;
  if (target && target !== 'android' && target !== 'ios') throw new Error('Firebase target must be android or ios.');
  const bundleIdentifier = process.env.FIREBASE_IOS_BUNDLE_IDENTIFIER ?? config.ios?.bundleIdentifier;
  const oauthId = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
  // Secret File values materialize as paths on the build worker. Only local
  // development can read the ignored developer copy when no File path is supplied.
  const fallback = stage === 'development' && process.env.EAS_BUILD !== 'true';
  const googleFlag = process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED;
  if (googleFlag && googleFlag !== 'true' && googleFlag !== 'false') throw new Error('EXPO_PUBLIC_GOOGLE_AUTH_ENABLED must be true or false.');
  const googleEnabled = googleFlag === 'true';
  const issues = [];
  const google = { projectId };
  let androidPath;
  let iosPath;

  if (target !== 'ios') {
    androidPath = process.env.FIREBASE_ANDROID_GOOGLE_SERVICES_FILE || (fallback ? './firebase/local/development/google-services.json' : undefined);
    if (config.android?.package !== 'com.ishhisob.app') throw new Error('Invalid Android package.');
    const text = readClientFile(androidPath, 'Android google-services.json');
    let android;
    try { android = JSON.parse(text); } catch { throw new Error('Invalid Android google-services.json.'); }
    const client = Array.isArray(android?.client) ? android.client.find(entry =>
      entry?.client_info?.android_client_info?.package_name === config.android.package) : undefined;
    if (android?.project_info?.project_id !== projectId || !client?.client_info?.mobilesdk_app_id) {
      throw new Error('Android Firebase configuration does not match the selected project or application package.');
    }
    if (googleEnabled) {
      const clients = Array.isArray(client.oauth_client) ? client.oauth_client : [];
      google.webClientId = clients.find(entry => entry?.client_type === 3 && oauthId.test(entry.client_id ?? ''))?.client_id;
      if (!google.webClientId) issues.push('Android Web OAuth client (client_type: 3)');
      if (!clients.some(entry => entry?.client_type === 1 && oauthId.test(entry.client_id ?? '') &&
          entry.android_info?.package_name === config.android.package && /^[a-f0-9]{40}$/i.test(entry.android_info?.certificate_hash ?? ''))) {
        issues.push('Android OAuth client (client_type: 1, package and SHA-1)');
      }
    }
  }

  if (target !== 'android') {
    iosPath = process.env.FIREBASE_IOS_GOOGLE_SERVICES_FILE || (fallback ? './firebase/local/development/GoogleService-Info.plist' : undefined);
    if (bundleIdentifier !== 'com.ishhisob.app') throw new Error('Invalid iOS bundle identifier.');
    const ios = readClientFile(iosPath, 'iOS GoogleService-Info.plist');
    const value = key => ios.match(new RegExp('<key>' + key + '</key>\\s*<string>([^<]*)</string>'))?.[1]?.trim();
    if (value('PROJECT_ID') !== projectId || value('BUNDLE_ID') !== bundleIdentifier || !value('GOOGLE_APP_ID')) {
      throw new Error('iOS Firebase configuration does not match the selected project or bundle identifier.');
    }
    if (googleEnabled) {
      google.iosClientId = value('CLIENT_ID');
      const scheme = value('REVERSED_CLIENT_ID');
      if (!oauthId.test(google.iosClientId ?? '')) issues.push('iOS CLIENT_ID');
      if (!scheme || scheme !== google.iosClientId?.split('.').reverse().join('.')) issues.push('iOS REVERSED_CLIENT_ID');
    }
  }
  if (googleEnabled && issues.length) throw new Error('Missing or invalid Google OAuth configuration: ' + issues.join(', ') + '. Re-download the selected Firebase client files after saving Google Auth and the signing fingerprints.');

  const extra = { ...config.extra };
  if (googleEnabled) extra.firebaseGoogle = google;
  else delete extra.firebaseGoogle;
  return {
    ...config,
    extra,
    android: { ...config.android, ...(androidPath ? { googleServicesFile: androidPath } : {}) },
    ios: { ...config.ios, ...(iosPath ? { bundleIdentifier, googleServicesFile: iosPath } : {}), ...(apple ? { usesAppleSignIn: true } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      '@react-native-firebase/app',
      // This plugin adds only iOS Auth callbacks. The native Android Auth module is autolinked.
      ...(target !== 'android' ? ['@react-native-firebase/auth'] : []),
      ...(apple ? ['expo-apple-authentication'] : []),
      ...(telemetry ? ['@react-native-firebase/analytics', '@react-native-firebase/crashlytics'] : []),
      ...(process.env.EXPO_PUBLIC_APP_CHECK_ENABLED === 'true' ? ['@react-native-firebase/app-check'] : []),
      ...(googleEnabled ? [['@react-native-google-signin/google-signin', { iosDependencyManager: 'spm' }]] : []),
      ['expo-build-properties', {
        ...(stage === 'development' && target !== 'ios' ? { android: { minSdkVersion: 24, kotlinVersion: '2.4.21' } } : {}),
        ios: { useFrameworks: 'dynamic' },
      }],
    ],
  };
};
