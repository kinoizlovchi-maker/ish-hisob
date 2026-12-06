import type { FirebaseApp } from '@react-native-firebase/app';
import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import type { Caller } from './callable';

const emulators = new WeakSet<object>();
let appCheck: Promise<unknown> | undefined;

export async function nativeFunctions(app: FirebaseApp) {
  const functions = await import('@react-native-firebase/functions');
  const instance = functions.getFunctions(app, 'us-central1');
  const host = process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST;
  if (host) {
    if (!['127.0.0.1', 'localhost', '10.0.2.2'].includes(host)) return null;
    if (!emulators.has(instance)) {
      functions.connectFunctionsEmulator(instance, host, 5001);
      emulators.add(instance);
    }
  } else if (process.env.EXPO_PUBLIC_APP_CHECK_ENABLED === 'true') {
    appCheck ??= import('@react-native-firebase/app-check').then(library => {
      const provider = new library.ReactNativeFirebaseAppCheckProvider();
      const debug = __DEV__ && process.env.EXPO_PUBLIC_APP_CHECK_DEBUG === 'true';
      provider.configure({
        android: { provider: debug ? 'debug' : 'playIntegrity' },
        apple: { provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback' },
      });
      return library.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    }).catch(error => { appCheck = undefined; throw error; });
    await appCheck;
  }
  return { functions, instance };
}

export async function openNativeCaller(projectId: string, uid?: string): Promise<Caller | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.projectId !== projectId || config.environment !== 'development') return null;
  const [application, auth] = await Promise.all([
    import('@react-native-firebase/app'), import('@react-native-firebase/auth'),
  ]);
  const app = application.getApp();
  if (app.options.projectId !== projectId) return null;
  const connection = await nativeFunctions(app);
  if (!connection) return null;
  const { functions, instance } = connection;
  const current = () => uid === undefined || auth.getAuth(app).currentUser?.uid === uid;
  return async <T,>(name: string, data: unknown) => {
    if (!current()) throw new Error('Session changed');
    const result = await functions.httpsCallable<unknown, T>(instance, name, { timeout: 12000 })(data);
    if (!current()) throw new Error('Session changed');
    return result.data;
  };
}

export function openAccountCaller(account: AccountIdentity) {
  return openNativeCaller(account.projectId, account.uid);
}
