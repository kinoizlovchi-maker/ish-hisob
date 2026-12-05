import { serialQueue, type KeyValue } from '@/data/storage/keyValue';
import { object, parse } from '@/data/validation';
import type { CloudRow, Job } from './model';

export interface Baseline {
  revision: number;
  fingerprint: string | null;
}

export interface Conflict {
  entity: Job['entity'];
  id: string;
  remote: CloudRow;
  local: string | null;
  resolved?: boolean;
}

export interface Journal {
  version: 1;
  jobs: Job[];
  baseline: Record<string, Baseline>;
  conflicts: Record<string, Conflict>;
  lastSync: string | null;
}

function validJob(value: unknown): value is Job {
  return object(value) && typeof value.operationId === 'string' && typeof value.id === 'string' &&
    typeof value.accountId === 'string' && ['shifts', 'advances', 'settings', 'workplaces'].includes(String(value.entity)) &&
    ['put', 'remove', 'approve'].includes(String(value.action)) && ['pending', 'syncing', 'synced', 'failed', 'conflict'].includes(String(value.state)) &&
    Number.isSafeInteger(value.expectedRevision) && Number.isSafeInteger(value.attempts) &&
    typeof value.retryAt === 'number' && typeof value.armed === 'boolean' && object(value.payload);
}

export function createJournal(storage: KeyValue, accountId: string) {
  const key = 'ishhisob.sync.v1.' + accountId;
  const run = serialQueue();
  async function read(): Promise<Journal> {
    const raw = await storage.get(key);
    if (raw === null) return { version: 1, jobs: [], baseline: {}, conflicts: {}, lastSync: null };
    const value = parse(raw);
    if (!object(value) || value.version !== 1 || !Array.isArray(value.jobs) ||
        !value.jobs.every(job => validJob(job) && job.accountId === accountId) ||
        !object(value.baseline) || !Object.values(value.baseline).every(entry => object(entry) &&
          Number.isSafeInteger(entry.revision) && (entry.fingerprint === null || typeof entry.fingerprint === 'string')) ||
        !object(value.conflicts) || !Object.values(value.conflicts).every(entry => object(entry) &&
          typeof entry.id === 'string' && object(entry.remote) &&
          (entry.local === null || typeof entry.local === 'string')) ||
        (value.lastSync !== null && typeof value.lastSync !== 'string')) throw new Error('Sync journal needs recovery.');
    return value as unknown as Journal;
  }
  return {
    read: () => run(read),
    change: <T>(apply: (data: Journal) => T) => run(async () => {
      const data = await read();
      const result = apply(data);
      await storage.set(key, JSON.stringify(data));
      return result;
    }),
  };
}
