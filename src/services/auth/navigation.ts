export type EmailMode = 'login' | 'register' | 'reset';

export function initialEmailMode(intent: string | undefined): EmailMode {
  return intent === 'register' || intent === 'reset' ? intent : 'login';
}

export function leaveAuthScreen(mode: string, continueAsGuest: boolean) {
  return mode === 'authenticated' || (mode === 'guest' && continueAsGuest);
}
