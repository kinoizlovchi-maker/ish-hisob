import type { FirebaseConfig } from '@/config/firebase';
import { FirebaseFoundationError } from './errors';
import type { FirebaseReader } from './reader';

export async function openFirebaseReader(_config: Extract<FirebaseConfig, { status: 'ready' }>, _uid?: string): Promise<FirebaseReader> {
  throw new FirebaseFoundationError('unsupported-platform', 'Firebase’ning native adapteri Android va iOS uchun mavjud.');
}
