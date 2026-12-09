export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  transaction?<T>(operation: (storage: KeyValue) => Promise<T>): Promise<T>;
  compareAndSet?(key: string, expected: string | null, value: string): Promise<boolean>;
}

export function serialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function run<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation);
    tail = result.catch(() => undefined);
    return result;
  };
}
