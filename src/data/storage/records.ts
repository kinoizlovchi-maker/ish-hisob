import type { RecordMetadata, Records, RecoveryRecord } from '../repositories/contracts';
import { issue, object, parse, validIssue } from '../validation';
import { serialQueue, type KeyValue } from './keyValue';

export function validateRows<T extends RecordMetadata>(
  source: string,
  values: readonly unknown[],
  validate: (value: unknown) => value is T,
  canBeActive: (value: unknown) => boolean,
  originals: readonly unknown[] = values,
): Records<T> {
  const records: T[] = [];
  const recovery: RecoveryRecord[] = [];
  const counts = new Map<string, number>();
  for (const value of values) {
    if (object(value) && typeof value.id === 'string') {
      counts.set(value.id, (counts.get(value.id) ?? 0) + 1);
    }
  }
  for (const [index, value] of values.entries()) {
    const raw = originals[index];
    if (!validate(value)) recovery.push(issue(source, raw, 'Yozuv formati noto‘g‘ri.', canBeActive(value)));
    else if (counts.get(value.id) !== 1) recovery.push(issue(source, raw, 'Identifikator takrorlangan.', canBeActive(value)));
    else records.push(value);
  }
  return { records, recovery };
}

interface RecordStorageOptions<T extends RecordMetadata> {
  storage: KeyValue;
  key: string;
  loadLegacy: () => Promise<Records<T>>;
  validate: (value: unknown) => value is T;
  canBeActive?: (value: unknown) => boolean;
}

const storageQueues = new WeakMap<KeyValue, Map<string, ReturnType<typeof serialQueue>>>();

export function recordStorage<T extends RecordMetadata>({
  storage, key, loadLegacy, validate, canBeActive = () => false,
}: RecordStorageOptions<T>) {
  let queues = storageQueues.get(storage);
  if (!queues) storageQueues.set(storage, queues = new Map());
  const run = queues.get(key) ?? serialQueue();
  queues.set(key, run);

  async function write(data: Records<T>, expected: string | null) {
    if (!data.records.every(validate) || !data.recovery.every(validIssue)) {
      throw new Error('Yozuvni saqlashdan oldin tekshirib bo‘lmadi.');
    }
    const value = JSON.stringify({ schemaVersion: 1, ...data });
    if (storage.compareAndSet) {
      if (!await storage.compareAndSet(key, expected, value)) throw new Error('Yozuv o‘zgargan. Qayta urinib ko‘ring.');
    } else await storage.set(key, value);
    return value;
  }

  async function read() {
    const raw = await storage.get(key);
    if (raw === null) {
      const data = await loadLegacy();
      return { data, raw: await write(data, null), writable: true as const };
    }
    const value = parse(raw);
    if (!object(value) || value.schemaVersion !== 1 || !Array.isArray(value.records) || !Array.isArray(value.recovery)) {
      return {
        data: { records: [], recovery: [issue(key, raw, 'Saqlash formati buzilgan yoki versiyasi noma’lum.', canBeActive(value))] },
        writable: false as const,
      };
    }
    const rows = validateRows(key, value.records, validate, canBeActive);
    const recovery = value.recovery.map((item: unknown) =>
      validIssue(item) ? item : issue(key, item, 'Tiklash yozuvi noto‘g‘ri.', canBeActive(item)));
    return { data: { records: rows.records, recovery: [...recovery, ...rows.recovery] }, raw, writable: true as const };
  }

  return {
    load: () => run(async () => (await read()).data),
    update: (apply: (data: Records<T>) => Records<T> | Promise<Records<T>>) => run(async () => {
      const saved = await read();
      const { data, writable } = saved;
      if (!writable) throw new Error('Saqlash formati tiklashni talab qiladi. Asl ma’lumot saqlandi.');
      const updated = await apply(data);
      if (updated !== data) await write(updated, saved.raw);
      return updated;
    }),
  };
}
