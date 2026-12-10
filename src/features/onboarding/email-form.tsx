import { useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { Button, Field, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/localization/preferences';
import { authSession, useAuth } from '@/services/auth';
import { passwordStrength, validEmail } from '@/services/auth/email';

import type { EmailMode } from '@/services/auth/navigation';

export function EmailForm({ initialMode = 'login' }: { initialMode?: EmailMode }) {
  const { t } = useI18n();
  const theme = useTheme();
  const auth = useAuth();
  const [mode, setMode] = useState<EmailMode>(initialMode);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const lock = useRef(false);
  function change(next: typeof mode) {
    setMode(next); setPassword(''); setConfirm(''); setError(false); setResetSent(false);
  }
  async function submit() {
    if (lock.current || auth.busy || !authSession.emailAvailable()) return;
    const address = email.trim();
    if (!validEmail(address) || (mode !== 'reset' && !password) ||
        (mode === 'register' && (!name.trim() || password !== confirm))) {
      setError(true); return;
    }
    setError(false); setResetSent(false);
    lock.current = true;
    try {
      if (mode === 'reset') setResetSent(await authSession.resetPassword(address));
      else await authSession.emailSignIn(address, password, mode === 'register' ? name.trim() : undefined);
    } finally { lock.current = false; }
  }
  const inputStyle = [layout.grow, { color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12 }];
  return <>
    {mode === 'register' ? <Field label={t('authName')} value={name} maxLength={80} onChangeText={setName} /> : null}
    <ThemedText type="smallBold">{t('authEmail')}</ThemedText>
    <TextInput accessibilityLabel={t('authEmail')} style={inputStyle} value={email} onChangeText={setEmail}
      editable={!auth.busy} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
    {mode !== 'reset' ? <>
      <ThemedText type="smallBold">{t('authPassword')}</ThemedText>
      <TextInput accessibilityLabel={t('authPassword')} style={inputStyle} value={password} onChangeText={setPassword}
        editable={!auth.busy} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false}
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
      {mode === 'register' ? <>
        <ThemedText type="smallBold">{t('authConfirm')}</ThemedText>
        <TextInput accessibilityLabel={t('authConfirm')} style={inputStyle} value={confirm} onChangeText={setConfirm}
          editable={!auth.busy} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" />
        <ThemedText accessibilityLiveRegion="polite">{t('authStrength')} · {passwordStrength(password)}/5</ThemedText>
      </> : null}
      <Button label={t(visible ? 'authHide' : 'authShow')} disabled={auth.busy} onPress={() => setVisible(!visible)} />
    </> : null}
    <StateCard error={!authSession.emailAvailable() ? t('authEmailUnavailable') : ''} />
    <StateCard error={error ? t('authInvalidForm') : ''} />
    {resetSent ? <ThemedText accessibilityLiveRegion="polite">{t('authResetSent')}</ThemedText> : null}
    <Button tone="primary" disabled={!authSession.emailAvailable()} busy={auth.busy} label={t(mode === 'register' ? 'authRegister' : mode === 'reset' ? 'authReset' : 'authLogin')} onPress={() => void submit()} />
    {mode === 'login' ? <>
      <Button label={t('authRegister')} disabled={auth.busy} onPress={() => change('register')} />
      <Button label={t('authForgot')} disabled={auth.busy} onPress={() => change('reset')} />
    </> : <Button label={t('authLogin')} disabled={auth.busy} onPress={() => change('login')} />}
  </>;
}
