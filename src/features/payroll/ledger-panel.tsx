import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { parseMinor, scheduledDays } from '../../../functions/src/payroll';
import { Button, Field, Panel, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { payrollFailure } from '@/core/payroll/errors';
import { workDate } from '@/core/datetime';
import { ledgerSummary, minorCommission, parseCommissionSales, paymentPeriod } from '@/core/payroll/ledger';
import { recordCredit, recordPayment } from '@/core/payroll/operations';
import type { PayrollPolicy } from '@/core/payroll/policy';
import { summarizePayroll, type DateRange } from '@/core/payroll';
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
  const [modal, setModal] = useState<'payment' | 'previous' | 'today' | 'rest' | 'correction' | 'paymentCorrection' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const attemptedReminder = useRef('');
  const paymentId = useRef('');
  const lastPayment = ledger?.payments.filter(row => row.currency === currency && !row.voided).at(-1);
  const credit = ledger?.credits.find(row => row.date === today && !row.voided);
  const legacyAttendance = shifts.some(row => row.endedAt && (row.payroll?.method === 'daily' || row.payroll?.method === 'monthly') && workDate(Date.parse(row.startedAt)) === today);
  const saleAmount = parseCommissionSales(sale, currency);
  const due = paymentPeriod(today, policy?.paymentSchedule ?? { frequency: policy?.method === 'daily' ? 'daily' : 'monthly', payday: policy?.payday ?? payday }).end;
  const previous = total?.previous ?? 0n;
  const outstanding = total?.outstanding ?? 0n;

  useEffect(() => {
    if (resource.error) payrollFailure(new Error(resource.error), 'ledger-load');
  }, [resource.error]);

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
    }).catch(error => setError(t(payrollFailure(error, 'reminder'))));
  }, [busy, currency, data, due, ledger, modal, outstanding, policy?.method, previous, t, today]);

  async function perform(stage: 'attendance' | 'commission' | 'payment', operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError('');
    try { await operation(); }
    catch (failure) {
      setError(t(payrollFailure(failure, stage)));
    }
    finally { lock.current = false; setBusy(false); }
  }

  function saveCredit(restDay = false, correcting = false) {
    void perform(policy?.method === 'commission' ? 'commission' : 'attendance', async () => {
      if (!policy || (policy.method !== 'daily' && policy.method !== 'monthly' && policy.method !== 'commission')) throw new Error('SCHEDULE');
      const at = new Date().toISOString();
      const method = policy.method;
      let committed = false;
      await data.changeLedger(async (draft, readRecords) => {
        const source = !correcting && method !== 'commission' ? await readRecords() : undefined;
        if (correcting && !credit) throw new Error('LEDGER_CONFLICT');
        committed = recordCredit(draft, policy, today, at, source?.shifts ?? [], {
          sales: saleAmount, restDay, expectedRevision: correcting ? credit?.revision : undefined,
        });
        return committed;
      });
      setModal(null);
      if (committed && method === 'daily' && !correcting) openPayment('today');
    });
  }

  function openPayment(kind: 'payment' | 'previous' | 'today') {
    paymentId.current = newRecordId(); setAmount(''); setModal(kind);
  }

  function pay(full: boolean) {
    void perform('payment', async () => {
      const id = paymentId.current;
      const limit = modal === 'previous' ? previous : modal === 'today' ? total?.currentOutstanding ?? 0n : outstanding;
      const value = full ? Number(limit) : parseMinor(amount, currency);
      if (value === null || !Number.isSafeInteger(value) || value <= 0) throw new Error('AMOUNT');
      if (BigInt(value) > limit || BigInt(value) > outstanding) throw new Error('EXCEEDS_BALANCE');
      const at = new Date().toISOString();
      if (workDate(Date.parse(at)) !== today) throw new Error('DATE_CHANGED');
      await data.changeLedger(async (draft, readRecords) => {
        if (draft.payments.some(row => row.id === id)) return false;
        return recordPayment(draft, { id, currency, amount: value, at }, await readRecords(), period,
          modal === 'previous' || modal === 'today' ? modal : 'all');
      });
      setModal(null);
    });
  }

  function correctPayment() {
    if (!lastPayment) return;
    void perform('payment', async () => {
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
    <StateCard loading={resource.loading} error={error || (resource.error ? t(payrollFailure(resource.errorCode === 'LOCAL_STORAGE' ? new Error(resource.error) : new Error(resource.errorCode ?? resource.error))) : '')} retry={data.ledger.refresh} />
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
        <ThemedText>{(credit?.method === 'commission' ? credit.snapshot.rate : policy.amount) / 100}% · {money(saleAmount === null ? 0 : minorCommission(saleAmount, credit?.method === 'commission' ? credit.snapshot.rate : policy.amount), currency)}</ThemedText>
        {sale.trim() && saleAmount === null ? <StateCard error={t('payrollInvalidAmount')} /> : null}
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
