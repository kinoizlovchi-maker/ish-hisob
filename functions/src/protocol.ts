export const entities = ['workplaces', 'shifts', 'advances', 'settings'] as const;
export type Entity = typeof entities[number];
export type ReadCollection = Entity | 'memberships' | 'auditLogs';
export type JsonRecord = Record<string, unknown>;

export interface Operation {
  operationId: string;
  accountId: string;
  entity: Entity;
  id: string;
  action: 'put' | 'remove' | 'approve' | 'reject';
  expectedRevision: number;
  payload: JsonRecord;
}

export type MutationResult =
  | { kind: 'applied'; revision: number }
  | { kind: 'conflict'; revision: number; reason: string };

export interface CloudRow {
  id: string;
  revision: number;
  [field: string]: unknown;
}
