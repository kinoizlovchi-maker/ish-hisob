import type { FirebaseApp } from '@react-native-firebase/app';
import { firebaseConfig } from '@/config/firebase';

type AppCheckModule = typeof import('@react-native-firebase/app-check');
const instances = new WeakMap<FirebaseApp, Promise<{ library: AppCheckModule; instance: ReturnType<AppCheckModule['initializeAppCheck']> }>>();

export function nativeAppCheck(app: FirebaseApp) {
  if (process.env.EXPO_PUBLIC_APP_CHECK_ENABLED !== 'true') return null;
  const existing = instances.get(app);
  if (existing) return existing;
  const pending = import('@react-native-firebase/app-check').then(library => {
    const provider = new library.ReactNativeFirebaseAppCheckProvider();
    const config = firebaseConfig();
    const debug = __DEV__ && config.status === 'ready' && config.environment === 'development' &&
      process.env.EXPO_PUBLIC_APP_CHECK_DEBUG === 'true';
    provider.configure({
      android: { provider: debug ? 'debug' : 'playIntegrity' },
      apple: { provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback' },
    });
    const instance = library.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    return { library, instance };
  }).catch(error => { instances.delete(app); throw error; });
  instances.set(app, pending);
  return pending;
}
