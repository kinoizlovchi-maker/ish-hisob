import { openAccountCaller } from '@/services/firebase/callable';
import type { AccountIdentity } from '@/data/storage/scoped';
import type { CloudRow } from '@/data/sync/model';
import type { Caller } from '@/services/firebase/callable';
import { refreshFeatureFlags } from '@/features/telemetry/runtime';

export interface Organization { id: string; role: string; name?: string }
export type Collection = 'memberships' | 'workplaces' | 'shifts' | 'advances' | 'settings' | 'auditLogs';

export async function openBusiness(user: AccountIdentity) {
  if (process.env.EXPO_PUBLIC_BUSINESS_ENABLED !== 'true' || process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED !== 'true') return null;
  const flags = await refreshFeatureFlags();
  if (!flags.business || flags.maintenance) return null;
  return openAccountCaller(user);
}

export async function organizations(call: Caller) {
  const rows: Organization[] = [];
  let after: string | null = null;
  do {
    const result: { organizations: Organization[]; next: string | null } = await call('listMyAccounts', { after });
    rows.push(...result.organizations);
    if (result.next !== null && (after === result.next || rows.length >= 500)) {
      throw new Error('Organization listing limit reached.');
    }
    after = result.next;
  } while (after);
  return rows;
}

export async function readOrganization(call: Caller, accountId: string, collection: Collection) {
  const rows: CloudRow[] = [];
  let after: string | null = null;
  let name = accountId;
  do {
    const page: { values: CloudRow[]; next: string | null; name: string } = await call('readOrganizationPage', { accountId, collection, after });
    name = page.name;
    rows.push(...page.values);
    if (page.next !== null && (after === page.next || rows.length >= 3000)) throw new Error('Organization report limit reached.');
    after = page.next;
  } while (after);
  return { rows, name };
}
