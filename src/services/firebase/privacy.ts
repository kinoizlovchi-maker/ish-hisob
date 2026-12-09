import { saveDeletionReceipt } from '@/features/deletion/receipts';
import { authSession } from '@/services/auth';
import type { AccountIdentity } from '@/data/storage/scoped';
import type { CloudRow, ReadCollection } from '@/data/sync/model';
import { openSyncClient } from './syncClient';

function ensureUser(account: AccountIdentity) {
  const user = authSession.getSnapshot().user;
  if (user?.uid !== account.uid || user.projectId !== account.projectId) throw new Error('Hisob o‘zgardi.');
}

export async function exportCloud(account: AccountIdentity) {
  ensureUser(account);
  const client = await openSyncClient(account);
  if (!client?.exportPersonal) throw new Error('Cloud export bu muhitda mavjud emas.');
  const collections: ReadCollection[] = ['settings', 'workplaces', 'shifts', 'advances', 'memberships', 'auditLogs'];
  const data: Partial<Record<ReadCollection, CloudRow[]>> = {};
  let accountRecord: Record<string, unknown> | null = null;
  let profile: Record<string, unknown> | null = null;
  for (const collection of collections) {
    const rows: CloudRow[] = [];
    let after: string | null = null;
    do {
      ensureUser(account);
      const page = await client.exportPersonal(collection, after);
      ensureUser(account);
      if (page.next !== null && (page.next === after || rows.length >= 10_000)) {
        throw new Error('Eksport hajmi chegaradan oshdi.');
      }
      rows.push(...page.rows);
      after = page.next;
      accountRecord = page.account;
      profile = page.profile;
    } while (after !== null);
    data[collection] = rows;
  }
  return { schemaVersion: 1, source: 'cloud', exportedAt: new Date().toISOString(), account: accountRecord, profile, data };
}

export async function requestDeletionWithReauthentication(account: AccountIdentity, password?: string) {
  ensureUser(account);
  const client = await openSyncClient(account);
  if (!client?.prepareDeletion || !client.requestDeletion) throw new Error('Hisobni o‘chirish so‘rovi bu muhitda mavjud emas.');
  const { challengeId } = await client.prepareDeletion();
  if (!challengeId) throw new Error('Server tasdig‘i olinmadi.');
  // The server requires an auth_time strictly later than the challenge's second.
  await new Promise(resolve => setTimeout(resolve, 1100));
  ensureUser(account);
  if (!await authSession.reauthenticate(true, password)) return 'cancelled' as const;
  ensureUser(account);
  // Stage the receipt first so a timeout or process termination cannot lose the cleanup token.
  await saveDeletionReceipt(account, challengeId);
  ensureUser(account);
  const result = await client.requestDeletion(challengeId);
  ensureUser(account);
  if (result.status !== 'pending-review') throw new Error('Server so‘rovni tasdiqlamadi.');
  return 'pending-review' as const;
}
