const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const phase8Plugins = [];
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

  const androidPath = process.env.FIREBASE_ANDROID_GOOGLE_SERVICES_FILE;
  const iosPath = process.env.FIREBASE_IOS_GOOGLE_SERVICES_FILE;
  const bundleIdentifier = process.env.FIREBASE_IOS_BUNDLE_IDENTIFIER ?? config.ios?.bundleIdentifier;
  if (!androidPath || !iosPath || bundleIdentifier !== 'com.ishhisob.app' || config.android?.package !== 'com.ishhisob.app') {
    throw new Error('Set the two Firebase configuration paths and the registered iOS bundle identifier.');
  }

  const android = JSON.parse(fs.readFileSync(path.resolve(androidPath), 'utf8'));
  const androidClient = Array.isArray(android.client)
    ? android.client.find(client => client.client_info?.android_client_info?.package_name === config.android.package)
    : undefined;
  if (android.project_info?.project_id !== projectId || !androidClient) {
    throw new Error('Android Firebase configuration does not match the project ID or application package.');
  }
  const ios = fs.readFileSync(path.resolve(iosPath), 'utf8');
  const plistValue = key => ios.match(new RegExp('<key>' + key + '</key>\\s*<string>([^<]*)</string>'))?.[1];
  if (plistValue('PROJECT_ID') !== projectId || plistValue('BUNDLE_ID') !== bundleIdentifier) {
    throw new Error('iOS Firebase configuration does not match the project ID or bundle identifier.');
  }

  const oauthId = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
  const webClientId = Array.isArray(androidClient.oauth_client)
    ? androidClient.oauth_client.find(client => client.client_type === 3)?.client_id
    : undefined;
  const iosClientId = plistValue('CLIENT_ID');
  const iosUrlScheme = plistValue('REVERSED_CLIENT_ID');
  const expectedScheme = iosClientId?.split('.').reverse().join('.');
  if (!oauthId.test(webClientId ?? '') || !oauthId.test(iosClientId ?? '') || iosUrlScheme !== expectedScheme) {
    throw new Error('Google OAuth data is missing. Register Android signing fingerprints and re-download both native Firebase configuration files.');
  }

  return {
    ...config,
    extra: { ...config.extra, firebaseGoogle: { webClientId, iosClientId } },
    android: { ...config.android, googleServicesFile: androidPath },
    ios: { ...config.ios, bundleIdentifier, googleServicesFile: iosPath, ...(apple ? { usesAppleSignIn: true } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      '@react-native-firebase/app',
      '@react-native-firebase/auth',
      ...(apple ? ['expo-apple-authentication'] : []),
      ...(telemetry ? ['@react-native-firebase/analytics', '@react-native-firebase/crashlytics'] : []),
      ...(process.env.EXPO_PUBLIC_APP_CHECK_ENABLED === 'true' ? ['@react-native-firebase/app-check'] : []),
      ['@react-native-google-signin/google-signin', { iosDependencyManager: 'spm' }],
      ['expo-build-properties', { ios: { useFrameworks: 'dynamic' } }],
    ],
  };
};
