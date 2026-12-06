import { firebaseConfig } from '@/config/firebase';
import { result, type FirebaseCheck } from './diagnostics-model';

export async function runFirebaseDiagnostic(check: FirebaseCheck) {
  if (check === 'network') {
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? result('FAIL', 'offline') : result('NOT TESTED', 'networkUnknown');
  }
  const config = firebaseConfig();
  if (check === 'configuration') {
    if (config.status === 'disabled') return result('BLOCKED', 'disabled');
    return config.status === 'ready' && config.environment === 'development'
      ? result('PASS', 'configured') : result('FAIL', 'invalid');
  }
  return result('BLOCKED', 'platform');
}
