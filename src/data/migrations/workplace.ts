import type { WorkplaceRecord } from '../repositories/contracts';
import type { KeyValue } from '../storage/keyValue';
import {
  archiveSource, archivedSourceMatches, workplaceHead, writeNode, writeVerified, type WorkplaceHead,
} from '../storage/workplaceRecords';
import { metadata, parse, validCoordinates } from '../validation';

const PUBLIC_CURRENT = 'ishhisob:workplace';
const PUBLIC_HISTORY = 'ishhisob:workplaceHistory';
const PRIVATE_CURRENT = 'ishhisob.workplace';
const PRIVATE_HISTORY = 'ishhisob.workplaceHistory';

type LegacyWorkplace = Pick<WorkplaceRecord, 'lat' | 'lon' | 'accuracy' | 'updatedAt'>;

function coordinateKey(record: LegacyWorkplace) {
  return JSON.stringify([record.lat, record.lon, record.accuracy, record.updatedAt]);
}

export async function migrateWorkplace(local: KeyValue, secure: KeyValue): Promise<WorkplaceHead> {
  const sources = await Promise.all([
    local.get(PUBLIC_CURRENT), local.get(PUBLIC_HISTORY), secure.get(PRIVATE_CURRENT), secure.get(PRIVATE_HISTORY),
  ]);
  let recoveryCount = 0;
  const current: LegacyWorkplace[] = [];
  const history = new Map<string, LegacyWorkplace>();
  const archiveCounts: number[] = [];
  for (const [index, raw] of sources.entries()) {
    archiveCounts.push(await archiveSource(secure, index, raw));
    if (raw === null) continue;
    const value = parse(raw);
    const isHistory = index % 2 === 1;
    if (isHistory && !Array.isArray(value)) {
      recoveryCount += 1;
      continue;
    }
    const entries: unknown[] = isHistory && Array.isArray(value) ? value : [value];
    const occurrences = new Map<string, number>();
    for (const entry of entries) {
      if (!validCoordinates(entry)) {
        recoveryCount += 1;
        continue;
      }
      if (!isHistory) current.push(entry);
      const key = coordinateKey(entry);
      const occurrence = (occurrences.get(key) ?? 0) + 1;
      occurrences.set(key, occurrence);
      history.set(key + '.' + occurrence, entry);
    }
  }

  const selected = current.at(-1);
  const ordered = [...history.values()].sort((left, right) => left.updatedAt.localeCompare(right.updatedAt));
  if (selected) {
    const duplicate = ordered.findLastIndex((entry) => coordinateKey(entry) === coordinateKey(selected));
    if (duplicate >= 0) ordered.splice(duplicate, 1);
    ordered.push(selected);
  }
  let previous: string | null = null;
  let currentId: string | null = null;
  for (const [index, legacy] of ordered.entries()) {
    const id = 'legacy-' + index;
    const record: WorkplaceRecord = {
      lat: legacy.lat, lon: legacy.lon, accuracy: legacy.accuracy,
      ...metadata(id, null, legacy.updatedAt), updatedAt: legacy.updatedAt,
    };
    await writeNode(secure, { record, previous });
    previous = id;
    if (selected && index === ordered.length - 1) currentId = id;
  }
  // Keep a known history chain even if there is no valid current location.
  const head: WorkplaceHead = { schemaVersion: 1, id: currentId, historyId: previous, archiveCounts, recoveryCount };
  await writeVerified(secure, workplaceHead, JSON.stringify(head));
  return head;
}

export async function cleanupPublicWorkplace(local: KeyValue, secure: KeyValue, head: WorkplaceHead) {
  let remaining = 0;
  for (const [index, key] of [PUBLIC_CURRENT, PUBLIC_HISTORY].entries()) {
    try {
      const raw = await local.get(key);
      if (raw === null) continue;
      if (await archivedSourceMatches(secure, index, head.archiveCounts[index], raw)) await local.remove(key);
      else remaining += 1;
    } catch {
      remaining += 1;
    }
  }
  return remaining;
}
