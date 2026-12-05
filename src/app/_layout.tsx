import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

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
  const pending = auth.mode === 'restoring' || auth.mode === 'signing-out';
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <View style={[styles.screen, { backgroundColor: theme.background }]} onLayout={() => { void SplashScreen.hideAsync().catch(() => undefined); }}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {pending ? (
          <View style={styles.pending} accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.action} />
            <ThemedText>{t(auth.mode === 'signing-out' ? 'signingOut' : 'session')}</ThemedText>
          </View>
        ) : (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
            <Stack.Protected guard={auth.mode === 'guest' || auth.mode === 'authenticated'}>
              <Stack.Screen name="(main)" />
            </Stack.Protected>
            <Stack.Protected guard={auth.mode === 'choose' || auth.mode === 'guest'}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        )}
      </View>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pending: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
