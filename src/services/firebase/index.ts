import { firebaseConfig } from '@/config/firebase';
import { openFirebaseReader } from './client';
import { FirebaseFoundationError } from './errors';
import type { FirebaseReader } from './reader';

export async function connectFirebaseReader(uid?: string): Promise<FirebaseReader | null> {
  const config = firebaseConfig();
  if (config.status === 'disabled') return null;
  if (config.status === 'invalid') throw new FirebaseFoundationError('invalid-config', config.message);
  return openFirebaseReader(config, uid);
}
