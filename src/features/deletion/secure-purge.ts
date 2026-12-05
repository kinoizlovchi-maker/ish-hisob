import type { KeyValue } from '@/data/storage/keyValue';
import { parseHead, readNode, workplaceHead } from '@/data/storage/workplaceRecords';

export async function purgeScopedSecureData(secure: KeyValue, prefix: string) {
  const scoped: KeyValue = {
    get: key => secure.get(prefix + key),
    set: (key, value) => secure.set(prefix + key, value),
    remove: key => secure.remove(prefix + key),
  };
  // Keep the head until traversal succeeds. Delete historical nodes tail-first for safe retries.
  const raw = await scoped.get(workplaceHead);
  const head = raw ? parseHead(raw) : null;
  if (raw && !head) throw new Error('Secure history needs recovery.');
  if (head) {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (let id = head.historyId; id !== null;) {
      if (seen.has(id)) throw new Error('Invalid history chain.');
      seen.add(id);
      const node = await readNode(scoped, id);
      if (!node) break;
      ids.push(id);
      id = node.previous;
    }
    for (const id of ids.reverse()) await scoped.remove('ishhisob.workplace.v2.node.' + id);
    for (const [source, count] of head.archiveCounts.entries()) {
      for (let index = 0; index < count; index++) await scoped.remove('ishhisob.workplace.v2.archive.' + source + '.' + index);
    }
  }
  for (const key of [workplaceHead, 'ishhisob.workplace', 'ishhisob.workplaceHistory', 'ishhisob.wpMigrated', 'ishhisob.workplace.label']) {
    await scoped.remove(key);
  }
}
