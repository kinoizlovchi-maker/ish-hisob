import type { Shift } from '../../types/shift';
import { workDate, workInstant, workTime } from '../datetime';
import { shiftEarnings } from '../payroll';

export interface ShiftMigrationIssue {
  record: unknown;
  reason: string;
  mayBeActive: boolean;
}

export interface ShiftData {
  shifts: Shift[];
  issues: ShiftMigrationIssue[];
}

function migrateRecord(value: unknown): Shift {
  if (typeof value !== 'object' || value === null) throw new Error('Smena formati noma’lum.');
  const record = value as Record<string, unknown>;
  const { id, hourlyRate, date, startTime, endTime, actualStart, workedMinutes } = record;
  if (typeof id !== 'string' || !id || typeof hourlyRate !== 'number' ||
      !Number.isSafeInteger(hourlyRate) || hourlyRate <= 0 ||
      typeof date !== 'string' || typeof startTime !== 'string') {
    throw new Error('Smena sanasi, identifikatori yoki stavkasi noto‘g‘ri.');
  }

  const recordedAt = Number(id);
  if (!/^\d{13}$/.test(id) || workDate(recordedAt) !== date || workTime(recordedAt) !== actualStart) {
    throw new Error('Eski smenaning vaqt zonasi yoki boshlanish sanasi tasdiqlanmadi.');
  }
  const start = workInstant(date, startTime);
  if (start.getTime() > recordedAt || (startTime === '00:00' && workTime(recordedAt) >= '23:30')) {
    throw new Error('Eski smenaning boshlanish kuni noaniq.');
  }
  const shift: Shift = { id, hourlyRate, startedAt: start.toISOString(), endedAt: null };
  if (endTime === null && workedMinutes === null && record.earnings === null) return shift;

  if (typeof endTime !== 'string' || typeof workedMinutes !== 'number' ||
      !Number.isSafeInteger(workedMinutes) || workedMinutes <= 0) {
    throw new Error('Eski smenaning tugash vaqti yoki davomiyligi noaniq.');
  }
  const end = new Date(start.getTime() + workedMinutes * 60_000);
  if (workTime(end) !== endTime) throw new Error('Tugash vaqti davomiylikka mos kelmadi.');
  const completed = { ...shift, endedAt: end.toISOString() };
  if (typeof record.earnings !== 'number' || !Number.isSafeInteger(record.earnings) ||
      shiftEarnings(completed) !== BigInt(record.earnings)) {
    throw new Error('Eski smena summasi stavka va davomiylikka mos kelmadi.');
  }
  return completed;
}

export function migrateLegacyShifts(entries: readonly unknown[]): ShiftData {
  const shifts: Shift[] = [];
  const issues: ShiftMigrationIssue[] = [];
  const candidates: { shift: Shift; record: unknown }[] = [];
  for (const record of entries) {
    try {
      candidates.push({ shift: migrateRecord(record), record });
    } catch (error) {
      issues.push({
        record,
        reason: error instanceof Error ? error.message : 'Smena ko‘chirilmadi.',
        mayBeActive: typeof record !== 'object' || record === null ||
          !('endTime' in record) || record.endTime === null,
      });
    }
  }
  const idCounts = new Map<string, number>();
  const activeCount = candidates.filter(({ shift }) => shift.endedAt === null).length;
  for (const { shift } of candidates) idCounts.set(shift.id, (idCounts.get(shift.id) ?? 0) + 1);
  for (const { shift, record } of candidates) {
    if ((idCounts.get(shift.id) ?? 0) > 1 || (activeCount > 1 && shift.endedAt === null)) {
      issues.push({ record, reason: 'Bir nechta faol smena yoki takroriy identifikator.', mayBeActive: shift.endedAt === null });
    } else {
      shifts.push(shift);
    }
  }
  return { shifts, issues };
}
