export const firebaseChecks = ['configuration', 'sdk', 'auth', 'google', 'firestore', 'functions', 'appCheck', 'network'] as const;
export type FirebaseCheck = typeof firebaseChecks[number];
export type CheckStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT TESTED';
export type CheckResult = { status: CheckStatus; detail: keyof typeof diagnosticDetails };

export const diagnosticDetails = {
  verified: 'Tekshiruv muvaffaqiyatli',
  configured: 'Lokal parametrlar mos. Serverga so‘rov yuborilmadi.',
  disabled: 'Firebase development bayrog‘i o‘chiq.',
  invalid: 'Development konfiguratsiyasi mos emas.',
  platform: 'Bu platformada native Firebase mavjud emas.',
  native: 'Native SDK yoki loyiha konfiguratsiyasini tekshiring.',
  session: 'Avval shu development hisobiga kiring.',
  oauth: 'Platformaning Google OAuth konfiguratsiyasi yetishmaydi.',
  googleUntested: 'Shu sessiyada Google orqali haqiqiy kirishni bajaring.',
  scopeChanged: 'Tekshiruv paytida hisob o‘zgardi.',
  blockedService: 'Tegishli xizmat bayrog‘i o‘chiq.',
  emulator: 'Functions emulyator rejimi yoqilgan. Bu tekshiruv live Firebase uchun.',
  denied: 'Server autentifikatsiya yoki ruxsat talab qildi.',
  endpoint: 'Xizmat topilmadi yoki endpoint deploy qilinmagan.',
  unavailable: 'Server javob bermadi. Tarmoq yoki xizmat holatini tekshiring.',
  networkUnknown: 'Internet holatini tasdiqlash uchun development Auth sessiyasi kerak.',
  offline: 'Brauzer offline holatini qaytardi.',
  timeout: 'Tekshiruv vaqt chegarasiga yetdi.',
  failed: 'Xizmat tekshiruvi muvaffaqiyatsiz.',
} as const;

export function result(status: CheckStatus, detail: CheckResult['detail']): CheckResult {
  return { status, detail };
}

export function diagnosticFailure(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code.split('/').at(-1) : undefined;
  if (code === 'permission-denied' || code === 'unauthenticated') return result('BLOCKED', 'denied');
  if (code === 'not-found' || code === 'unimplemented') return result('BLOCKED', 'endpoint');
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'network-request-failed') return result('FAIL', 'unavailable');
  if (code === 'invalid-config' || code === 'native-unavailable') return result('FAIL', 'native');
  return result('FAIL', 'failed');
}

export function withDiagnosticTimeout(probe: () => Promise<CheckResult>, milliseconds = 8000) {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve().then(probe).catch(diagnosticFailure),
    new Promise<CheckResult>(resolve => { timer = setTimeout(() => resolve(result('NOT TESTED', 'timeout')), milliseconds); }),
  ]).finally(() => clearTimeout(timer));
}

export function showConnectionDiagnostics() {
  return process.env.EXPO_PUBLIC_FIREBASE_ENV === 'development' &&
    (__DEV__ || process.env.EXPO_PUBLIC_FIREBASE_CONNECTION_DIAGNOSTICS_ENABLED === 'true');
}
