import { payrollKey } from '../../../functions/src/payroll';
import type { CloudRow, Entity, MutationResult, Operation, ReadCollection } from '../../../functions/src/protocol';

export type { CloudRow, Entity, MutationResult, Operation, ReadCollection };
export type State = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';
export interface Job extends Operation {
  state: State;
  armed: boolean;
  attempts: number;
  retryAt: number;
  reason?: string;
  resolved?: boolean;
}

export interface RemotePage {
  rows: CloudRow[];
  next: string | null;
  account: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
}

export interface SyncTransport {
  exportPersonal?(collection: ReadCollection, after: string | null): Promise<RemotePage>;
  prepareDeletion?(): Promise<{ challengeId: string }>;
  requestDeletion?(challengeId: string): Promise<{ status: string; receipt?: string }>;
  provision(): Promise<void>;
  mutate(op: Operation): Promise<MutationResult>;
  listAccounts?(after: string | null): Promise<{ personal: string | null; organizations: Record<string, unknown>[]; next: string | null }>;
  read(accountId: string, collection: ReadCollection, after: string | null): Promise<RemotePage>;
}

export class SyncError extends Error {
  constructor(readonly kind: 'offline' | 'unavailable' | 'denied' | 'invalid') {
    super(kind);
  }
}

export function keyOf(entity: Entity, id: string) {
  return entity + '/' + id;
}

export function comparable(entity: Entity, value: object | null): string | null {
  const row = value as Record<string, unknown> | null;
  if (!row || row.deletedAt) return null;
  switch (entity) {
    case 'shifts': return JSON.stringify([row.startedAt, row.endedAt, row.hourlyRate, ...(row.payroll ? [payrollKey(row.payroll)] : [])]);
    case 'advances': return JSON.stringify([row.amount, row.note, row.date, ...(row.currency && row.currency !== 'UZS' ? [row.currency] : [])]);
    case 'settings': return JSON.stringify([row.payday]);
    case 'workplaces': return JSON.stringify([row.id]);
  }
}
