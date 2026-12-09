import { canUseCloud } from '@/services/auth/session';
import { authSession } from '@/services/auth';
import type { FirebaseApp } from '@react-native-firebase/app';
import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import type { Caller } from './callable';
import { nativeFirebaseApp } from './native-app.native';
import { nativeAppCheck } from './app-check.native';
import { FirebaseFoundationError } from './errors';

const emulators = new WeakSet<object>();

export async function nativeFunctions(app: FirebaseApp) {
  const functions = await import('@react-native-firebase/functions');
  const instance = functions.getFunctions(app, 'us-central1');
  const host = process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST;
  if (host) {
    const config = firebaseConfig();
    if (!__DEV__ || config.status !== 'ready' || config.environment !== 'development' ||
        !['127.0.0.1', 'localhost', '10.0.2.2'].includes(host)) return null;
    if (!emulators.has(instance)) {
      functions.connectFunctionsEmulator(instance, host, 5001);
      emulators.add(instance);
    }
  } else {
    await nativeAppCheck(app);
  }
  return { functions, instance };
}

export async function openNativeCaller(projectId: string, uid?: string): Promise<Caller | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.projectId !== projectId || config.environment !== 'development') return null;
  const [app, auth] = await Promise.all([nativeFirebaseApp(projectId), import('@react-native-firebase/auth')]);
  const connection = await nativeFunctions(app);
  if (!connection) return null;
  const { functions, instance } = connection;
  const session = auth.getAuth(app);
  const current = () => {
    if (uid === undefined) return true;
    const user = authSession.getSnapshot().user;
    return canUseCloud(user) && user?.uid === uid && user.projectId === projectId && session.currentUser?.uid === uid;
  };
  return async <T,>(name: string, data: unknown) => {
    if ((!uid && name !== 'getDeletionStatus') || !current()) throw new FirebaseFoundationError('unauthenticated', 'Firebase sessiyasi o‘zgardi.');
    const result = await functions.httpsCallable<unknown, T>(instance, name, { timeout: 12000 })(data);
    if (!current()) throw new FirebaseFoundationError('unauthenticated', 'Firebase sessiyasi o‘zgardi.');
    return result.data;
  };
}

export function openAccountCaller(account: AccountIdentity) {
  return openNativeCaller(account.projectId, account.uid);
}
