import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertCircle, Inbox, X } from 'lucide-react-native';

import { decorativeProps } from './decorative';
import { SheetBackdrop } from './sheet-backdrop';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/localization/preferences';

export const layout = StyleSheet.create({
  canvas: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36, gap: 16 },
  section: { gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  between: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  grow: { flex: 1, minWidth: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

export function Screen({ children }: PropsWithChildren) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[layout.canvas, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={layout.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
}

export function PageHeading({ title, caption, action, leading }: { title: string; caption?: string; action?: ReactNode; leading?: ReactNode }) {
  return (
    <View style={layout.between}>
      {leading}
      <View style={layout.grow}>
        <ThemedText accessibilityRole="header" style={styles.heading}>{title}</ThemedText>
        {caption ? <ThemedText style={styles.caption} type="small" themeColor="textSecondary">{caption}</ThemedText> : null}
      </View>
      {action}
    </View>
  );
}

export function Panel({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme();
  return <View style={[styles.panel, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: string }) {
  return <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{children}</ThemedText>;
}

export function Button({ label, onPress, tone = 'secondary', disabled, busy, icon, selected, style }: {
  label: string; onPress: () => void; tone?: 'primary' | 'secondary' | 'destructive';
  disabled?: boolean; busy?: boolean; icon?: ReactNode; selected?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const primary = tone === 'primary';
  const color = primary ? '#fff' : tone === 'destructive' ? theme.danger : selected ? theme.action : theme.text;
  const backgroundColor = primary ? theme.action : tone === 'destructive' ? theme.dangerSurface
    : selected ? theme.accentSurface : theme.backgroundElement;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy, busy, selected }}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor, borderColor: primary ? theme.action : theme.border,
        opacity: pressed || disabled ? 0.7 : 1 }, style]}>
      {busy ? <ActivityIndicator color={color} /> : icon}
      <ThemedText type="smallBold" style={{ color, textAlign: 'center', flexShrink: 1 }}>{label}</ThemedText>
    </Pressable>
  );
}

export function IconButton({ label, onPress, children, disabled }: PropsWithChildren<{ label: string; onPress: () => void; disabled?: boolean }>) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.icon, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed || disabled ? 0.55 : 1 }]}>
      {children}
    </Pressable>
  );
}

export function Badge({ label, active }: { label: string; active?: boolean }) {
  const theme = useTheme();
  return <View style={[styles.badge, { backgroundColor: active ? theme.accentSurface : theme.backgroundSelected }]}>
    <ThemedText type="smallBold" style={{ color: active ? theme.actionText : theme.textSecondary }}>{label}</ThemedText>
  </View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return <View style={styles.field}>
    <ThemedText type="smallBold">{label}</ThemedText>
    <TextInput accessibilityLabel={label} placeholderTextColor={theme.textSecondary} {...props}
      style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }, props.style]} />
  </View>;
}

export function StateCard({ loading, error, empty, retry }: {
  loading?: boolean; error?: string; empty?: string; retry?: () => unknown;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  if (loading && !error) {
    return <Panel style={{ minHeight: 92 }}>
      <ThemedText accessibilityLiveRegion="polite" type="small" themeColor="textSecondary">{t('load')}</ThemedText>
      <View {...decorativeProps} style={{ height: 12, width: '68%', backgroundColor: theme.backgroundSelected, borderRadius: 8 }} />
      <View {...decorativeProps} style={{ height: 12, width: '44%', backgroundColor: theme.backgroundSelected, borderRadius: 8 }} />
    </Panel>;
  }
  if (!error && !empty) return null;
  const Icon = error ? AlertCircle : Inbox;
  return <Panel>
    <Icon size={21} color={error ? theme.danger : theme.textSecondary} />
    <ThemedText type="small" accessibilityRole={error ? 'alert' : undefined}>{error || empty}</ThemedText>
    {error && retry ? <Button label={t('retry')} onPress={() => { void Promise.resolve().then(retry).catch(() => undefined); }} /> : null}
  </Panel>;
}

export function Sheet({ title, onClose, children, busy }: PropsWithChildren<{ title: string; onClose: () => void; busy?: boolean }>) {
  const theme = useTheme();
  const { t } = useI18n();
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal transparent animationType="none" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SheetBackdrop onClose={close} />
        <SafeAreaView edges={['bottom', 'left', 'right']} {...(Platform.OS === 'ios' ? { accessibilityViewIsModal: true } : {})}
          style={[styles.sheet, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <View style={layout.between}>
            <View style={layout.grow}><SectionTitle>{title}</SectionTitle></View>
            <IconButton label={t('close')} onPress={close} disabled={busy}><X size={19} color={theme.text} /></IconButton>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>{children}</ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 32, fontWeight: '800', letterSpacing: -0.75, lineHeight: 39 },
  caption: { marginTop: 3 },
  sectionTitle: { fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.2 },
  panel: { padding: 16, gap: 12, borderRadius: 20, borderWidth: 1 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 13 },
  icon: { width: 44, height: 44, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  badge: { alignSelf: 'flex-start', flexShrink: 1, maxWidth: '100%', borderRadius: 22, paddingHorizontal: 10, paddingVertical: 3 },
  field: { gap: 5 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(8,18,15,0.48)' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 640, maxHeight: '88%', padding: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1 },
  sheetContent: { gap: 14, paddingTop: 12, paddingBottom: 14 },
});
