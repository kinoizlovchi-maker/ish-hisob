import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { BrandSplash } from '@/features/onboarding/splash';
import { OnboardingGate } from '@/features/onboarding/gate';
import { useEffect, useState } from 'react';
import { checkDeletionReceipts } from '@/features/deletion/receipts';
import { refreshFeatureFlags, reportRuntimeFailure, track } from '@/features/telemetry/runtime';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { PreferencesProvider, useI18n, usePreferences } from '@/localization/preferences';
import { useAuth } from '@/services/auth';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  return <PreferencesProvider><Routes /></PreferencesProvider>;
}

function Routes() {
  const auth = useAuth();
  const { scheme } = usePreferences();
  const theme = useTheme();
  const { t } = useI18n();
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    void refreshFeatureFlags();
    track('onboarding');
  }, []);

  useEffect(() => {
    if (auth.mode === 'restoring' || auth.mode === 'signing-out') return;
    const check = () => { void checkDeletionReceipts().catch(() => undefined); };
    check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => subscription.remove();
  }, [auth.mode, auth.user?.uid]);

  const pending = auth.mode === 'restoring' || auth.mode === 'signing-out';
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <View style={[styles.screen, { backgroundColor: theme.background }]} onLayout={() => { void SplashScreen.hideAsync().catch(() => undefined); }}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {pending ? booted && (
          <View style={styles.pending} accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.action} /><ThemedText>{t(auth.mode === 'signing-out' ? 'signingOut' : 'session')}</ThemedText>
          </View>
        ) : (
          <OnboardingGate onSettled={setBooted} booted={booted}><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
            <Stack.Protected guard={auth.mode === 'guest' || auth.mode === 'authenticated'}>
              <Stack.Screen name="(main)" />
              <Stack.Screen name="premium" />
            </Stack.Protected>
            <Stack.Protected guard={auth.mode === 'authenticated'}>
              <Stack.Screen name="business" />
            </Stack.Protected>
            <Stack.Protected guard={auth.mode === 'choose' || auth.mode === 'guest'}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack></OnboardingGate>
        )}
        {!booted ? <View style={StyleSheet.absoluteFill}><BrandSplash label={t('session')} /></View> : null}
      </View>
    </ThemeProvider>
  );
}

export function ErrorBoundary({ retry }: { retry: () => void }) {
  useEffect(() => { reportRuntimeFailure(); }, []);
  return <PreferencesProvider><ErrorNotice retry={retry} /></PreferencesProvider>;
}

function ErrorNotice({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <View style={styles.pending}><ThemedText accessibilityRole="alert" onPress={retry}>
    {t('workError')} · RT_RENDER · {t('retry')}
  </ThemedText></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pending: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
