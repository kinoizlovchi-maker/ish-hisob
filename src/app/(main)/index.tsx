import { payrollFailure } from '@/core/payroll/errors';
import { LedgerPanel } from '@/features/payroll/ledger-panel';
import { parseMinor } from '../../../functions/src/payroll';
import { policyPeriod, snapshotFor } from '@/core/payroll/policy';
import { useOrganizationScope } from '@/features/business/scope';
import { usePersonalPayroll } from '@/features/onboarding/context';
import { RenderBoundary } from '@/features/onboarding/render-boundary';
import { track } from '@/features/telemetry/runtime';
import { router } from 'expo-router';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, UserRound } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BrandMark } from '@/components/brand-mark';
import { ShiftDetail } from '@/components/shift-detail';
import { ShiftRecovery } from '@/components/shift-recovery';
import { ShiftTimer } from '@/components/shift-timer';
import { SyncBadge } from '@/components/sync-badge';
import { Badge, Button, Field, IconButton, PageHeading, Panel, Screen, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { calendarDate, calendarParts, daysInMonth, workDate, workInstant, workTime } from '@/core/datetime';
import { calendarMonth, summarizePayroll } from '@/core/payroll';
import { activeShift, shiftStatus, ShiftOverlapError, shiftCooldownUntil, validateShiftStart } from '@/core/shifts';
import { workplaceSnapshot } from '@/core/shifts/gps';
import { canStartShift, gpsEnabled } from '@/config/location';
import { useScopedWorkData } from '@/data/state/context';
import { newRecordId } from '@/data/storage/ids';
import { useTheme } from '@/hooks/use-theme';
import { useWorkDate } from '@/hooks/use-work-date';
import { useWorkRecords } from '@/hooks/use-work-records';
import { useWorkplaceLabel } from '@/hooks/use-workplace-label';
import { getWorkplace } from '@/lib/workplaceStorage';
import { useI18n } from '@/localization/preferences';
import { useAuth } from '@/services/auth';
import { readFreshLocation } from '@/services/location';
import { ShiftStartButton, ShiftExtension, VariableAmountEditor } from '@/components/shift-actions';
import type { Shift } from '@/types/shift';

const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export default function HomeRoute() {
  return <RenderBoundary stage="home"><HomeScreen /></RenderBoundary>;
}

function HomeScreen() {
  const theme = useTheme();
  const { t, date, money: formatMoney, duration, error: translateError } = useI18n();
  const auth = useAuth();
  const data = useScopedWorkData();
  const organization = useOrganizationScope(auth.user);
  const personal = usePersonalPayroll();
  const policy = organization ? undefined : personal;
  const startAllowed = canStartShift(!!organization);
  const currency = policy?.currency ?? 'UZS';
  const money = (value: bigint | number) => formatMoney(value, currency);
  const [variable, setVariable] = useState('');
  const today = useWorkDate();
  const shifts = useWorkRecords(data.shifts);
  const advances = useWorkRecords(data.advances);
  const settings = useWorkRecords(data.settings);
  const payday = settings.data?.current.payday ?? 5;
  const workplace = useWorkRecords(data.workplace);
  const { label } = useWorkplaceLabel();
  const [selectedDay, selectDay] = useState<string | null>(null);
  const day = selectedDay ?? today;
  const { year, month } = calendarParts(day);
  const summary = useMemo(() => summarizePayroll(shifts.data?.records ?? [], advances.data?.records ?? [], calendarMonth(year, month), currency),
    [shifts.data, advances.data, year, month, currency]);
  const shiftRecords = shifts.data?.records;
  const indexed = useMemo(() => {
    const rows = new Map<string, NonNullable<typeof shiftRecords>[number][]>();
    for (const record of shiftRecords ?? []) {
      const key = workDate(new Date(record.startedAt));
      const group = rows.get(key) ?? [];
      group.push(record);
      rows.set(key, group);
    }
    return rows;
  }, [shiftRecords]);
  const records = shiftRecords ?? [];
  const active = activeShift(records);
  const attendanceMode = policy?.method === 'daily' || policy?.method === 'monthly' || policy?.method === 'commission';
  const ledger = useWorkRecords(data.ledger);
  const status = shiftStatus(records, today);
  const cooldownUntil = active ? 0 : shiftCooldownUntil(records);
  const ready = !!shifts.data && !!advances.data;
  const first = calendarDate(year, month, 1);
  const offset = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const totalCells = Math.ceil((offset + daysInMonth(year, month)) / 7) * 7;

  const [picker, setPicker] = useState<{ mode: 'start' | 'end'; id: string } | null>(null);
  const [initial, setInitial] = useState(() => new Date());
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [modified, setModified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gpsChecking, setGpsChecking] = useState(false);
  const [formError, setFormError] = useState('');
  const [conflictShift, setConflictShift] = useState<Shift | null>(null);
  const pending = useRef(false);
  const [variableEdit, setVariableEdit] = useState<Shift | null>(null);
  const [extension, setExtension] = useState<Shift | null>(null);

  function resetTime() {
    const now = new Date();
    const [hh, mm] = workTime(now).split(':');
    setInitial(now);
    setHours(hh);
    setMinutes(mm);
    setModified(false);
    setFormError('');
  }

  function openPicker() {
    if (!active && !startAllowed) return;
    resetTime();
    setVariable('');
    setPicker(active ? { mode: 'end', id: active.id } : {mode: 'start', id: newRecordId()});
  }

  async function confirmTime(fromNow = false) {
    if (!picker || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFormError('');
    try {
      if (!fromNow && modified && (!hours || !minutes || Number(hours) > 23 || Number(minutes) > 59)) { setFormError(t('badTime')); return; }
      const selected = fromNow ? new Date() : modified ? workInstant(workDate(initial), hours.padStart(2, '0') + ':' + minutes.padStart(2, '0')) : initial;
      if (selected.getTime() > Date.now()) throw new Error(t('dateFuture'));
      if (picker.mode === 'start') {
        if (!startAllowed) { setFormError(t('organizationGpsBlocked')); return; }
        validateShiftStart(records, selected, new Date());
        const amount = policy?.method === 'variable' ? parseMinor(variable, currency) : undefined;
        if (amount === null) { setFormError(t('validAmount')); return; }
        const payroll = policy ? snapshotFor(policy, workDate(selected), amount) : undefined;
        let proof;
        if (gpsEnabled && policy?.gps !== false) {
          setGpsChecking(true);
          const current = await getWorkplace(data);
          if (!current) throw new Error(t('noPlace'));
          const sample = await readFreshLocation();
          const now = Date.now();
          if (workDate(selected) !== workDate(now)) throw new Error(t('badDates'));
          proof = workplaceSnapshot(sample, current, now);
        }
        await data.saveShift({ mode: 'start', id: picker.id, at: selected, workplaceSnapshot: proof, payroll });
      } else {
        await data.saveShift({ mode: 'end', id: picker.id, at: selected });
      }
      track(picker.mode === 'start' ? 'shift_started' : 'shift_completed');
      setPicker(null);
      setConflictShift(null);
    } catch (error) {
      if (!fromNow && picker.mode === 'start' && error instanceof ShiftOverlapError && error.shift.endedAt) {
        setConflictShift(error.shift);
      } else {
        setFormError(translateError(error));
      }
    } finally {
      pending.current = false;
      setGpsChecking(false);
      setBusy(false);
    }
  }

  return (
    <Screen>
      <PageHeading leading={<BrandMark />} title="IshHisob" caption={t('hello') + ', ' + (policy?.name || auth.user?.displayName || t('guest'))}
        action={<IconButton label={t('profile')} onPress={() => router.navigate('/profile')}><UserRound size={19} color={theme.accent} /></IconButton>} />
      <View style={layout.between}>
        <ThemedText type="small" themeColor="textSecondary" style={layout.grow}>{date(today, { dateStyle: 'full' })}</ThemedText>
        <SyncBadge sync={data.sync} />
      </View>
      {ready && organization ? (
        <Panel style={[styles.hero, { backgroundColor: theme.hero, borderColor: theme.hero }]}>
          <ThemedText type="smallBold" themeColor="heroMuted">{t('monthOverview')} · {date(first, { month: 'long', year: 'numeric' })}</ThemedText>
          <View>
            <ThemedText type="small" themeColor="heroMuted">{t('balance')}</ThemedText>
            <ThemedText themeColor="heroText" style={styles.balance}>{money(summary.remaining)}</ThemedText>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.metric}><ThemedText type="small" themeColor="heroMuted">{t('earned')}</ThemedText><ThemedText type="smallBold" themeColor="heroText">{money(summary.earnings)}</ThemedText></View>
            <View style={styles.metric}><ThemedText type="small" themeColor="heroMuted">{t('advanceTotal')}</ThemedText><ThemedText type="smallBold" themeColor="heroText">{money(summary.advancesTotal)}</ThemedText></View>
          </View>
        </Panel>
      ) : null}
      <StateCard loading={!ready && (shifts.loading || advances.loading)} error={shifts.error || advances.error ? t(payrollFailure(new Error(shifts.errorCode ?? advances.errorCode ?? 'LOCAL_STORAGE'))) : ''} retry={() => data.refresh(gpsEnabled)} />
      {!organization && ready ? <LedgerPanel data={data} shifts={records} advances={advances.data?.records ?? []} policy={policy} today={today} period={policy?.method === 'daily' ? { start: today, end: today } : policyPeriod(today, policy, payday)} payday={payday} /> : null}
      {(!attendanceMode || active) ? <Panel>
        <View style={layout.between}>
          <View style={[layout.row, layout.grow]}><Clock3 size={19} color={theme.accent} /><SectionTitle>{t('shift')}</SectionTitle></View>
          <Badge active={!!active} label={t(active ? 'active' : status === 'completed' ? 'shiftDone' : 'noShift')} />
        </View>
        {active ? <ShiftTimer startedAt={active.startedAt} /> : null}
        {gpsEnabled ? <View style={layout.row}>
          <MapPin size={17} color={theme.accent} />
          <View style={layout.grow}>
            <ThemedText type="smallBold">{workplace.data?.current ? label.name || t('workPlace') : t('noPlace')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t(gpsChecking ? 'gpsChecking' : 'gpsReady')}</ThemedText>
          </View>
        </View> : null}
        {!active && !startAllowed ? <ThemedText type="small" themeColor="textSecondary">{t('organizationGpsBlocked')}</ThemedText> : null}
        <ShiftStartButton key={cooldownUntil} onPress={openPicker} disabled={(!active && !startAllowed) || !shifts.data || !!shifts.error}
          until={cooldownUntil} label={t(active ? 'shiftEnd' : 'shiftStart')} />
      </Panel> : null}
      <Panel>
        <View style={layout.row}><CalendarDays size={18} color={theme.accent} /><SectionTitle>{t('calendar')}</SectionTitle></View>
        <View style={layout.between}>
          <IconButton label={t('previousMonth')} onPress={() => selectDay(calendarDate(year, month - 1, 1))}><ChevronLeft size={19} color={theme.text} /></IconButton>
          <ThemedText type="smallBold" style={styles.month}>{date(first, { month: 'long', year: 'numeric' })}</ThemedText>
          <IconButton label={t('nextMonth')} onPress={() => selectDay(calendarDate(year, month + 1, 1))}><ChevronRight size={19} color={theme.text} /></IconButton>
        </View>
        <View style={styles.grid}>
          {weekdays.map(key => <View key={key} style={styles.cell}><ThemedText type="small" themeColor="textSecondary">{t(key)}</ThemedText></View>)}
          {Array.from({ length: totalCells }, (_, index) => {
            const number = index - offset + 1;
            if (number < 1 || number > daysInMonth(year, month)) return <View key={index} style={styles.cell} />;
            const key = calendarDate(year, month, number);
            const entries = indexed.get(key);
            const current = entries?.some(record => record.endedAt === null);
            const hasWork = !!entries?.length || ledger.data?.credits.some(row => row.date === key && !row.voided);
            const label = t(current ? 'active' : hasWork ? 'workedDay' : 'noShift');
            return (
              <Pressable key={key} accessibilityRole="button" accessibilityLabel={date(key) + ', ' + label}
                accessibilityState={{ selected: day === key }} onPress={() => selectDay(key)}
                style={[styles.cell, styles.day, { backgroundColor: day === key ? theme.accentSurface : 'transparent',
                  borderColor: key === today ? theme.accent : 'transparent' }]}>
                <ThemedText type={day === key || hasWork ? 'smallBold' : 'small'} themeColor={hasWork ? 'actionText' : 'textSecondary'}>{number}</ThemedText>
                <View style={[styles.dot, { backgroundColor: current ? theme.accent : hasWork ? theme.textSecondary : theme.border }]} />
              </Pressable>
            );
          })}
        </View>
        <View style={layout.wrap}>
          <Legend label={t('workedDay')} color={theme.textSecondary} />
          <Legend label={t('noShift')} color={theme.border} />
          <Legend label={t('active')} color={theme.accent} />
        </View>
      </Panel>
      <Panel>
        <SectionTitle>{date(day, { dateStyle: 'long' })}</SectionTitle>
        {ledger.data?.credits.filter(row => row.date === day && !row.voided).map(row => <ThemedText key={row.id}>{t(row.method === 'commission' ? 'ledgerSales' : 'workedDay')} · {formatMoney(row.amount, row.currency)}</ThemedText>)}
        {indexed.get(day)?.length ? indexed.get(day)?.map(shift => <View key={shift.id} style={layout.section}><ShiftDetail shift={shift} earnings={summarizePayroll(indexed.get(day) ?? [], [], { start: day, end: day }, shift.payroll?.currency).earningsByShift.get(shift.id)} />{!organization && shift.endedAt && workDate(Date.parse(shift.endedAt)) === today ? <>
          <Button label={t('extendShift')} onPress={() => setExtension(shift)} />
          {data.canAdjustVariableAmount && shift.payroll?.method === 'variable' ? <Button label={t('variableAmountEdit')} onPress={() => setVariableEdit(shift)} /> : null}
        </> : null}</View>) :
          <ThemedText type="small" themeColor="textSecondary">{t('noShift')}</ThemedText>}
        {ready ? <ThemedText type="small" themeColor="textSecondary">{t('worked')} · {duration(summary.workedMs)}</ThemedText> : null}
      </Panel>
      <ShiftRecovery entries={shifts.data?.recovery ?? []} />
      {picker && !conflictShift ? (
        <Sheet title={t(picker.mode === 'start' ? 'startTime' : 'endTime')} busy={busy} onClose={() => setPicker(null)}>
          {picker.mode === 'start' && policy?.method === 'variable' ? <Field label={t('amount') + ' · ' + currency} value={variable}
            maxLength={20} keyboardType="decimal-pad" onChangeText={setVariable} /> : null}
          <ThemedText type="small" themeColor="textSecondary">{date(initial, { dateStyle: 'long' })}</ThemedText>
          <View style={layout.row}>
            <View style={layout.grow}><Field label={t('hour')} value={hours} onChangeText={value => { setHours(value.replace(/\D/g, '')); setModified(true); }}
              maxLength={2} keyboardType="number-pad" editable={!busy} /></View>
            <View style={layout.grow}><Field label={t('minute')} value={minutes} onChangeText={value => { setMinutes(value.replace(/\D/g, '')); setModified(true); }}
              maxLength={2} keyboardType="number-pad" editable={!busy} /></View>
          </View>
          <Button label={t('now')} disabled={busy} onPress={resetTime} />
          <StateCard error={formError} />
          <Button label={t(gpsChecking ? 'gpsChecking' : 'save')} tone="primary" busy={busy} onPress={() => void confirmTime()} />
        </Sheet>
      ) : null}
      {conflictShift?.endedAt ? <Sheet title={t('shiftConflictTitle')} busy={busy} onClose={() => { setConflictShift(null); setPicker(null); }}>
        <ThemedText>{t('shiftOverlapPrompt').replace('{start}', workTime(Date.parse(conflictShift.startedAt))).replace('{end}', workTime(Date.parse(conflictShift.endedAt)))}</ThemedText>
        <StateCard error={formError} />
        <Button tone="primary" label={t('startFromNow')} busy={busy} onPress={() => void confirmTime(true)} />
        <Button label={t('cancel')} disabled={busy} onPress={() => { setConflictShift(null); setPicker(null); }} />
      </Sheet> : null}
      {variableEdit ? <VariableAmountEditor shift={variableEdit} save={data.adjustVariableAmount} close={() => setVariableEdit(null)} /> : null}
      {extension ? <ShiftExtension shift={extension} records={records} save={data.saveShift} close={() => setExtension(null)} /> : null}
    </Screen>
  );
}

function Legend({ label, color }: { label: string; color: string }) {
  return <View style={styles.legend}>
    <View style={[styles.dot, { backgroundColor: color }]} />
    <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
  </View>;
}

HomeScreen.displayName = 'HomeScreen';

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  hero: { padding: 20, gap: 16 },
  balance: { fontSize: 34, lineHeight: 41, fontWeight: '800', letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  heroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  metric: { flexGrow: 1, flexBasis: 125, gap: 4 },
  month: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', minHeight: 27, alignItems: 'center', justifyContent: 'center' },
  day: { minHeight: 44, borderRadius: 9, borderWidth: 1, paddingVertical: 4, gap: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
