import { useRef, useState } from 'react';
import { Image, View, PanResponder } from 'react-native';
import { ChartNoAxesColumn, Wallet } from 'lucide-react-native';
import { decorativeProps } from '@/components/ui/decorative';
import { Badge, Button, Panel, PageHeading, Screen, layout } from '@/components/ui/primitives';
import { storageCode, withStorageDeadline, type StorageCode } from '@/data/storage/runtime-error';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n, usePreferences } from '@/localization/preferences';
import { setupCopy } from './copy';

const icons = [ChartNoAxesColumn, Wallet];
const pages = ['welcomeTime', 'welcomePay', 'welcomeMoney'] as const;

Welcome.displayName = 'Welcome';

export function Welcome({ finish }: { finish: () => Promise<void> }) {
  const { language, t } = useI18n();
  const preferences = usePreferences();
  const copy = setupCopy(language);
  const theme = useTheme();
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<StorageCode>();
  const lock = useRef(false);
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > 1.5 * Math.abs(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) >= 45) setPage(current => Math.max(0, Math.min(2, current + (gesture.dx < 0 ? 1 : -1))));
    },
  }));
  const Icon = icons[page - 1];
  function complete() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    void withStorageDeadline(finish(), 12000).catch(cause => setError(storageCode(cause))).finally(() => { lock.current = false; setBusy(false); });
  }
  return <Screen>
    <View style={layout.between}><Badge label="IshHisob" active /><Button label={copy('skip')} disabled={busy} onPress={complete} /></View>
    <Panel style={{ minHeight: 270, justifyContent: 'center' }}>
      <View {...pan.panHandlers} style={[layout.section, { paddingVertical: 28 }]}>
        <View {...decorativeProps} style={{ borderRadius: 24, backgroundColor: theme.accentSurface, width: 84, height: 84, justifyContent: 'center', alignItems: 'center' }}>
          {Icon ? <Icon size={40} color={theme.actionText} /> :
            <Image source={require('../../../assets/images/splash-icon.png')} style={{ width: 74, height: 74 }} resizeMode="contain" />}
        </View>
        <PageHeading title={copy(pages[page])} />
      </View>
    </Panel>
    <View style={layout.wrap}>{pages.map((item, index) => <Button key={item} selected={index === page} label={String(index + 1)} onPress={() => setPage(index)} />)}</View>
    <Button tone="primary" label={copy('next')} busy={busy} onPress={() => page === 2 ? complete() : setPage(page + 1)} />
    {error ? <>
      <ThemedText accessibilityRole="alert">{t(error)} · {error}</ThemedText>
      <Button label={t('retry')} busy={busy} onPress={complete} />
    </> : null}
    <View style={layout.wrap}>{(['uz', 'ru', 'en'] as const).map(value => <Button key={value} selected={value === language}
      label={value.toUpperCase()} onPress={() => { void preferences.update({ language: value }).catch(cause => setError(storageCode(cause))); }} />)}</View>
  </Screen>;
}
