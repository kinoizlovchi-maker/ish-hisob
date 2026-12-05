import type { WorkplaceRecord } from '../repositories/contracts';
import { object, parse, validCoordinates, validId, validMetadata } from '../validation';
import type { KeyValue } from './keyValue';

export const workplaceHead = 'ishhisob.workplace.v2.head';
const CHUNK_LENGTH = 400;

export interface WorkplaceHead {
  schemaVersion: 1;
  id: string | null;
  historyId: string | null;
  recoveryCount: number;
  archiveCounts: number[];
}

export interface WorkplaceNode {
  record: WorkplaceRecord;
  previous: string | null;
}

export function parseHead(raw: string): WorkplaceHead | null {
  const value = parse(raw);
  if (!object(value) || value.schemaVersion !== 1 || (value.id !== null && !validId(value.id)) ||
      (value.historyId !== null && !validId(value.historyId)) ||
      typeof value.recoveryCount !== 'number' || !Number.isSafeInteger(value.recoveryCount) || value.recoveryCount < 0 ||
      !Array.isArray(value.archiveCounts) || value.archiveCounts.length !== 4 ||
      !value.archiveCounts.every((count: unknown) => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)) return null;
  return { schemaVersion: 1, id: value.id, historyId: value.historyId, recoveryCount: value.recoveryCount, archiveCounts: value.archiveCounts };
}

export async function writeVerified(storage: KeyValue, key: string, raw: string) {
  if (await storage.get(key) === raw) return;
  await storage.set(key, raw);
  if (await storage.get(key) !== raw) throw new Error('Himoyalangan yozuvni tasdiqlab bo‘lmadi.');
}

const nodeKey = (id: string) => 'ishhisob.workplace.v2.node.' + id;

export async function writeNode(storage: KeyValue, node: WorkplaceNode) {
  if (!validCoordinates(node.record) || !validMetadata(node.record) ||
      (node.previous !== null && !validId(node.previous))) throw new Error('Ishxona yozuvi noto‘g‘ri.');
  await writeVerified(storage, nodeKey(node.record.id), JSON.stringify(node));
}

export async function readNode(storage: KeyValue, id: string): Promise<WorkplaceNode | null> {
  const raw = await storage.get(nodeKey(id));
  const value = raw === null ? undefined : parse(raw);
  if (!object(value) || !validCoordinates(value.record) || !validMetadata(value.record) ||
      value.record.id !== id || (value.previous !== null && !validId(value.previous))) return null;
  return { record: value.record, previous: value.previous };
}

function archiveParts(raw: string) {
  // Escape UTF-16 units before chunking, including pairs split at a chunk boundary.
  const encoded = JSON.stringify(raw);
  const parts: string[] = [];
  for (let index = 0; index < encoded.length; index += CHUNK_LENGTH) {
    parts.push(JSON.stringify(encoded.slice(index, index + CHUNK_LENGTH)));
  }
  return parts;
}

const archiveKey = (source: number, index: number) => 'ishhisob.workplace.v2.archive.' + source + '.' + index;

export async function archiveSource(storage: KeyValue, source: number, raw: string | null): Promise<number> {
  if (raw === null) return 0;
  const parts = archiveParts(raw);
  for (const [index, part] of parts.entries()) await writeVerified(storage, archiveKey(source, index), part);
  return parts.length;
}

export async function archivedSourceMatches(storage: KeyValue, source: number, count: number, raw: string) {
  const parts = archiveParts(raw);
  if (parts.length !== count) return false;
  for (const [index, part] of parts.entries()) {
    if (await storage.get(archiveKey(source, index)) !== part) return false;
  }
  return true;
}
