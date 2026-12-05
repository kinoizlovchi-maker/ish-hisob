import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { createResource } from '@/data/state/resource';
import { accountStoragePrefix, type AccountIdentity } from '@/data/storage/scoped';
import { useAuth } from '@/services/auth';
import { openAccountCaller } from '@/services/firebase/callable';
import type { Entitlement } from './model';

const guest = createResource(async (): Promise<Entitlement | null> => null);
const sessions = new Map<string, ReturnType<typeof createBilling>>();

function createBilling(account: AccountIdentity) {
  async function fetchEntitlement(refresh = false) {
    if (process.env.EXPO_PUBLIC_BILLING_TEST_ENABLED !== 'true') return null;
    const caller = await openAccountCaller(account);
    if (!caller) return null;
    return caller<Entitlement>('getBillingEntitlement', { refresh });
  }
  const resource = createResource(() => fetchEntitlement());
  return { ...resource, verify: () => resource.mutate(() => fetchEntitlement(true)) };
}

export function useEntitlement() {
  const { user } = useAuth();
  const scope = user ? accountStoragePrefix(user) : '';
  const resource = useMemo(() => {
    if (!user) return null;
    const existing = sessions.get(scope);
    if (existing) return existing;
    const next = createBilling({ projectId: user.projectId, uid: user.uid });
    sessions.set(scope, next);
    return next;
  }, [scope, user]);
  const source = resource ?? guest;
  useEffect(() => { void source.refresh(); }, [source]);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
  return { ...snapshot, verify: resource?.verify, refresh: source.refresh };
}
