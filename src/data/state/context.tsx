import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { authSession } from '@/services/auth';
import { useWorkDataLifecycle } from '@/hooks/use-work-data-lifecycle';
import type { AccountIdentity } from '../storage/scoped';
import { createScopedWorkData, type WorkData } from './index';

const WorkDataContext = createContext<WorkData | null>(null);

export function WorkDataProvider({ account, children }: PropsWithChildren<{ account: AccountIdentity | null }>) {
  const [data] = useState(() => createScopedWorkData(account));
  useWorkDataLifecycle(data);
  useEffect(() => authSession.subscribe(() => {
    const user = authSession.getSnapshot().user;
    if (!account || !user || user.uid !== account.uid || user.projectId !== account.projectId) data.sync?.stop();
  }), [data, account]);
  return <WorkDataContext.Provider value={data}>{children}</WorkDataContext.Provider>;
}

export function useScopedWorkData(): WorkData {
  const data = useContext(WorkDataContext);
  if (!data) throw new Error('IshHisob ma’lumot sessiyasi ochilmagan.');
  return data;
}
