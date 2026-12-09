import { intervalsOverlap } from './shift-rules';
import { HttpsError } from 'firebase-functions/v2/https';
import { entities, type Entity, type JsonRecord, type Operation } from './protocol';

export const RATE = 25_000;
export const ZONE = 'Asia/Tashkent';
export const RADIUS = 10;

export function bad(message: string): never {
  throw new HttpsError('invalid-argument', message);
}

export function object(value: unknown): JsonRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return bad('Invalid value.');
  return value as JsonRecord;
}

export function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._-]{1,180}$/.test(value) || value === '.' || value === '..' || /^__.*__$/.test(value)) return bad('Invalid identifier.');
  return value;
}

export function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return bad('Invalid integer.');
  return value;
}

export function finite(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return bad('Invalid number.');
  return value;
}

export function dateTime(value: unknown): Date {
  if (typeof value !== 'string') return bad('Invalid timestamp.');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) return bad('Invalid timestamp.');
  return date;
}

const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

export function businessDay(date: Date) {
  const parts = dateFormat.formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export function operation(input: unknown): Operation {
  const data = object(input);
  const entity = data.entity;
  if (typeof entity !== 'string' || !entities.some(candidate => candidate === entity)) return bad('Invalid collection.');
  const action = data.action;
  if (action !== 'put' && action !== 'remove' && action !== 'approve' && action !== 'reject') return bad('Invalid action.');
  return {
    operationId: id(data.operationId), accountId: id(data.accountId), entity: entity as Entity,
    id: id(data.id), action, expectedRevision: integer(data.expectedRevision, 0, 1_000_000_000), payload: object(data.payload),
  };
}

export function payrollPeriod(day: string, payday: number) {
  const [year, month] = day.split('-').map(Number);
  const deadline = (offset: number) => new Date(Date.UTC(year, month + offset - 1,
    Math.min(payday, new Date(Date.UTC(year, month + offset, 0)).getUTCDate())));
  const offset = day > deadline(0).toISOString().slice(0, 10) ? 1 : 0;
  const previous = deadline(offset - 1);
  previous.setUTCDate(previous.getUTCDate() + 1);
  return [previous.toISOString().slice(0, 10), deadline(offset).toISOString().slice(0, 10)] as const;
}

export function shiftsOverlap(aStart: Date, aEnd: Date | null, bStart: Date, bEnd: Date | null): boolean {
  const aEndTime = aEnd?.getTime() ?? Infinity;
  const bEndTime = bEnd?.getTime() ?? Infinity;
  return intervalsOverlap(aStart.getTime(), aEndTime, bStart.getTime(), bEndTime);
}
