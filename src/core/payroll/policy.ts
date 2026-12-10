import { anchoredPeriod, scheduledDays, type Currency, type PayrollMethod, type PayrollSnapshot } from '../../../functions/src/payroll';
import { payrollPeriod, type DateRange } from './index';

import { paymentPeriod, type Schedule } from './ledger';

export const personalMethods = ['hourly', 'daily', 'monthly', 'commission', 'shift', 'variable'] as const;
export type PersonalMethod = PayrollMethod | 'commission';

export interface PayrollPolicy {
  name: string;
  currency: Currency;
  method: PersonalMethod;
  amount: number;
  minutes: number;
  weekdays: number[];
  startDay: number;
  payday: number;
  gps: boolean;
  paymentSchedule?: Schedule;
}

export function policyPeriod(date: string, policy?: PayrollPolicy, payday = 5): DateRange {
  if (!policy) return payrollPeriod(date, payday);
  if (policy.method === 'commission') return paymentPeriod(date, policy.paymentSchedule ?? { frequency: 'monthly', payday: policy.payday });
  const [start, end] = anchoredPeriod(date, policy.startDay);
  return { start, end };
}

export function estimatePayroll(policy: PayrollPolicy, range: DateRange): bigint | null {
  if (policy.method === 'variable' || policy.method === 'commission') return null;
  const days = scheduledDays(range.start, range.end, policy.weekdays);
  const amount = BigInt(policy.amount);
  if (policy.method === 'monthly') return amount;
  if (policy.method === 'hourly') return (BigInt(days * policy.minutes) * amount + 30n) / 60n;
  return BigInt(days) * amount;
}

export function snapshotFor(policy: PayrollPolicy, date: string, variable?: number): PayrollSnapshot {
  if (policy.method === 'commission') throw new Error('Commission requires a sales record.');
  const base = { method: policy.method, currency: policy.currency, amount: policy.method === 'variable' ? variable ?? 0 : policy.amount };
  if (policy.method !== 'monthly') return base;
  const range = policyPeriod(date, policy);
  return { ...base, monthly: { ...range, startDay: policy.startDay, weekdays: [...policy.weekdays], scheduledDays: scheduledDays(range.start, range.end, policy.weekdays) } };
}
