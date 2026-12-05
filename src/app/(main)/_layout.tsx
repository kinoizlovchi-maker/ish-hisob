import AppTabs from '@/components/app-tabs';
import { WorkDataProvider } from '@/data/state/context';
import { accountStoragePrefix } from '@/data/storage/scoped';
import { useAuth } from '@/services/auth';

export default function MainLayout() {
  const { mode, user } = useAuth();
  if (mode !== 'guest' && (mode !== 'authenticated' || !user)) return null;
  const account = mode === 'authenticated' ? user : null;
  return (
    <WorkDataProvider key={account ? accountStoragePrefix(account) : 'guest'} account={account}>
      <AppTabs />
    </WorkDataProvider>
  );
}
