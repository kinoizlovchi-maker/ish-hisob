import { scheduledDays } from '../../../functions/src/payroll';
import { workDate } from '../datetime';
import { containsDate, summarizePayroll, type DateRange } from './index';
import { allocatePayment, ledgerSummary, minorCommission, monthlyAttendance, type Credit, type Ledger, type Payment } from './ledger';
import { policyPeriod, type PayrollPolicy } from './policy';
import type { Shift } from '../../types/shift';
import type { Advance } from '../../types/advance';

export function recordCredit(draft: Ledger, policy: PayrollPolicy, today: string, at: string, shifts: readonly Shift[], options: {
  sales: number | null; restDay: boolean; expectedRevision?: number;
}) {
  const method = policy.method;
  const { currency } = policy;
  if (method !== 'daily' && method !== 'monthly' && method !== 'commission') throw new Error('SCHEDULE');
  if (!Number.isFinite(Date.parse(at)) || workDate(Date.parse(at)) !== today) throw new Error('DATE_CHANGED');
  const { sales, restDay, expectedRevision } = options;
  const correcting = expectedRevision !== undefined;
  const id = 'attendance-' + today;
  if (shifts.some(row => row.endedAt &&
      (row.payroll?.method === 'daily' || row.payroll?.method === 'monthly') && workDate(Date.parse(row.startedAt)) === today)) return false;
  const current = draft.credits.find(row => row.id === id);
  if (current && !current.voided && !correcting) return false;
  if (correcting && (!current || current.revision !== expectedRevision || current.currency !== currency || current.method !== method)) throw new Error('LEDGER_CONFLICT');
  if (correcting && current && draft.payments.some(payment => !payment.voided && payment.currency === current.currency &&
        payment.allocations.some(entry => entry.date === current.date))) throw new Error('ALLOCATED');
  let values: Pick<Credit, 'amount' | 'snapshot' | 'voided'>;
  if (correcting && method !== 'commission' && current) values = { amount: current.amount, snapshot: current.snapshot, voided: true };
  else if (method === 'commission') {
    if (sales === null) throw new Error('AMOUNT');
    const rate = correcting ? current?.snapshot.rate ?? policy.amount : policy.amount;
    values = { amount: minorCommission(sales, rate), snapshot: { rate, sales, period: correcting ? current?.snapshot.period : policyPeriod(today, policy) } };
  } else if (method === 'monthly') {
    const schedule = policyPeriod(today, policy);
    const matching = draft.credits.filter(row => row.method === 'monthly' && !row.voided && !row.snapshot.restDay &&
      row.snapshot.period?.start === schedule.start && row.currency === currency);
    if (matching.some(row => row.snapshot.rate !== policy.amount || row.snapshot.period?.end !== schedule.end ||
        row.snapshot.planned !== scheduledDays(schedule.start, schedule.end, policy.weekdays))) throw new Error('MONTHLY_POLICY_CHANGED');
    const legacy = shifts.filter(row => row.endedAt && row.payroll?.method === 'monthly' &&
      row.payroll.currency === currency && containsDate(schedule, workDate(Date.parse(row.startedAt))));
    if (legacy.some(row => row.payroll?.amount !== policy.amount || row.payroll.monthly?.start !== schedule.start ||
      row.payroll.monthly.end !== schedule.end || row.payroll.monthly.scheduledDays !== scheduledDays(schedule.start, schedule.end, policy.weekdays))) {
      throw new Error('MONTHLY_POLICY_CHANGED');
    }
    const historical = summarizePayroll(legacy, [], schedule, currency);
    const ordinal = historical.days + matching.length + 1;
    values = monthlyAttendance(today, schedule, policy.weekdays, policy.amount, ordinal, restDay);
    if (!restDay && historical.days) {
      const cumulative = BigInt(policy.amount) * BigInt(ordinal) / BigInt(values.snapshot.planned ?? 1);
      const settled = matching.reduce((sum, row) => sum + BigInt(row.amount), historical.earnings);
      if (settled > cumulative) throw new Error('MONTHLY_POLICY_CHANGED');
      values.amount = Number(cumulative - settled);
    }
  } else values = { amount: policy.amount, snapshot: { rate: policy.amount } };
  const next: Credit = { ...values, id, date: today, method, currency, at, revision: (current?.revision ?? 0) + 1 };
  if (current) { draft.audit.push(current); draft.credits[draft.credits.indexOf(current)] = next; }
  else draft.credits.push(next);

  if (method === 'daily' && !correcting) draft.reminders[currency] = today;
  return true;
}

export function recordPayment(draft: Ledger, payment: Pick<Payment, 'id' | 'amount' | 'at' | 'currency'>, records: {
  shifts: readonly Shift[]; advances: readonly Advance[];
}, range: DateRange, selection: 'previous' | 'today' | 'all') {
  if (draft.payments.some(row => row.id === payment.id)) return false;
  if (!Number.isSafeInteger(payment.amount) || payment.amount < 1) throw new Error('AMOUNT');
  const summary = ledgerSummary(draft, records.shifts, records.advances, range, payment.currency);
  if (selection === 'today' && BigInt(payment.amount) > summary.currentOutstanding) throw new Error('EXCEEDS_BALANCE');
  const available = summary.available.filter(row => {
    if (selection === 'previous') return row.date < range.start;
    if (selection === 'today') return containsDate(range, row.date);
    return true;
  });
  draft.payments.push({ ...payment, revision: 1, allocations: allocatePayment(payment.amount, available) });
  return true;
}
