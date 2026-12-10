import { isCurrency, validPayroll } from '../../../functions/src/payroll';
import { isCalendarDate, workDate } from '@/core/datetime';
import type { Advance } from '@/types/advance';
import type { Shift } from '@/types/shift';
import type { RecordMetadata, RecoveryRecord, SettingsRecord, WorkplaceInput } from '../repositories/contracts';

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function iso(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

export function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(value);
}

export function metadata(id: string, createdAt: string | null, updatedAt: string | null): RecordMetadata {
  return { id, schemaVersion: 1, createdAt, updatedAt };
}

export function validMetadata(value: unknown): value is RecordMetadata {
  return object(value) && validId(value.id) && value.schemaVersion === 1 &&
    (value.createdAt === null || iso(value.createdAt)) && (value.updatedAt === null || iso(value.updatedAt));
}

function validWorkplaceSnapshot(value: unknown) {
  if (!object(value) || !validId(value.workplaceId) || value.radius !== 10 || !iso(value.sampledAt) ||
      !iso(value.checkedAt) || (value.mocked !== false && value.mocked !== null) || typeof value.accuracy !== 'number' ||
      !Number.isFinite(value.accuracy) || value.accuracy <= 0 || typeof value.distance !== 'number' ||
      !Number.isFinite(value.distance) || value.distance < 0) return false;
  return value.accuracy + value.distance <= 10 && Math.abs(Date.parse(value.checkedAt) - Date.parse(value.sampledAt)) <= 10_000;
}

export function validShift(value: unknown): value is Shift {
  return object(value) && validId(value.id) && iso(value.startedAt) && positiveInteger(value.hourlyRate) &&
    (value.endedAt === null || (iso(value.endedAt) && value.endedAt > value.startedAt)) &&
    (value.payroll === undefined || (validPayroll(value.payroll) && (value.currency === undefined || value.currency === value.payroll.currency) && (!value.payroll.monthly ||
      (workDate(Date.parse(value.startedAt)) >= value.payroll.monthly.start && workDate(Date.parse(value.startedAt)) <= value.payroll.monthly.end)))) &&
    (value.closedAt === undefined || (iso(value.closedAt) && value.endedAt !== null)) &&
    (value.extensions === undefined || (Array.isArray(value.extensions) && value.extensions.every(entry =>
      object(entry) && iso(entry.previousEnd) && iso(entry.newEnd) && iso(entry.editedAt) && entry.newEnd > entry.previousEnd))) &&
    (value.variableAmountEdits === undefined || (value.endedAt !== null && object(value.payroll) && value.payroll.method === 'variable' &&
      Array.isArray(value.variableAmountEdits) && validVariableEdits(value.variableAmountEdits, value.payroll.amount))) &&
    (value.workplaceSnapshot === undefined || validWorkplaceSnapshot(value.workplaceSnapshot));
}

function validVariableEdits(entries: unknown[], originalAmount: unknown) {
  const ids = new Set<string>();
  let previous = originalAmount;
  for (const entry of entries) {
    if (!object(entry) || !validId(entry.id) || ids.has(entry.id) || !iso(entry.editedAt) ||
        entry.previousAmount !== previous || !positiveInteger(entry.amount) || entry.amount > 1_000_000_000_000 || entry.amount === previous) return false;
    ids.add(entry.id);
    previous = entry.amount;
  }
  return entries.length > 0;
}

export function validAdvance(value: unknown): value is Advance {
  return object(value) && validId(value.id) && positiveInteger(value.amount) &&
    (value.currency === undefined || isCurrency(value.currency)) && typeof value.date === 'string' && isCalendarDate(value.date) &&
    typeof value.note === 'string' && iso(value.createdAt);
}

export function validCoordinates(value: unknown): value is WorkplaceInput & { updatedAt: string } {
  return object(value) && typeof value.lat === 'number' && Math.abs(value.lat) <= 90 &&
    typeof value.lon === 'number' && Math.abs(value.lon) <= 180 &&
    typeof value.accuracy === 'number' && Number.isFinite(value.accuracy) && value.accuracy >= 0 &&
    iso(value.updatedAt);
}

export function validPayday(value: unknown): value is number {
  return positiveInteger(value) && value <= 31;
}

export function validSettings(value: unknown): value is SettingsRecord {
  return object(value) && value.id === 'settings' && validPayday(value.payday) && validMetadata(value);
}

export function issue(source: string, raw: unknown, reason: string, mayBeActive = false): RecoveryRecord {
  return { source, raw, reason, mayBeActive };
}

export function validIssue(value: unknown): value is RecoveryRecord {
  return object(value) && typeof value.source === 'string' && 'raw' in value &&
    typeof value.reason === 'string' && typeof value.mayBeActive === 'boolean';
}
