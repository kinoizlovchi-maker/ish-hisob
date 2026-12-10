import { isCurrency } from '../../../functions/src/payroll';
import type { Credit, Ledger, Payment } from '@/core/payroll/ledger';
import type { KeyValue } from '../storage/keyValue';
import { serialQueue } from '../storage/keyValue';
import { object, parse } from '../validation';

const key = 'ishhisob:payroll-ledger:v1';
const validDate = (value: unknown): value is string => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const integer = (value: unknown, min = 0): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min;

function base(row: unknown): row is Record<string, unknown> {
  return object(row) && typeof row.id === 'string' && row.id.length > 0 && isCurrency(row.currency) &&
    integer(row.amount) && integer(row.revision, 1) && typeof row.at === 'string' &&
    Number.isFinite(Date.parse(row.at)) && (row.voided === undefined || row.voided === true);
}

function credit(row: unknown): row is Credit {
  if (!base(row) || !validDate(row.date) || !object(row.snapshot) || !integer(row.snapshot.rate)) return false;
  if (row.method === 'daily') return row.amount === row.snapshot.rate;
  if (row.method === 'commission') return integer(row.snapshot.sales) && row.snapshot.rate <= 10000;
  return row.method === 'monthly' && object(row.snapshot.period) && validDate(row.snapshot.period.start) &&
    validDate(row.snapshot.period.end) && integer(row.snapshot.planned, 1) && integer(row.snapshot.ordinal, 1);
}

function payment(row: unknown): row is Payment {
  return base(row) && integer(row.amount, 1) && Array.isArray(row.allocations) && row.allocations.every(item =>
    object(item) && validDate(item.date) && integer(item.amount, 1)) &&
    row.allocations.reduce((sum, item) => sum + BigInt(item.amount), 0n) === BigInt(row.amount);
}

function decode(raw: string | null): Ledger {
  if (raw === null) return { version: 1, credits: [], payments: [], audit: [], reminders: {} };
  const row = parse(raw);
  if (!object(row) || row.version !== 1 || !Array.isArray(row.credits) || !row.credits.every(credit) ||
    !Array.isArray(row.payments) || !row.payments.every(payment) ||
    new Set(row.credits.map(item => item.id)).size !== row.credits.length ||
    new Set(row.payments.map(item => item.id)).size !== row.payments.length) throw new Error('LEDGER_FORMAT');
  const unchanged = [...row.credits, ...row.payments].every(item => item.revision === 1 && !item.voided);
  const audit = row.audit === undefined && unchanged ? [] : row.audit;
  const reminders = row.reminders === undefined ? {} : row.reminders;
  if (!Array.isArray(audit) || !audit.every(item => credit(item) || payment(item)) || !object(reminders) ||
      !Object.entries(reminders).every(([currency, date]) => isCurrency(currency) && validDate(date))) throw new Error('LEDGER_FORMAT');
  return { version: 1, credits: row.credits, payments: row.payments, audit, reminders };
}

export function createPayrollLedger(storage: KeyValue) {
  const run = serialQueue();
  return {
    async load() { return decode(await storage.get(key)); },
    mutate(change: (draft: Ledger, storage: KeyValue) => boolean | Promise<boolean>) {
      return run(async () => {
        if (storage.transaction) return storage.transaction(async tx => {
          const draft = decode(await tx.get(key));
          if (await change(draft, tx)) {
            const next = JSON.stringify(draft);
            decode(next);
            await tx.set(key, next);
          }
          return draft;
        });
        for (let attempt = 0; attempt < 8; attempt++) {
          const raw = await storage.get(key);
          const draft = decode(raw);
          if (!await change(draft, storage)) return draft;
          const next = JSON.stringify(draft);
          decode(next);
          if (storage.compareAndSet) {
            if (await storage.compareAndSet(key, raw, next)) return draft;
          } else {
            await storage.set(key, next);
            return draft;
          }
        }
        throw new Error('LEDGER_CONFLICT');
      });
    },
  };
}
