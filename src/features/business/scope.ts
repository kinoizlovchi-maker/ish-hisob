import { useSyncExternalStore } from 'react';

const scopes = new Map<string, string>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function selectOrganization(user: { uid: string; projectId: string }, organization?: string) {
  const key = user.projectId + ':' + user.uid;
  if (organization) scopes.set(key, organization);
  else scopes.delete(key);
  for (const listener of listeners) listener();
}

export function useOrganizationScope(user: { uid: string; projectId: string } | null) {
  return useSyncExternalStore(subscribe, () => user ? scopes.get(user.projectId + ':' + user.uid) : undefined, () => undefined);
}
