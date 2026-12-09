import { validAdvanceRecord, validShiftRecord } from '@/data/migrations/workRecords';
import type { AdvanceRecord, SettingsRecord, ShiftRecord, WorkplaceRecord } from '@/data/repositories/contracts';
import { validCoordinates, validMetadata, validSettings } from '@/data/validation';
import type { LocalWorkData, WorkRepositories } from '@/data/state';
import type { Projection } from './engine';
import { comparable, SyncError, type CloudRow, type Entity } from './model';

export interface CloudLocal {
  applyShift(record: ShiftRecord, expected: string | null, archive?: boolean): Promise<boolean>;
  applyAdvance(record: AdvanceRecord, deleted: boolean, expected: string | null, archive?: boolean): Promise<boolean>;
  applySettings(record: SettingsRecord, expected: string | null, archive?: boolean): Promise<boolean>;
  applyWorkplace(record: WorkplaceRecord, expected: string | null): Promise<boolean>;
  workplaceHistory(): Promise<readonly WorkplaceRecord[]>;
}

export function createProjection(data: LocalWorkData, local: CloudLocal & WorkRepositories): Projection {
  return {
    async recover(job) {
      switch (job.entity) {
        case 'shifts': {
          const shift = (await local.shifts.load())?.records.find(row => row.id === job.id);
          const isStart = typeof job.payload.startedAt === 'string' && job.payload.endedAt === null;
          if (!shift || (job.payload.startedAt !== undefined && shift.startedAt !== job.payload.startedAt) ||
              (!isStart && shift.endedAt !== job.payload.endedAt)) return null;
          return { startedAt: shift.startedAt, endedAt: isStart ? null : shift.endedAt, hourlyRate: shift.hourlyRate,
            workplaceSnapshot: shift.workplaceSnapshot ?? null, ...(typeof job.payload.expectedEnd === 'string' ? { expectedEnd: job.payload.expectedEnd } : {}), ...(shift.payroll ? { payroll: shift.payroll } : {}), imported: job.payload.imported === true };
        }
        case 'advances': {
          const state = await local.advances.load();
          if (!state) return null;
          const advance = state.records.find(row => row.id === job.id);
          if (job.action === 'remove') return advance ? null : { ...(job.payload.startDay ? { startDay: job.payload.startDay } : {}) };
          if (!advance || advance.amount !== job.payload.amount || advance.note !== job.payload.note ||
              (job.payload.date !== undefined && advance.date !== job.payload.date)) return null;
          const occurredAt = advance.createdAt;
          return { occurredAt, date: advance.date, amount: advance.amount, note: advance.note, ...(advance.currency ? { currency: advance.currency } : {}),
            ...(job.payload.startDay ? { startDay: job.payload.startDay } : {}), imported: job.payload.imported === true };
        }
        case 'settings': {
          const settings = (await local.settings.load())?.current;
          return settings && settings.payday === job.payload.payday ? { payday: settings.payday } : null;
        }
        case 'workplaces': {
          const record = (await local.workplaceHistory()).find(row => row.id === job.id);
          return record ? { previousWorkplaceId: job.payload.previousWorkplaceId ?? null } : null;
        }
      }
    },
    async wire(job) {
      if (job.entity !== 'workplaces') return job.payload;
      const workplace = (await local.workplaceHistory()).find(row => row.id === job.id);
      if (!workplace) throw new SyncError('invalid');
      return { ...job.payload, lat: workplace.lat, lon: workplace.lon, accuracy: workplace.accuracy };
    },
    async current(entity: Entity, id: string) {
      switch (entity) {
        case 'shifts': {
          const state = await local.shifts.load();
          if (!state) throw new SyncError('invalid');
          return comparable(entity, state.records.find(row => row.id === id) ?? null);
        }
        case 'advances': {
          const state = await local.advances.load();
          if (!state) throw new SyncError('invalid');
          return comparable(entity, state.records.find(row => row.id === id) ?? null);
        }
        case 'settings': {
          const state = await local.settings.load();
          if (!state || state.needsReview) throw new SyncError('invalid');
          return state.current.updatedAt === null && state.current.payday === 5 ? null : comparable(entity, { payday: state.current.payday });
        }
        case 'workplaces': {
          const state = await local.workplace.load();
          if (!state?.available) throw new SyncError('invalid');
          return comparable(entity, state.current ? { id: state.current.id } : null);
        }
      }
    },
    apply(entity: Entity, row: CloudRow, expected: string | null, archive = false) {
      switch (entity) {
        case 'shifts': return validShiftRecord(row) ? local.applyShift(row, expected, archive) : Promise.resolve(false);
        case 'advances': return validAdvanceRecord(row) ? local.applyAdvance(row, !!row.deletedAt, expected, archive) : Promise.resolve(false);
        case 'settings': return validSettings(row) ? local.applySettings(row, expected, archive) : Promise.resolve(false);
        case 'workplaces': return validMetadata(row) && validCoordinates(row) ? local.applyWorkplace(row, expected) : Promise.resolve(false);
      }
    },
    refresh: () => data.refresh(),
  };
}
