import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { firebaseConfig } from '@/config/firebase';
import { authSession } from '@/services/auth';
import { googleOptions } from '@/services/auth/google-config';
import { googleSignInVerified } from '@/services/auth/google-proof.native';
import { nativeFirebaseApp } from './native-app.native';
import { nativeAppCheck } from './app-check.native';
import { openFirebaseReader } from './client.native';
import { openAccountCaller } from './callable.native';
import { result, withDiagnosticTimeout, type FirebaseCheck } from './diagnostics-model';

export function runFirebaseDiagnostic(check: FirebaseCheck) {
  return withDiagnosticTimeout(async () => {
    const config = firebaseConfig();
    if (config.status === 'disabled') return result('BLOCKED', 'disabled');
    if (config.status !== 'ready' || config.environment !== 'development') return result('FAIL', 'invalid');
    if (check === 'configuration') return result('PASS', 'configured');

    const app = await nativeFirebaseApp(config.projectId);
    if (check === 'sdk') return result('PASS', 'verified');

    if (process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST) return result('BLOCKED', 'emulator');

    if (check === 'appCheck') {
      const prepared = await nativeAppCheck(app);
      if (!prepared) return result('BLOCKED', 'blockedService');
      const response = await prepared.library.getToken(prepared.instance, true);
      return response.token ? result('PASS', 'verified') : result('FAIL', 'failed');
    }

    if (check === 'functions' && process.env.EXPO_PUBLIC_CLOUD_SYNC_ENABLED !== 'true') {
      return result('BLOCKED', 'blockedService');
    }
    if (check === 'google' && !googleOptions(Constants.expoConfig?.extra?.firebaseGoogle, Platform.OS, config.projectId)) {
      return result('BLOCKED', 'oauth');
    }

    const user = authSession.getSnapshot().user;
    if (!user || user.projectId !== config.projectId) {
      if (check === 'network') return result('NOT TESTED', 'networkUnknown');
      if (check === 'google') return result('NOT TESTED', 'googleUntested');
      return result('BLOCKED', 'session');
    }
    const auth = await import('@react-native-firebase/auth');
    const session = auth.getAuth(app);
    const current = session.currentUser;
    if (!current || current.uid !== user.uid) return result('BLOCKED', 'scopeChanged');
    if (check === 'google' && !googleSignInVerified(user.uid)) return result('NOT TESTED', 'googleUntested');

    if (check === 'firestore') {
      const reader = await openFirebaseReader(config, user.uid);
      await reader.get('users/' + user.uid);
    } else if (check === 'functions') {
      const call = await openAccountCaller(user);
      if (!call) return result('BLOCKED', 'blockedService');
      await call('listMyAccounts', { after: null });
    } else {
      await nativeAppCheck(app);
      if (!await auth.getIdToken(current, true)) return result('FAIL', 'failed');
    }

    const latest = authSession.getSnapshot().user;
    return latest?.uid === user.uid && latest.projectId === user.projectId && session.currentUser?.uid === user.uid
      ? result('PASS', 'verified') : result('BLOCKED', 'scopeChanged');
  });
}
