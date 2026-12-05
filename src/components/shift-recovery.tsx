import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Panel, Sheet } from '@/components/ui/primitives';
import type { RecoveryRecord } from '@/data/repositories/contracts';
import { useI18n } from '@/localization/preferences';

export function ShiftRecovery({ entries }: { entries: readonly RecoveryRecord[] }) {
  const [visible, setVisible] = useState(false);
  const [limit, setLimit] = useState(12);
  const { t, language } = useI18n();
  if (!entries.length) return null;
  const title = t('recovery');
  return <>
    <Button label={title + ' (' + entries.length + ')'} onPress={() => { setLimit(12); setVisible(true); }} />
    {visible ? <Sheet title={title} onClose={() => setVisible(false)}>
      {entries.slice(0, limit).map((entry, index) => <Panel key={entry.source + index}>
        <ThemedText type="smallBold">{language === 'uz' ? entry.reason : t('recoveryHint')}</ThemedText>
        {entry.mayBeActive ? <ThemedText type="small">{t('active')}</ThemedText> : null}
        <ThemedText type="small" selectable>{typeof entry.raw === 'string' ? entry.raw : JSON.stringify(entry.raw, null, 2)}</ThemedText>
      </Panel>)}
      {entries.length > limit ? <Button label={t('more')} onPress={() => setLimit(value => value + 12)} /> : null}
    </Sheet> : null}
  </>;
}
