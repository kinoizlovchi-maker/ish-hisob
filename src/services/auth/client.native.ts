import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { firebaseConfig } from '@/config/firebase';
import { AuthError, type AuthPort, type AuthUser } from './session';

const CLIENT_ID = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

export async function openAuth(): Promise<AuthPort | null> {
  const config = firebaseConfig();
  if (config.status === 'disabled') return null;
  if (config.status === 'invalid') throw new AuthError(config.message);
  const extra: unknown = Constants.expoConfig?.extra?.firebaseGoogle;
  if (typeof extra !== 'object' || extra === null || !('webClientId' in extra) ||
      typeof extra.webClientId !== 'string' || !CLIENT_ID.test(extra.webClientId) ||
      !('iosClientId' in extra) || typeof extra.iosClientId !== 'string' || !CLIENT_ID.test(extra.iosClientId)) {
    throw new AuthError('Google OAuth sozlamalari mavjud emas. Mehmon rejimidan foydalanishingiz mumkin.');
  }

  let modules;
  try {
    modules = await Promise.all([
      import('@react-native-firebase/app'),
      import('@react-native-firebase/auth'),
      import('@react-native-google-signin/google-signin'),
    ]);
  } catch {
    throw new AuthError('Google orqali kirish uchun IshHisob native buildi kerak.');
  }
  const [firebase, firebaseAuth, google] = modules;
  const app = firebase.getApp();
  if (app.options.projectId !== config.projectId || !app.options.appId) {
    throw new AuthError('Native Firebase konfiguratsiyasi tanlangan loyihaga mos emas.');
  }
  const auth = firebaseAuth.getAuth(app);
  google.GoogleSignin.configure({ webClientId: extra.webClientId, iosClientId: extra.iosClientId });

  const profile = (user: Omit<AuthUser, 'projectId'> | null): AuthUser | null => user ? ({
    uid: user.uid, projectId: config.projectId, displayName: user.displayName, email: user.email, photoURL: user.photoURL,
  }) : null;

  async function googleCredential() {
    if (Platform.OS === 'android') await google.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await google.GoogleSignin.signIn().catch((cause: unknown) => {
        if (google.isErrorWithCode(cause) && cause.code === google.statusCodes.SIGN_IN_CANCELLED) return null;
        throw cause;
      });
      if (!result || google.isCancelledResponse(result)) return null;
      if (!result.data.idToken) throw new AuthError('Google hisobidan kirish tasdig‘i olinmadi.');
      return firebaseAuth.GoogleAuthProvider.credential(result.data.idToken);
  }

  return {
    observe: (listener) => firebaseAuth.onAuthStateChanged(auth, (user) => listener(profile(user))),
    current: () => profile(auth.currentUser),
    async signIn() {
      const credential = await googleCredential();
      if (!credential) return null;
      const result = await firebaseAuth.signInWithCredential(auth, credential);
      return profile(result.user);
    },
    async reauthenticate() {
      const user = auth.currentUser;
      if (!user) return false;
      const credential = await googleCredential();
      if (!credential || auth.currentUser?.uid !== user.uid) return false;
      await firebaseAuth.reauthenticateWithCredential(user, credential);
      await firebaseAuth.getIdToken(user, true);
      return auth.currentUser?.uid === user.uid;
    },
    async signOut() {
      await firebaseAuth.signOut(auth);
      try {
        await google.GoogleSignin.signOut();
      } catch {
        return 'Firebase hisobidan chiqildi. Google hisob tanlovini yangilab bo‘lmadi.';
      }
    },
  };
}
