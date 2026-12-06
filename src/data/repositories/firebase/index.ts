import { defaultSettings, mayBeActive } from '@/data/migrations/workRecords';
import type {
  AdvanceRepository, RecordMetadata, Records, SettingsRepository, ShiftRepository, WorkplaceRepository,
} from '@/data/repositories/contracts';
import { issue } from '@/data/validation';
import { connectFirebaseReader } from '@/services/firebase';
import { rejectCloudWrite } from '@/services/firebase/errors';
import type { CloudDocument, FirebaseReader } from '@/services/firebase/reader';
import { accountPath, decodeAdvance, decodeSettings, decodeShift, decodeWorkplace, type FirebaseScope } from './schema';

function decodedRecords<T extends RecordMetadata>(
  documents: readonly CloudDocument[],
  source: string,
  decode: (doc: CloudDocument) => T | null,
  potentiallyActive = false,
): Records<T> {
  const records: T[] = [];
  const recovery = [];
  for (const document of documents) {
    const value = decode(document);
    if (value) records.push(value);
    else recovery.push(issue(source + '/' + document.id, document.data, 'Firestore yozuvi sxemaga mos emas.',
      potentiallyActive && mayBeActive(document.data)));
  }
  return { records, recovery };
}

export function createFirebaseRepositories(reader: FirebaseReader, scope: FirebaseScope) {
  const root = accountPath(scope);
  const accountId = root.slice('accounts/'.length);
  const settingsPath = root + '/settings/settings';

  async function readSettings() {
    const document = await reader.get(settingsPath);
    const decoded = document ? decodeSettings(document, accountId) : null;
    const recovery = document && !decoded
      ? [issue(settingsPath, document.data, 'Firestore sozlamalari sxemaga mos emas.')]
      : [];
    return { decoded, recovery };
  }

  const shifts: ShiftRepository = {
    async load() {
      const source = root + '/shifts';
      return decodedRecords(await reader.list(source, [{ field: 'subjectUid', value: scope.uid }]),
        source, (doc) => decodeShift(doc, accountId, scope.uid), true);
    },
    save: rejectCloudWrite,
  };

  const advances: AdvanceRepository = {
    async load() {
      const source = root + '/advances';
      return decodedRecords(await reader.list(source, [
        { field: 'subjectUid', value: scope.uid }, { field: 'deletedAt', value: null },
      ]), source, (doc) => decodeAdvance(doc, accountId, scope.uid));
    },
    save: rejectCloudWrite,
  };

  const settings: SettingsRepository = {
    async load() {
      const { decoded, recovery } = await readSettings();
      return { current: decoded?.current ?? defaultSettings, needsReview: !!recovery.length, recovery };
    },
    setPayday: rejectCloudWrite,
  };

  const workplace: WorkplaceRepository = {
    async load() {
      const { decoded, recovery } = await readSettings();
      if (!decoded?.workplaceId) return { available: true, current: null, recoveryCount: recovery.length };
      const document = await reader.get(root + '/workplaces/' + decoded.workplaceId);
      const current = document ? decodeWorkplace(document, accountId) : null;
      return { available: true, current, recoveryCount: current ? 0 : 1 };
    },
    async history() {
      const source = root + '/workplaces';
      const history = decodedRecords(await reader.list(source), source, (doc) => decodeWorkplace(doc, accountId));
      if (history.recovery.length) throw new Error('Firestore ishxona tarixi tekshiruv talab qiladi.');
      return history.records;
    },
    save: rejectCloudWrite,
  };

  return { shifts, advances, workplace, settings };
}

/** Call from a future authenticated session. Firestore Rules verify the actual Firebase UID. */
export async function connectFirebaseRepositories(scope: FirebaseScope) {
  accountPath(scope);
  const reader = await connectFirebaseReader(scope.uid);
  return reader ? createFirebaseRepositories(reader, scope) : null;
}
