const firebaseEnabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED === 'true';
const diagnostics = firebaseEnabled && process.env.EXPO_PUBLIC_DIAGNOSTICS_ENABLED === 'true';
const disabled = { platforms: { android: null, ios: null } };
const names = [];
if (!firebaseEnabled) names.push('@react-native-firebase/app','@react-native-firebase/auth','@react-native-firebase/firestore',
  '@react-native-firebase/functions','@react-native-firebase/app-check','@react-native-google-signin/google-signin');
if (!diagnostics) names.push('@react-native-firebase/analytics','@react-native-firebase/crashlytics');
if (!firebaseEnabled || process.env.EXPO_PUBLIC_REMOTE_CONFIG_ENABLED !== 'true') names.push('@react-native-firebase/remote-config');
if (process.env.EXPO_PUBLIC_ADS_TEST_ENABLED !== 'true' && process.env.EXPO_PUBLIC_ADMOB_BUILD_CONFIGURED !== 'true') names.push('react-native-google-mobile-ads');
if (process.env.EXPO_PUBLIC_BILLING_TEST_ENABLED !== 'true') names.push('react-native-purchases');
module.exports = { dependencies: Object.fromEntries(names.map(name => [name, disabled])) };
