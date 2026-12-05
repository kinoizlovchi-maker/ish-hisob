import { firebaseConfig } from './firebase';
import type { AccountIdentity } from '@/data/storage/scoped';

export function syncRequested(account: AccountIdentity) {
  const config = firebaseConfig();
  return process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED === 'true' &&
    config.status === 'ready' && config.environment === 'development' && config.projectId === account.projectId;
}
