import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import { SyncError, type MutationResult, type RemotePage, type SyncTransport } from '@/data/sync/model';

let appCheckInitialized = false;
const emulators = new WeakSet<object>();

export async function openSyncClient(account: AccountIdentity): Promise<SyncTransport | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.environment !== 'development' || config.projectId !== account.projectId ||
      process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED !== 'true') return null;
  const [appModule, authModule, functions] = await Promise.all([
    import('@react-native-firebase/app'), import('@react-native-firebase/auth'), import('@react-native-firebase/functions'),
  ]);
  const app = appModule.getApp();
  if (app.options.projectId !== account.projectId) return null;
  const auth = authModule.getAuth(app);
  const client = functions.getFunctions(app, 'us-central1');
  const host = process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST;
  if (host) {
    if (!['127.0.0.1', 'localhost', '10.0.2.2'].includes(host)) throw new SyncError('invalid');
    if (!emulators.has(client)) {
      functions.connectFunctionsEmulator(client, host, 5001);
      emulators.add(client);
    }
  }
  if (!host && process.env.EXPO_PUBLIC_APP_CHECK_ENABLED === 'true' && !appCheckInitialized) {
    const appCheck = await import('@react-native-firebase/app-check');
    const provider = new appCheck.ReactNativeFirebaseAppCheckProvider();
    const debug = __DEV__ && process.env.EXPO_PUBLIC_APP_CHECK_DEBUG === 'true';
    provider.configure({
      android: { provider: debug ? 'debug' : 'playIntegrity' },
      apple: { provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback' },
    });
    await appCheck.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    appCheckInitialized = true;
  }

  async function call<Output>(name: string, input: unknown): Promise<Output> {
    if (auth.currentUser?.uid !== account.uid) throw new SyncError('denied');
    try {
      const result = await functions.httpsCallable<unknown, Output>(client, name, { timeout: 10_000 })(input);
      if (auth.currentUser?.uid !== account.uid) throw new SyncError('denied');
      return result.data;
    } catch (error) {
      if (error instanceof SyncError) throw error;
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code).split('/').at(-1) : '';
      if (code === 'not-found' || code === 'unimplemented') throw new SyncError('unavailable');
      if (code === 'permission-denied' || code === 'unauthenticated') throw new SyncError('denied');
      if (code === 'unavailable' || code === 'deadline-exceeded') throw new SyncError('offline');
      throw new SyncError('invalid');
    }
  }

  return {
    provision: async () => { await call('provisionPersonal', {}); },
    exportPersonal: (collection, after) => call<RemotePage>('exportPersonalPage', { collection, after }),
    prepareDeletion: () => call('prepareAccountDeletion', {}),
    requestDeletion: (challengeId) => call('requestAccountDeletion', { challengeId, confirmation: 'DELETE MY ACCOUNT' }),
    mutate: (op) => call<MutationResult>('mutateWork', op),
    listAccounts: (after) => call('listMyAccounts', { after }),
    read: (accountId, collection, after) => call<RemotePage>('fetchWork', { accountId, collection, after }),
  };
}
