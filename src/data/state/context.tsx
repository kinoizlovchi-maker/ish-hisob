import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { selectOrganization } from '@/features/business/scope';
import { authSession } from '@/services/auth';
import { canUseCloud } from '@/services/auth/session';
import { useWorkDataLifecycle } from '@/hooks/use-work-data-lifecycle';
import type { AccountIdentity } from '../storage/scoped';
import { createScopedWorkData, type WorkData } from './index';

const WorkDataContext = createContext<WorkData | null>(null);

export function WorkDataProvider({ account, organizationId, children }: PropsWithChildren<{ account: AccountIdentity | null; organizationId?: string }>) {
  const [data] = useState(() => createScopedWorkData(account, organizationId, () => {
    if (account && organizationId) selectOrganization(account);
  }, canUseCloud(authSession.getSnapshot().user)));
  useWorkDataLifecycle(data);
  useEffect(() => authSession.subscribe(() => {
    const user = authSession.getSnapshot().user;
    if (!account || !user || user.uid !== account.uid || user.projectId !== account.projectId) data.sync?.stop();
  }), [data, account]);
  return <WorkDataContext.Provider value={data}>{children}</WorkDataContext.Provider>;
}

WorkDataProvider.displayName = 'WorkDataProvider';

export function useScopedWorkData(): WorkData {
  const data = useContext(WorkDataContext);
  if (!data) throw new Error('IshHisob ma’lumot sessiyasi ochilmagan.');
  return data;
}
