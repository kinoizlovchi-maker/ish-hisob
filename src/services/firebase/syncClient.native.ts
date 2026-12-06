import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import { SyncError, type MutationResult, type RemotePage, type SyncTransport } from '@/data/sync/model';

import { nativeFunctions } from './callable.native';

export async function openSyncClient(account: AccountIdentity): Promise<SyncTransport | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.environment !== 'development' || config.projectId !== account.projectId ||
      process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED !== 'true') return null;
  const [appModule, authModule] = await Promise.all([
    import('@react-native-firebase/app'), import('@react-native-firebase/auth'),
  ]);
  const app = appModule.getApp();
  if (app.options.projectId !== account.projectId) return null;
  const auth = authModule.getAuth(app);
  const connection = await nativeFunctions(app);
  if (!connection) throw new SyncError('invalid');
  const { functions, instance: client } = connection;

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
