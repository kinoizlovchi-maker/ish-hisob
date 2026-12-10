import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Panel, Screen, layout } from '@/components/ui/primitives';
import { useI18n, usePreferences } from '@/localization/preferences';
import { personalSetup } from '@/features/onboarding/storage';
import { EmailForm } from '@/features/onboarding/email-form';
import { setupCopy } from '@/features/onboarding/copy';
import { track } from '@/features/telemetry/runtime';
import { firebaseConfig } from '@/config/firebase';
import { initialEmailMode, leaveAuthScreen } from '@/services/auth/navigation';
import { authSession, useAuth } from '@/services/auth';

export default function LoginScreen() {
  const auth = useAuth();
  const firebase = firebaseConfig();
  const { intent } = useLocalSearchParams<{ intent?: string }>();
  const { scheme } = usePreferences();
  const { t, language } = useI18n();
  const [guestError, setGuestError] = useState(false);
  const copy = setupCopy(language);
  const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL;
  const termsUrl = process.env.EXPO_PUBLIC_TERMS_URL;
  const [openGuest, setOpenGuest] = useState(false);
  if (leaveAuthScreen(auth.mode, openGuest)) return <Redirect href="/" />;

  function signIn(provider: 'google' | 'apple') {
    void authSession.signIn(provider).then(() => {
      if (authSession.getSnapshot().mode === 'authenticated') {
        track('login_success');
        void personalSetup.forgetGuest().catch(() => undefined);
      }
    });
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={styles.content}>
          <Image accessibilityRole="image" accessibilityLabel="IshHisob" style={styles.logo} resizeMode="contain"
            source={scheme === 'dark' ? require('../../assets/images/logo-dark.png') : require('../../assets/images/logo-light.png')} />
          <Panel style={{ backgroundColor: scheme === 'dark' ? '#0B0F14' : '#FFFFFF', borderColor: '#059669' }}>
            <ThemedText type="subtitle" style={[styles.center, { color: scheme === 'dark' ? '#10B981' : '#059669' }]}>{t('authWelcome')}</ThemedText>
            <ThemedText style={styles.center}>{t('authSlogan')}</ThemedText>
            <Button tone="primary" label={t(auth.busy ? 'signingIn' : 'google')}
              busy={auth.busy} disabled={!authSession.googleAvailable()} onPress={() => signIn('google')} />
            {authSession.appleAvailable() ? <Button label={t('apple')} disabled={auth.busy} onPress={() => signIn('apple')} /> : null}
            {firebase.status === 'disabled' ? <ThemedText type="small" themeColor="textSecondary">{t('authOfflineBuild')}</ThemedText> : null}
            {firebase.status !== 'disabled' && !authSession.googleAvailable() ? <ThemedText type="small" themeColor="textSecondary">{t('authGoogleUnavailable')}</ThemedText> : null}
            <EmailForm key={intent} initialMode={initialEmailMode(intent)} />
            {auth.error ? <ThemedText type="small" accessibilityRole="alert" themeColor="danger">
              {auth.errorLabel ? t(auth.errorLabel) : language === 'uz' ? auth.error : t('workError')}
            </ThemedText> : null}
            <Button label={t('guestAction')} disabled={auth.busy} onPress={() => { void personalSetup.rememberGuest().then(() => { authSession.continueAsGuest(); setOpenGuest(true); }).catch(() => setGuestError(true)); }} />
            {guestError ? <ThemedText accessibilityRole="alert">{t('workError')}</ThemedText> : null}
            {[[privacyUrl, copy('privacy')], [termsUrl, copy('terms')]].map(([url, label]) =>
              url?.startsWith('https://') && label ? <Button key={label} label={label} onPress={() => { void Linking.openURL(url).catch(() => setGuestError(true)); }} /> : null)}
          </Panel>
          <View style={layout.section}><ThemedText type="small" themeColor="textSecondary" style={styles.center}>{t('guestHint')}</ThemedText></View>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 12 },
  logo: { width: 56, height: 56, alignSelf: 'center' },
  center: { textAlign: 'center' },
});
