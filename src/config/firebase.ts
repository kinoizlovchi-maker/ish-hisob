export type FirebaseConfig =
  | { status: 'disabled' }
  | { status: 'invalid'; message: string }
  | { status: 'ready'; environment: 'development' | 'production'; projectId: string };

interface FirebaseEnvironment {
  enabled?: string;
  environment?: string;
  developmentProjectId?: string;
  productionProjectId?: string;
}

export function validateFirebaseConfig(environment: FirebaseEnvironment): FirebaseConfig {
  const { enabled, developmentProjectId, productionProjectId } = environment;
  if (!enabled || enabled === 'false') return { status: 'disabled' };
  if (enabled !== 'true') return { status: 'invalid', message: 'Firebase yoqish qiymati true yoki false bo‘lishi kerak.' };
  const stage = environment.environment;
  if (stage !== 'development' && stage !== 'production') {
    return { status: 'invalid', message: 'Firebase muhiti development yoki production bo‘lishi kerak.' };
  }
  const projectId = stage === 'development' ? developmentProjectId : productionProjectId;
  if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    return { status: 'invalid', message: 'Tanlangan muhit uchun Firebase project ID noto‘g‘ri yoki bo‘sh.' };
  }
  if (developmentProjectId && developmentProjectId === productionProjectId) {
    return { status: 'invalid', message: 'Development va production uchun alohida Firebase loyihalari kerak.' };
  }
  return { status: 'ready', environment: stage, projectId };
}

export function firebaseConfig(): FirebaseConfig {
  return validateFirebaseConfig({
    enabled: process.env.EXPO_PUBLIC_FIREBASE_ENABLED,
    environment: process.env.EXPO_PUBLIC_FIREBASE_ENV,
    developmentProjectId: process.env.EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID,
    productionProjectId: process.env.EXPO_PUBLIC_FIREBASE_PROD_PROJECT_ID,
  });
}
