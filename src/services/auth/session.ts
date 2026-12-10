export interface AuthUser {
  uid: string;
  projectId: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  returning?: boolean;
  emailVerified?: boolean;
  providers?: readonly string[];
}

export function canUseCloud(user: AuthUser | null): boolean {
  return !!user && (user.emailVerified === true || (!user.providers?.includes('password') && !(user.email && !user.providers?.length)));
}

export interface AuthPort {
  observe(listener: (user: AuthUser | null) => void): () => void;
  current(): AuthUser | null;
  signIn(): Promise<AuthUser | null>;
  googleAvailable?: boolean;
  emailSignIn?(email: string, password: string, name?: string): Promise<AuthUser | null>;
  resetPassword?(email: string): Promise<void>;
  resendVerification?(): Promise<void>;
  refreshVerification?(): Promise<AuthUser | null>;
  signOut(): Promise<void | string>;
  reauthenticate?(deletion?: boolean, password?: string): Promise<boolean>;
  signInApple?(): Promise<AuthUser | null>;
  linkApple?(): Promise<AuthUser | null>;
}

export interface AuthState {
  mode: 'restoring' | 'choose' | 'guest' | 'authenticated' | 'signing-out';
  user: AuthUser | null;
  available: boolean;
  busy: boolean;
  error: string;
  errorLabel?: AuthErrorLabel;
}

type AuthErrorLabel = 'authNetwork' | 'authProviderDisabled' | 'authGoogleUnavailable';

function errorLabel(error: unknown, provider?: 'email' | 'google' | 'apple'): AuthErrorLabel | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  if (error.code === 'auth/network-request-failed') return 'authNetwork';
  if (error.code === 'auth/operation-not-allowed') return provider === 'google' ? 'authGoogleUnavailable' : 'authProviderDisabled';
  return undefined;
}

function message(error: unknown): string {
  if (error instanceof AuthError) return error.message;
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/email-already-in-use':
    case 'auth/user-disabled':
    case 'auth/account-exists-with-different-credential':
      return 'Hisobga kirish yoki ro‘yxatdan o‘tish amalga oshmadi. Ma’lumotlarni tekshiring.';
    case 'invalid-config':
      return 'Firebase native konfiguratsiyasi tanlangan muhitga mos emas.';
    case 'native-unavailable':
      return 'Firebase moduli bu buildda mavjud emas.';
    case 'auth/network-request-failed':
      return 'Internet aloqasini tekshirib, qayta urinib ko‘ring.';

    case 'auth/operation-not-allowed':
      return 'Firebase loyihasida tanlangan kirish usuli yoqilmagan.';
    case 'PLAY_SERVICES_NOT_AVAILABLE':
      return 'Google Play Services mavjud emas yoki yangilanishi kerak.';
    case '10':
      return 'Google kirish sozlamalarini tekshiring. Ilova imzosi va OAuth identifikatorlari mos bo‘lishi kerak.';
    default:
      return 'Hisob bilan bog‘liq amal bajarilmadi. Qayta urinib ko‘ring.';
  }
}

export class AuthError extends Error {}

export function createAuthSession(open: () => Promise<AuthPort | null>) {
  let state: AuthState = { mode: 'restoring', user: null, available: false, busy: false, error: '' };
  const listeners = new Set<() => void>();
  let port: AuthPort | null = null;
  let boot: Promise<void> | undefined;
  let unsubscribe: (() => void) | undefined;
  let operation: 'login' | 'logout' | undefined;
  let guest = false;
  let signedOutUser: AuthUser | null = null;

  function publish(next: AuthState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function finish(user: AuthUser | null, error = '', label?: AuthErrorLabel) {
    if (user) guest = false;
    publish({ mode: user ? 'authenticated' : guest ? 'guest' : 'choose',
      user, available: port !== null, busy: false, error, ...(label ? { errorLabel: label } : {}) });
  }

  function isSignedOutUser(user: AuthUser | null) {
    return !!user && signedOutUser?.uid === user.uid && signedOutUser.projectId === user.projectId;
  }

  function readCurrent(): AuthUser | null {
    try {
      const user = port?.current() ?? null;
      return isSignedOutUser(user) ? null : user;
    } catch {
      return null;
    }
  }

  function initialize() {
    if (boot) return boot;
    const timer = setTimeout(() => {
      if (state.mode === 'restoring') { guest = !port; finish(readCurrent()); }
    }, 10000);
    boot = Promise.resolve().then(open).then((adapter) => {
      port = adapter;
      if (!adapter) {
        clearTimeout(timer);
        guest = true;
        finish(null);
        return;
      }
      unsubscribe = adapter.observe((user) => {
        clearTimeout(timer);
        if (!operation && !isSignedOutUser(user)) finish(user);
      });
    }).catch((error: unknown) => {
      clearTimeout(timer);
      unsubscribe?.();
      port = null;
      guest = true;
      finish(null, message(error));
    });
    return boot;
  }

  async function authenticate(action: (adapter: AuthPort) => Promise<AuthUser | null>, provider: 'email' | 'google' | 'apple') {
    if (!port || operation || (state.mode !== 'guest' && state.mode !== 'choose')) return;
    operation = 'login';
    publish({ ...state, busy: true, error: '' });
    let error = '';
    let label: AuthErrorLabel | undefined;
    let authenticated: AuthUser | null = null;
    try {
      authenticated = await action(port);
    } catch (cause) {
      error = message(cause);
      label = errorLabel(cause, provider);
    } finally {
      if (authenticated) signedOutUser = null;
      operation = undefined;
      finish(authenticated ?? readCurrent(), error, label);
    }
  }

  const signIn = (provider: 'google' | 'apple' = 'google') =>
    authenticate(adapter => provider === 'apple' ? adapter.signInApple?.() ?? Promise.resolve(null) : adapter.signIn(), provider);

  const resendAfter = new Map<string, number>();
  const identity = (user: AuthUser) => JSON.stringify([user.projectId, user.uid]);
  async function emailAction(action: (adapter: AuthPort) => Promise<void>): Promise<boolean> {
    if (!port || operation) return false;
    operation = 'login';
    publish({ ...state, busy: true, error: '' });
    let error = '';
    let label: AuthErrorLabel | undefined;
    try { await action(port); return true; }
    catch (cause) { error = message(cause); label = errorLabel(cause, 'email'); return false; }
    finally { operation = undefined; finish(readCurrent(), error, label); }
  }

  async function reauthenticate(deletion = false, password?: string) {
    const adapter = port;
    const user = state.user;
    if (!adapter?.reauthenticate || state.mode !== 'authenticated' || !user || operation) return false;
    const verified = await adapter.reauthenticate(deletion, password);
    const current = readCurrent();
    return verified && state.mode === 'authenticated' && current?.uid === user.uid && current.projectId === user.projectId;
  }

  async function signOut() {
    if (!port || operation || state.mode !== 'authenticated') return;
    const previousUser = state.user;
    operation = 'logout';
    guest = false;
    publish({ mode: 'signing-out', user: null, available: true, busy: true, error: '' });
    let error = '';
    let completed = false;
    try {
      error = await port.signOut() || '';
      completed = true;
      signedOutUser = previousUser;
    } catch (cause) {
      error = message(cause);
    } finally {
      operation = undefined;
      finish(completed ? null : readCurrent(), error);
    }
  }

  function continueAsGuest() {
    if (operation || (state.mode !== 'choose' && state.mode !== 'guest')) return;
    guest = true;
    finish(null);
  }

  return {
    initialize, signIn, signOut, continueAsGuest, reauthenticate,
    emailAvailable: () => !!port?.emailSignIn,
    emailSignIn: (email: string, password: string, name?: string) =>
      authenticate(async adapter => {
        const user = await adapter.emailSignIn?.(email, password, name) ?? null;
        if (name !== undefined && user) resendAfter.set(identity(user), Date.now() + 60_000);
        return user;
      }, 'email'),
    resetPassword: (email: string) => emailAction(async adapter => {
      if (state.mode === 'authenticated' || !adapter.resetPassword) throw new AuthError('Email autentifikatsiyasi mavjud emas.');
      await adapter.resetPassword(email);
    }),
    refreshVerification: () => emailAction(async adapter => {
      if (!state.user || !adapter.refreshVerification) throw new AuthError('Email sessiyasi mavjud emas.');
      await adapter.refreshVerification();
    }),
    resendVerification: () => emailAction(async adapter => {
      if (!adapter.resendVerification || !state.user || state.user.emailVerified) throw new AuthError('Email tasdiqlash amali mavjud emas.');
      const key = identity(state.user);
      if (Date.now() < (resendAfter.get(key) ?? 0)) throw new AuthError('Qayta yuborishdan oldin 60 soniya kuting.');
      await adapter.resendVerification();
      resendAfter.set(key, Date.now() + 60_000);
    }),
    googleAvailable: () => !!port && port.googleAvailable !== false,
    appleAvailable: () => !!port?.signInApple,
    async linkApple() {
      const current = state.user;
      if (!current || !port?.linkApple || operation) return false;
      const linked = await port.linkApple();
      return linked?.uid === current.uid && state.user?.uid === current.uid;
    },
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
