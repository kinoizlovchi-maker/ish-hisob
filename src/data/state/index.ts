import { syncRequested } from '@/config/sync';
import { canStartShift, gpsEnabled } from '@/config/location';
import { openSyncClient } from '@/services/firebase/syncClient';
import type {
  AdvanceChange, AdvanceRecord, AdvanceRepository, SettingsRepository, ShiftChange, ShiftRecord, ShiftRepository,
  WorkplaceInput, WorkplaceRecord, WorkplaceRepository,
} from '../repositories/contracts';
import { createLocalRepositories } from '../repositories/localRecords';
import { createLocalWorkplaceRepository } from '../repositories/localWorkplace';
import { localStorage } from '../storage/asyncStorage';
import { getSecureStorage } from '../storage/secureStorage';
import { accountStoragePrefix, scopeStorage, type AccountIdentity } from '../storage/scoped';
import { createSyncEngine } from '../sync/engine';
import { createProjection } from '../sync/projection';
import { createResource } from './resource';
import { withStorageDeadline } from '../storage/runtime-error';

export interface WorkRepositories {
  shifts: ShiftRepository;
  advances: AdvanceRepository;
  settings: SettingsRepository;
  workplace: WorkplaceRepository;
}

type Sync = ReturnType<typeof createSyncEngine>;

export function createWorkData(repositories: WorkRepositories, coordinator: () => Sync | undefined = () => undefined) {
  const shifts = createResource(() => repositories.shifts.load());
  const advances = createResource(() => repositories.advances.load());
  const settings = createResource(() => repositories.settings.load());
  const workplace = createResource(() => repositories.workplace.load());
  const capture = <T,>(draft: Parameters<Sync['capture']>[0], save: () => Promise<T>) =>
    coordinator()?.capture(draft, save) ?? save();

  return {
    shifts, advances, settings, workplace,
    refresh: (includeWorkplace = true) => Promise.all([
      shifts.refresh(), advances.refresh(), settings.refresh(), includeWorkplace ? workplace.refresh() : undefined,
    ]),
    saveShift: (change: ShiftChange) => shifts.mutate(() => capture({
      entity: 'shifts', id: change.id, action: 'put',
      payload: change.mode === 'start' ? { startedAt: change.at.toISOString(), endedAt: null } : { endedAt: change.at.toISOString() },
    }, () => repositories.shifts.save(change))),
    saveAdvance: (change: AdvanceChange) => advances.mutate(() => capture({
      entity: 'advances', id: change.id, action: change.mode === 'remove' ? 'remove' : 'put',
      payload: { ...(change.startDay ? { startDay: change.startDay } : {}), ...(change.mode === 'remove' ? {} : {
        amount: Number(change.amount), note: change.note, ...(change.currency ? { currency: change.currency } : {}), ...(change.date ? { date: change.date } : {}),
      }) },
    }, () => repositories.advances.save(change))),
    saveWorkplace: (id: string, input: WorkplaceInput) => workplace.mutate(async () => {
      const previousWorkplaceId = (await repositories.workplace.load()).current?.id ?? null;
      return capture({ entity: 'workplaces', id, action: 'put', payload: { previousWorkplaceId } },
        () => repositories.workplace.save(id, input));
    }),
    setPayday: (payday: number) => settings.mutate(() => capture({
      entity: 'settings', id: 'settings', action: 'put', payload: { payday },
    }, () => repositories.settings.setPayday(payday))),
  };
}

export type LocalWorkData = ReturnType<typeof createWorkData>;

const guestRepositories = {
  ...createLocalRepositories(localStorage),
  workplace: createLocalWorkplaceRepository(localStorage, getSecureStorage, undefined, gpsEnabled),
};

function scopedRepositories(prefix: string) {
  const storage = scopeStorage(localStorage, prefix);
  const secure = async () => {
    const adapter = await getSecureStorage();
    return adapter ? scopeStorage(adapter, prefix) : null;
  };
  return {
    ...createLocalRepositories(storage),
    workplace: createLocalWorkplaceRepository(storage, secure, undefined, gpsEnabled),
  };
}

const accountRepositories = new Map<string, ReturnType<typeof scopedRepositories>>();

export interface GuestTransfer {
  shifts: ShiftRecord[];
  advances: AdvanceRecord[];
  workplace: WorkplaceRecord | null;
  payday: number | null;
}

export function createScopedWorkData(account: AccountIdentity | null, organizationId?: string, onOrganizationDenied?: () => void) {
  if (organizationId && (!account || !/^org_[A-Za-z0-9_-]{1,120}$/.test(organizationId))) throw new Error('Tashkilot identifikatori noto‘g‘ri.');
  const prefix = account ? accountStoragePrefix(account) + (organizationId ? organizationId + '.' : '') : '';
  let repositories = account ? accountRepositories.get(prefix) : guestRepositories;
  if (!repositories) {
    repositories = scopedRepositories(prefix);
    accountRepositories.set(prefix, repositories);
  }
  const target = repositories;
  let sync: Sync | undefined;
  const data = createWorkData(target, () => sync);
  if (account && syncRequested(account)) {
    sync = createSyncEngine(scopeStorage(localStorage, prefix), organizationId ?? 'personal_' + account.uid,
      createProjection(data, {
        ...target,
        applyWorkplace: target.workplace.applyCloud,
        workplaceHistory: target.workplace.history,
      }), () => openSyncClient(account), organizationId ? onOrganizationDenied : undefined);
  }

  async function guestTransfer(): Promise<GuestTransfer> {
    if (!account || organizationId) throw new Error('Google shaxsiy hisobi kerak.');
    const [guestShifts, guestAdvances, guestWorkplace, guestSettings, targetShifts, targetAdvances, targetWorkplace, targetSettings] =
      await Promise.all([
        guestRepositories.shifts.load(), guestRepositories.advances.load(), guestRepositories.workplace.load(),
        guestRepositories.settings.load(), target.shifts.load(), target.advances.load(), target.workplace.load(), target.settings.load(),
      ]);
    return {
      shifts: guestShifts.records.filter(row => row.endedAt !== null && !targetShifts.records.some(target => target.id === 'guest-' + row.id))
        .map(row => ({ ...row, id: 'guest-' + row.id })),
      advances: guestAdvances.records.filter(row => !targetAdvances.records.some(target => target.id === 'guest-' + row.id))
        .map(row => ({ ...row, id: 'guest-' + row.id })),
      workplace: targetWorkplace.available && !targetWorkplace.current ? guestWorkplace.current : null,
      payday: !targetSettings.current.updatedAt && !targetSettings.needsReview &&
        guestSettings.current.payday !== targetSettings.current.payday ? guestSettings.current.payday : null,
    };
  }

  async function transferGuest(plan: GuestTransfer, stillAuthorized: () => boolean) {
    if (!account || organizationId) throw new Error('Google shaxsiy hisobi kerak.');
    for (const row of plan.shifts) {
      if (!stillAuthorized()) throw new Error('Hisob o‘zgardi.');
      const write = () => target.importShift(row);
      await (sync?.capture({
        operationId: 'import-shift-' + row.id, id: row.id, entity: 'shifts', action: 'put',
        payload: { startedAt: row.startedAt, endedAt: row.endedAt, imported: true },
      }, write) ?? write());
    }
    for (const row of plan.advances) {
      if (!stillAuthorized()) throw new Error('Hisob o‘zgardi.');
      const write = () => target.importAdvance(row);
      await (sync?.capture({
        operationId: 'import-advance-' + row.id, id: row.id, entity: 'advances', action: 'put',
        payload: { amount: row.amount, note: row.note, imported: true },
      }, write) ?? write());
    }
    if (plan.workplace && stillAuthorized() && !(await target.workplace.load()).current && stillAuthorized()) {
      await data.saveWorkplace('guest-' + plan.workplace.id, plan.workplace);
    }
    if (plan.payday !== null && stillAuthorized() && !(await target.settings.load()).current.updatedAt && stillAuthorized()) {
      await data.setPayday(plan.payday);
    }
    await data.refresh();
  }

  async function exportLocal() {
    const history = target.workplace.history();
    const [shifts, advances, workplaces, settings] = await Promise.all([
      target.shifts.load(), target.advances.load(), gpsEnabled ? history : withStorageDeadline(history, 1500).catch(() => null), target.settings.load(),
    ]);
    return { schemaVersion: 1, source: 'local', exportedAt: new Date().toISOString(), shifts, advances,
      workplaces: workplaces ?? [], ...(workplaces === null ? { workplacesUnavailable: true } : {}), settings };
  }

  async function saveShift(change: ShiftChange) {
    if (change.mode === 'start' && !canStartShift(!!organizationId)) {
      throw new Error('Tashkilotda smena boshlash uchun GPS tasdig‘i kerak.');
    }
    return data.saveShift(change);
  }

  return { ...data, saveShift, sync, guestTransfer, transferGuest, exportLocal, workplaceHistory: target.workplace.history };
}

export type WorkData = ReturnType<typeof createScopedWorkData>;
export const workData = createScopedWorkData(null);
