import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Clock3, MapPin, ShieldCheck } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Alert, Image, Linking, StyleSheet, View } from 'react-native';

import { useEntitlement } from '@/features/billing/use-entitlement';
import { canUsePaidFeatures } from '@/features/billing/model';
import { setDiagnosticConsent } from '@/features/telemetry/runtime';
import { selectOrganization, useSelectedOrganization } from '@/features/business/scope';
import { SyncStatus } from '@/components/sync-status';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Field, PageHeading, Panel, Screen, SectionTitle, Sheet, StateCard, layout } from '@/components/ui/primitives';
import { checkPosition } from '@/core/shifts/gps';
import { gpsEnabled } from '@/config/location';
import { DEFAULT_HOURLY_RATE } from '@/core/shifts';
import type { WorkplaceInput, WorkplaceRecord } from '@/data/repositories/contracts';
import { useScopedWorkData } from '@/data/state/context';
import { usePayrollEditor, usePersonalPayroll } from '@/features/onboarding/context';
import { setupCopy } from '@/features/onboarding/copy';
import { BrandMark } from '@/components/brand-mark';
import { FirebaseDiagnostics } from '@/components/firebase-diagnostics';
import { newRecordId } from '@/data/storage/ids';
import { useTheme } from '@/hooks/use-theme';
import { useWorkplaceLabel } from '@/hooks/use-workplace-label';
import { useWorkRecords } from '@/hooks/use-work-records';
import { useI18n, usePreferences } from '@/localization/preferences';
import { authSession, useAuth } from '@/services/auth';
import { shareExport } from '@/services/export-share';
import { exportCloud, requestDeletionWithReauthentication } from '@/services/firebase/privacy';
import { readFreshLocation } from '@/services/location';

type ModalKind = 'label' | 'payday' | 'history' | 'export' | 'deletion';

export default function ProfileScreen() {
  const theme = useTheme();
  const data = useScopedWorkData();
  const workplace = useWorkRecords(data.workplace);
  const settings = useWorkRecords(data.settings);
  const auth = useAuth();
  const user = auth.user;
  const organization = useSelectedOrganization(user);
  const openPayroll = usePayrollEditor();
  const personalPayroll = usePersonalPayroll();
  const canManageWorkplace = !organization || ['owner', 'manager'].includes(organization.role);
  const entitlement = useEntitlement().data;
  const { t, date, money, language, error: translateError } = useI18n();
  const preferences = usePreferences();
  const { label, save: saveLabel } = useWorkplaceLabel();
  const [draft, setDraft] = useState(label);
  const [payday, setPayday] = useState('');
  const [modal, setModal] = useState<ModalKind>();
  const [history, setHistory] = useState<readonly WorkplaceRecord[]>([]);
  const [historyLimit, setHistoryLimit] = useState(15);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [deletionPending, setDeletionPending] = useState(false);
  const [deletionPassword, setDeletionPassword] = useState('');
  const lock = useRef(false);
  const locationDraft = useRef<{ id: string; input: WorkplaceInput }>(undefined);
  const current = workplace.data?.current;
  const photo = user?.photoURL?.startsWith('https://') ? user.photoURL : undefined;

  function sameUser() {
    const state = authSession.getSnapshot();
    return user ? state.mode === 'authenticated' && state.user?.uid === user.uid && state.user.projectId === user.projectId : state.mode === 'guest';
  }

  async function run(operation: () => Promise<void>, inModal = false) {
    if (lock.current || !sameUser()) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    (inModal ? setModalError : setError)('');
    try {
      await operation();
    } catch (cause) {
      if (sameUser()) (inModal ? setModalError : setError)(translateError(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function open(kind: ModalKind) {
    setModalError('');
    setDeletionPassword('');
    setModal(kind);
  }

  function importGuest() {
    void run(async () => {
      const plan = await data.guestTransfer();
      if (!sameUser()) return;
      if (!plan.shifts.length && !plan.advances.length && !plan.workplace && plan.payday === null && !plan.payrollLedger) {
        setNotice(t('importEmpty'));
        return;
      }
      Alert.alert(t('importGuest'), [
        t('ledger') + ' · ' + plan.shifts.length, t('advances') + ' · ' + plan.advances.length,
        t('workPlace') + ' · ' + Number(!!plan.workplace), t('period') + ' · ' + Number(plan.payday !== null),
        plan.payrollLedger ? t('smartLedger') + ' · ' + (plan.payrollLedger.credits.length + plan.payrollLedger.payments.length) : '',
        t('importMessage'), data.sync ? t('importQueue') : '',
      ].filter(Boolean).join('\n'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('confirm'), onPress: () => {
          void run(async () => { await data.transferGuest(plan, sameUser); if (sameUser()) setNotice(t('imported')); });
        } },
      ]);
    });
  }

  function updateLocation() {
    if (!gpsEnabled) return;
    void run(async () => {
      if (!locationDraft.current) locationDraft.current = {
        id: newRecordId(), input: checkPosition(await readFreshLocation(), Date.now()),
      };
      if (!sameUser()) return;
      await data.saveWorkplace(locationDraft.current.id, locationDraft.current.input);
      locationDraft.current = undefined;
      setNotice(t('saved'));
    });
  }

  function exportData(source: 'local' | 'cloud') {
    void run(async () => {
      if (source === 'cloud' && (!user || !data.sync)) { setModalError(t('cloudDisabled')); return; }
      const payload = source === 'cloud' && user ? await exportCloud(user) :
        { ...await data.exportLocal(), ...(!organization && personalPayroll ? { payrollPolicy: personalPayroll } : {}) };
      if (!sameUser()) return;
      await shareExport(t('exportTitle'), payload);
      if (sameUser()) setModal(undefined);
    }, true);
  }

  function deleteAccount() {
    void run(async () => {
      if (!user || !data.sync) { setModalError(t('cloudDisabled')); return; }
      const result = await requestDeletionWithReauthentication(user, deletionPassword || undefined)
        .finally(() => setDeletionPassword(''));
      if (result === 'pending-review' && sameUser()) {
        setDeletionPending(true);
        setModal(undefined);
      }
    }, true);
  }

  return (
    <Screen>
      <PageHeading leading={<BrandMark />} title={t('profile')} />
      <StateCard error={error} />
      {notice ? <ThemedText accessibilityLiveRegion="polite" type="smallBold" themeColor="actionText">{notice}</ThemedText> : null}
      <Panel>
        <SectionTitle>{t('account')}</SectionTitle>
        <Button label={t('plans')} onPress={() => router.push('/premium')} />
        {user ? <Button label={t('business')} onPress={() => router.push('/business')} /> : null}
        <View style={layout.row}>
          {photo ? <Image source={{ uri: photo }} style={styles.avatar} accessibilityLabel={t('photo')} />
            : <View style={[styles.avatar, styles.initial, { backgroundColor: theme.accentSurface }]}><ThemedText themeColor="actionText">
                {(user?.displayName || t('guest')).trim().slice(0, 1).toLocaleUpperCase()}</ThemedText></View>}
          <View style={layout.grow}>
            <ThemedText type="smallBold">{user?.displayName || (user ? 'Google' : t('guest'))}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" selectable>{user?.email || (!user ? t('guestHint') : user.uid)}</ThemedText>
          </View>
        </View>
        {user ? <>
          <ThemedText type="smallBold">{t('authRegistered')} · {user.providers?.join(', ')}</ThemedText>
          {user.providers?.includes('password') ? <>
            <ThemedText>{t(user.emailVerified ? 'authVerified' : 'authVerify')}</ThemedText>
            {!user.emailVerified ? <>
              <Button label={t('authRefresh')} disabled={auth.busy} onPress={() => void authSession.refreshVerification()} />
              <Button label={t('authResend')} disabled={auth.busy} onPress={() => {
                void authSession.resendVerification().then(sent => { if (sent) setNotice(t('authResent')); });
              }} />
            </> : null}
          </> : null}
          <ThemedText type="small" themeColor="textSecondary" selectable>UID · {user.uid}</ThemedText>
          {!organization ? <Button label={t('importGuest')} disabled={busy} onPress={importGuest} /> : null}
          {authSession.appleAvailable() ? <Button label={t('linkApple')} disabled={busy} onPress={() => {
            void run(async () => { if (await authSession.linkApple()) setNotice(t('saved')); });
          }} /> : null}
          <Button tone="destructive" label={t('logOut')} disabled={busy} onPress={() => { if (user) selectOrganization(user); void authSession.signOut(); }} />
        </> : <View style={layout.wrap}><Button tone="primary" label={t('authLogin')} onPress={() => router.push({ pathname: '/login' })} /><Button label={t('authRegister')} onPress={() => router.push({ pathname: '/login', params: { intent: 'register' } })} /></View>}
        {!user ? <ThemedText type="small">{t('authProtect')}</ThemedText> : null}
        {auth.error ? <StateCard error={auth.errorLabel ? t(auth.errorLabel) : language === 'uz' ? auth.error : t('workError')} /> : null}
      </Panel>
      <FirebaseDiagnostics key={user?.uid ?? 'guest'} />
      <Panel>
        <SectionTitle>{t('workSettings')}</SectionTitle>
        <StateCard loading={(gpsEnabled && workplace.loading) || settings.loading} error={(gpsEnabled && workplace.error) || settings.error ? t('workError') : ''}
          retry={() => gpsEnabled ? Promise.all([workplace.retry(), settings.retry()]) : settings.retry()} />
        {gpsEnabled ? <>
        <View style={layout.row}>
          <MapPin size={21} color={theme.accent} />
          <View style={layout.grow}>
            <ThemedText type="smallBold">{label.name || (current ? t('workPlace') : t('noPlace'))}</ThemedText>
            {label.address ? <ThemedText type="small" themeColor="textSecondary">{label.address}</ThemedText> : null}
            {current ? <ThemedText type="small" themeColor="textSecondary">
              {current.lat.toFixed(5)}, {current.lon.toFixed(5)} · ±{current.accuracy.toFixed(1)} m
            </ThemedText> : null}
          </View>
        </View>
        <Button label={t('edit') + ' · ' + t('workPlace')} disabled={busy || !canManageWorkplace || !workplace.data?.available}
          onPress={() => { setDraft(label); open('label'); }} />
        <View style={layout.section}>
          <ThemedText type="smallBold">{t('gpsSettings')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{t('gpsPolicy')}</ThemedText>
          <Button label={t('setLocation')} disabled={busy || !canManageWorkplace || !workplace.data?.available} onPress={updateLocation} />
          <Button label={t('gpsDevice')} onPress={() => void run(async () => { await Linking.openSettings(); })} />
          <Button label={t('history')} disabled={busy || !workplace.data?.available} onPress={() => {
            void run(async () => { setHistory(await data.workplaceHistory()); setHistoryLimit(15); open('history'); });
          }} />
        </View>
        </> : null}
        <View style={layout.row}>
          <Clock3 size={18} color={theme.accent} />
          <ThemedText type="small" style={layout.grow}>{t('rate')} · {personalPayroll && !organization ? personalPayroll.method === 'variable' ? setupCopy(language)('variable') :
            personalPayroll.method === 'commission' ? (personalPayroll.amount / 100) + '% · ' + t('commission') :
            money(personalPayroll.amount, personalPayroll.currency) + ' · ' + setupCopy(language)(personalPayroll.method) :
            money(DEFAULT_HOURLY_RATE) + ' / ' + t('durationHour')}</ThemedText>
        </View>
        {!organization ? <Button label={setupCopy(language)('setup')} onPress={() => openPayroll(data)} /> : null}
        {!personalPayroll || organization ? <ThemedText type="small" themeColor="textSecondary">{t('ratePolicy')}</ThemedText> : null}
        {!personalPayroll || organization ? <Button label={t('payday') + ' · ' + (settings.data?.current.payday ?? '—')} disabled={busy || !canManageWorkplace || !settings.data}
          onPress={() => { setPayday(String(settings.data?.current.payday ?? 5)); open('payday'); }} /> : null}
      </Panel>
      <Panel>
        <SectionTitle>{t('appearance')}</SectionTitle>
        <View style={layout.wrap}>{(['system', 'light', 'dark'] as const).map(value =>
          <Button key={value} selected={preferences.appearance === value} label={t(value)} disabled={busy}
            onPress={() => void run(() => preferences.update({ appearance: value }))} />)}</View>
        <ThemedText type="smallBold">{t('language')}</ThemedText>
        <View style={layout.wrap}>{([['uz','O‘zbekcha'], ['ru','Русский'], ['en','English']] as const).map(([value, text]) =>
          <Button key={value} selected={preferences.language === value} label={text} disabled={busy}
            onPress={() => void run(() => preferences.update({ language: value }))} />)}</View>
      </Panel>
      <Panel>
        <View style={layout.row}><ShieldCheck size={20} color={theme.accent} /><SectionTitle>{t('security')}</SectionTitle></View>
        <SyncStatus sync={data.sync} />
        {process.env.EXPO_PUBLIC_DIAGNOSTICS_ENABLED === 'true' ? <View style={layout.section}>
          <ThemedText type="smallBold">{t('diagnostics')}</ThemedText>
          <Button label={t('diagnosticsOn')} disabled={busy} onPress={() => void run(async () => { await setDiagnosticConsent(true); setNotice(t('saved')); })} />
          <Button label={t('diagnosticsOff')} disabled={busy} onPress={() => void run(async () => { await setDiagnosticConsent(false); setNotice(t('saved')); })} />
        </View> : null}
        <Button label={t('export')} onPress={() => open('export')} disabled={busy} />
        {user ? <Button tone="destructive" label={t('deletion')} disabled={busy} onPress={() => open('deletion')} /> : null}
        {deletionPending ? <Badge label={t('pendingReview')} /> : null}
      </Panel>
      <Panel>
        <SectionTitle>{t('about')}</SectionTitle>
        <ThemedText type="small">{t('version')} · {Constants.expoConfig?.version ?? '—'}</ThemedText>
        {(['privacy','terms','help'] as const).map(key => <View key={key}>
          <ThemedText type="smallBold">{t(key)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{t('unavailable')}</ThemedText>
        </View>)}
      </Panel>
      {modal ? <Sheet title={t(modal === 'label' ? 'workPlace' : modal === 'payday' ? 'period' : modal === 'history' ? 'history' : modal)}
        busy={busy} onClose={() => setModal(undefined)}>
        <StateCard error={modalError} />
        {modal === 'label' ? <>
          <Field label={t('placeName')} value={draft.name} maxLength={80} editable={!busy} onChangeText={name => setDraft({ ...draft, name })} />
          <Field label={t('address')} value={draft.address} maxLength={180} editable={!busy} onChangeText={address => setDraft({ ...draft, address })} />
          <Button tone="primary" label={t('save')} busy={busy} onPress={() => void run(async () => { await saveLabel(draft); setModal(undefined); setNotice(t('saved')); }, true)} />
        </> : modal === 'payday' ? <>
          <Field label={t('payday')} value={payday} keyboardType="number-pad" maxLength={2} editable={!busy} onChangeText={setPayday} />
          <Button tone="primary" label={t('save')} busy={busy} onPress={() => {
            if (!/^\d{1,2}$/.test(payday) || Number(payday) < 1 || Number(payday) > 31) { setModalError(t('badPayday')); return; }
            void run(async () => { await data.setPayday(Number(payday)); setModal(undefined); setNotice(t('saved')); }, true);
          }} />
        </> : modal === 'history' ? <>
          {!history.length ? <StateCard empty={t('noHistory')} /> : null}
          {history.slice(0, historyLimit).map(row => <Panel key={row.id}>
            <ThemedText type="smallBold">{date(row.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{row.lat.toFixed(5)}, {row.lon.toFixed(5)} · ±{row.accuracy.toFixed(1)} m</ThemedText>
            {row.id !== current?.id && (organization ? canManageWorkplace : canUsePaidFeatures(entitlement ?? null)) ? <Button label={t('selectWorkplace')} disabled={busy} onPress={() => {
              void run(async () => { await data.saveWorkplace(newRecordId(), row); setNotice(t('workplaceSelected')); setModal(undefined); }, true);
            }} /> : null}
          </Panel>)}
          {history.length > historyLimit ? <Button label={t('more')} onPress={() => setHistoryLimit(value => value + 15)} /> : null}
        </> : modal === 'export' ? <>
          <ThemedText type="small">{t('exportConfirm')}</ThemedText>
          <Button tone="primary" label={t('exportLocal')} busy={busy} onPress={() => exportData('local')} />
          {user && data.sync ? <Button label={t('exportCloud')} disabled={busy} onPress={() => exportData('cloud')} /> :
            <ThemedText type="small" themeColor="textSecondary">{t('cloudDisabled')}</ThemedText>}
        </> : <>
          <ThemedText type="small">{t('deletionConfirm')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{t('billingSeparate')}</ThemedText>
          {data.sync && user?.providers?.includes('password') ? <Field label={t('authPassword')} value={deletionPassword}
            onChangeText={setDeletionPassword} secureTextEntry editable={!busy} /> : null}
          {data.sync && !deletionPending ? <Button tone="destructive" label={t('confirm')} busy={busy}
            disabled={user?.providers?.includes('password') && !deletionPassword} onPress={deleteAccount} /> :
            <ThemedText type="small" themeColor="textSecondary">{t(deletionPending ? 'pendingReview' : 'cloudDisabled')}</ThemedText>}
        </>}
      </Sheet> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 54, height: 54, borderRadius: 18 },
  initial: { alignItems: 'center', justifyContent: 'center' },
});
