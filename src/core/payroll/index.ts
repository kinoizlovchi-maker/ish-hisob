import type { Advance } from '../../types/advance';
import type { Shift } from '../../types/shift';
import { addCalendarDays, calendarDate, calendarParts, daysInMonth, workDate } from '../datetime';
import { payrollAmount, scheduledDays, type Currency } from '../../../functions/src/payroll';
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

export function variableAmount(shift: Shift): number | undefined {
  if (shift.payroll?.method !== 'variable') return undefined;
  return shift.variableAmountEdits?.[shift.variableAmountEdits.length - 1]?.amount ?? shift.payroll.amount;
}

export function shiftEarnings(shift: Shift): bigint {
  if (!shift.endedAt) return 0n;
  const adjusted = variableAmount(shift);
  if (adjusted !== undefined) return BigInt(adjusted);
  return payrollAmount(shift.payroll, shift.hourlyRate, workedMilliseconds(shift));
}

export function summarizePayroll(shifts: readonly Shift[], advances: readonly Advance[], range: DateRange, currency: Currency = 'UZS') {
  const earningsByShift = new Map<string, bigint>();
  const creditedDays = new Set<string>();
  const earningsByDate = new Map<string, bigint>();
  const groups = new Map<number, { hours: number; count: number; total: bigint }>();
  let workedMs = 0;
  let earnings = 0n;
  const ordered = [...shifts].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
  for (const shift of ordered) {
    if (shift.endedAt === null || (shift.payroll?.currency ?? 'UZS') !== currency) continue;
    const date = workDate(Date.parse(shift.startedAt));
    if (!containsDate(range, date)) continue;
    const duration = workedMilliseconds(shift);
    const payroll = shift.payroll;
    let amount = shiftEarnings(shift);
    if (payroll?.method === 'daily' || payroll?.method === 'monthly') {
      const key = payroll.method + ':' + date;
      if (creditedDays.has(key)) amount = 0n;
      else if (payroll.method === 'monthly' && payroll.monthly) {
        const period = payroll.monthly;
        const ordinal = containsDate(period, date) && scheduledDays(date, date, period.weekdays)
          ? scheduledDays(period.start, date, period.weekdays) : 0;
        const rate = BigInt(payroll.amount);
        const count = BigInt(period.scheduledDays);
        amount = ordinal ? (rate * BigInt(ordinal)) / count - (rate * BigInt(ordinal - 1)) / count : 0n;
      }
      creditedDays.add(key);
    }
    earningsByShift.set(shift.id, amount);
    workedMs += duration;
    earnings += amount;
    earningsByDate.set(date, (earningsByDate.get(date) ?? 0n) + amount);
    const hours = Math.round(duration / 3_600_000);
    const group = groups.get(hours) ?? { hours, count: 0, total: 0n };
    group.count += 1;
    group.total += amount;
    groups.set(hours, group);
  }
  const advancesTotal = sumAdvances(advances.filter((advance) => containsDate(range, advance.date) && (advance.currency ?? 'UZS') === currency));
  return {
    workedMs, days: earningsByDate.size, earnings, advancesTotal,
    remaining: earnings - advancesTotal, earningsByDate, earningsByShift,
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
