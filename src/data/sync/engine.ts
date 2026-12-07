import { newRecordId } from '@/data/storage/ids';
import { serialQueue, type KeyValue } from '@/data/storage/keyValue';
import { createJournal, type Conflict } from './journal';
import { comparable, keyOf, SyncError, type CloudRow, type Entity, type Job, type Operation, type ReadCollection, type SyncTransport } from './model';

type Draft = Pick<Operation, 'entity' | 'id' | 'action' | 'payload'> & { operationId?: string };
type SyncMode = 'local' | 'offline' | 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';
const collections: ReadCollection[] = ['settings', 'workplaces', 'shifts', 'advances', 'memberships', 'auditLogs'];
const MAX_ATTEMPTS = 5;
const POLL_MS = 30_000;

export interface Projection {
  recover(job: Job): Promise<Operation['payload'] | null>;
  wire(job: Job): Promise<Operation['payload']>;
  current(entity: Entity, id: string): Promise<string | null>;
  apply(entity: Entity, row: CloudRow, expected: string | null, archive?: boolean): Promise<boolean>;
  refresh(): Promise<unknown>;
}

interface Snapshot {
  mode: SyncMode;
  lastSync: string | null;
  conflicts: readonly Conflict[];
  pending: number;
  queue: readonly { id: string; entity: Entity; state: Job['state'] }[];
}

export function createSyncEngine(
  storage: KeyValue, accountId: string, projection: Projection, open: () => Promise<SyncTransport | null>,
  onReadDenied?: () => void,
) {
  const journal = createJournal(storage, accountId);
  const local = serialQueue();
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { mode: 'local', lastSync: null, conflicts: [], pending: 0, queue: [] };
  let scope = 0;
  let active = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let transport: SyncTransport | null = null;
  let provisioned = false;
  let remote: Partial<Record<ReadCollection, CloudRow[]>> = {};
  let choices: Record<string, unknown>[] = [];
  let profile: Record<string, unknown> | null = null;
  let account: Record<string, unknown> | null = null;

  function publish(next: Snapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  async function report(mode?: SyncMode) {
    const data = await journal.read();
    const conflicts = Object.values(data.conflicts).filter(entry => !entry.resolved);
    const pending = data.jobs.filter(job => job.state === 'pending' || job.state === 'syncing').length;
    publish({
      conflicts, pending, lastSync: data.lastSync,
      queue: data.jobs.filter(job => !job.resolved && job.state !== 'synced').slice(0, 6)
        .map(job => ({ id: job.operationId, entity: job.entity, state: job.state })),
      mode: mode ?? (conflicts.length || data.jobs.some(job => job.state === 'conflict' && !job.resolved) ? 'conflict'
        : data.jobs.some(job => job.state === 'failed' && !job.resolved) ? 'failed' : pending ? 'pending'
        : data.lastSync ? 'synced' : 'local'),
    });
  }

  function schedule(delay = 0) {
    if (!active) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => { void tick(); }, delay);
  }

  async function capture<T>(draft: Draft, write: () => Promise<T>): Promise<T> {
    return local(async () => {
      const operationId = draft.operationId ?? newRecordId();
      let staged: Job | undefined;
      try {
        staged = await journal.change(data => {
          const existing = data.jobs.find(job => job.operationId === operationId);
          if (existing) return existing;
          const revisionKey = keyOf(draft.entity, draft.id);
          const previous = data.jobs.findLast(job => job.entity === draft.entity && job.id === draft.id && !job.resolved && job.state !== 'synced');
          const expectedRevision = previous ? previous.expectedRevision + 1 : data.baseline[revisionKey]?.revision ?? (draft.entity === 'settings' ? 1 : 0);
          const job: Job = { ...draft, accountId, operationId, expectedRevision, state: 'pending', attempts: 0, retryAt: 0, armed: false };
          data.jobs.push(job);
          return job;
        });
      } catch {
        publish({ ...snapshot, mode: 'failed' });
      }

      let result: T;
      try {
        result = await write();
      } catch (error) {
        if (staged && !staged.armed && !draft.operationId) {
          await journal.change(data => { data.jobs = data.jobs.filter(job => job.operationId !== operationId); }).catch(() => undefined);
        }
        throw error;
      }

      if (staged && !staged.armed) {
        try {
          await arm(staged);
        } catch {
          // A staged intent is verified against durable local records before it can be sent.
          publish({ ...snapshot, mode: 'failed' });
        }
      }
      schedule();
      return result;
    });
  }

  async function arm(job: Job) {
    const payload = await projection.recover(job);
    await journal.change(data => {
      const found = data.jobs.find(entry => entry.operationId === job.operationId);
      if (!found || found.armed) return;
      if (payload !== null) {
        found.payload = payload;
        found.armed = true;
      } else {
        found.state = 'failed';
        found.reason = 'local-interrupted';
      }
    });
  }

  async function nextJob() {
    const data = await journal.read();
    if (!data.jobs.some(job => job.state === 'pending' && job.armed && job.retryAt <= Date.now())) return undefined;
    return journal.change(current => {
      const blocked = new Set<string>();
      for (const job of current.jobs) {
        if (job.resolved || job.state === 'synced') continue;
        const entityKey = keyOf(job.entity, job.id);
        if (!blocked.has(entityKey) && job.state === 'pending' && job.armed && job.retryAt <= Date.now()) {
          job.state = 'syncing';
          job.attempts += 1;
          return job;
        }
        blocked.add(entityKey);
      }
      return undefined;
    });
  }

  const current = (generation: number) => active && scope === generation;

  async function send(client: SyncTransport, job: Job, generation: number) {
    try {
      const payload = await projection.wire(job);
      if (!current(generation)) return;
      const { operationId, accountId: target, entity, id, action, expectedRevision } = job;
      const result = await client.mutate({ operationId, accountId: target, entity, id, action, expectedRevision, payload });
      if (!current(generation)) return;
      await journal.change(data => {
        const saved = data.jobs.find(entry => entry.operationId === job.operationId);
        if (!saved) return;
        saved.state = result.kind === 'applied' ? 'synced' : 'conflict';
        if (result.kind === 'conflict') {
          saved.reason = result.reason;
        } else {
          const key = keyOf(job.entity, job.id);
          const fingerprint = job.action === 'remove' ? null : comparable(job.entity, { id: job.id, ...job.payload });
          data.baseline[key] = { revision: result.revision, fingerprint };
          if (job.entity === 'workplaces') data.baseline['workplace-pointer'] = { revision: result.revision, fingerprint };
        }
      });
    } catch (error) {
      if (!current(generation)) return;
      const transient = error instanceof SyncError && error.kind === 'offline';
      await journal.change(data => {
        const saved = data.jobs.find(entry => entry.operationId === job.operationId);
        if (!saved) return;
        saved.state = transient && job.attempts < MAX_ATTEMPTS ? 'pending' : 'failed';
        saved.retryAt = Date.now() + Math.min(120_000, 2_000 * 2 ** (job.attempts - 1));
        saved.reason = transient ? 'network' : error instanceof SyncError ? error.kind : 'invalid';
      });
      if (transient) throw error;
    }
  }

  async function pull(client: SyncTransport, generation: number) {
    const found: Partial<Record<ReadCollection, CloudRow[]>> = {};
    for (const collection of collections) {
      const rows: CloudRow[] = [];
      let after: string | null = null;
      do {
        if (!current(generation)) return;
        const page = await client.read(accountId, collection, after);
        if (!current(generation)) return;
        if (page.next !== null && (page.next === after || rows.length >= 10_000)) throw new SyncError('invalid');
        rows.push(...page.rows);
        after = page.next;
        profile = page.profile;
        account = page.account;
      } while (after !== null);
      found[collection] = rows;
    }
    if (!current(generation)) return;
    const selectedWorkplace = found.settings?.find(row => row.id === 'settings')?.workplaceId;
    await local(async () => {
      for (const entity of ['settings', 'workplaces', 'shifts', 'advances'] as const) {
        for (const row of found[entity] ?? []) {
          if (!current(generation)) return;
          if (entity === 'workplaces' && row.id !== selectedWorkplace) continue;
          await merge(entity, row);
        }
      }
      if (current(generation)) {
        remote = found;
        const data = await journal.read();
        if (!data.jobs.some(job => job.state !== 'synced' && !job.resolved) &&
            !Object.values(data.conflicts).some(conflict => !conflict.resolved)) {
          await journal.change(latest => { latest.lastSync = new Date().toISOString(); });
        }
      }
    });
    if (current(generation)) await projection.refresh();
  }

  async function merge(entity: Entity, row: CloudRow) {
    const entityKey = keyOf(entity, row.id);
    const data = await journal.read();
    const pending = data.jobs.filter(job => job.entity === entity && job.id === row.id && !job.resolved && job.state !== 'synced');
    if (pending.some(job => job.state === 'pending' || job.state === 'syncing')) return;
    const baseline = data.baseline[entityKey];
    if (baseline && baseline.revision > row.revision) return;
    if (entity !== 'workplaces' && baseline?.revision === row.revision && !pending.length && !data.conflicts[entityKey]) return;
    const fingerprint = comparable(entity, row);
    const here = await projection.current(entity, row.id);
    const acceptable = !pending.length && (here === fingerprint || here === ((entity === 'workplaces' ? data.baseline['workplace-pointer'] : baseline)?.fingerprint ?? null));
    const applied = acceptable && (here === fingerprint || await projection.apply(entity, row, here));
    if (applied && baseline?.revision === row.revision && !data.conflicts[entityKey]) return;
    await journal.change(latest => {
      if (applied) {
        latest.baseline[entityKey] = { revision: row.revision, fingerprint };
        if (entity === 'workplaces') latest.baseline['workplace-pointer'] = { revision: row.revision, fingerprint };
        const old = latest.conflicts[entityKey];
        if (old) old.resolved = true;
      } else {
        // Workplace coordinates only travel in memory and SecureStore.
        latest.conflicts[entityKey] = {
          entity, id: row.id, local: here,
          remote: entity === 'workplaces' ? { id: row.id, revision: row.revision } : row,
        };
      }
    });
  }

  async function tick() {
    if (!active || busy) return;
    busy = true;
    const generation = scope;
    try {
      const client = transport ?? await open();
      if (!current(generation)) return;
      if (!client) { await report('local'); return; }
      transport = client;
      await report('syncing');
      if (!current(generation)) return;
      if (!provisioned) {
        await client.provision();
        if (!current(generation)) return;
        provisioned = true;
      }
      const snapshot = await journal.read();
      if (snapshot.jobs.some(job => job.state === 'syncing')) {
        await journal.change(data => {
          for (const job of data.jobs) {
            if (job.state !== 'syncing') continue;
            job.state = job.attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
            if (job.state === 'failed') job.reason = 'network';
          }
        });
      }
      for (const job of snapshot.jobs.filter(entry => !entry.armed && entry.state === 'pending')) {
        if (!current(generation)) return;
        await local(() => arm(job));
      }
      for (let index = 0; index < 20 && current(generation); index++) {
        const job = await nextJob();
        if (!job || !current(generation)) break;
        await send(client, job, generation);
      }
      if (current(generation)) {
        try {
          await pull(client, generation);
        } catch (error) {
          if (current(generation) && error instanceof SyncError && error.kind === 'denied') onReadDenied?.();
          throw error;
        }
      }
      if (current(generation) && client.listAccounts) {
        const page = await client.listAccounts(null);
        if (current(generation)) choices = page.organizations;
      }
      if (current(generation)) await report();
    } catch (error) {
      if (current(generation)) {
        const mode = error instanceof SyncError
          ? error.kind === 'offline' ? 'offline' : error.kind === 'unavailable' ? 'local' : 'failed'
          : 'failed';
        await report(mode).catch(() => publish({ ...snapshot, mode }));
      }
    } finally {
      busy = false;
      if (active) schedule(current(generation) ? POLL_MS : 0);
    }
  }

  async function acceptRemote(entity: Entity, id: string, revision: number) {
    const generation = scope;
    await local(async () => {
      if (!current(generation)) throw new Error('Faol sessiya talab qilinadi.');
      const entityKey = keyOf(entity, id);
      const data = await journal.read();
      const conflict = data.conflicts[entityKey];
      if (!conflict || conflict.resolved || conflict.remote.revision !== revision) throw new Error('Server nusxasini yangilang.');
      const candidate = entity === 'workplaces'
        ? remote.workplaces?.find(row => row.id === id && row.revision === conflict.remote.revision)
        : conflict.remote;
      if (!candidate || !current(generation)) throw new Error('Server nusxasini qayta yuklang.');
      if (!await projection.apply(entity, candidate, conflict.local, true)) {
        throw new Error('Mahalliy yozuv o‘zgardi. Tafsilotni yangilang.');
      }
      await journal.change(latest => {
        latest.conflicts[entityKey].resolved = true;
        latest.baseline[entityKey] = { revision: candidate.revision, fingerprint: comparable(entity, candidate) };
        if (entity === 'workplaces') latest.baseline['workplace-pointer'] = latest.baseline[entityKey];
        for (const job of latest.jobs) {
          if (job.entity === entity && job.id === id && job.state !== 'synced') job.resolved = true;
        }
      });
    });
    await projection.refresh();
    await report();
  }

  return {
    capture, acceptRemote, wake: () => schedule(),
    start() { if (!active) { active = true; scope += 1; schedule(); } else schedule(); },
    stop() {
      active = false;
      scope += 1;
      transport = null;
      provisioned = false;
      remote = {};
      choices = [];
      profile = null;
      account = null;
      clearTimeout(timer);
    },
    getSnapshot: () => snapshot,
    getRemote: () => ({ profile, account, choices, ...remote }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retry: async () => {
      await journal.change(data => {
        for (const job of data.jobs) {
          if (job.state === 'failed' && job.reason === 'network') {
            job.state = 'pending';
            job.attempts = 0;
            job.retryAt = 0;
          }
        }
      });
      schedule();
    },
  };
}
