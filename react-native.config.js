// Keep React Native Firebase out of local-only native builds.
const firebaseEnabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED === 'true';
const disabled = { platforms: { android: null, ios: null } };

module.exports = firebaseEnabled ? {} : {
  dependencies: {
    '@react-native-firebase/app': disabled,
    '@react-native-firebase/firestore': disabled,
    '@react-native-firebase/auth': disabled,
    '@react-native-firebase/functions': disabled,
    '@react-native-firebase/app-check': disabled,
    '@react-native-google-signin/google-signin': disabled,
  },
};
