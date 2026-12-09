import { canUseCloud } from '@/services/auth/session';
import { authSession } from '@/services/auth';
import type { DocumentData, QueryDocumentSnapshot } from '@react-native-firebase/firestore';
import type { FirebaseConfig } from '@/config/firebase';
import { nativeFirebaseApp } from './native-app.native';
import { nativeAppCheck } from './app-check.native';
import { FirebaseFoundationError, firebaseReadError } from './errors';
import type { FirebaseReader, CloudDocument, EqualityFilter } from './reader';

const PAGE_SIZE = 100;

export async function openFirebaseReader(config: Extract<FirebaseConfig, { status: 'ready' }>, expectedUid?: string): Promise<FirebaseReader> {
  const [app, firestore, auth] = await Promise.all([nativeFirebaseApp(config.projectId), import('@react-native-firebase/firestore'), import('@react-native-firebase/auth')]);
  await nativeAppCheck(app);
  const db = firestore.getFirestore(app);
  const session = auth.getAuth(app);
  const uid = expectedUid ?? session.currentUser?.uid;
  function assertSession() {
    const user = authSession.getSnapshot().user;
    if (!canUseCloud(user) || !uid || session.currentUser?.uid !== uid || user?.uid !== uid || user.projectId !== config.projectId) {
      throw new FirebaseFoundationError('unauthenticated', 'Firebase sessiyasi o‘zgardi.');
    }
  }
  assertSession();

  return {
    async get(path) {
      try {
        assertSession();
        const result = await firestore.getDocFromServer(firestore.doc(db, path));
        assertSession();
        return result.exists() ? { id: result.id, data: result.data() } : null;
      } catch (error) {
        throw firebaseReadError(error);
      }
    },
    async list(path: string, filters: readonly EqualityFilter[] = []) {
      try {
        const collection = firestore.collection(db, path);
        const clauses = [
          ...filters.map(({ field, value }) => firestore.where(field, '==', value)),
          firestore.orderBy('createdAt', 'desc'),
          firestore.orderBy(firestore.documentId(), 'desc'),
        ];
        const documents = new Map<string, CloudDocument>();
        let cursor: QueryDocumentSnapshot<DocumentData> | undefined;
        while (true) {
          assertSession();
          const page = await firestore.getDocsFromServer(firestore.query(
            collection, ...clauses, ...(cursor ? [firestore.startAfter(cursor)] : []), firestore.limit(PAGE_SIZE),
          ));
          assertSession();
          for (const entry of page.docs) documents.set(entry.id, { id: entry.id, data: entry.data() });
          if (page.size < PAGE_SIZE) return [...documents.values()];
          cursor = page.docs[page.docs.length - 1];
        }
      } catch (error) {
        throw firebaseReadError(error);
      }
    },
  };
}
