import { addCalendarDays, workDate } from '../datetime';
import { containsDate, payrollPeriod, summarizePayroll, type DateRange } from './index';
import { currencies, parseMinor, scheduledDays, type Currency } from '../../../functions/src/payroll';
import type { Shift } from '../../types/shift';
import type { Advance } from '../../types/advance';

export type Frequency = 'daily' | 'weekly' | 'fortnight' | 'monthly';
export interface Schedule { frequency: Frequency; payday: number; anchor?: string }
export interface Credit {
  id: string; date: string; currency: Currency; amount: number; at: string;
  method: 'daily' | 'monthly' | 'commission'; revision: number;
  snapshot: { rate: number; sales?: number; period?: DateRange; planned?: number; ordinal?: number; restDay?: boolean };
  voided?: true;
}
export interface Payment {
  id: string; currency: Currency; amount: number; at: string; revision: number;
  allocations: { date: string; amount: number }[];
  voided?: true;
}
export interface Ledger {
  version: 1; credits: Credit[]; payments: Payment[]; reminders: Partial<Record<Currency, string>>;
  audit: (Credit | Payment)[];
}

export function paymentPeriod(date: string, schedule: Schedule): DateRange {
  if (schedule.frequency === 'daily') return { start: date, end: date };
  if (schedule.frequency === 'monthly') return payrollPeriod(date, schedule.payday);
  if (schedule.frequency === 'weekly') {
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    const offset = (schedule.payday - weekday + 7) % 7;
    return { start: addCalendarDays(date, offset - 6), end: addCalendarDays(date, offset) };
  }
  if (!schedule.anchor) throw new Error('SCHEDULE');
  const distance = (Date.parse(date) - Date.parse(schedule.anchor)) / 86400000;
  const start = addCalendarDays(schedule.anchor, Math.floor(distance / 15) * 15);
  return { start, end: addCalendarDays(start, 14) };
}

export function parseCommissionSales(input: string, currency: Currency) {
  const value = input.trim();
  const grouped = /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(value);
  const normalized = grouped ? value.replace(/[ \u00a0\u202f]/g, '') : value;
  const precision = currencies[currency];
  const zero = precision ? /^0+(?:[.,]0{1,2})?$/.test(normalized) : /^0+$/.test(normalized);
  return zero ? 0 : parseMinor(normalized, currency);
}

export function minorCommission(sales: number, basisPoints: number) {
  if (!Number.isSafeInteger(sales) || sales < 0 || sales > 1_000_000_000_000 ||
      !Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) throw new Error('AMOUNT');
  return Number((BigInt(sales) * BigInt(basisPoints) + 5000n) / 10000n);
}

export function monthlyAttendance(date: string, period: DateRange, weekdays: number[], salary: number, ordinal: number, restDay: boolean) {
  const planned = scheduledDays(period.start, period.end, weekdays);
  if (!planned || !containsDate(period, date) || ordinal < 1 || (!restDay && ordinal > planned) ||
      (!scheduledDays(date, date, weekdays) && !restDay)) throw new Error('ATTENDANCE');
  const rate = BigInt(salary);
  const amount = restDay ? 0 : Number(rate * BigInt(ordinal) / BigInt(planned) - rate * BigInt(ordinal - 1) / BigInt(planned));
  return { amount, snapshot: { rate: salary, period, planned, ordinal, restDay } };
}

export function ledgerSummary(ledger: Ledger, shifts: readonly Shift[], advances: readonly Advance[], range: DateRange, currency: Currency) {
  const legacy = summarizePayroll(shifts, advances, { start: '0001-01-01', end: '9999-12-31' }, currency);
  const dates = new Map(legacy.earningsByDate);
  const workedDates = new Set(dates.keys());
  for (const row of ledger.credits) if (!row.voided && row.currency === currency) {
    dates.set(row.date, (dates.get(row.date) ?? 0n) + BigInt(row.amount));
    if (!row.snapshot.restDay) workedDates.add(row.date);
  }
  const earningsByDate = new Map<string, bigint>();
  let earned = 0n;
  let days = 0;
  for (const [date, amount] of dates) {
    if (!containsDate(range, date)) continue;
    earningsByDate.set(date, amount);
    earned += amount;
    if (workedDates.has(date)) days++;
  }
  const payments = ledger.payments.filter(row => !row.voided && row.currency === currency);
  const received = payments.reduce((sum, row) => sum + (containsDate(range, workDate(Date.parse(row.at))) ? BigInt(row.amount) : 0n), 0n);
  for (const row of payments) for (const allocation of row.allocations) {
    dates.set(allocation.date, (dates.get(allocation.date) ?? 0n) - BigInt(allocation.amount));
  }
  const buckets = [...dates].sort(([a], [b]) => a.localeCompare(b));
  let deduction = legacy.advancesTotal;
  const available = buckets.map(([date, balance]) => {
    if (balance < 0n) { deduction -= balance; return { date, amount: 0n }; }
    const applied = balance < deduction ? balance : deduction;
    deduction -= applied;
    return { date, amount: balance - applied };
  });
  const sum = (predicate: (date: string) => boolean) => available.reduce((total, item) => total + (predicate(item.date) ? item.amount : 0n), 0n);
  return { earned, days, earningsByDate, received, available, previous: sum(date => date < range.start),
    outstanding: sum(() => true) - deduction, currentOutstanding: sum(date => containsDate(range, date)) - (deduction > 0n ? deduction : 0n) };
}

export function allocatePayment(amount: number, available: ReturnType<typeof ledgerSummary>['available']) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('AMOUNT');
  let remaining = BigInt(amount);
  const allocations: Payment['allocations'] = [];
  for (const bucket of available) {
    const portion = remaining < bucket.amount ? remaining : bucket.amount;
    if (portion > 0n) allocations.push({ date: bucket.date, amount: Number(portion) });
    remaining -= portion;
    if (remaining === 0n) return allocations;
  }
  throw new Error('EXCEEDS_BALANCE');
}
