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

  const apple = Platform.OS === 'ios' && process.env.EXPO_PUBLIC_APPLE_AUTH_ENABLED === 'true'
    ? await import('expo-apple-authentication').then(async adapter => await adapter.isAvailableAsync() ? adapter : null).catch(() => null)
    : null;

  async function appleCredential() {
    if (!apple) return null;
    const crypto = await import('expo-crypto');
    const rawNonce = [...await crypto.getRandomBytesAsync(32)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const nonce = await crypto.digestStringAsync(crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const value = await apple.signInAsync({ nonce,
      requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
    }).catch((error: unknown) => {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') return null;
      throw error;
    });
    if (!value) return null;
    if (!value.identityToken) throw new AuthError('Apple credential unavailable.');
    return {
      credential: firebaseAuth.AppleAuthProvider.credential(value.identityToken, rawNonce, value.fullName ?? undefined),
      code: value.authorizationCode,
    };
  }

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
    ...(apple ? {
      async signInApple() {
        const value = await appleCredential();
        return value ? profile((await firebaseAuth.signInWithCredential(auth, value.credential)).user) : null;
      },
      async linkApple() {
        const current = auth.currentUser;
        if (!current) return null;
        const value = await appleCredential();
        if (!value || auth.currentUser?.uid !== current.uid) return null;
        return profile((await firebaseAuth.linkWithCredential(current, value.credential)).user);
      },
    } : {}),
    async reauthenticate(deletion = false) {
      const user = auth.currentUser;
      if (!user) return false;
      const appleLinked = user.providerData.some(provider => provider.providerId === 'apple.com');
      const appleValue = appleLinked ? await appleCredential() : null;
      const credential = appleLinked ? appleValue?.credential : await googleCredential();
      if (!credential || auth.currentUser?.uid !== user.uid) return false;
      await firebaseAuth.reauthenticateWithCredential(user, credential);
      if (deletion && appleLinked) {
        if (!appleValue?.code) throw new AuthError('Apple authorization code unavailable.');
        await firebaseAuth.revokeToken(auth, appleValue.code);
      }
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
