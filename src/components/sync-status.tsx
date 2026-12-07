import { isCurrency } from '../../functions/src/payroll';
import { useState, useSyncExternalStore } from 'react';
import { Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, layout } from '@/components/ui/primitives';
import type { WorkData } from '@/data/state';
import { comparable, type Entity } from '@/data/sync/model';
import { useI18n } from '@/localization/preferences';

const names = { shifts: 'shift', advances: 'advances', settings: 'period', workplaces: 'workPlace' } as const;

export function SyncStatus({ sync }: { sync: WorkData['sync'] }) {
  const { t } = useI18n();
  if (!sync) return <Badge label={t('local')} />;
  return <LiveStatus sync={sync} />;
}

function LiveStatus({ sync }: { sync: NonNullable<WorkData['sync']> }) {
  const state = useSyncExternalStore(sync.subscribe, sync.getSnapshot, sync.getSnapshot);
  const [error, setError] = useState(false);
  const { t, date, money } = useI18n();

  function describe(entity: Entity, value: string | null) {
    if (!value) return t('noRecord');
    try {
      const fields = JSON.parse(value) as unknown[];
      if (entity === 'advances' && typeof fields[0] === 'number' && typeof fields[2] === 'string') {
        return money(fields[0], isCurrency(fields[3]) ? fields[3] : 'UZS') + ' · ' + date(fields[2]) + (fields[1] ? ' · ' + String(fields[1]) : '');
      }
      if (entity === 'shifts' && typeof fields[0] === 'string') {
        return date(fields[0], { dateStyle: 'short', timeStyle: 'short' }) + ' → ' +
          (typeof fields[1] === 'string' ? date(fields[1], { dateStyle: 'short', timeStyle: 'short' }) : t('active'));
      }
      if (entity === 'settings') return t('payday') + ' · ' + String(fields[0]);
      if (entity === 'workplaces') return String(fields[0]);
      return t('recovery');
    } catch {
      return t('recovery');
    }
  }

  return (
    <View style={layout.section}>
      <View accessibilityLiveRegion="polite"><Badge label={t(state.mode)} active={state.mode === 'synced'} /></View>
      {state.pending ? <ThemedText type="small">{t('pendingCount')} · {state.pending}</ThemedText> : null}
      {state.queue.map(job => <ThemedText key={job.id} type="small" themeColor="textSecondary">
        {t(names[job.entity])} · {t(job.state)}
      </ThemedText>)}
      {state.lastSync ? <ThemedText type="small" themeColor="textSecondary">
        {t('lastSync')} · {date(state.lastSync, { dateStyle: 'short', timeStyle: 'short' })}
      </ThemedText> : null}
      {state.conflicts.map(conflict => (
        <View style={layout.section} key={conflict.entity + '/' + conflict.id}>
          <ThemedText type="smallBold">{t(names[conflict.entity])}</ThemedText>
          <ThemedText type="small">{t('localCopy')} · {describe(conflict.entity, conflict.local)}</ThemedText>
          <ThemedText type="small">{t('remote')} · {describe(conflict.entity, comparable(conflict.entity, conflict.remote))}</ThemedText>
          <Button label={t('useRemote')} onPress={() => Alert.alert(t('remote'), t('useRemoteMessage'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('confirm'), onPress: () => {
              setError(false);
              void sync.acceptRemote(conflict.entity, conflict.id, conflict.remote.revision).catch(() => setError(true));
            } },
          ])} />
        </View>
      ))}
      {state.mode === 'failed' || state.mode === 'offline' || state.mode === 'pending' || state.mode === 'conflict' ? (
        <Button label={t('retry')} onPress={() => { setError(false); void sync.retry().catch(() => setError(true)); }} />
      ) : null}
      {error ? <ThemedText type="small" accessibilityRole="alert" themeColor="danger">{t('workError')}</ThemedText> : null}
    </View>
  );
}
