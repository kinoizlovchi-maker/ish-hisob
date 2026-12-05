import type { Advance } from '../../types/advance';
import type { Shift } from '../../types/shift';
import { addCalendarDays, calendarDate, calendarParts, daysInMonth, workDate } from '../datetime';
import { workedMilliseconds } from '../shifts';

export interface DateRange {
  start: string;
  end: string;
}

export function paydayOrDefault(value: number): number {
  return Number.isInteger(value) && value >= 1 && value <= 31 ? value : 5;
}

export function containsDate(range: DateRange, date: string): boolean {
  return date >= range.start && date <= range.end;
}

export function payrollPeriod(date: string, payday: number): DateRange {
  const { year, month } = calendarParts(date);
  const cutoff = (offset: number) => {
    const target = calendarParts(calendarDate(year, month + offset, 1));
    const day = Math.min(paydayOrDefault(payday), daysInMonth(target.year, target.month));
    return calendarDate(target.year, target.month, day);
  };
  const offset = date > cutoff(0) ? 1 : 0;
  return { start: addCalendarDays(cutoff(offset - 1), 1), end: cutoff(offset) };
}

export function calendarMonth(year: number, month: number): DateRange {
  return { start: calendarDate(year, month, 1), end: calendarDate(year, month + 1, 0) };
}

export function shiftEarnings(shift: Shift): bigint {
  return (BigInt(workedMilliseconds(shift)) * BigInt(shift.hourlyRate) + 1_800_000n) / 3_600_000n;
}

export function summarizePayroll(shifts: readonly Shift[], advances: readonly Advance[], range: DateRange) {
  const earningsByDate = new Map<string, bigint>();
  const groups = new Map<number, { hours: number; count: number; total: bigint }>();
  let workedMs = 0;
  let earnings = 0n;
  for (const shift of shifts) {
    if (shift.endedAt === null) continue;
    const date = workDate(Date.parse(shift.startedAt));
    if (!containsDate(range, date)) continue;
    const duration = workedMilliseconds(shift);
    const amount = shiftEarnings(shift);
    workedMs += duration;
    earnings += amount;
    earningsByDate.set(date, (earningsByDate.get(date) ?? 0n) + amount);
    const hours = Math.round(duration / 3_600_000);
    const group = groups.get(hours) ?? { hours, count: 0, total: 0n };
    group.count += 1;
    group.total += amount;
    groups.set(hours, group);
  }
  const advancesTotal = sumAdvances(advances.filter((advance) => containsDate(range, advance.date)));
  return {
    workedMs, days: earningsByDate.size, earnings, advancesTotal,
    remaining: earnings - advancesTotal, earningsByDate,
    groups: Array.from(groups.values()).sort((a, b) => b.hours - a.hours),
  };
}

export function sumAdvances(advances: readonly Advance[]): bigint {
  return advances.reduce((sum, advance) => sum + BigInt(advance.amount), 0n);
}

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return Math.floor(minutes / 60) + ' soat' + (minutes % 60 ? ' ' + minutes % 60 + ' daq' : '');
}
