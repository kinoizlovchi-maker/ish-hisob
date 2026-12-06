export const currencies = { UZS: 0, USD: 2, EUR: 2 } as const;
export type Currency = keyof typeof currencies;
export const methods = ['hourly', 'daily', 'monthly', 'shift', 'variable'] as const;
export type PayrollMethod = typeof methods[number];
export interface PayrollSnapshot {
  method: PayrollMethod;
  currency: Currency;
  amount: number;
  monthly?: { start: string; end: string; scheduledDays: number; startDay: number; weekdays: number[] };
}

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && Object.hasOwn(currencies, value);
}

export function parseMinor(input: string, currency: Currency, maximum = 1_000_000_000_000) {
  const value = input.trim().replace(',', '.');
  const precision = currencies[currency];
  if (!new RegExp(precision ? '^\\d+(\\.\\d{1,' + precision + '})?$' : '^\\d+$').test(value) || value.length > 20) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole + fraction.padEnd(precision, '0'));
  return Number.isSafeInteger(amount) && amount > 0 && amount <= maximum ? amount : null;
}

function dayNumber(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value) ? time / 86400000 : NaN;
}

export function scheduledDays(start: string, end: string, weekdays: readonly number[]) {
  const first = dayNumber(start);
  const last = dayNumber(end);
  if (!(last >= first && last - first < 62)) return 0;
  let count = 0;
  for (let day = first; day <= last; day++) if (weekdays.includes((day + 4) % 7)) count++;
  return count;
}

export function validPayroll(value: unknown): value is PayrollSnapshot {
  if (typeof value !== 'object' || !value) return false;
  const row = value as Partial<PayrollSnapshot>;
  if (Object.keys(row).some(key => !['method', 'currency', 'amount', 'monthly'].includes(key))) return false;
  if (!methods.includes(row.method as PayrollMethod) || !isCurrency(row.currency) ||
      typeof row.amount !== 'number' || !Number.isSafeInteger(row.amount) || row.amount <= 0 || row.amount > 1_000_000_000_000) return false;
  if (row.method !== 'monthly') return row.monthly === undefined;
  const period = row.monthly;
  return !!period && Object.keys(period).every(key => ['start', 'end', 'scheduledDays', 'startDay', 'weekdays'].includes(key)) && Array.isArray(period.weekdays) && period.weekdays.length > 0 && period.weekdays.length <= 7 &&
    period.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
    new Set(period.weekdays).size === period.weekdays.length &&
    Number.isInteger(period.startDay) && period.startDay >= 1 && period.startDay <= 31 && Number.isFinite(dayNumber(period.start)) &&
    anchoredPeriod(period.start, period.startDay).join('/') === period.start + '/' + period.end &&
    period.scheduledDays > 0 && period.scheduledDays === scheduledDays(period.start, period.end, period.weekdays);
}

export function payrollKey(value: unknown) {
  if (!validPayroll(value)) return '';
  const p = value.monthly;
  return JSON.stringify([value.method, value.currency, value.amount, p ? [p.start, p.end, p.scheduledDays, p.startDay, [...p.weekdays].sort()] : null]);
}

export function anchoredPeriod(date: string, day: number): [string, string] {
  const [year, month] = date.split('-').map(Number);
  const point = (offset: number) => new Date(Date.UTC(year, month - 1 + offset, Math.min(day, new Date(Date.UTC(year, month + offset, 0)).getUTCDate())));
  const offset = date < point(0).toISOString().slice(0, 10) ? -1 : 0;
  return [point(offset).toISOString().slice(0, 10), new Date(point(offset + 1).getTime() - 86400000).toISOString().slice(0, 10)];
}

export function payrollAmount(payroll: PayrollSnapshot | undefined, hourlyRate: number, duration: number) {
  if (payroll && payroll.method !== 'hourly') return payroll.method === 'monthly' ? 0n : BigInt(payroll.amount);
  return (BigInt(duration) * BigInt(payroll?.amount ?? hourlyRate) + 1_800_000n) / 3_600_000n;
}
