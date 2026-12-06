import type { Shift, ShiftStatus } from '../../types/shift';
import { workDate } from '../datetime';

export const DEFAULT_HOURLY_RATE = 25_000;

export function activeShift(shifts: readonly Shift[]): Shift | undefined {
  return shifts.find((shift) => shift.endedAt === null);
}

export function shiftStatus(shifts: readonly Shift[], date: string): ShiftStatus {
  if (activeShift(shifts)) return 'active';
  return shifts.some((shift) => workDate(Date.parse(shift.startedAt)) === date) ? 'completed' : 'idle';
}

export function startShift(shifts: readonly Shift[], startedAt: Date, now: Date, hourlyRate = DEFAULT_HOURLY_RATE, allowMultiple = false): Shift {
  if (!Number.isFinite(startedAt.getTime())) throw new Error('Boshlanish vaqti noto‘g‘ri.');
  if (startedAt > now) throw new Error('Boshlanish vaqti kelajakda bo‘lishi mumkin emas.');
  if (activeShift(shifts)) throw new Error('Avval faol smenani tugating.');
  if (!allowMultiple && shiftStatus(shifts, workDate(startedAt)) === 'completed') {
    throw new Error('Bu kuni smena allaqachon tugatilgan.');
  }
  if (!Number.isSafeInteger(hourlyRate) || hourlyRate <= 0) throw new Error('Soatlik stavka noto‘g‘ri.');
  const baseId = String(now.getTime());
  let id = baseId;
  for (let suffix = 1; shifts.some((shift) => shift.id === id); suffix++) id = baseId + '-' + suffix;
  return { id, startedAt: startedAt.toISOString(), endedAt: null, hourlyRate };
}

export function finishShift(shifts: readonly Shift[], id: string, endedAt: Date, now: Date): Shift {
  const shift = shifts.find((entry) => entry.id === id);
  if (!shift || shift.endedAt !== null) throw new Error('Faol smena topilmadi.');
  if (!Number.isFinite(endedAt.getTime()) || endedAt > now) throw new Error('Tugash vaqti noto‘g‘ri yoki kelajakda.');
  if (endedAt.getTime() <= Date.parse(shift.startedAt)) {
    throw new Error('Tugash vaqti boshlanishdan keyin bo‘lishi kerak.');
  }
  return { ...shift, endedAt: endedAt.toISOString() };
}

export function workedMilliseconds(shift: Shift): number {
  return shift.endedAt === null ? 0 : Date.parse(shift.endedAt) - Date.parse(shift.startedAt);
}
