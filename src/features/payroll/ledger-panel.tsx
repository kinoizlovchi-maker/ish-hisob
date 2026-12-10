import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { parseMinor, scheduledDays } from '../../../functions/src/payroll';
import { Button, Field, Panel, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { workDate } from '@/core/datetime';
import { allocatePayment, ledgerSummary, minorCommission, monthlyAttendance, paymentPeriod, type Credit } from '@/core/payroll/ledger';
import { policyPeriod, type PayrollPolicy } from '@/core/payroll/policy';
import { containsDate, summarizePayroll, type DateRange } from '@/core/payroll';
import type { WorkData } from '@/data/state';
import { newRecordId } from '@/data/storage/ids';
import { useWorkRecords } from '@/hooks/use-work-records';
import { useI18n } from '@/localization/preferences';
import type { Advance } from '@/types/advance';
import type { Shift } from '@/types/shift';

export function LedgerPanel({ data, shifts, advances, policy, today, period, payday }: {
  data: WorkData; shifts: readonly Shift[]; advances: readonly Advance[]; policy?: PayrollPolicy; today: string; period: DateRange; payday: number;
}) {
  const { t, money } = useI18n();
  const resource = useWorkRecords(data.ledger);
  const ledger = resource.data;
  const currency = policy?.currency ?? 'UZS';
  const { start, end } = period;
  const total = useMemo(() => ledger && ledgerSummary(ledger, shifts, advances, { start, end }, currency), [advances, currency, end, ledger, shifts, start]);
  const [sale, setSale] = useState('');
  const [amount, setAmount] = useState('');
  const [modal, setModal] = useState<'payment' | 'previous' | 'rest' | 'correction' | 'paymentCorrection' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const attemptedReminder = useRef('');
  const paymentId = useRef('');
  const lastPayment = ledger?.payments.filter(row => row.currency === currency && !row.voided).at(-1);
  const credit = ledger?.credits.find(row => row.date === today && !row.voided);
  const legacyAttendance = shifts.some(row => row.endedAt && (row.payroll?.method === 'daily' || row.payroll?.method === 'monthly') && workDate(Date.parse(row.startedAt)) === today);
  const saleAmount = sale.trim() === '0' ? 0 : parseMinor(sale, currency);
  const due = paymentPeriod(today, policy?.paymentSchedule ?? { frequency: policy?.method === 'daily' ? 'daily' : 'monthly', payday: policy?.payday ?? payday }).end;
  const previous = total?.previous ?? 0n;
  const outstanding = total?.outstanding ?? 0n;

  useEffect(() => {
    if (!ledger || modal || busy || outstanding <= 0n || ledger.reminders[currency] === today ||
        (previous <= 0n && (due !== today || policy?.method === 'daily')) || attemptedReminder.current === today + currency) return;
    attemptedReminder.current = today + currency;
    let claimed = false;
    void data.changeLedger(draft => {
      claimed = draft.reminders[currency] !== today;
      if (claimed) draft.reminders[currency] = today;
      return claimed;
    }).then(() => {
      if (claimed) { paymentId.current = newRecordId(); setModal(previous > 0n ? 'previous' : 'payment'); }
    }).catch(() => setError(t('workError')));
  }, [busy, currency, data, due, ledger, modal, outstanding, policy?.method, previous, t, today]);

  async function perform(operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError('');
    try { await operation(); }
    catch (failure) {
      const code = failure instanceof Error ? failure.message : '';
      setError(t(code === 'EXCEEDS_BALANCE' ? 'ledgerOverpayment' : code === 'ALLOCATED' ? 'ledgerAllocated' : code === 'MONTHLY_POLICY_CHANGED' ? 'ledgerMonthlyConflict' : 'workError'));
    }
    finally { lock.current = false; setBusy(false); }
  }

  function saveCredit(restDay = false, correcting = false) {
    void perform(async () => {
      if (!policy || (policy.method !== 'daily' && policy.method !== 'monthly' && policy.method !== 'commission')) return;
      const at = new Date().toISOString();
      if (workDate(Date.parse(at)) !== today) throw new Error('DATE_CHANGED');
      const method = policy.method;
      const id = 'attendance-' + today;
      let committed = false;
      await data.changeLedger(async (draft, readRecords) => {
        committed = false;
        const source = !correcting && method !== 'commission' ? await readRecords() : undefined;
        if (source?.shifts.some(row => row.endedAt &&
            (row.payroll?.method === 'daily' || row.payroll?.method === 'monthly') && workDate(Date.parse(row.startedAt)) === today)) return false;
        const current = draft.credits.find(row => row.id === id);
        if (current && !current.voided && !correcting) return false;
        if (correcting && (!current || current.revision !== credit?.revision ||
            draft.payments.some(payment => !payment.voided && payment.currency === current.currency &&
              payment.allocations.some(entry => entry.date === current.date)))) throw new Error('ALLOCATED');
        let values: Pick<Credit, 'amount' | 'snapshot' | 'voided'>;
        if (correcting && method !== 'commission' && current) values = { amount: current.amount, snapshot: current.snapshot, voided: true };
        else if (method === 'commission') {
          if (saleAmount === null) throw new Error('AMOUNT');
          const rate = correcting ? current?.snapshot.rate ?? policy.amount : policy.amount;
          values = { amount: minorCommission(saleAmount, rate), snapshot: { rate, sales: saleAmount, period } };
        } else if (method === 'monthly') {
          const schedule = policyPeriod(today, policy);
          const matching = draft.credits.filter(row => row.method === 'monthly' && !row.voided && !row.snapshot.restDay &&
            row.snapshot.period?.start === schedule.start && row.currency === currency);
          if (matching.some(row => row.snapshot.rate !== policy.amount || row.snapshot.period?.end !== schedule.end ||
              row.snapshot.planned !== scheduledDays(schedule.start, schedule.end, policy.weekdays))) throw new Error('MONTHLY_POLICY_CHANGED');
          const legacy = source?.shifts.filter(row => row.endedAt && row.payroll?.method === 'monthly' &&
            row.payroll.currency === currency && containsDate(schedule, workDate(Date.parse(row.startedAt)))) ?? [];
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
        committed = true;
        if (method === 'daily' && !correcting) draft.reminders[currency] = today;
        return true;
      });
      setModal(null);
      if (committed && method === 'daily' && !correcting) openPayment('payment');
    });
  }

  function openPayment(kind: 'payment' | 'previous') {
    paymentId.current = newRecordId(); setAmount(''); setModal(kind);
  }

  function pay(full: boolean) {
    void perform(async () => {
      const id = paymentId.current;
      const limit = modal === 'previous' ? previous : outstanding;
      const value = full ? Number(limit) : parseMinor(amount, currency);
      if (value === null || !Number.isSafeInteger(value) || BigInt(value) > limit) throw new Error('EXCEEDS_BALANCE');
      const at = new Date().toISOString();
      await data.changeLedger(async (draft, readRecords) => {
        if (draft.payments.some(row => row.id === id)) return false;
        const current = await readRecords();
        const available = ledgerSummary(draft, current.shifts, current.advances, period, currency).available;
        draft.payments.push({ id, currency, amount: value, at, revision: 1,
          allocations: allocatePayment(value, modal === 'previous' ? available.filter(row => row.date < period.start) : available) });
        return true;
      });
      setModal(null);
    });
  }

  function correctPayment() {
    if (!lastPayment) return;
    void perform(async () => {
      await data.changeLedger(draft => {
        const row = draft.payments.find(entry => entry.id === lastPayment.id);
        if (!row || row.revision !== lastPayment.revision || row.voided) throw new Error('LEDGER_CONFLICT');
        draft.audit.push(row);
        draft.payments[draft.payments.indexOf(row)] = { ...row, voided: true, revision: row.revision + 1, at: new Date().toISOString() };
        return true;
      });
      setModal(null);
    });
  }

  const attendance = policy?.method === 'daily' || policy?.method === 'monthly';
  const planned = policy?.method === 'monthly' ? scheduledDays(period.start, period.end, policy.weekdays) : 0;
  const legacyAttended = summarizePayroll(shifts.filter(row => row.payroll?.method === 'monthly'), [], period, currency).days;
  const attended = (ledger?.credits.filter(row => row.method === 'monthly' && !row.voided && !row.snapshot.restDay &&
    row.currency === currency && row.snapshot.period?.start === period.start).length ?? 0) + legacyAttended;
  return <Panel>
    <SectionTitle>{t('smartLedger')}</SectionTitle>
    <StateCard loading={resource.loading} error={error || (resource.error ? t('workError') : '')} retry={data.ledger.refresh} />
    {total ? <>
      <ThemedText>{t('earned')} · {money(total.earned, currency)}</ThemedText>
      <ThemedText>{t('ledgerReceived')} · {money(total.received, currency)}</ThemedText>
      <ThemedText>{t('balance')} · {money(total.outstanding, currency)}</ThemedText>
      <ThemedText>{t('ledgerPrevious')} · {money(total.previous, currency)}</ThemedText>
      <ThemedText>{t('ledgerDue')} · {due}</ThemedText>
      {policy?.method === 'monthly' ? <ThemedText>{money(policy.amount, currency)} · {t('workedDay')} {attended}/{planned}</ThemedText> : null}
      {attendance && !credit && !legacyAttendance ? <Button tone="primary" label={t('ledgerWorked')} disabled={busy || (policy.method === 'monthly' && !planned)}
        onPress={() => policy.method === 'monthly' && !scheduledDays(today, today, policy.weekdays) ? setModal('rest') : saveCredit()} /> : null}
      {policy?.method === 'commission' ? <>
        <Field label={t('ledgerSales')} value={sale} keyboardType="decimal-pad" onChangeText={setSale} />
        <ThemedText>{policy.amount / 100}% · {money(saleAmount === null ? 0 : minorCommission(saleAmount, policy.amount), currency)}</ThemedText>
        <Button tone="primary" label={credit ? t('ledgerCorrect') : t('save')} disabled={busy || saleAmount === null || (!!credit && credit.method !== 'commission')}
          onPress={() => credit ? setModal('correction') : saveCredit()} />
      </> : null}
      {attendance && credit && credit.method === policy.method ? <Button label={t('ledgerCorrect')} disabled={busy} onPress={() => setModal('correction')} /> : null}
      {lastPayment ? <Button label={t('ledgerCorrectPayment')} disabled={busy} onPress={() => setModal('paymentCorrection')} /> : null}
      <Button label={t('ledgerPayment')} disabled={busy || outstanding <= 0n} onPress={() => openPayment('payment')} />
    </> : null}
    {modal ? <Sheet title={t(modal === 'paymentCorrection' ? 'ledgerCorrectPayment' : modal === 'rest' ? 'ledgerRest' : modal === 'correction' ? 'ledgerCorrect' : modal === 'previous' ? 'ledgerPreviousPrompt' : 'ledgerPrompt')} onClose={() => { if (!busy) setModal(null); }}>
      {modal === 'paymentCorrection' ? <Button tone="primary" label={t('save')} disabled={busy} onPress={correctPayment} /> : modal === 'rest' || modal === 'correction' ? <Button tone="primary" label={t('save')} disabled={busy}
        onPress={() => saveCredit(modal === 'rest', modal === 'correction')} /> : <>
        <Button tone="primary" label={t('ledgerFull')} disabled={busy || outstanding <= 0n} onPress={() => pay(true)} />
        <Field label={t('ledgerPartial')} value={amount} keyboardType="decimal-pad" onChangeText={setAmount} />
        <Button label={t('save')} disabled={busy || !amount} onPress={() => pay(false)} />
        <View style={layout.wrap}><Button label={t('ledgerUnpaid')} disabled={busy} onPress={() => setModal(null)} /></View>
      </>}
      <StateCard error={error} />
    </Sheet> : null}
  </Panel>;
}
