import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import type { Caller } from './callable';

const emulators = new WeakSet<object>();

export async function openAccountCaller(account: AccountIdentity): Promise<Caller | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.projectId !== account.projectId || config.environment !== 'development') return null;
  const [application, auth, functions] = await Promise.all([
    import('@react-native-firebase/app'), import('@react-native-firebase/auth'), import('@react-native-firebase/functions'),
  ]);
  const app = application.getApp();
  if (app.options.projectId !== account.projectId) return null;
  const instance = functions.getFunctions(app, 'us-central1');
  const host = process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST;
  if (host && !emulators.has(instance)) {
    if (!['127.0.0.1', 'localhost', '10.0.2.2'].includes(host)) return null;
    functions.connectFunctionsEmulator(instance, host, 5001);
    emulators.add(instance);
  }
  const current = () => auth.getAuth(app).currentUser?.uid === account.uid;
  return async <T,>(name: string, data: unknown) => {
    if (!current()) throw new Error('Session changed');
    const result = await functions.httpsCallable<unknown, T>(instance, name, { timeout: 12000 })(data);
    if (!current()) throw new Error('Session changed');
    return result.data;
  };
}
