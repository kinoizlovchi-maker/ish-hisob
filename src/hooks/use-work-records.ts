import type { StorageCode } from '@/data/storage/runtime-error';
import { useSyncExternalStore } from 'react';

export function useWorkRecords<T>(resource: {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => { data?: T; loading: boolean; error: string; errorCode?: StorageCode };
  refresh: () => Promise<T | undefined>;
}) {
  const snapshot = useSyncExternalStore(resource.subscribe, resource.getSnapshot, resource.getSnapshot);
  return { ...snapshot, retry: resource.refresh };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Amalni bajarib bo‘lmadi.';
}
