import { anchoredPeriod, isCurrency, validPayroll } from '../../../functions/src/payroll';
import { createAdvance, parseAdvanceAmount, withWorkDate } from '@/core/advances';
import { comparable } from '@/data/sync/model';
import { workDate, isCalendarDate } from '@/core/datetime';
import { containsDate, payrollPeriod, variableAmount } from '@/core/payroll';
import { extendShift, finishShift, startShift, findOverlappingShift } from '@/core/shifts';
import {
  defaultSettings, mayBeActive, migrateAdvances, migrateSettings, migrateShifts, validAdvanceRecord, validShiftRecord,
} from '../migrations/workRecords';
import type { KeyValue } from '../storage/keyValue';
import { serialQueue } from '../storage/keyValue';
import { recordStorage } from '../storage/records';
import { issue, metadata, validId, validPayday, validSettings } from '../validation';
import type {
  AdvanceRecord, AdvanceRepository, Records, SettingsRecord, SettingsRepository, SettingsState, ShiftRecord, ShiftRepository,
} from './contracts';

const SHIFT_KEY = 'ishhisob:data:shifts';
const ADVANCE_KEY = 'ishhisob:data:advances';
const SETTINGS_KEY = 'ishhisob:data:settings';

function resolveActiveConflicts(data: Records<ShiftRecord>): Records<ShiftRecord> {
  const active = data.records.filter((shift) => shift.endedAt === null);
  if (active.length < 2) return data;
  return {
    records: data.records.filter((shift) => shift.endedAt !== null),
    recovery: [...data.recovery, ...active.map((shift) =>
      issue(SHIFT_KEY, shift, 'Bir nechta faol smena topildi.', true))],
  };
}


export function createLocalRepositories(storage: KeyValue, clock = () => new Date()) {
  const shifts = recordStorage({ storage, key: SHIFT_KEY, loadLegacy: () => migrateShifts(storage), validate: validShiftRecord, canBeActive: mayBeActive });
  const advances = recordStorage({ storage, key: ADVANCE_KEY, loadLegacy: () => migrateAdvances(storage), validate: validAdvanceRecord });
  const settings = recordStorage({ storage, key: SETTINGS_KEY, loadLegacy: () => migrateSettings(storage), validate: validSettings });
  const runPayrollWrite = serialQueue();
  const settingsView = (data: Records<SettingsRecord>): SettingsState => ({
    current: data.records[0] ?? defaultSettings,
    needsReview: data.recovery.length > 0 && !data.records.some((record) => record.updatedAt !== null),
    recovery: data.recovery,
  });
  function advanceDate(advance: AdvanceRecord) {
    return 'cloudDate' in advance && advance.cloudDate === true ? advance : withWorkDate(advance);
  }

  const advanceView = (data: Records<AdvanceRecord>): Records<AdvanceRecord> => ({
    ...data,
    records: data.records.map((advance) => ({ ...advance, date: advanceDate(advance).date })),
  });

  const shiftRepository: ShiftRepository = {
    load: async () => resolveActiveConflicts(await shifts.load()),
    save: (change) => shifts.update((original) => {
      const data = resolveActiveConflicts(original);
      const now = clock();
      const timestamp = now.toISOString();
      const existing = data.records.find((shift) => shift.id === change.id);
      if (!validId(change.id)) throw new Error('Smena identifikatori noto‘g‘ri.');
      if (!Number.isFinite(change.at.getTime())) throw new Error('Smena vaqti noto‘g‘ri.');
      if (change.mode === 'start') {
        if (existing?.startedAt === change.at.toISOString()) return data;
        if (existing) throw new Error('Smena identifikatori band.');
        if (data.recovery.some((entry) => entry.mayBeActive)) {
          throw new Error('Noaniq eski faol smena bor. Avval tiklash tafsilotlarini tekshiring.');
        }
        if (change.payroll && !validPayroll(change.payroll)) throw new Error('Invalid payroll snapshot.');
        const entry = startShift(data.records, change.at, now);
        const record = { ...entry, ...metadata(change.id, timestamp, timestamp), workplaceSnapshot: change.workplaceSnapshot, ...(change.payroll ? { payroll: change.payroll } : {}) };
        return { ...data, records: [...data.records, record] };
      }
      if (existing?.endedAt === change.at.toISOString()) return data;
      if (change.mode === 'extend' && (!existing || existing.endedAt !== change.expectedEnd)) {
        throw new Error('Smena o‘zgargan. Qayta ochib tekshiring.');
      }
      const entry = change.mode === 'extend' && existing
        ? { ...extendShift(data.records, existing, change.at, now),
            extensions: [...(existing.extensions ?? []), { previousEnd: change.expectedEnd, newEnd: change.at.toISOString(), editedAt: timestamp }] }
        : finishShift(data.records, change.id, change.at, now);
      return {
        ...data,
        records: data.records.map((shift) => shift.id === entry.id
          ? { ...shift, ...entry, updatedAt: timestamp } : shift),
      };
    }),
  };

  const settingsRepository: SettingsRepository = {
    load: async () => settingsView(await settings.load()),
    setPayday: (payday) => runPayrollWrite(async () => {
      if (!validPayday(payday)) throw new Error('To‘lov kuni 1 dan 31 gacha bo‘lishi kerak.');
      const data = await settings.update((previous) => {
        const current = previous.records[0] ?? defaultSettings;
        if (current.payday === payday && previous.records.length && !settingsView(previous).needsReview) return previous;
        const timestamp = clock().toISOString();
        return { ...previous, records: [{ ...current, payday, createdAt: current.createdAt ?? timestamp, updatedAt: timestamp }] };
      });
      return settingsView(data);
    }),
  };

  const advanceRepository: AdvanceRepository = {
    load: async () => advanceView(await advances.load()),
    save: (change) => runPayrollWrite(async () => {
      if (!validId(change.id)) throw new Error('Avans identifikatori noto‘g‘ri.');
      const { current, needsReview } = settingsView(await settings.load());
      const data = await advances.update((previous) => {
        const now = clock();
        const timestamp = now.toISOString();
        const existing = previous.records.find((entry) => entry.id === change.id);
        const requestedDate = change.mode === 'remove' ? undefined : change.date;
        const today = workDate(now);
        if (change.startDay !== undefined && !validPayday(change.startDay)) throw new Error('Invalid pay period.');
        const [start, end] = change.startDay ? anchoredPeriod(today, change.startDay) : [undefined, undefined];
        const period = start && end ? { start, end } : payrollPeriod(today, current.payday);
        if (change.mode !== 'remove' && change.currency !== undefined && (!isCurrency(change.currency) ||
            (existing && (existing.currency ?? 'UZS') !== change.currency))) throw new Error('Invalid currency.');
        if (requestedDate !== undefined && (needsReview || !isCalendarDate(requestedDate) || requestedDate > today ||
            !containsDate(period, requestedDate))) {
          throw new Error('Avans sanasi joriy hisob davrida va bugundan kech bo‘lmasligi kerak.');
        }
        if (change.mode === 'add') {
          const amount = parseAdvanceAmount(change.amount);
          if (existing?.amount === amount && existing.note === change.note &&
              (requestedDate === undefined || advanceDate(existing).date === requestedDate)) return previous;
          if (existing) throw new Error('Avans identifikatori band.');
          const entry = createAdvance(change.amount, change.note, now);
          const record = { ...entry, ...metadata(change.id, timestamp, timestamp), createdAt: timestamp,
            ...(requestedDate ? { date: requestedDate, cloudDate: true } : {}), ...(change.currency ? { currency: change.currency } : {}) };
          return { ...previous, records: [record, ...previous.records] };
        }
        if (!existing) {
          if (change.mode === 'remove') return previous;
          throw new Error('Avans topilmadi.');
        }
        if (needsReview) throw new Error('Hisob kuni tiklashni talab qiladi.');
        if (!containsDate(period, advanceDate(existing).date)) {
          throw new Error('Avans joriy hisob davriga kirmaydi.');
        }
        if (change.mode === 'remove') {
          return { ...previous, records: previous.records.filter((entry) => entry.id !== change.id) };
        }
        const amount = parseAdvanceAmount(change.amount);
        if (existing.amount === amount && existing.note === change.note &&
            (requestedDate === undefined || advanceDate(existing).date === requestedDate)) return previous;
        return {
          ...previous,
          records: previous.records.map((entry) => entry.id === change.id
            ? { ...entry, amount, note: change.note, updatedAt: timestamp,
              ...(requestedDate ? { date: requestedDate, cloudDate: true } : {}) } : entry),
        };
      });
      return advanceView(data);
    }),
  };

  async function adjustVariableAmount(change: { shiftId: string; id: string; expectedRevision: number; amount: number },
    payments: readonly import('@/core/payroll/ledger').Payment[]) {
    if (!validId(change.id) || !Number.isSafeInteger(change.amount) || change.amount < 1 || change.amount > 1_000_000_000_000) throw new Error('AMOUNT');
    return shifts.update(data => {
      const shift = data.records.find(row => row.id === change.shiftId);
      const before = shift && variableAmount(shift);
      if (!shift?.endedAt || !shift.payroll || before === undefined) throw new Error('LEDGER_CONFLICT');
      const edits = shift.variableAmountEdits ?? [];
      const replay = edits.find(edit => edit.id === change.id);
      if (replay) {
        if (replay.amount !== change.amount || edits[change.expectedRevision]?.id !== replay.id) throw new Error('LEDGER_CONFLICT');
        return data;
      }
      if (edits.length !== change.expectedRevision) throw new Error('LEDGER_CONFLICT');
      const now = clock();
      if (workDate(Date.parse(shift.endedAt)) !== workDate(now)) throw new Error('DATE_CHANGED');
      const earnedDay = workDate(Date.parse(shift.startedAt));
      if (payments.some(payment => !payment.voided && payment.currency === shift.payroll?.currency &&
          payment.allocations.some(allocation => allocation.date === earnedDay))) throw new Error('ALLOCATED');
      if (before === change.amount) return data;
      const editedAt = now.toISOString();
      return { ...data, records: data.records.map(row => row.id === shift.id ? { ...row, updatedAt: editedAt,
        variableAmountEdits: [...edits, { id: change.id, previousAmount: before, amount: change.amount, editedAt }] } : row) };
    });
  }

  async function applyShift(record: ShiftRecord, expected: string | null, archive = false) {
    let applied = false;
    await shifts.update(data => {
      const previous = data.records.find(entry => entry.id === record.id);
      if (comparable('shifts', previous ?? null) !== expected ||
          (record.endedAt === null && (data.recovery.some(entry => entry.mayBeActive) ||
            data.records.some(entry => entry.id !== record.id && entry.endedAt === null)))) return data;
      applied = true;
      return { records: [...data.records.filter(entry => entry.id !== record.id), { ...record,
        ...(record.closedAt === undefined && previous?.closedAt ? { closedAt: previous.closedAt } : {}),
        ...(record.extensions === undefined && previous?.extensions ? { extensions: previous.extensions } : {}),
        ...(record.variableAmountEdits === undefined && previous?.variableAmountEdits && record.payroll?.method === 'variable' &&
          record.payroll.amount === previous.payroll?.amount ? { variableAmountEdits: previous.variableAmountEdits } : {}),
      }],
        recovery: archive && previous ? [...data.recovery, issue(SHIFT_KEY, previous, 'Sinxronizatsiya ziddiyati: mahalliy nusxa.', false)] : data.recovery };
    });
    return applied;
  }

  async function applyAdvance(record: AdvanceRecord, deleted: boolean, expected: string | null, archive = false) {
    let applied = false;
    await advances.update(data => {
      const previous = data.records.find(entry => entry.id === record.id);
      if (comparable('advances', previous ? advanceDate(previous) : null) !== expected) return data;
      applied = true;
      const records = data.records.filter(entry => entry.id !== record.id);
      return { records: deleted ? records : [...records, { ...record, cloudDate: true }],
        recovery: archive && previous ? [...data.recovery, issue(ADVANCE_KEY, previous, 'Sinxronizatsiya ziddiyati: mahalliy nusxa.')] : data.recovery };
    });
    return applied;
  }

  async function applySettings(record: SettingsRecord, expected: string | null, archive = false) {
    let applied = false;
    await settings.update(data => {
      const previous = settingsView(data).current;
      const fingerprint = previous.updatedAt === null && previous.payday === 5 ? null : comparable('settings', { payday: previous.payday });
      if (fingerprint !== expected || (settingsView(data).needsReview && !archive)) return data;
      applied = true;
      return { records: [record], recovery: archive ? [...data.recovery, issue(SETTINGS_KEY, previous, 'Sinxronizatsiya ziddiyati: mahalliy nusxa.')] : data.recovery };
    });
    return applied;
  }

  async function importShift(record: ShiftRecord) {
    await shifts.update(data => {
      const existing = data.records.find(entry => entry.id === record.id);
      if (existing && comparable('shifts', existing) !== comparable('shifts', record)) throw new Error('Import identifikatori band.');
      if (existing) return data;
      if (!record.endedAt) throw new Error('Faol smenani import qilib bo‘lmaydi.');
      const overlap = findOverlappingShift(data.records, new Date(record.startedAt), new Date(record.endedAt));
      if (overlap) throw new Error('Import qilingan smena mavjud smena bilan kesishmoqda.');
      return { ...data, records: [...data.records, record] };
    });
  }

  async function importAdvance(record: AdvanceRecord) {
    await advances.update(data => {
      const existing = data.records.find(entry => entry.id === record.id);
      if (existing && comparable('advances', advanceDate(existing)) !== comparable('advances', record)) throw new Error('Import identifikatori band.');
      const imported = { ...record, cloudDate: true };
      return existing ? data : { ...data, records: [...data.records, imported] };
    });
  }

  return { shifts: shiftRepository, advances: advanceRepository, settings: settingsRepository,
    applyShift, applyAdvance, applySettings, importShift, importAdvance, adjustVariableAmount };
}
