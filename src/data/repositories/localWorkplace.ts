import { cleanupPublicWorkplace, migrateWorkplace } from '../migrations/workplace';
import { serialQueue, type KeyValue } from '../storage/keyValue';
import { parseHead, readNode, workplaceHead, writeNode, writeVerified } from '../storage/workplaceRecords';
import { metadata, validCoordinates, validId } from '../validation';
import type { WorkplaceRecord, WorkplaceRepository, WorkplaceState } from './contracts';

export function createLocalWorkplaceRepository(
  local: KeyValue,
  getSecure: () => Promise<KeyValue | null>,
  clock = () => new Date(),
  cleanupLegacy = true,
): WorkplaceRepository & { applyCloud(record: WorkplaceRecord, expected: string | null): Promise<boolean> } {
  const run = serialQueue();
  const unavailable = { available: false, current: null, recoveryCount: 0 };

  async function read(secure: KeyValue) {
    const raw = await secure.get(workplaceHead);
    const head = raw === null ? await migrateWorkplace(local, secure) : parseHead(raw);
    if (!head) return { head, current: null, recoveryCount: 1, writable: false };
    const current = head.id ? (await readNode(secure, head.id))?.record ?? null : null;
    const writable = head.id === null || current !== null;
    const remaining = writable && cleanupLegacy ? await cleanupPublicWorkplace(local, secure, head) : 0;
    return { head, current, recoveryCount: head.recoveryCount + remaining + (writable ? 0 : 1), writable };
  }

  return {
    load: () => run(async (): Promise<WorkplaceState> => {
      const secure = await getSecure();
      if (!secure) return unavailable;
      const { current, recoveryCount } = await read(secure);
      return { available: true, current, recoveryCount };
    }),
    history: () => run(async () => {
      const secure = await getSecure();
      if (!secure) return [];
      const { head, writable } = await read(secure);
      if (!head || !writable) throw new Error('Ishxona tarixini o‘qib bo‘lmadi.');
      const records: WorkplaceRecord[] = [];
      const seen = new Set<string>();
      for (let id = head.historyId; id !== null;) {
        if (seen.has(id)) throw new Error('Ishxona tarixida takroriy bog‘lanish bor.');
        seen.add(id);
        const node = await readNode(secure, id);
        if (!node) throw new Error('Ishxona tarixi tiklashni talab qiladi.');
        records.push(node.record);
        id = node.previous;
      }
      return records;
    }),
    applyCloud: (record, expected) => run(async () => {
      const secure = await getSecure();
      if (!secure) return false;
      const { head, current, writable } = await read(secure);
      if (!head || !writable || (current ? JSON.stringify([current.id]) : null) !== expected) return false;
      const saved = await readNode(secure, record.id);
      if (saved && (saved.record.lat !== record.lat || saved.record.lon !== record.lon ||
          saved.record.accuracy !== record.accuracy)) return false;
      if (!saved) await writeNode(secure, { record, previous: head.historyId });
      await writeVerified(secure, workplaceHead, JSON.stringify({
        ...head, id: record.id, historyId: saved ? head.historyId : record.id,
      }));
      return true;
    }),
    save: (id, input) => run(async (): Promise<WorkplaceState> => {
      const secure = await getSecure();
      if (!secure) throw new Error('Himoyalangan ishxona saqlashi bu platformada mavjud emas.');
      if (!validId(id) || id.startsWith('legacy-')) throw new Error('Ishxona identifikatori noto‘g‘ri.');
      const { head, current, recoveryCount, writable } = await read(secure);
      if (!head || !writable) throw new Error('Ishxona yozuvini tiklash kerak. Asl yozuv saqlandi.');
      if (current?.id === id) {
        if (current.lat !== input.lat || current.lon !== input.lon || current.accuracy !== input.accuracy) {
          throw new Error('Ishxona identifikatori band.');
        }
        return { available: true, current, recoveryCount };
      }
      const prior = head.historyId;
      const staged = await readNode(secure, id);
      if (staged && (staged.previous !== prior || staged.record.lat !== input.lat ||
          staged.record.lon !== input.lon || staged.record.accuracy !== input.accuracy)) {
        throw new Error('Ishxona identifikatori band.');
      }
      const timestamp = clock().toISOString();
      const record: WorkplaceRecord = staged?.record ?? {
        lat: input.lat, lon: input.lon, accuracy: input.accuracy, ...metadata(id, timestamp, timestamp), updatedAt: timestamp,
      };
      if (!validCoordinates(record)) throw new Error('Ishxona koordinatalari noto‘g‘ri.');
      await writeNode(secure, { record, previous: prior });
      await writeVerified(secure, workplaceHead, JSON.stringify({ ...head, id, historyId: id }));
      return { available: true, current: record, recoveryCount };
    }),
  };
}
