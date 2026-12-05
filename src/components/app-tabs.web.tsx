import { Tabs, TabList, TabTrigger, TabSlot, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { BarChart3, House, UserRound, Wallet } from 'lucide-react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/localization/preferences';

export default function AppTabs() {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <Tabs style={{ flex: 1, backgroundColor: theme.background }}>
      <TabSlot style={{ flex: 1 }} />
      <TabList style={[styles.list, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <TabTrigger name="home" href="/" asChild><TabButton label={t('home')} icon={<House size={18} color={theme.accent} />} /></TabTrigger>
        <TabTrigger name="earnings" href="/earnings" asChild><TabButton label={t('earnings')} icon={<BarChart3 size={18} color={theme.accent} />} /></TabTrigger>
        <TabTrigger name="advances" href="/advances" asChild><TabButton label={t('advances')} icon={<Wallet size={18} color={theme.accent} />} /></TabTrigger>
        <TabTrigger name="profile" href="/profile" asChild><TabButton label={t('profile')} icon={<UserRound size={18} color={theme.accent} />} /></TabTrigger>
      </TabList>
    </Tabs>
  );
}

type ButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentPropsWithRef<typeof Pressable>, 'ref'> & { label: string; icon: ReactNode };

function TabButton({ isFocused, label, icon, ...props }: ButtonProps) {
  const theme = useTheme();
  return (
    <Pressable {...props} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: isFocused }}
      style={[styles.button, { backgroundColor: isFocused ? theme.accentSurface : theme.backgroundElement }]}>
      {icon}
      <ThemedText type="smallBold" themeColor={isFocused ? 'actionText' : 'textSecondary'} style={{ textAlign: 'center' }}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { flexDirection: 'row', justifyContent: 'center', gap: 4, borderTopWidth: 1, padding: 6 },
  button: { minHeight: 50, minWidth: 0, maxWidth: 130, flex: 1, paddingHorizontal: 3, justifyContent: 'center', alignItems: 'center', gap: 1, borderRadius: 12 },
});
