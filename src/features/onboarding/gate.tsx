import { Modal } from 'react-native';
import { useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Button, Screen, StateCard } from '@/components/ui/primitives';
import { gpsEnabled } from '@/config/location';
import { createScopedWorkData, type WorkData } from '@/data/state';
import { StorageRuntimeError, storageCode, withStorageDeadline, type StorageCode } from '@/data/storage/runtime-error';
import { accountStoragePrefix } from '@/data/storage/scoped';
import { useI18n } from '@/localization/preferences';
import { authSession, useAuth } from '@/services/auth';
import { canUseCloud } from '@/services/auth/session';
import { PayrollContext, PayrollEditContext } from './context';
import { RenderBoundary } from './render-boundary';
import { SetupWizard } from './setup';
import { hasExistingRecords, initialDraft, needsPersonalSetup, personalSetup, type SetupState } from './storage';
import { Welcome } from './welcome';

export function OnboardingGate({ children, onSettled, booted }: PropsWithChildren<{ onSettled: (ready: true) => void; booted: boolean }>) {
  const auth = useAuth();
  const scope = auth.user ? accountStoragePrefix(auth.user) : auth.mode === 'guest' ? 'guest' : 'signed-out';
  return <ScopeGate key={scope} onSettled={onSettled} booted={booted}>{children}</ScopeGate>;
}

ScopeGate.displayName = 'ScopeGate';

function ScopeGate({ children, onSettled, booted }: PropsWithChildren<{ onSettled: (ready: true) => void; booted: boolean }>) {
  const { t } = useI18n();
  const auth = useAuth();
  const [editing, edit] = useState<WorkData>();
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ welcome: boolean; existing: boolean; setup: SetupState }>();
  const [skipTransfer, setSkipTransfer] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState(false);
  const transferLock = useRef(false);
  const [guestPolicy, setGuestPolicy] = useState<SetupState['policy']>();
  const [failed, fail] = useState<StorageCode>();
  const account = useMemo(() => auth.user ? { uid: auth.user.uid, projectId: auth.user.projectId } : null, [auth.user]);
  const cloudAllowed = canUseCloud(auth.user);
  const work = useMemo(() => createScopedWorkData(account, undefined, undefined, cloudAllowed), [account, cloudAllowed]);

  useEffect(() => {
    if (auth.mode === 'restoring' || auth.mode === 'signing-out') return;
    let active = true;
    async function load() {
      // Workplace migration is optional for startup and may depend on a locked SecureStore.
      const optionalWorkplace = gpsEnabled ? withStorageDeadline(work.workplace.refresh(), 750).catch(() => undefined) : undefined;
      const [welcome, guest, setup, shifts, advances, settings, workplace] = await Promise.all([
        personalSetup.welcome(), personalSetup.guest(), personalSetup.load(account),
        work.shifts.refresh(), work.advances.refresh(), work.settings.refresh(), optionalWorkplace,
      ]);
      if (!active) return;
      if (!shifts || !advances || !settings) throw new StorageRuntimeError(work.shifts.getSnapshot().errorCode ??
        work.advances.getSnapshot().errorCode ?? work.settings.getSnapshot().errorCode ?? 'LOCAL_STORAGE');
      const existing = setup.completed === true || (!setup.draft && (
        !!workplace?.current || settings.current.payday !== 5 || !!auth.user?.returning ||
        hasExistingRecords([shifts, advances, { records: [], recovery: settings.recovery }], settings.current.updatedAt)
      ));
      if (auth.mode === 'choose' && guest) { authSession.continueAsGuest(); return; }
      if (account && !setup.policy && !existing) {
        const guestSetup = await personalSetup.load(null).catch(() => null);
        if (active) setGuestPolicy(guestSetup?.policy);
      }
      let saved = setup;
      if (auth.mode !== 'choose') {
        if (existing && !setup.completed) saved = { ...setup, completed: true };
        else if (!existing && !setup.policy && !setup.draft) saved = { ...setup, draft: { ...initialDraft, name: auth.user?.displayName?.slice(0, 80) ?? '' } };
      }
      if (saved !== setup) await personalSetup.save(account, saved);
      if (active) setResult({ welcome: welcome || existing, existing, setup: saved });
    }
    void withStorageDeadline(load(), 12000).catch(error => {
      if (active) { active = false; fail(storageCode(error)); }
    });
    return () => { active = false; };
  }, [account, work, auth.mode, auth.user?.returning, auth.user?.displayName, attempt]);

  useEffect(() => { if (result || failed) onSettled(true); }, [result, failed, onSettled]);

  if (!booted || auth.mode === 'signing-out' || auth.mode === 'restoring') return null;
  if (!result) return failed ? <Screen><StateCard error={t(failed) + ' · ' + failed} />
    <Button label={t('retry')} onPress={() => { fail(undefined); retry(attempt + 1); }} /></Screen> : <Screen><StateCard loading /></Screen>;
  if (!result.welcome) return <RenderBoundary key="welcome" stage="welcome"><Welcome finish={async () => {
    await personalSetup.finishWelcome();
    setResult({ ...result, welcome: true });
  }} /></RenderBoundary>;
  const needsSetup = auth.mode !== 'choose' && needsPersonalSetup(result.setup, result.existing);
  if (needsSetup && account && guestPolicy && !skipTransfer) {
    const sameUser = () => {
      const user = authSession.getSnapshot().user;
      return user?.uid === account.uid && user.projectId === account.projectId;
    };
    return <Screen>
      <StateCard error={transferError ? t('authImportFailed') : ''} />
      <Button tone="primary" label={t('authImportGuest')} busy={transferring} onPress={() => {
        if (transferLock.current) return;
        transferLock.current = true;
        setTransferring(true); setTransferError(false);
        void (async () => {
          const plan = await work.guestTransfer();
          await work.transferGuest(plan, sameUser, guestPolicy);
          if (!sameUser()) return;
          const setup = await personalSetup.load(account);
          if (sameUser()) setResult(previous => previous ? { ...previous, setup } : previous);
        })().catch(() => setTransferError(true)).finally(() => { transferLock.current = false; setTransferring(false); });
      }} />
      <Button label={t('cancel')} disabled={transferring} onPress={() => setSkipTransfer(true)} />
    </Screen>;
  }
  const wizard = needsSetup || editing ? <SetupWizard value={result.setup} name={auth.user?.displayName} work={editing ?? work}
    close={editing ? () => edit(undefined) : undefined} save={async setup => {
      const current = authSession.getSnapshot();
      if (current.mode !== auth.mode || current.user?.uid !== auth.user?.uid || current.user?.projectId !== auth.user?.projectId) {
        throw new Error('Session changed.');
      }
      await personalSetup.save(account, setup);
      setResult(previous => previous ? { ...previous, setup } : previous);
    }} /> : null;
  if (needsSetup) return <RenderBoundary key="personal-setup" stage="personal-setup">{wizard}</RenderBoundary>;
  return <PayrollContext.Provider value={result.setup.policy}>
    <PayrollEditContext.Provider value={edit}><RenderBoundary stage="navigation">{children}</RenderBoundary>
      {editing ? <Modal visible onRequestClose={() => edit(undefined)}><RenderBoundary stage="personal-setup">{wizard}</RenderBoundary></Modal> : null}
    </PayrollEditContext.Provider>
  </PayrollContext.Provider>;
}
