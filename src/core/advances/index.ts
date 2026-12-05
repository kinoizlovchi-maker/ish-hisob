import type { Advance } from '../../types/advance';
import { workDate } from '../datetime';
import { containsDate, payrollPeriod } from '../payroll';

export function parseAdvanceAmount(raw: string): number {
  const text = raw.trim();
  const amount = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('Avans summasini musbat butun so‘mda kiriting.');
  }
  return amount;
}

export function createAdvance(raw: string, note: string, now: Date): Advance {
  return { id: String(now.getTime()), amount: parseAdvanceAmount(raw), date: workDate(now), note, createdAt: now.toISOString() };
}

export function canChangeAdvance(advance: Advance, now: Date, payday: number): boolean {
  return containsDate(payrollPeriod(workDate(now), payday), advance.date);
}

export function withWorkDate(advance: Advance): Advance {
  // Earlier versions derived the date from UTC when creating an advance.
  if (advance.date !== advance.createdAt.slice(0, 10)) return advance;
  return { ...advance, date: workDate(Date.parse(advance.createdAt)) };
}
