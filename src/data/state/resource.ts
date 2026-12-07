import { storageCode, type StorageCode } from '../storage/runtime-error';
import { serialQueue } from '../storage/keyValue';

interface Snapshot<T> {
  data?: T;
  loading: boolean;
  error: string;
  errorCode?: StorageCode;
}

export function createResource<T>(load: () => Promise<T>) {
  let snapshot: Snapshot<T> = { loading: true, error: '' };
  let lastContent: string | undefined;
  let refreshing: Promise<T | undefined> | undefined;
  const listeners = new Set<() => void>();
  const run = serialQueue();

  function publish(next: Snapshot<T>) {
    if (snapshot.data === next.data && snapshot.loading === next.loading && snapshot.error === next.error && snapshot.errorCode === next.errorCode) return;
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function commit(data: T) {
    const content = JSON.stringify(data);
    const previous = lastContent === content ? snapshot.data : undefined;
    lastContent = content;
    publish({ data: previous ?? data, loading: false, error: '' });
    return data;
  }

  function refresh() {
    if (refreshing) return refreshing;
    refreshing = run(async () => {
      if (!snapshot.data) publish({ loading: true, error: '' });
      try {
        return commit(await load());
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Saqlangan ma’lumotni o‘qib bo‘lmadi.';
        publish({ ...snapshot, loading: false, error: message, errorCode: storageCode(error) });
        return undefined;
      }
    }).finally(() => { refreshing = undefined; });
    return refreshing;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    refresh,
    mutate: (operation: () => Promise<T>) => run(async () => commit(await operation())),
  };
}
