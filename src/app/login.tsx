import { Redirect, useLocalSearchParams } from 'expo-router';
import { Clock3 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { decorativeProps } from '@/components/ui/decorative';
import { Button, Panel, Screen, layout } from '@/components/ui/primitives';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/localization/preferences';
import { personalSetup } from '@/features/onboarding/storage';
import { setupCopy } from '@/features/onboarding/copy';
import { track } from '@/features/telemetry/runtime';
import { authSession, useAuth } from '@/services/auth';

export default function LoginScreen() {
  const auth = useAuth();
  const { intent } = useLocalSearchParams<{ intent?: string }>();
  const theme = useTheme();
  const { t, language } = useI18n();
  const [guestError, setGuestError] = useState(false);
  const copy = setupCopy(language);
  const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL;
  const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
  const [openGuest, setOpenGuest] = useState(false);
  if (auth.mode === 'authenticated' || (auth.mode === 'guest' && (openGuest || intent !== 'account'))) return <Redirect href="/" />;

  function signIn(provider: 'google' | 'apple') {
    void authSession.signIn(provider).then(() => {
      if (authSession.getSnapshot().mode === 'authenticated') {
        track('login_success');
        void personalSetup.forgetGuest().catch(() => undefined);
      }
    });
  }

  return (
    <Screen>
      <View style={styles.content}>
        <View {...decorativeProps} style={[styles.symbol, { backgroundColor: theme.hero }]}>
          <Clock3 size={34} color={theme.heroMuted} />
        </View>
        <ThemedText accessibilityRole="header" style={styles.heading}>IshHisob</ThemedText>
        <Panel>
          <Button tone="primary" label={t(auth.busy ? 'signingIn' : 'google')}
            busy={auth.busy} disabled={!authSession.googleAvailable()} onPress={() => signIn('google')} />
          {authSession.appleAvailable() ? <Button label={t('apple')} disabled={auth.busy} onPress={() => signIn('apple')} /> : null}
          {!authSession.googleAvailable() ? <ThemedText type="small" themeColor="textSecondary">{t('noFirebase')}</ThemedText> : null}
          {auth.error ? <ThemedText type="small" accessibilityRole="alert" themeColor="danger">
            {language === 'uz' ? auth.error : t('workError')}
          </ThemedText> : null}
          <Button label={t('guestAction')} disabled={auth.busy} onPress={() => { void personalSetup.rememberGuest().then(() => { authSession.continueAsGuest(); setOpenGuest(true); }).catch(() => setGuestError(true)); }} />
          {guestError ? <ThemedText accessibilityRole="alert">{t('workError')}</ThemedText> : null}
          {[[privacyUrl, copy('privacy')], [termsUrl, copy('terms')]].map(([url, label]) =>
            url?.startsWith('https://') && label ? <Button key={label} label={label} onPress={() => { void Linking.openURL(url).catch(() => setGuestError(true)); }} /> : null)}
        </Panel>
        <View style={layout.section}><ThemedText type="small" themeColor="textSecondary" style={styles.center}>{t('guestHint')}</ThemedText></View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: 420, alignSelf: 'center', paddingTop: 65, gap: 18 },
  symbol: { width: 70, height: 70, borderRadius: 22, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  heading: { textAlign: 'center', fontSize: 35, lineHeight: 43, fontWeight: '800', letterSpacing: -1 },
  center: { textAlign: 'center' },
});
