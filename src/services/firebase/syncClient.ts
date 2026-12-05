import type { AccountIdentity } from '@/data/storage/scoped';
import type { SyncTransport } from '@/data/sync/model';

export async function openSyncClient(_account: AccountIdentity): Promise<SyncTransport | null> {
  return null;
}
