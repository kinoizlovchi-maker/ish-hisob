import { isCurrency } from '../../../../functions/src/payroll';
import { WORK_TIME_ZONE } from '@/core/datetime';
import { validAdvanceRecord, validShiftRecord } from '@/data/migrations/workRecords';
import { iso, object, positiveInteger, validCoordinates, validId, validMetadata, validSettings } from '@/data/validation';
import type { CloudDocument } from '@/services/firebase/reader';
import { FirebaseFoundationError } from '@/services/firebase/errors';

export const FIRESTORE_CURRENCY = 'UZS';

export type FirebaseScope =
  | { kind: 'personal'; uid: string }
  | { kind: 'organization'; uid: string; accountId: string };

export function isDocumentId(value: unknown): value is string {
  return validId(value) && value !== '.' && value !== '..' && !/^__.*__$/.test(value);
}

export function accountPath(scope: FirebaseScope): string {
  if (scope.kind !== 'personal' && scope.kind !== 'organization') throw new FirebaseFoundationError('invalid-scope', 'Firebase hisob turi noto‘g‘ri.');
  if (!isDocumentId(scope.uid)) throw new FirebaseFoundationError('invalid-scope', 'Firebase foydalanuvchi ID noto‘g‘ri.');
  const accountId = scope.kind === 'personal' ? 'personal_' + scope.uid : scope.accountId;
  if (!isDocumentId(accountId) || (scope.kind === 'organization' && !/^org_.+/.test(accountId))) {
    throw new FirebaseFoundationError('invalid-scope', 'Firebase hisob ID noto‘g‘ri.');
  }
  return 'accounts/' + accountId;
}

function timestamp(value: unknown): string | undefined {
  if (!object(value) || typeof value.toDate !== 'function') return undefined;
  try {
    const date: unknown = value.toDate();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  } catch {
    return undefined;
  }
}

function decode(document: CloudDocument, accountId: string): (Record<string, unknown> & { createdAt: string; updatedAt: string }) | null {
  const fields = document.data;
  if (!object(fields) || !isDocumentId(document.id) || fields.id !== document.id ||
      fields.accountId !== accountId || fields.schemaVersion !== 1 || !positiveInteger(fields.revision)) return null;
  const createdAt = timestamp(fields.createdAt);
  const updatedAt = timestamp(fields.updatedAt);
  if (!createdAt || !updatedAt || updatedAt < createdAt) return null;
  return { ...fields, createdAt, updatedAt };
}

export function decodeShift(document: CloudDocument, accountId: string, uid: string) {
  const value = decode(document, accountId);
  if (!value || value.subjectUid !== uid || !isCurrency(value.currency) || value.timeZone !== WORK_TIME_ZONE) return null;
  if (accountId.startsWith('org_') && (value.payroll !== undefined || value.currency !== FIRESTORE_CURRENCY)) return null;
  const entry = { ...value, startedAt: timestamp(value.startedAt), endedAt: value.endedAt === null ? null : timestamp(value.endedAt) };
  return validShiftRecord(entry) && (entry.payroll?.currency ?? FIRESTORE_CURRENCY) === value.currency ? entry : null;
}

export function decodeAdvance(document: CloudDocument, accountId: string, uid: string) {
  const value = decode(document, accountId);
  if (!value || value.subjectUid !== uid || !isCurrency(value.currency) ||
      (accountId.startsWith('org_') && value.currency !== FIRESTORE_CURRENCY) || value.timeZone !== WORK_TIME_ZONE || value.deletedAt !== null) return null;
  return validAdvanceRecord(value) ? value : null;
}

export function decodeSettings(document: CloudDocument, accountId: string) {
  const value = decode(document, accountId);
  if (!value || value.currency !== FIRESTORE_CURRENCY || value.timeZone !== WORK_TIME_ZONE ||
      (value.workplaceId !== null && !isDocumentId(value.workplaceId))) return null;
  const workplaceId = value.workplaceId;
  return validSettings(value) ? { current: value, workplaceId } : null;
}

export function decodeWorkplace(document: CloudDocument, accountId: string) {
  const value = decode(document, accountId);
  if (!value || value.timeZone !== WORK_TIME_ZONE || !validMetadata(value) ||
      !validCoordinates(value) || !iso(value.updatedAt)) return null;
  return value;
}
