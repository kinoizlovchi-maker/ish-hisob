import type { FirebaseApp } from '@react-native-firebase/app';
import { firebaseConfig } from '@/config/firebase';
import { FirebaseFoundationError } from './errors';

export async function nativeFirebaseApp(projectId: string): Promise<FirebaseApp> {
  const config = firebaseConfig();
  if (config.status !== 'ready' || config.projectId !== projectId) {
    throw new FirebaseFoundationError('invalid-config', 'Firebase loyihasi mos emas.');
  }
  try {
    const { getApp } = await import('@react-native-firebase/app');
    const app = getApp();
    if (!app.options.appId || app.options.projectId !== projectId) {
      throw new FirebaseFoundationError('invalid-config', 'Native Firebase loyihasi konfiguratsiyaga mos emas.');
    }
    return app;
  } catch (error) {
    if (error instanceof FirebaseFoundationError) throw error;
    throw new FirebaseFoundationError('native-unavailable', 'Firebase native ilovasi yuklanmadi.');
  }
}

export async function configuredNativeApp() {
  const config = firebaseConfig();
  if (config.status !== 'ready') throw new FirebaseFoundationError('invalid-config', 'Firebase sozlanmagan.');
  return nativeFirebaseApp(config.projectId);
}
