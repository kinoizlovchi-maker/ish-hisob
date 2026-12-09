import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { firebaseConfig } from '@/config/firebase';
import { nativeFirebaseApp } from '@/services/firebase/native-app.native';
import { nativeAppCheck } from '@/services/firebase/app-check.native';
import { googleOptions } from './google-config';
import { recordGoogleSignIn } from './google-proof.native';
import { AuthError, type AuthPort, type AuthUser } from './session';

export async function openAuth(): Promise<AuthPort | null> {
  const config = firebaseConfig();
  if (config.status === 'disabled') return null;
  if (config.status === 'invalid') throw new AuthError(config.message);
  const options = googleOptions(Constants.expoConfig?.extra?.firebaseGoogle, Platform.OS, config.projectId);
  const [app, firebaseAuth] = await Promise.all([nativeFirebaseApp(config.projectId), import('@react-native-firebase/auth')]);
  const check = () => nativeAppCheck(app);
  const auth = firebaseAuth.getAuth(app);
  const google = options ? await import('@react-native-google-signin/google-signin').then(library => {
    library.GoogleSignin.configure(options);
    return library;
  }).catch(() => null) : null;

  const profile = (user: NonNullable<typeof auth.currentUser> | null, isNewUser?: boolean): AuthUser | null => user ? ({
    uid: user.uid, projectId: config.projectId, displayName: user.displayName, email: user.email, photoURL: user.photoURL,
    emailVerified: user.emailVerified, providers: user.providerData.map(entry => entry.providerId),
    returning: isNewUser === undefined ? Date.parse(user.metadata.lastSignInTime ?? '') - Date.parse(user.metadata.creationTime ?? '') > 300000 : !isNewUser,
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
    if (!google) throw new AuthError('Google OAuth sozlamalari bu platformada mavjud emas.');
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
    googleAvailable: google !== null,
    observe: (listener) => firebaseAuth.onIdTokenChanged(auth, (user) => {
      if (!user) recordGoogleSignIn();
      listener(profile(user));
    }),
    current: () => profile(auth.currentUser),
    async emailSignIn(email, password, name) {
      await check();
      if (name === undefined) return profile((await firebaseAuth.signInWithEmailAndPassword(auth, email, password)).user);
      if (!(await firebaseAuth.validatePassword(auth, password)).isValid) throw new AuthError('Parol loyiha xavfsizlik siyosatiga mos emas.');
      const { user } = await firebaseAuth.createUserWithEmailAndPassword(auth, email, password);
      await firebaseAuth.updateProfile(user, { displayName: name }).catch(() => undefined);
      await firebaseAuth.sendEmailVerification(user).catch(() => undefined);
      return profile(auth.currentUser, true);
    },
    async resetPassword(email) {
      await check();
      try { await firebaseAuth.sendPasswordResetEmail(auth, email); }
      catch (error) {
        if (!(typeof error === 'object' && error && 'code' in error && error.code === 'auth/user-not-found')) throw error;
      }
    },
    async resendVerification() {
      await check();
      const user = auth.currentUser;
      if (user && !user.emailVerified) await firebaseAuth.sendEmailVerification(user);
    },
    async refreshVerification() {
      await check();
      const user = auth.currentUser;
      if (!user) return null;
      try {
        await firebaseAuth.reload(user);
        if (auth.currentUser?.uid !== user.uid) return null;
        await firebaseAuth.getIdToken(user, true);
      } catch (cause) {
        const code = typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : undefined;
        if (auth.currentUser?.uid === user.uid &&
            (code === 'auth/user-token-expired' || code === 'auth/invalid-user-token' || code === 'auth/user-disabled')) {
          await firebaseAuth.signOut(auth);
        }
        throw cause;
      }
      return profile(auth.currentUser);
    },
    async signIn() {
      await check();
      const credential = await googleCredential();
      if (!credential) return null;
      const result = await firebaseAuth.signInWithCredential(auth, credential);
      recordGoogleSignIn(result.user.uid);
      return profile(result.user, firebaseAuth.getAdditionalUserInfo(result)?.isNewUser);
    },
    ...(apple ? {
      async signInApple() {
        await check();
        const value = await appleCredential();
        if (!value) return null;
        const result = await firebaseAuth.signInWithCredential(auth, value.credential);
        recordGoogleSignIn();
        return profile(result.user, firebaseAuth.getAdditionalUserInfo(result)?.isNewUser);
      },
      async linkApple() {
        await check();
        const current = auth.currentUser;
        if (!current) return null;
        const value = await appleCredential();
        if (!value || auth.currentUser?.uid !== current.uid) return null;
        return profile((await firebaseAuth.linkWithCredential(current, value.credential)).user);
      },
    } : {}),
    async reauthenticate(deletion = false, password) {
      await check();
      const user = auth.currentUser;
      if (!user) return false;
      const appleLinked = user.providerData.some(provider => provider.providerId === 'apple.com');
      const appleValue = appleLinked ? await appleCredential() : null;
      const credential = password && user.email && user.providerData.some(provider => provider.providerId === 'password')
        ? firebaseAuth.EmailAuthProvider.credential(user.email, password)
        : appleLinked ? appleValue?.credential : await googleCredential();
      if (!credential || auth.currentUser?.uid !== user.uid) return false;
      await firebaseAuth.reauthenticateWithCredential(user, credential);
      if (auth.currentUser?.uid !== user.uid) return false;
      if (deletion && appleLinked) {
        if (!appleValue?.code) throw new AuthError('Apple authorization code unavailable.');
        await firebaseAuth.revokeToken(auth, appleValue.code);
      }
      await firebaseAuth.getIdToken(user, true);
      return auth.currentUser?.uid === user.uid;
    },
    async signOut() {
      await firebaseAuth.signOut(auth);
      recordGoogleSignIn();
      if (!google) return;
      try {
        await google.GoogleSignin.signOut();
      } catch {
        return 'Firebase hisobidan chiqildi. Google hisob tanlovini yangilab bo‘lmadi.';
      }
    },
  };
}
