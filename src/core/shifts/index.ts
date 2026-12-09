import type { Shift, ShiftStatus } from '../../types/shift';
import { workDate } from '../datetime';
import { intervalsOverlap, SHIFT_COOLDOWN_MS } from '../../../functions/src/shift-rules';

export const DEFAULT_HOURLY_RATE = 25_000;

export class ShiftOverlapError extends Error {
  constructor(readonly shift: Shift) {
    super('Smena boshqa smena bilan kesishmoqda.');
  }
}

export function activeShift(shifts: readonly Shift[]): Shift | undefined {
  return shifts.find(shift => shift.endedAt === null);
}

export function shiftStatus(shifts: readonly Shift[], date: string): ShiftStatus {
  if (activeShift(shifts)) return 'active';
  return shifts.some(shift => workDate(Date.parse(shift.startedAt)) === date) ? 'completed' : 'idle';
}

export function shiftCooldownUntil(shifts: readonly Shift[]): number {
  return shifts.reduce((latest, shift) => shift.closedAt
    ? Math.max(latest, Date.parse(shift.closedAt) + SHIFT_COOLDOWN_MS) : latest, 0);
}

export function shiftCooldownSeconds(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function findOverlappingShift(shifts: readonly Shift[], start: Date, end: Date | null, excludeId?: string) {
  return shifts.find(shift => shift.id !== excludeId && intervalsOverlap(
    start.getTime(), end?.getTime() ?? Infinity, Date.parse(shift.startedAt),
    shift.endedAt === null ? Infinity : Date.parse(shift.endedAt),
  ));
}

export function validateShiftStart(shifts: readonly Shift[], at: Date, now: Date) {
  if (!Number.isFinite(at.getTime()) || at > now) throw new Error('Boshlanish vaqti noto‘g‘ri yoki kelajakda.');
  if (workDate(at) !== workDate(now)) throw new Error('Faqat bugungi sana uchun smena boshlash mumkin.');
  if (activeShift(shifts)) throw new Error('Avval faol smenani tugating.');
  if (shiftCooldownUntil(shifts) > now.getTime()) throw new Error('Yangi smena boshlashdan oldin 60 soniyalik pauza tugashini kuting.');
  const overlap = findOverlappingShift(shifts, at, null);
  if (overlap) throw new ShiftOverlapError(overlap);
}

export function startShift(shifts: readonly Shift[], startedAt: Date, now: Date, hourlyRate = DEFAULT_HOURLY_RATE): Shift {
  validateShiftStart(shifts, startedAt, now);
  if (!Number.isSafeInteger(hourlyRate) || hourlyRate <= 0) throw new Error('Soatlik stavka noto‘g‘ri.');
  const baseId = String(now.getTime());
  let id = baseId;
  for (let suffix = 1; shifts.some(shift => shift.id === id); suffix++) id = baseId + '-' + suffix;
  return { id, startedAt: startedAt.toISOString(), endedAt: null, hourlyRate };
}

function validateEnd(shifts: readonly Shift[], shift: Shift, end: Date, now: Date) {
  const start = new Date(shift.startedAt);
  if (!Number.isFinite(end.getTime()) || end > now || end <= start) throw new Error('Tugash vaqti noto‘g‘ri.');
  const overlap = findOverlappingShift(shifts, start, end, shift.id);
  if (overlap) throw new ShiftOverlapError(overlap);
}

export function finishShift(shifts: readonly Shift[], id: string, end: Date, now: Date): Shift {
  const shift = shifts.find(entry => entry.id === id);
  if (!shift || shift.endedAt !== null) throw new Error('Faol smena topilmadi.');
  validateEnd(shifts, shift, end, now);
  return { ...shift, endedAt: end.toISOString(), closedAt: now.toISOString() };
}

export function extendShift(shifts: readonly Shift[], shift: Shift, end: Date, now: Date): Shift {
  if (!shift.endedAt || workDate(Date.parse(shift.startedAt)) !== workDate(now)) {
    throw new Error('Faqat bugungi yakunlangan smenani tahrirlash mumkin.');
  }
  if (end.getTime() <= Date.parse(shift.endedAt)) throw new Error('Qo‘shimcha vaqt musbat bo‘lishi kerak.');
  validateEnd(shifts, shift, end, now);
  return { ...shift, endedAt: end.toISOString() };
}

export function workedMilliseconds(shift: Shift): number {
  return shift.endedAt === null ? 0 : Date.parse(shift.endedAt) - Date.parse(shift.startedAt);
}
