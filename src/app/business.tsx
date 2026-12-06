import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Field, PageHeading, Panel, Screen, SectionTitle, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { addCalendarDays, workDate } from '@/core/datetime';
import { payrollPeriod, summarizePayroll } from '@/core/payroll';
import { newRecordId } from '@/data/storage/ids';
import type { CloudRow } from '@/data/sync/model';
import type { Shift } from '@/types/shift';
import type { Advance } from '@/types/advance';
import { validAdvance, validShift } from '@/data/validation';
import { useEntitlement } from '@/features/billing/use-entitlement';
import { openBusiness, organizations, readOrganization, type Collection, type Organization } from '@/features/business/api';
import { rememberOrganizationScope } from '@/features/business/local-scopes';
import { selectOrganization } from '@/features/business/scope';
import { payrollTable } from '@/features/reports/report';
import { shareReport } from '@/features/reports/share';
import { useI18n } from '@/localization/preferences';
import { authSession, useAuth } from '@/services/auth';
import type { Caller } from '@/services/firebase/callable';

const sections = ['memberships','workplaces','shifts','advances','settings','auditLogs'] satisfies Collection[];

export default function BusinessScreen() {
  const { user } = useAuth();
  const { t, locale, date, money, duration } = useI18n();
  const entitlement = useEntitlement().data;
  const [now, setNow] = useState(Date.now);
  const [caller, setCaller] = useState<Caller>();
  const [accounts, setAccounts] = useState<Organization[]>([]);
  const [selected, setSelected] = useState<string>();
  const [rows, setRows] = useState<Partial<Record<Collection, CloudRow[]>>>({});
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'employee' | 'payroll'>('employee');
  const [code, setCode] = useState('');
  const [issued, setIssued] = useState('');
  const [transfer, setTransfer] = useState('');
  const [anchor, setAnchor] = useState(workDate);
  const [boot, setBoot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(10);
  const lock = useRef(false);
  const organization = accounts.find(item => item.id === selected);
  const manager = organization?.role === 'owner' || organization?.role === 'payroll';

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void openBusiness(user).then(async adapter => {
      if (!adapter || !active) return;
      const list = await organizations(adapter);
      if (active) { setCaller(() => adapter); setAccounts(list); }
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setBoot(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!caller || !selected || !manager) return;
    let active = true;
    void Promise.all(sections.map(async group => [group, (await readOrganization(caller, selected, group)).rows] as const))
      .then(entries => { if (active) setRows(Object.fromEntries(entries)); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [caller, selected, manager]);

  function run(task: (api: Caller) => Promise<void>) {
    const current = authSession.getSnapshot().user;
    if (!caller || lock.current || !user || current?.uid !== user.uid || current.projectId !== user.projectId) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    void task(caller).catch(() => setFailed(true)).finally(() => { lock.current = false; setBusy(false); });
  }

  const payday = typeof rows.settings?.[0]?.payday === 'number' ? rows.settings[0].payday : 5;
  const period = payrollPeriod(anchor, payday);
  const shifts = (rows.shifts ?? []).filter(row => row.approval === 'approved').filter((row): row is CloudRow & Shift => validShift(row));
  const advances = (rows.advances ?? []).filter(row => !row.deletedAt && row.approval === 'approved').filter((row): row is CloudRow & Advance => validAdvance(row));
  const summary = summarizePayroll(shifts, advances, period);

  function exportReport(format: 'pdf' | 'xlsx') {
    if (!selected || !manager) return;
    run(async api => {
      const [time, payments] = await Promise.all([readOrganization(api, selected, 'shifts'), readOrganization(api, selected, 'advances')]);
      await shareReport(format, payrollTable(time.rows.filter(row => row.approval === 'approved').filter((row): row is CloudRow & Shift => validShift(row)),
        payments.rows.filter(row => !row.deletedAt && row.approval === 'approved').filter((row): row is CloudRow & Advance => validAdvance(row)), period, {
          title: organization?.name || selected, date: t('date'), start: t('startTime'), end: t('endTime'), rate: t('rate'),
          earned: t('earned'), advances: t('advances'), balance: t('balance'), worked: t('worked'), shifts: t('ledger'), amount: t('amount'), note: t('note'), subject: t('employee'),
        }, locale));
    });
  }
  function review(entity: 'shifts' | 'advances', row: CloudRow, action: 'approve' | 'reject') {
    if (!selected) return;
    run(async api => {
      const result = await api<{ kind: string }>('mutateWork', {
        accountId: selected, operationId: newRecordId(), entity, id: row.id, action, expectedRevision: row.revision, payload: {},
      });
      if (result.kind !== 'applied') throw new Error('Revision conflict.');
      const next = await readOrganization(api, selected, entity);
      setRows(value => ({ ...value, [entity]: next.rows }));
    });
  }

  return <Screen>
    <PageHeading title={t('business')} action={<Button label={t('close')} onPress={() => router.replace('/profile')} />} />
    <StateCard loading={boot} error={failed ? t('workError') : ''} empty={!boot && !caller && !failed ? t('cloudDisabled') : undefined} />
    {caller && user ? <>
      <Panel>
        <SectionTitle>{t('accounts')}</SectionTitle>
        <Button label={t('personalAccount')} onPress={() => { selectOrganization(user); router.replace('/profile'); }} />
        {accounts.map(item => <View key={item.id} style={layout.section}>
          <Button label={(item.name || item.id) + ' · ' + t(item.role === 'owner' ? 'owner' : item.role === 'payroll' ? 'payroll' : 'employee')}
            selected={selected === item.id} disabled={busy} onPress={() => { setIssued(''); setRows({}); setSelected(item.id); }} />
          {selected === item.id ? <Button label={t('switchAccount')} disabled={busy} onPress={() => run(async () => {
            await rememberOrganizationScope(user, item.id);
            const current = authSession.getSnapshot().user;
            if (current?.uid !== user.uid || current.projectId !== user.projectId) return;
            selectOrganization(user, item);
            router.replace('/profile');
          })} /> : null}
        </View>)}
      </Panel>
      {entitlement?.verified && entitlement.tier === 'business' && entitlement.expiresAt && Date.parse(entitlement.expiresAt) > now ? <Panel>
        <Field label={t('organizationName')} value={name} onChangeText={setName} maxLength={80} />
        <Button label={t('createOrganization')} disabled={busy || name.trim().length < 2} onPress={() => run(async api => {
          const result = await api<{ accountId: string }>('createOrganization', { name, operationId: newRecordId() });
          setAccounts(await organizations(api)); setSelected(result.accountId); setName('');
        })} />
      </Panel> : null}
      <Panel>
        <Field label={t('inviteCode')} value={code} onChangeText={setCode} autoCapitalize="none" />
        <Button label={t('acceptInvite')} disabled={busy || !code.trim()} onPress={() => run(async api => {
          const result = await api<{ accountId: string }>('acceptEmployeeInvite', { code });
          setAccounts(await organizations(api)); setSelected(result.accountId); setCode('');
        })} />
      </Panel>
      {organization?.role === 'owner' ? <Panel>
        <SectionTitle>{t('inviteEmployee')}</SectionTitle>
        <Field label={t('email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <View style={layout.wrap}>{(['employee','payroll'] as const).map(item =>
          <Button key={item} label={t(item)} selected={item === role} onPress={() => setRole(item)} />)}</View>
        <Button label={t('inviteEmployee')} disabled={busy || !email.includes('@')} onPress={() => run(async api => {
          setIssued((await api<{ code: string }>('inviteEmployee', { accountId: selected, email, role })).code);
        })} />
        {issued ? <ThemedText selectable>{t('inviteCode')} · {issued}</ThemedText> : null}
        <Field label={t('targetUid')} value={transfer} onChangeText={setTransfer} autoCapitalize="none" />
        <Button tone="destructive" label={t('transferOwner')} disabled={busy || !transfer.trim()} onPress={() =>
          Alert.alert(t('transferOwner'), t('transferConfirm'), [{ text: t('cancel'), style: 'cancel' },
            { text: t('confirm'), style: 'destructive', onPress: () => run(async api => {
              if (!await authSession.reauthenticate()) return;
              await api('transferOrganization', { accountId: selected, targetUid: transfer.trim(), confirmation: 'TRANSFER OWNERSHIP' });
              setAccounts(await organizations(api)); setRows({});
            }) }])} />
      </Panel> : null}
      {manager ? <>
        <Panel>
          <SectionTitle>{t('payrollReport')}</SectionTitle>
          <ThemedText type="small">{date(period.start)} – {date(period.end)}</ThemedText>
          <View style={layout.wrap}>
            <Button label={t('previousPeriod')} onPress={() => setAnchor(addCalendarDays(period.start, -1))} />
            <Button label={t('nextPeriod')} onPress={() => setAnchor(addCalendarDays(period.end, 1))} />
          </View>
          {rows.shifts && rows.advances ? <>
            <ThemedText>{t('worked')} · {duration(summary.workedMs)}</ThemedText>
            <ThemedText>{t('earned')} · {money(summary.earnings)}</ThemedText>
            <ThemedText>{t('advanceTotal')} · {money(summary.advancesTotal)}</ThemedText>
            <ThemedText type="smallBold">{t('balance')} · {money(summary.remaining)}</ThemedText>
            <View style={layout.wrap}>
              {Platform.OS !== 'web' ? <Button label="PDF" disabled={busy} onPress={() => exportReport('pdf')} /> : null}
              <Button label="XLSX" disabled={busy} onPress={() => exportReport('xlsx')} />
            </View>
          </> : <StateCard loading={!failed} />}
        </Panel>
        {(['memberships','workplaces','auditLogs'] as const).map(group => <Panel key={group}>
          <SectionTitle>{t(group === 'memberships' ? 'employees' : group === 'workplaces' ? 'workPlace' : 'auditLog')}</SectionTitle>
          {(rows[group] ?? []).slice(0, count).map(row => <ThemedText key={row.id} type="small" selectable>
            {group === 'memberships' ? row.id + ' · ' + t(row.role === 'owner' ? 'owner' : row.role === 'payroll' ? 'payroll' : 'employee') :
              group === 'workplaces' ? row.id + ' · ' + String(row.lat) + ' / ' + String(row.lon) :
                (typeof row.createdAt === 'string' ? date(row.createdAt) + ' · ' : '') + String(row.action ?? '')}
          </ThemedText>)}
        </Panel>)}
        {(['shifts','advances'] as const).map(entity => <Panel key={entity}>
          <SectionTitle>{t(entity === 'shifts' ? 'ledger' : 'advances')}</SectionTitle>
          {(rows[entity] ?? []).filter(row => !row.deletedAt).slice(0, count).map(row => <View key={row.id} style={layout.section}>
            <ThemedText type="small" selectable>{String(row.subjectUid ?? row.id)} · {t(row.approval === 'approved' ? 'approved' : row.approval === 'rejected' ? 'rejected' : 'pending')}</ThemedText>
            <ThemedText type="small">{entity === 'shifts' && typeof row.startedAt === 'string' ? date(row.startedAt) : typeof row.amount === 'number' ? money(row.amount) : row.id}</ThemedText>
            {row.approval === 'pending' && (entity === 'advances' || row.endedAt) ? <View style={layout.wrap}>
              <Button label={t('approve')} disabled={busy} onPress={() => review(entity, row, 'approve')} />
              <Button tone="destructive" label={t('reject')} disabled={busy} onPress={() => review(entity, row, 'reject')} />
            </View> : null}
          </View>)}
        </Panel>)}
        {sections.some(section => (rows[section]?.length ?? 0) > count) ? <Button label={t('more')} onPress={() => setCount(value => value + 10)} /> : null}
      </> : null}
    </> : null}
  </Screen>;
}
