import { ledgerSummary, paymentPeriod } from '@/core/payroll/ledger';
import { estimatePayroll, policyPeriod } from '@/core/payroll/policy';
import { setupCopy } from '@/features/onboarding/copy';
import { usePersonalPayroll } from '@/features/onboarding/context';
import { useOrganizationScope } from '@/features/business/scope';
import { useAuth } from '@/services/auth';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { TestBanner } from '@/features/ads/banner';
import { useEntitlement } from '@/features/billing/use-entitlement';
import { canUsePaidFeatures } from '@/features/billing/model';
import { payrollTable } from '@/features/reports/report';
import { shareReport } from '@/features/reports/share';
import { Platform, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ShiftDetail } from '@/components/shift-detail';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Field, IconButton, PageHeading, Panel, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { addCalendarDays, calendarParts, isCalendarDate, workDate } from '@/core/datetime';
import { calendarMonth, containsDate, summarizePayroll, type DateRange } from '@/core/payroll';
import { useScopedWorkData } from '@/data/state/context';
import { useTheme } from '@/hooks/use-theme';
import { useWorkDate } from '@/hooks/use-work-date';
import { useWorkRecords } from '@/hooks/use-work-records';
import { useI18n } from '@/localization/preferences';
import type { Shift } from '@/types/shift';

export default function EarningsScreen() {
  const theme = useTheme();
  const { t, date, money: formatMoney, duration, locale, language } = useI18n();
  const data = useScopedWorkData();
  const { user } = useAuth();
  const org = useOrganizationScope(user);
  const personal = usePersonalPayroll();
  const policy = org ? undefined : personal;
  const [selectedCurrency, selectCurrency] = useState<'UZS' | 'USD' | 'EUR'>();
  const currency = selectedCurrency ?? policy?.currency ?? 'UZS';
  const money = (value: bigint | number) => formatMoney(value, currency);
  const today = useWorkDate();
  const entitlement = useEntitlement();
  const canExport = !org || canUsePaidFeatures(entitlement.data ?? null);
  const [reportError, setReportError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const shifts = useWorkRecords(data.shifts);
  const advances = useWorkRecords(data.advances);
  const settings = useWorkRecords(data.settings);
  const [anchor, setAnchor] = useState<string>();
  const ledger = useWorkRecords(data.ledger);
  const [rangeMode, setRangeMode] = useState<'period' | 'daily' | 'weekly' | 'monthly'>('period');
  const [weekly, setWeekly] = useState(false);
  const [filter, setFilter] = useState<DateRange>();
  const [draft, setDraft] = useState<DateRange>();
  const [filterError, setFilterError] = useState(false);
  const [active, setActive] = useState<Shift>();
  const payday = settings.data?.current.payday ?? 5;
  const current = policyPeriod(today, policy, payday);
  const period = useMemo(() => policyPeriod(anchor ?? today, policy, payday), [anchor, today, payday, policy]);
  const estimate = policy && currency === policy.currency && period.start === current.start ? estimatePayroll(policy, period) : null;
  const focus = anchor ?? today;
  const month = calendarParts(focus);
  const range = useMemo(() => filter ?? (rangeMode === 'daily' ? { start: focus, end: focus }
    : rangeMode === 'weekly' ? paymentPeriod(focus, { frequency: 'weekly', payday: 0 })
    : rangeMode === 'monthly' ? calendarMonth(month.year, month.month) : period), [filter, focus, month.month, month.year, period, rangeMode]);
  const combined = useMemo(() => !org && ledger.data ? ledgerSummary(ledger.data, shifts.data?.records ?? [], advances.data?.records ?? [], range, currency) : null,
    [advances.data, currency, ledger.data, org, range, shifts.data]);
  const credits = !org ? ledger.data?.credits.filter(row => !row.voided && row.currency === currency && containsDate(range, row.date)) ?? [] : [];
  const payments = !org ? ledger.data?.payments.filter(row => !row.voided && row.currency === currency && containsDate(range, workDate(Date.parse(row.at)))) ?? [] : [];
  const summary = useMemo(() => summarizePayroll(shifts.data?.records ?? [], advances.data?.records ?? [], range, currency),
    [shifts.data, advances.data, range, currency]);
  const earnings = combined?.earned ?? summary.earnings;
  const days = combined?.days ?? summary.days;
  const history = useMemo(() => (shifts.data?.records ?? [])
    .filter(record => record.endedAt !== null && (record.payroll?.currency ?? 'UZS') === currency && containsDate(range, workDate(new Date(record.startedAt))))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt)), [shifts.data, range, currency]);
  const ready = !!shifts.data && !!advances.data && !!settings.data && (!!org || !!ledger.data);
  const failed = !!(shifts.error || advances.error || settings.error || (!org && ledger.error));
  const issueCount = (shifts.data?.recovery.length ?? 0) + (advances.data?.recovery.length ?? 0);

  async function exportReport(format: 'pdf' | 'xlsx') {
    if (!ready || exporting || !canExport || (!org && !ledger.data)) return;
    setExporting(true);
    setReportError(false);
    try {
      await shareReport(format, payrollTable(shifts.data?.records ?? [], advances.data?.records ?? [], range, {
        title: t('earnings'), date: t('date'), start: t('startTime'), end: t('endTime'), rate: t('rate'),
        earned: t('earned'), advances: t('advances'), balance: t('balance'), worked: t('worked'), shifts: t('ledger'), amount: t('amount'), note: t('note'),
      }, locale, currency, !org && ledger.data ? { ledger: ledger.data, paymentLabel: t('ledgerReceived'), creditLabel: t('workedDay'), previousLabel: t('ledgerPrevious') } : undefined));
    } catch { setReportError(true); } finally { setExporting(false); }
  }

  function move(direction: -1 | 1) {
    setAnchor(direction === -1 ? addCalendarDays(range.start, -1) : addCalendarDays(range.end, 1));
    setFilter(undefined);
  }

  function saveFilter() {
    if (!draft) return;
    if (!isCalendarDate(draft.start) || !isCalendarDate(draft.end) || draft.start > draft.end) {
      setFilterError(true);
      return;
    }
    setFilter(draft);
    setDraft(undefined);
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[layout.canvas, { backgroundColor: theme.background }]}>
      <FlatList
        data={ready ? history : []}
        keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={layout.content}
        initialNumToRender={8}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={t('shiftDetails') + ', ' + date(item.startedAt)} onPress={() => setActive(item)}>
            <Panel style={layout.between}>
              <View style={layout.grow}>
                <ThemedText type="smallBold">{date(item.startedAt)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {date(item.startedAt, { timeStyle: 'short' })} → {date(item.endedAt ?? item.startedAt,
                    workDate(new Date(item.startedAt)) === workDate(new Date(item.endedAt ?? item.startedAt))
                      ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' })}
                </ThemedText>
              </View>
              <ThemedText type="smallBold" themeColor="actionText">{money(summary.earningsByShift.get(item.id) ?? 0n)}</ThemedText>
            </Panel>
          </Pressable>
        )}
        ListHeaderComponent={<View style={layout.section}>
          <PageHeading title={t('earnings')} caption={t('period')}
            action={<IconButton label={t('filter')} onPress={() => { setFilterError(false); setDraft(range); }}><SlidersHorizontal size={18} color={theme.accent} /></IconButton>} />
          <Panel>
            <View style={layout.between}>
              <IconButton label={t('previousPeriod')} onPress={() => move(-1)}><ChevronLeft size={18} color={theme.text} /></IconButton>
              <ThemedText type="smallBold" style={[layout.grow, styles.center]}>{date(range.start, { dateStyle: 'short' })} – {date(range.end, { dateStyle: 'short' })}</ThemedText>
              <IconButton label={t('nextPeriod')} onPress={() => move(1)} disabled={range.end >= today}><ChevronRight size={18} color={theme.text} /></IconButton>
            </View>
            <View style={layout.wrap}>{(['period', 'daily', 'weekly', 'monthly'] as const).map(mode => <Button key={mode}
              label={mode === 'weekly' ? t('ledgerWeekly') : mode === 'period' ? t('period') : setupCopy(language)(mode)}
              selected={!filter && mode === rangeMode} onPress={() => { setFilter(undefined); setRangeMode(mode); }} />)}</View>
            {filter ? <Badge active label={date(range.start, { dateStyle: 'short' }) + ' – ' + date(range.end, { dateStyle: 'short' })} /> : null}
          </Panel>
          {!org ? <View style={layout.wrap}>{(['UZS', 'USD', 'EUR'] as const).map(unit => <Button key={unit} label={unit} selected={unit === currency} onPress={() => selectCurrency(unit)} />)}</View> : null}
          <StateCard loading={!ready && !failed} error={failed ? t('workError') : ''} retry={() => { void data.refresh(); if (!org) void data.ledger.refresh(); }} />
          {settings.data?.needsReview || issueCount ? <Badge label={t('recovery')} /> : null}
          {ready ? <>
            <Panel style={{ backgroundColor: theme.hero, borderColor: theme.hero }}>
              <ThemedText type="smallBold" themeColor="heroMuted">{t('balance')}</ThemedText>
              <ThemedText themeColor="heroText" style={styles.balance}>{money(combined?.currentOutstanding ?? summary.remaining)}</ThemedText>
            </Panel>
            <Panel>
              <Stat label={t('earned')} value={money(earnings)} />
              {combined ? <>
                <Stat label={t('ledgerReceived')} value={money(combined.received)} />
                <Stat label={t('ledgerPrevious')} value={money(combined.previous)} />
                <Stat label={t('workedDay')} value={String(credits.filter(row => row.method !== 'commission' && !row.snapshot.restDay).length)} />
              </> : null}
              {estimate !== null ? <Stat label={setupCopy(language)('estimate')} value={money(estimate)} /> : null}
              <Stat label={t('advanceTotal')} value={money(summary.advancesTotal)} />
              <Stat label={t('worked')} value={duration(summary.workedMs)} />
              <Stat label={t('days')} value={String(days)} />
            </Panel>
            {credits.length || payments.length ? <Panel>
              <SectionTitle>{t('smartLedger')}</SectionTitle>
              {credits.map(row => <Stat key={row.id} label={row.date + ' · ' + t(row.method === 'commission' ? 'commission' : 'workedDay')} value={money(row.amount)} />)}
              {payments.map(row => <Stat key={row.id} label={date(row.at) + ' · ' + t('ledgerReceived')} value={money(row.amount)} />)}
            </Panel> : null}
            <Panel>
              <SectionTitle>{t('chart')}</SectionTitle>
              <View style={layout.wrap}>
                <Button label={t('daily')} selected={!weekly} onPress={() => setWeekly(false)} />
                <Button label={t('weekly')} selected={weekly} onPress={() => setWeekly(true)} />
              </View>
              <IncomeChart range={range} amounts={combined?.earningsByDate ?? summary.earningsByDate} weekly={weekly} currency={currency} />
            </Panel>
            {canExport ? <Panel>
              <SectionTitle>{t('reports')}</SectionTitle>
              <Stat label={t('averageDay')} value={money(days ? earnings / BigInt(days) : 0n)} />
              <View style={layout.wrap}>
                {Platform.OS !== 'web' ? <Button label="PDF" disabled={exporting} onPress={() => void exportReport('pdf')} /> : null}
                <Button label="XLSX" disabled={exporting} onPress={() => void exportReport('xlsx')} />
              </View>
              <StateCard error={reportError ? t('workError') : ''} />
            </Panel> : null}
            <TestBanner hidden={!!draft || !!active || exporting} />
            <SectionTitle>{t('ledger')}</SectionTitle>
          </> : null}
        </View>}
        ListEmptyComponent={ready ? <StateCard empty={t('emptyShifts')} /> : undefined}
      />
      {draft ? <Sheet title={t('filter')} onClose={() => setDraft(undefined)}>
        <Field label={t('from')} value={draft.start} onChangeText={value => setDraft({ ...draft, start: value })} placeholder="YYYY-MM-DD" autoCorrect={false} />
        <Field label={t('to')} value={draft.end} onChangeText={value => setDraft({ ...draft, end: value })} placeholder="YYYY-MM-DD" autoCorrect={false} />
        <StateCard error={filterError ? t('badDates') : ''} />
        <Button tone="primary" label={t('confirm')} onPress={saveFilter} />
        <Button label={t('reset')} onPress={() => { setDraft(undefined); setFilter(undefined); }} />
      </Sheet> : null}
      {active ? <Sheet title={t('shiftDetails')} onClose={() => setActive(undefined)}><ShiftDetail shift={active} earnings={summary.earningsByShift.get(active.id)} /></Sheet> : null}
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <View style={layout.between}><ThemedText type="small" themeColor="textSecondary" style={layout.grow}>{label}</ThemedText>
    <ThemedText type="smallBold" style={{ flexShrink: 1, textAlign: 'right' }}>{value}</ThemedText></View>;
}

function IncomeChart({ range, amounts, weekly, currency }: { range: DateRange; amounts: Map<string, bigint>; weekly: boolean; currency: 'UZS' | 'USD' | 'EUR' }) {
  const theme = useTheme();
  const { date, money: formatMoney, t } = useI18n();
  const money = (value: bigint) => formatMoney(value, currency);
  const [selected, setSelected] = useState<string>();
  const buckets = useMemo(() => {
    const result: { start: string; end: string; value: bigint }[] = [];
    for (let start = range.start; start <= range.end;) {
      const mondayIndex = (new Date(start + 'T12:00:00Z').getUTCDay() + 6) % 7;
      const length = weekly ? 7 - mondayIndex : 1;
      let total = 0n;
      let end = start;
      for (let index = 0; index < length; index++) {
        const day = addCalendarDays(start, index);
        if (day > range.end) break;
        total += amounts.get(day) ?? 0n;
        end = day;
      }
      result.push({ start, end, value: total });
      start = addCalendarDays(start, length);
    }
    return result;
  }, [range, amounts, weekly]);
  const max = buckets.reduce((value, entry) => entry.value > value ? entry.value : value, 1n);
  const index = buckets.findIndex(entry => entry.start === selected);
  const selectedIndex = index >= 0 ? index : buckets.length - 1;
  const highlighted = buckets[selectedIndex];
  const label = (entry: NonNullable<typeof highlighted>) =>
    date(entry.start, { day: 'numeric', month: 'short' }) + (entry.end === entry.start ? '' : ' – ' + date(entry.end, { day: 'numeric', month: 'short' }));
  return (
    <View style={layout.section}>
      {highlighted ? <View style={layout.between}>
        <IconButton label={t('previousBar')} disabled={selectedIndex <= 0} onPress={() => setSelected(buckets[selectedIndex - 1]?.start)}>
          <ChevronLeft size={17} color={theme.text} />
        </IconButton>
        <ThemedText type="smallBold" style={[layout.grow, styles.center]}>{label(highlighted)} · {money(highlighted.value)}</ThemedText>
        <IconButton label={t('nextBar')} disabled={selectedIndex >= buckets.length - 1} onPress={() => setSelected(buckets[selectedIndex + 1]?.start)}>
          <ChevronRight size={17} color={theme.text} />
        </IconButton>
      </View> : null}
      <View style={[styles.chart, { borderColor: theme.border }]}>
        {buckets.map(entry => {
          const level = Number(entry.value * 1000n / max) / 1000;
          return <Pressable key={entry.start} accessibilityRole="button" accessibilityLabel={label(entry) + ', ' + money(entry.value)}
            accessibilityState={{ selected: entry.start === highlighted?.start }} onPress={() => setSelected(entry.start)} style={styles.chartColumn}>
            <View style={[styles.bar, { height: Math.max(3, Math.round(level * 92)),
              backgroundColor: entry.start === highlighted?.start ? theme.accent : entry.value > 0n ? theme.chartBar : theme.border }]} />
          </Pressable>;
        })}
      </View>
      <View style={layout.between}>
        <ThemedText type="small" themeColor="textSecondary">{date(range.start, { day: 'numeric', month: 'short' })}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{date(range.end, { day: 'numeric', month: 'short' })}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  balance: { fontSize: 34, lineHeight: 42, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chart: { height: 105, flexDirection: 'row', gap: 2, alignItems: 'flex-end', borderBottomWidth: 1 },
  chartColumn: { flex: 1, minWidth: 0, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
});
