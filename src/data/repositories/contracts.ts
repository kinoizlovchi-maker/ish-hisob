import type { Currency, PayrollSnapshot } from '../../../functions/src/payroll';
import type { Advance } from '@/types/advance';
import type { WorkplaceSnapshot } from '@/core/shifts/gps';
import type { Shift } from '@/types/shift';

export interface RecordMetadata {
  id: string;
  schemaVersion: 1;
  createdAt: string | null;
  updatedAt: string | null;
}

export type ShiftRecord = Shift & RecordMetadata;
export type AdvanceRecord = Advance & RecordMetadata;

export interface WorkplaceInput {
  lat: number;
  lon: number;
  accuracy: number;
}

export interface WorkplaceRecord extends WorkplaceInput, RecordMetadata {
  updatedAt: string;
}

export interface SettingsRecord extends RecordMetadata {
  payday: number;
}

export interface RecoveryRecord {
  raw: unknown;
  source: string;
  reason: string;
  mayBeActive: boolean;
}

export interface Records<T> {
  records: readonly T[];
  recovery: readonly RecoveryRecord[];
}

export type ShiftChange =
  | { mode: 'start'; id: string; at: Date; workplaceSnapshot?: WorkplaceSnapshot; payroll?: PayrollSnapshot }
  | { mode: 'end'; id: string; at: Date }
  | { mode: 'extend'; id: string; at: Date; expectedEnd: string };

export type AdvanceChange =
  | { mode: 'add' | 'edit'; id: string; amount: string; note: string; date?: string; currency?: Currency; startDay?: number }
  | { mode: 'remove'; id: string; startDay?: number };

export interface ShiftRepository {
  load(): Promise<Records<ShiftRecord>>;
  save(change: ShiftChange): Promise<Records<ShiftRecord>>;
}

export interface AdvanceRepository {
  load(): Promise<Records<AdvanceRecord>>;
  save(change: AdvanceChange): Promise<Records<AdvanceRecord>>;
}

export interface WorkplaceState {
  available: boolean;
  current: WorkplaceRecord | null;
  recoveryCount: number;
}

export interface WorkplaceRepository {
  load(): Promise<WorkplaceState>;
  history(): Promise<readonly WorkplaceRecord[]>;
  save(id: string, input: WorkplaceInput): Promise<WorkplaceState>;
}

export interface SettingsState {
  current: SettingsRecord;
  needsReview: boolean;
  recovery: readonly RecoveryRecord[];
}

export interface SettingsRepository {
  load(): Promise<SettingsState>;
  setPayday(payday: number): Promise<SettingsState>;
}
