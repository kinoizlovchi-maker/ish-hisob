import { firebaseConfig } from '@/config/firebase';
import { accountStoragePrefix, type AccountIdentity } from '@/data/storage/scoped';
import { serialQueue } from '@/data/storage/keyValue';
import { openNativeCaller } from '@/services/firebase/callable.native';
import { getSecureStorage } from '@/data/storage/secureStorage';
import { authSession } from '@/services/auth';
import { localOrganizationScopes } from '@/features/business/local-scopes';
import { purgeScopedSecureData } from './secure-purge';

const key = 'ishhisob.deletion.receipts.v1';
const run = serialQueue();
interface Entry { account: AccountIdentity; receipt: string }

export function saveDeletionReceipt(account: AccountIdentity, receipt: string) {
  return run(async () => {
    const secure = await getSecureStorage();
    if (!secure || !/^[A-Za-z0-9_-]{20}$/.test(receipt)) throw new Error('Deletion receipt unavailable.');
    const list = JSON.parse(await secure.get(key) ?? '[]') as Entry[];
    if (!list.some(entry => entry.receipt === receipt)) await secure.set(key, JSON.stringify([...list, { account, receipt }]));
  });
}

export function checkDeletionReceipts() {
  return run(async () => {
    const config = firebaseConfig();
    if (config.status !== 'ready' || config.environment !== 'development' || process.env.EXPO_PUBLIC_DELETION_CHECK_ENABLED !== 'true') return;
    const secure = await getSecureStorage();
    if (!secure) return;
    const list = JSON.parse(await secure.get(key) ?? '[]') as Entry[];
    if (!list.length) return;
    const call = await openNativeCaller(config.projectId);
    if (!call) return;
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    const current = authSession.getSnapshot().user;
    const keep: Entry[] = [];
    for (const entry of list) {
      if (entry.account.projectId !== config.projectId) { keep.push(entry); continue; }
      if (current?.uid === entry.account.uid && current.projectId === entry.account.projectId) { keep.push(entry); continue; }
      try {
        if ((await call<{ status: string }>('getDeletionStatus', { receipt: entry.receipt })).status !== 'completed') { keep.push(entry); continue; }
        const prefix = accountStoragePrefix(entry.account);
        const organizations = await localOrganizationScopes(entry.account);
        await purgeScopedSecureData(secure, prefix);
        for (const organization of organizations) await purgeScopedSecureData(secure, prefix + organization + '.');
        if (process.env.EXPO_PUBLIC_SQLCIPHER_ENABLED === 'true' || await AsyncStorage.getItem('ishhisob-storage-encrypted-authority')) {
          await (await import('@/data/storage/sqlcipher.native')).removeEncryptedPrefix(prefix);
        }
        const keys = (await AsyncStorage.getAllKeys()).filter(item => item.startsWith(prefix));
        if (keys.length) await AsyncStorage.multiRemove(keys);
      } catch { keep.push(entry); }
    }
    await secure.set(key, JSON.stringify(keep));
  });
}
