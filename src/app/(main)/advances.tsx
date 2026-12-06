import { currencies, parseMinor } from '../../../functions/src/payroll';
import { policyPeriod } from '@/core/payroll/policy';
import { usePersonalPayroll } from '@/features/onboarding/context';
import { useOrganizationScope } from '@/features/business/scope';
import { useAuth } from '@/services/auth';
import { TestBanner } from '@/features/ads/banner';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Field, IconButton, PageHeading, Panel, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { isCalendarDate, workDate } from '@/core/datetime';
import { containsDate, sumAdvances } from '@/core/payroll';
import { useScopedWorkData } from '@/data/state/context';
import { newRecordId } from '@/data/storage/ids';
import { useTheme } from '@/hooks/use-theme';
import { useWorkDate } from '@/hooks/use-work-date';
import { useWorkRecords } from '@/hooks/use-work-records';
import { useI18n } from '@/localization/preferences';
import type { Advance } from '@/types/advance';

function minorInput(amount: number, currency: keyof typeof currencies) {
  const digits = currencies[currency];
  if (!digits) return String(amount);
  const raw = String(amount).padStart(digits + 1, '0');
  return raw.slice(0, -digits) + '.' + raw.slice(-digits);
}

interface Draft {
  id: string; editing: boolean; amount: string; note: string; date: string; currency: keyof typeof currencies;
}

export default function AdvancesScreen() {
  const theme = useTheme();
  const data = useScopedWorkData();
  const personal = usePersonalPayroll();
  const { user } = useAuth();
  const org = useOrganizationScope(user);
  const policy = org ? undefined : personal;
  const currency = policy?.currency ?? 'UZS';
  const advances = useWorkRecords(data.advances);
  const settings = useWorkRecords(data.settings);
  const { t, money, date, error: translateError } = useI18n();
  const today = useWorkDate();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const lock = useRef(false);
  const records = useMemo(() => [...(advances.data?.records ?? [])].sort((a, b) => b.date.localeCompare(a.date) ||
    b.createdAt.localeCompare(a.createdAt)), [advances.data]);
  const total = useMemo(() => sumAdvances(records.filter(item => (item.currency ?? 'UZS') === currency)), [records, currency]);
  const payday = settings.data?.current.payday ?? 5;
  const editAllowed = (advance: Advance) => !!settings.data && !settings.data.needsReview && !settings.error &&
    containsDate(policyPeriod(today, policy, payday), advance.date);
  const ready = !!advances.data && !!settings.data;

  function open(item?: Advance) {
    if (lock.current) return;
    setError('');
    setDraft(item ? { id: item.id, editing: true, amount: minorInput(item.amount, item.currency ?? 'UZS'), note: item.note, date: item.date, currency: item.currency ?? 'UZS' }
      : { id: newRecordId(), editing: false, amount: '', note: '', date: today, currency });
  }

  async function save() {
    if (!draft || lock.current) return;
    const current = workDate();
    if (!isCalendarDate(draft.date)) { setError(t('badDates')); return; }
    if (draft.date > current) { setError(t('dateFuture')); return; }
    const period = policyPeriod(current, policy, payday);
    if (!containsDate(period, draft.date)) { setError(t('dateLocked')); return; }
    const amount = parseMinor(draft.amount, draft.currency, Number.MAX_SAFE_INTEGER);
    if (amount === null) { setError(t('validAmount')); return; }
    lock.current = true;
    setBusy(true);
    try {
      await data.saveAdvance({ mode: draft.editing ? 'edit' : 'add', id: draft.id, amount: String(amount), note: draft.note, date: draft.date,
        currency: draft.currency, startDay: policy?.startDay });
      setDraft(undefined);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function remove(item: Advance) {
    if (!editAllowed(item) || lock.current) return;
    setConfirming(true);
    Alert.alert(t('remove'), t('removeAdvance'), [
      { text: t('cancel'), style: 'cancel', onPress: () => setConfirming(false) },
      { text: t('remove'), style: 'destructive', onPress: () => {
        setConfirming(false);
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        void data.saveAdvance({ mode: 'remove', id: item.id, startDay: policy?.startDay }).catch(cause => Alert.alert(t('workError'), translateError(cause)))
          .finally(() => { lock.current = false; setBusy(false); });
      } },
    ]);
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[layout.canvas, { backgroundColor: theme.background }]}>
      <FlatList data={records} keyExtractor={item => item.id} initialNumToRender={8}
        contentContainerStyle={layout.content} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<View style={layout.section}>
          <PageHeading title={t('advances')} />
          <StateCard loading={!ready} error={advances.error || settings.error ? t('workError') : ''} retry={data.refresh} />
          {advances.data ? <Panel style={{ backgroundColor: theme.hero, borderColor: theme.hero }}>
            <View style={layout.row}><Wallet size={20} color={theme.heroMuted} /><ThemedText type="smallBold" themeColor="heroMuted">{t('advanceTotal')}</ThemedText></View>
            <ThemedText themeColor="heroText" style={styles.total}>{money(total, currency)}</ThemedText>
          </Panel> : null}
          <Button tone="primary" label={t('addAdvance')} icon={<Plus size={18} color="#fff" />}
            disabled={!ready || settings.data?.needsReview || !!settings.error || !!advances.error || busy} onPress={() => open()} />
          {advances.data?.recovery.length || settings.data?.needsReview ? <Badge label={t('recovery')} /> : null}
          <TestBanner hidden={!!draft || busy || confirming} />
          <SectionTitle>{t('advanceHistory')}</SectionTitle>
        </View>}
        ListEmptyComponent={advances.data ? <StateCard empty={t('emptyAdvances')} /> : undefined}
        renderItem={({ item }) => (
          <Panel>
            <View style={layout.between}>
              <View style={layout.grow}><ThemedText style={styles.amount}>{money(item.amount, item.currency)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{date(item.date)}</ThemedText></View>
              <View style={layout.wrap}>
                <IconButton label={t('edit')} disabled={!editAllowed(item) || busy} onPress={() => open(item)}><Pencil size={17} color={theme.accent} /></IconButton>
                <IconButton label={t('remove')} disabled={!editAllowed(item) || busy} onPress={() => remove(item)}><Trash2 size={17} color={theme.danger} /></IconButton>
              </View>
            </View>
            {item.note ? <ThemedText type="small">{item.note}</ThemedText> : null}
            {!editAllowed(item) ? <ThemedText type="small" themeColor="textSecondary">{t('dateLocked')}</ThemedText> : null}
          </Panel>
        )}
      />
      {draft ? <Sheet title={t(draft.editing ? 'editAdvance' : 'addAdvance')} busy={busy} onClose={() => setDraft(undefined)}>
        <Field label={t('amount')} value={draft.amount} onChangeText={amount => setDraft({ ...draft, amount })} keyboardType="decimal-pad" editable={!busy} />
        <Field label={t('date')} value={draft.date} placeholder="YYYY-MM-DD" onChangeText={date => setDraft({ ...draft, date })}
          maxLength={10} autoCorrect={false} editable={!busy} />
        <Field label={t('note')} value={draft.note} onChangeText={note => setDraft({ ...draft, note })} maxLength={500} multiline editable={!busy} />
        <StateCard error={error} />
        <Button tone="primary" label={t('save')} busy={busy} onPress={() => void save()} />
      </Sheet> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  total: { fontSize: 34, lineHeight: 42, fontWeight: '800', fontVariant: ['tabular-nums'] },
  amount: { fontSize: 21, lineHeight: 27, fontWeight: '800' },
});
