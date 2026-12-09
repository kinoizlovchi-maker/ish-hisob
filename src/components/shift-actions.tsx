import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/localization/preferences';
import { shiftEarnings } from '@/core/payroll';
import { extendShift, shiftCooldownSeconds, workedMilliseconds } from '@/core/shifts';
import type { ShiftChange } from '@/data/repositories/contracts';
import type { Shift } from '@/types/shift';

export function ShiftStartButton({ until, disabled, label, onPress }: {
  until: number; disabled: boolean; label: string; onPress: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const seconds = shiftCooldownSeconds(until, now);
  const clock = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  return <Button tone="primary" onPress={onPress} disabled={disabled || seconds > 0}
    label={seconds ? label + ' · ' + clock : label} />;
}

export function ShiftExtension({ shift, records, save, close }: {
  shift: Shift; records: readonly Shift[]; save: (change: ShiftChange) => Promise<unknown>; close: () => void;
}) {
  const { t, date, money, duration, error: translate } = useI18n();
  const [input, setInput] = useState('15');
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const minutes = /^\d{1,5}$/.test(input) ? Number(input) : 0;
  const previousEnd = shift.endedAt;
  if (!previousEnd) return null;
  const end = new Date(Date.parse(previousEnd) + minutes * 60_000);
  const proposed = { ...shift, endedAt: end.toISOString() };
  const timeOptions = { dateStyle: 'short', timeStyle: 'short' } as const;

  async function confirm(expectedEnd: string) {
    if (lock.current || minutes === 0) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      extendShift(records, shift, end, new Date());
      await save({ mode: 'extend', id: shift.id, at: end, expectedEnd });
      close();
    } catch (cause) {
      setError(translate(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <Sheet title={t('extendShift')} busy={busy} onClose={close}>
    <ThemedText>{date(shift.startedAt, timeOptions)} — {date(previousEnd, timeOptions)}</ThemedText>
    <View style={layout.wrap}>
      {[15, 30, 60, 90, 120].map(value => <Button key={value} label={duration(value * 60_000)}
        disabled={busy} selected={!custom && value === minutes} onPress={() => { setCustom(false); setInput(String(value)); setError(''); }} />)}
      <Button label={t('customExtension')} disabled={busy} selected={custom}
        onPress={() => { setCustom(true); setInput(''); setError(''); }} />
    </View>
    {custom ? <Field label={t('minute')} value={input} onChangeText={setInput} keyboardType="number-pad" maxLength={5} editable={!busy} /> : null}
    {minutes ? <>
      <ThemedText>{t('extendShift')} · {duration(minutes * 60_000)}</ThemedText>
      <ThemedText>{t('endTime')} · {date(end, timeOptions)}</ThemedText>
      <ThemedText>{t('worked')} · {duration(workedMilliseconds(proposed))}</ThemedText>
      <ThemedText>{t('earningsChange')} · {money(shiftEarnings(proposed) - shiftEarnings(shift), shift.payroll?.currency)}</ThemedText>
    </> : null}
    <StateCard error={error} />
    <Button tone="primary" label={t('confirm')} busy={busy} disabled={!minutes} onPress={() => void confirm(previousEnd)} />
    <Button label={t('cancel')} disabled={busy} onPress={close} />
  </Sheet>;
}
