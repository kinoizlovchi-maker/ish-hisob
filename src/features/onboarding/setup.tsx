import { useRef, useState } from 'react';
import { View } from 'react-native';
import { currencies, methods, parseMinor } from '../../../functions/src/payroll';
import { Badge, Button, Field, PageHeading, Panel, Screen, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { workDate } from '@/core/datetime';
import { estimatePayroll, policyPeriod, type PayrollPolicy } from '@/core/payroll/policy';
import { checkPosition } from '@/core/shifts/gps';
import { newRecordId } from '@/data/storage/ids';
import type { WorkData } from '@/data/state';
import { useWorkRecords } from '@/hooks/use-work-records';
import { gpsEnabled } from '@/config/location';
import { useI18n } from '@/localization/preferences';
import { readFreshLocation } from '@/services/location';
import { setupCopy } from './copy';
import { initialDraft, type SetupState } from './storage';
import { setupStepOrder, visibleSetupStep } from './steps';

SetupWizard.displayName = 'SetupWizard';

export function SetupWizard({ value, name, work, save, close }: {
  value: SetupState; name?: string | null; work: WorkData;
  save: (value: SetupState) => Promise<void>; close?: () => void;
}) {
  const { language, t, money, error: translate } = useI18n();
  const copy = setupCopy(language);
  const [draft, setDraft] = useState(() => value.draft ?? (value.policy
    ? { ...value.policy, step: 0, amount: String(value.policy.amount / 10 ** currencies[value.policy.currency]) }
    : { ...initialDraft, name: name ?? '' }));
  const [minutes, setMinutes] = useState(String(draft.minutes));
  const [startDay, setStartDay] = useState(String(draft.startDay));
  const [payday, setPayday] = useState(String(draft.payday));
  const [today] = useState(workDate);
  const { data: workplace, errorCode } = useWorkRecords(work.workplace);
  const gpsReady = !!workplace?.current;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const amount = draft.method === 'variable' ? 0 : parseMinor(draft.amount, draft.currency);
  const policy = { ...draft, amount: amount ?? 0 } satisfies PayrollPolicy;
  const period = policyPeriod(today, policy);
  const estimate = estimatePayroll(policy, period);
  const order = setupStepOrder(draft.method, gpsEnabled);
  const step = visibleSetupStep(draft.step, order);
  const stepIndex = order.indexOf(step);
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

  function update(patch: Partial<typeof draft>) { setDraft(current => ({ ...current, ...patch })); }
  function execute(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    void task().catch(cause => setError(translate(cause))).finally(() => { lock.current = false; setBusy(false); });
  }
  function move(direction: -1 | 1) {
    const time = Number(minutes);
    const first = Number(startDay);
    const pay = Number(payday);
    const dayValid = (number: number) => Number.isInteger(number) && number >= 1 && number <= 31;
    if (gpsEnabled && direction > 0 && step === 5 && draft.gps && !gpsReady) { setError(errorCode ? t('SECURE_WORKPLACE') + ' · SECURE_WORKPLACE' : t('noPlace')); return; }
    if (direction > 0 && ((step === 2 && amount === null) ||
        (step === 3 && (!Number.isInteger(time) || time < 1 || time > 1440 || !draft.weekdays.length)) ||
        (step === 4 && (!dayValid(first) || !dayValid(pay))))) { setError(copy('valid')); return; }
    const next = { ...draft, step: order[stepIndex + direction] ?? step,
      minutes: Number.isInteger(time) && time >= 1 && time <= 1440 ? time : draft.minutes,
      startDay: dayValid(first) ? first : draft.startDay, payday: dayValid(pay) ? pay : draft.payday };
    execute(async () => {
      await save({ ...value, draft: next });
      setDraft(next);
    });
  }

  return <Screen>
    <PageHeading title={copy('setup')} action={close ? <Button label={t('cancel')} disabled={busy} onPress={close} /> : undefined} />
    <Badge label={String(stepIndex + 1) + ' / ' + order.length} active />
    <Panel>
      {step === 0 ? <>
        <Field label={copy('name')} value={draft.name} maxLength={80} onChangeText={name => update({ name })} />
        <ThemedText>{copy('currency')}</ThemedText>
        <View style={layout.wrap}>{Object.keys(currencies).map(currency => {
          const unit = currency as keyof typeof currencies;
          return <Button key={unit} label={unit} selected={unit === draft.currency} onPress={() => update({ currency: unit })} />;
        })}</View>
      </> : null}
      {step === 1 ? <>
        <ThemedText>{copy('method')}</ThemedText>
        <View style={layout.wrap}>{methods.map(method => <Button key={method} label={copy(method)} selected={method === draft.method}
          onPress={() => update({ method })} />)}</View>
        {draft.method === 'variable' ? <ThemedText>{copy('variableHint')}</ThemedText> : null}
      </> : null}
      {step === 2 ? <Field label={t('amount') + ' · ' + draft.currency} value={draft.amount} maxLength={20} keyboardType="decimal-pad" onChangeText={amount => update({ amount })} /> : null}
      {step === 3 ? <>
        <ThemedText>{copy('schedule')}</ThemedText>
        <View style={layout.wrap}>{[1, 2, 3, 4, 5, 6, 0].map(day => <Button key={day} label={t(weekdays[day])} selected={draft.weekdays.includes(day)}
          onPress={() => update({ weekdays: draft.weekdays.includes(day) ? draft.weekdays.filter(item => item !== day) : [...draft.weekdays, day] })} />)}</View>
        <Field label={copy('minutes')} value={minutes} maxLength={4} keyboardType="number-pad" onChangeText={setMinutes} />
      </> : null}
      {step === 4 ? <>
        <Field label={copy('startDay')} value={startDay} maxLength={2} keyboardType="number-pad" onChangeText={setStartDay} />
        <Field label={copy('payday')} value={payday} maxLength={2} keyboardType="number-pad" onChangeText={setPayday} />
      </> : null}
      {gpsEnabled && step === 5 ? <>
        <Button label={copy('gps')} selected={draft.gps} onPress={() => update({ gps: true })} />
        <Button label={copy('noGps')} selected={!draft.gps} onPress={() => update({ gps: false })} />
        {draft.gps ? <Button label={t('setLocation')} busy={busy} onPress={() => execute(async () => {
          await work.saveWorkplace(newRecordId(), checkPosition(await readFreshLocation(), Date.now()));
        })} /> : null}
        {draft.gps && gpsReady ? <ThemedText accessibilityLiveRegion="polite">{copy('gpsReady')}</ThemedText> : null}
      </> : null}
      {step === 6 ? <>
        <ThemedText>{draft.name || t('guest')} · {draft.currency} · {copy(draft.method)}</ThemedText>
        <ThemedText>{period.start} — {period.end} · {copy('payday')} {policy.payday}</ThemedText>
        {draft.method === 'monthly' ? <ThemedText>{copy('monthlyPolicy')}</ThemedText> : null}
        {draft.method === 'variable' ? <ThemedText>{copy('variableHint')}</ThemedText> :
          <ThemedText type="smallBold">{copy('estimate')} · {money(estimate ?? 0n, draft.currency)}</ThemedText>}
      </> : null}
    </Panel>
    <StateCard error={error} />
    {step > 0 ? <Button label={copy('back')} disabled={busy} onPress={() => move(-1)} /> : null}
    <Button tone="primary" busy={busy} label={step === 6 ? copy('confirm') : copy('next')} onPress={() => {
      if (step < 6) { move(1); return; }
      if (amount === null) { setError(copy('valid')); return; }
      execute(async () => {
        const { step: _step, amount: _amount, ...settings } = draft;
        await save({ version: 1, completed: true, policy: { ...settings, amount } });
        close?.();
      });
    }} />
  </Screen>;
}
