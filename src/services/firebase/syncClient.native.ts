import { firebaseConfig } from '@/config/firebase';
import type { AccountIdentity } from '@/data/storage/scoped';
import { SyncError, type MutationResult, type RemotePage, type SyncTransport } from '@/data/sync/model';

import { openAccountCaller } from './callable.native';

export async function openSyncClient(account: AccountIdentity): Promise<SyncTransport | null> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.environment !== 'development' || config.projectId !== account.projectId ||
      process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED !== 'true') return null;
  const connection = await openAccountCaller(account);
  if (!connection) throw new SyncError('unavailable');
  const caller = connection;

  async function call<Output>(name: string, input: unknown): Promise<Output> {
    try {
      return await caller<Output>(name, input);
    } catch (error) {
      if (error instanceof SyncError) throw error;
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code).split('/').at(-1) : '';
      if (code === 'not-found' || code === 'unimplemented') throw new SyncError('unavailable');
      if (code === 'permission-denied' || code === 'unauthenticated') throw new SyncError('denied');
      if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'resource-exhausted') throw new SyncError('offline');
      throw new SyncError('invalid');
    }
  }

  let adaptivePayroll = false;
  async function provision() {
    const capabilities = await call<{ adaptivePayrollVersion?: number }>('provisionPersonal', {});
    adaptivePayroll = capabilities.adaptivePayrollVersion === 1;
  }

  return {
    provision,
    exportPersonal: (collection, after) => call<RemotePage>('exportPersonalPage', { collection, after }),
    prepareDeletion: () => call('prepareAccountDeletion', {}),
    requestDeletion: (challengeId) => call('requestAccountDeletion', { challengeId, confirmation: 'DELETE MY ACCOUNT' }),
    mutate: async (op) => {
      const { payroll, startDay, currency } = op.payload;
      if (!adaptivePayroll && (payroll || startDay || (currency && currency !== 'UZS'))) {
        await provision();
        if (!adaptivePayroll) throw new SyncError('unavailable');
      }
      return call<MutationResult>('mutateWork', op);
    },
    listAccounts: (after) => call('listMyAccounts', { after }),
    read: (accountId, collection, after) => call<RemotePage>('fetchWork', { accountId, collection, after }),
  };
}
