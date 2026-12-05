import type { DocumentData, QueryDocumentSnapshot } from '@react-native-firebase/firestore';
import type { FirebaseConfig } from '@/config/firebase';
import { FirebaseFoundationError, firebaseReadError } from './errors';
import type { FirebaseReader, CloudDocument, EqualityFilter } from './reader';

const PAGE_SIZE = 100;

export async function openFirebaseReader(config: Extract<FirebaseConfig, { status: 'ready' }>): Promise<FirebaseReader> {
  const { db, firestore } = await prepareNativeClient(config.projectId);

  return {
    async get(path) {
      try {
        const result = await firestore.getDocFromServer(firestore.doc(db, path));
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
          const page = await firestore.getDocsFromServer(firestore.query(
            collection, ...clauses, ...(cursor ? [firestore.startAfter(cursor)] : []), firestore.limit(PAGE_SIZE),
          ));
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

async function prepareNativeClient(projectId: string) {
  try {
    const [application, firestore] = await Promise.all([
      import('@react-native-firebase/app'),
      import('@react-native-firebase/firestore'),
    ]);
    const app = application.getApp();
    if (!app.options.appId || app.options.projectId !== projectId) {
      throw new FirebaseFoundationError('invalid-config', 'Native Firebase fayli tanlangan loyiha bilan mos emas.');
    }
    return { db: firestore.getFirestore(app), firestore };
  } catch (error) {
    if (error instanceof FirebaseFoundationError) throw error;
    throw new FirebaseFoundationError('native-unavailable', 'Firebase moduli yoki native konfiguratsiyasi mavjud emas.');
  }
}
