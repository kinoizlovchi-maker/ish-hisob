import { useSyncExternalStore } from 'react';
import { Badge } from '@/components/ui/primitives';
import type { WorkData } from '@/data/state';
import { useI18n } from '@/localization/preferences';

export function SyncBadge({ sync }: { sync: WorkData['sync'] }) {
  const { t } = useI18n();
  return sync ? <Connected sync={sync} /> : <Badge label={t('local')} />;
}

function Connected({ sync }: { sync: NonNullable<WorkData['sync']> }) {
  const { t } = useI18n();
  const state = useSyncExternalStore(sync.subscribe, sync.getSnapshot, sync.getSnapshot);
  return <Badge label={t(state.mode)} active={state.mode === 'synced' || state.mode === 'syncing'} />;
}
