import AppTabs from '@/components/app-tabs';
import { WorkDataProvider } from '@/data/state/context';
import { accountStoragePrefix } from '@/data/storage/scoped';
import { useOrganizationScope } from '@/features/business/scope';
import { canUseCloud } from '@/services/auth/session';
import { useAuth } from '@/services/auth';

export default function MainLayout() {
  const { mode, user } = useAuth();
  const organization = useOrganizationScope(user);
  if (mode !== 'guest' && (mode !== 'authenticated' || !user)) return null;
  const account = mode === 'authenticated' ? user : null;
  return (
    <WorkDataProvider key={account ? accountStoragePrefix(account) + (organization ?? '') + ':' + canUseCloud(user) : 'guest'} account={account} organizationId={organization}>
      <AppTabs />
    </WorkDataProvider>
  );
}
