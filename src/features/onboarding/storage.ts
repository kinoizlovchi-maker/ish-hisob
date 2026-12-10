import { isCurrency } from '../../../functions/src/payroll';
import { personalMethods, type PayrollPolicy } from '@/core/payroll/policy';
import { StorageRuntimeError } from '@/data/storage/runtime-error';
import { localStorage } from '@/data/storage/asyncStorage';
import type { KeyValue } from '@/data/storage/keyValue';
import { accountStoragePrefix, type AccountIdentity } from '@/data/storage/scoped';
import { object, parse } from '@/data/validation';

export interface SetupDraft extends Omit<PayrollPolicy, 'amount'> { amount: string; step: number }
export interface SetupState { version: 1; completed?: true; draft?: SetupDraft; policy?: PayrollPolicy }
export const initialDraft: SetupDraft = {
  name: '', currency: 'UZS', method: 'hourly', amount: '', minutes: 480, weekdays: [1, 2, 3, 4, 5],
  startDay: 6, payday: 5, gps: true, step: 0,
};

function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function common(value: unknown, draft = false): value is Omit<PayrollPolicy, 'amount'> & Record<string, unknown> {
  return object(value) && typeof value.name === 'string' && value.name.length <= 80 && isCurrency(value.currency) &&
    personalMethods.some(method => method === value.method) && bounded(value.minutes, 1, 1440) &&
    Array.isArray(value.weekdays) && (draft || value.weekdays.length > 0) && value.weekdays.length <= 7 &&
    value.weekdays.every(day => bounded(day, 0, 6)) && new Set(value.weekdays).size === value.weekdays.length &&
    bounded(value.startDay, 1, 31) && bounded(value.payday, 1, 31) && typeof value.gps === 'boolean' && validSchedule(value.paymentSchedule);
}

export function setupRepository(storage: KeyValue) {
  const welcomeKey = 'ishhisob:onboarding:welcome:v1';
  const guestKey = 'ishhisob:onboarding:guest:v1';
  const key = (account: AccountIdentity | null) => (account ? accountStoragePrefix(account) : 'ishhisob:') + 'personal-setup.v1';
  return {
    async welcome() { return await storage.get(welcomeKey) === '1'; },
    finishWelcome: () => storage.set(welcomeKey, '1'),
    async guest() { return await storage.get(guestKey) === '1'; },
    rememberGuest: () => storage.set(guestKey, '1'),
    forgetGuest: () => storage.remove(guestKey),
    async load(account: AccountIdentity | null): Promise<SetupState> {
      const raw = await storage.get(key(account));
      if (!raw) return { version: 1 };
      const value = parse(raw);
      if (!object(value) || value.version !== 1 || (value.completed !== undefined && value.completed !== true)) throw new StorageRuntimeError('SETUP_FORMAT');
      const { policy, draft } = value;
      if (policy !== undefined && (!common(policy) || !object(policy) || !bounded(policy.amount, policy.method === 'variable' || policy.method === 'commission' ? 0 : 1, policy.method === 'commission' ? 10000 : 1_000_000_000_000))) {
        throw new StorageRuntimeError('SETUP_FORMAT');
      }
      if (draft !== undefined && (!common(draft, true) || !object(draft) || !bounded(draft.step, 0, 6) ||
          typeof draft.amount !== 'string' || draft.amount.length > 24)) throw new StorageRuntimeError('SETUP_FORMAT');
      return value as unknown as SetupState;
    },
    async importPolicy(account: AccountIdentity, policy: PayrollPolicy) {
      const storageKey = key(account);
      const raw = await storage.get(storageKey);
      const setup: SetupState = { version: 1, completed: true, policy };
      if (raw !== null) {
        const existing = parse(raw);
        if (object(existing) && existing.version === 1 && existing.completed === true &&
            JSON.stringify(existing.policy) === JSON.stringify(policy)) return setup;
        if (!object(existing) || existing.version !== 1 || existing.policy !== undefined || existing.completed !== undefined) {
          throw new StorageRuntimeError('SETUP_FORMAT');
        }
      }
      const next = JSON.stringify(setup);
      if (storage.compareAndSet) {
        if (!await storage.compareAndSet(storageKey, raw, next)) throw new Error('Setup changed.');
      } else await storage.set(storageKey, next);
      return setup;
    },
    save: (account: AccountIdentity | null, value: SetupState) => storage.set(key(account), JSON.stringify(value)),
  };
}

export const personalSetup = setupRepository(localStorage);

export function needsPersonalSetup(setup: SetupState, existing: boolean) {
  return !setup.completed && !setup.policy && (!!setup.draft || !existing);
}

export function hasExistingRecords(inputs: { records: readonly unknown[]; recovery: readonly unknown[] }[], settingsUpdated: string | null) {
  return !!settingsUpdated || inputs.some(input => input.records.length > 0 || input.recovery.length > 0);
}

function validSchedule(value: unknown) {
  if (value === undefined) return true;
  if (!object(value)) return false;
  if (value.frequency === 'daily') return value.payday === 0;
  if (value.frequency === 'weekly') return bounded(value.payday, 0, 6);
  if (value.frequency === 'monthly') return bounded(value.payday, 1, 31);
  if (value.frequency !== 'fortnight' || value.payday !== 0 || typeof value.anchor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.anchor)) return false;
  const date = new Date(value.anchor);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value.anchor);
}