import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { gpsEnabled } from '@/config/location';

import { getSecureStorage } from '@/data/storage/secureStorage';
import { accountStoragePrefix } from '@/data/storage/scoped';
import { createResource } from '@/data/state/resource';
import { useOrganizationScope } from '@/features/business/scope';
import { useAuth } from '@/services/auth';

interface Label {
  name: string;
  address: string;
}

const empty = { name: '', address: '' };
const labels = new Map<string, ReturnType<typeof makeResource>>();

function makeResource(key: string) {
  const resource = createResource(async () => {
    const adapter = await getSecureStorage();
    const raw = await adapter?.get(key);
    if (!raw) return empty;
    const value = JSON.parse(raw) as Partial<Label>;
    return { name: typeof value.name === 'string' ? value.name : '', address: typeof value.address === 'string' ? value.address : '' };
  });
  return {
    ...resource,
    save: (label: Label) => resource.mutate(async () => {
      const adapter = await getSecureStorage();
      if (!adapter) throw new Error('Bu platformada himoyalangan ishxona saqlashi mavjud emas.');
      const value = { name: label.name.trim().slice(0, 80), address: label.address.trim().slice(0, 180) };
      await adapter.set(key, JSON.stringify(value));
      return value;
    }),
  };
}

export function useWorkplaceLabel() {
  const { user } = useAuth();
  const organization = useOrganizationScope(user);
  const key = (user ? accountStoragePrefix(user) + (organization ? organization + '.' : '') : '') + 'ishhisob.workplace.label';
  const resource = useMemo(() => {
    const previous = labels.get(key);
    if (previous) return previous;
    const next = makeResource(key);
    labels.set(key, next);
    return next;
  }, [key]);
  useEffect(() => { if (gpsEnabled) void resource.refresh(); }, [resource]);
  const state = useSyncExternalStore(resource.subscribe, resource.getSnapshot, resource.getSnapshot);
  return { label: state.data ?? empty, save: resource.save };
}
