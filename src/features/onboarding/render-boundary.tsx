import { Component, useEffect, useRef, type ErrorInfo, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { reportRuntimeFailure } from '@/features/telemetry/runtime';
import { describeRenderFailure } from './render-diagnostics';

function report(error: unknown, stack?: string, stage?: string) {
  const diagnostic = describeRenderFailure(error, stack, stage);
  console.warn('[IshHisob RT_RENDER]', JSON.stringify(diagnostic));
  reportRuntimeFailure();
}

export class RenderBoundary extends Component<PropsWithChildren<{ stage: string }>, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    report(error, info.componentStack ?? undefined, this.props.stage);
  }

  render() {
    return this.state.failed ? <RenderNotice retry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

export function RouterRenderFallback({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { report(error, undefined, 'router'); }, [error]);
  return <RenderNotice retry={retry} />;
}

function RenderNotice({ retry }: { retry: () => void | Promise<void> }) {
  const pending = useRef(false);
  useEffect(() => { void SplashScreen.hideAsync().catch(() => undefined); }, []);
  return <View style={styles.notice}>
    <Text accessibilityRole="alert" style={styles.text}>Amalni bajarib bo‘lmadi. · RT_RENDER</Text>
    <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
      if (pending.current) return;
      pending.current = true;
      void Promise.resolve().then(retry).catch(() => {
        console.warn('[IshHisob RT_RENDER] retry-failed');
      }).finally(() => { pending.current = false; });
    }}>
      <Text style={styles.text}>Qayta urinish</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  notice: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24, backgroundColor: '#07120F' },
  text: { color: '#fff', fontSize: 16, textAlign: 'center' },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#047857' },
});
