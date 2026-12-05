import { migrateLegacyShifts } from '@/core/shifts/migration';
import type { AdvanceRecord, Records, SettingsRecord, ShiftRecord } from '../repositories/contracts';
import { validateRows } from '../storage/records';
import type { KeyValue } from '../storage/keyValue';
import { iso, issue, metadata, object, parse, validAdvance, validMetadata, validPayday, validShift } from '../validation';

export const validShiftRecord = (value: unknown): value is ShiftRecord => validMetadata(value) && validShift(value);
export const validAdvanceRecord = (value: unknown): value is AdvanceRecord => validMetadata(value) && validAdvance(value);
export const mayBeActive = (value: unknown) => !object(value) ||
  (!iso(value.endedAt) && !(typeof value.endTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.endTime)));

function liftShift(value: unknown): unknown {
  if (!validShift(value)) return value;
  const epoch = /^(\d{13})(?:-\d+)?$/.exec(value.id)?.[1];
  const createdAt = epoch ? new Date(Number(epoch)).toISOString() : null;
  return { ...value, ...metadata(value.id, createdAt, value.endedAt === null ? createdAt : null) };
}

export async function migrateShifts(storage: KeyValue): Promise<Records<ShiftRecord>> {
  const previous = 'ishhisob:shifts:v2';
  const rawV2 = await storage.get(previous);
  if (rawV2 !== null) {
    const value = parse(rawV2);
    if (!object(value) || !Array.isArray(value.shifts) || !Array.isArray(value.issues)) {
      return { records: [], recovery: [issue(previous, rawV2, 'Phase 2 smena formati buzilgan.', true)] };
    }
    const rows = validateRows(previous, value.shifts.map(liftShift), validShiftRecord, mayBeActive, value.shifts);
    return {
      records: rows.records,
      recovery: [...rows.recovery, ...value.issues.map((entry: unknown) => object(entry) &&
        typeof entry.reason === 'string' && typeof entry.mayBeActive === 'boolean' && 'record' in entry
        ? issue(previous, entry.record, entry.reason, entry.mayBeActive)
        : issue(previous, entry, 'Eski tiklash formati buzilgan.', true))],
    };
  }

  const original = 'ishhisob:shifts';
  const raw = await storage.get(original);
  if (raw === null) return { records: [], recovery: [] };
  const value = parse(raw);
  if (!Array.isArray(value)) return { records: [], recovery: [issue(original, raw, 'Eski smena ro‘yxati buzilgan.', true)] };
  const migrated = migrateLegacyShifts(value);
  const rows = validateRows(original, migrated.shifts.map(liftShift), validShiftRecord, mayBeActive);
  return {
    records: rows.records,
    recovery: [...rows.recovery, ...migrated.issues.map((entry) =>
      issue(original, entry.record, entry.reason, entry.mayBeActive))],
  };
}

export async function migrateAdvances(storage: KeyValue): Promise<Records<AdvanceRecord>> {
  const source = 'ishhisob:advances';
  const raw = await storage.get(source);
  if (raw === null) return { records: [], recovery: [] };
  const value = parse(raw);
  if (!Array.isArray(value)) return { records: [], recovery: [issue(source, raw, 'Eski avans ro‘yxati buzilgan.')] };
  return validateRows(source, value.map((entry: unknown) => validAdvance(entry)
    ? { ...entry, ...metadata(entry.id, entry.createdAt, null), createdAt: entry.createdAt }
    : entry), validAdvanceRecord, () => false, value);
}

export const defaultSettings: SettingsRecord = { ...metadata('settings', null, null), payday: 5 };

export async function migrateSettings(storage: KeyValue): Promise<Records<SettingsRecord>> {
  const source = 'ishhisob:payday';
  const raw = await storage.get(source);
  if (raw === null) return { records: [defaultSettings], recovery: [] };
  const value = Number(raw);
  if (validPayday(value)) return { records: [{ ...defaultSettings, payday: value }], recovery: [] };
  return { records: [defaultSettings], recovery: [issue(source, raw, 'Eski to‘lov kuni noto‘g‘ri.')] };
}
