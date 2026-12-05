import { useEffect, useSyncExternalStore } from 'react';

import { openAuth } from './client';
import { createAuthSession } from './session';

export const authSession = createAuthSession(openAuth);

export function useAuth() {
  useEffect(() => { void authSession.initialize(); }, []);
  return useSyncExternalStore(authSession.subscribe, authSession.getSnapshot, authSession.getSnapshot);
}
