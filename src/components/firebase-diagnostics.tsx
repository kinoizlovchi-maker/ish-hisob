import { useRef, useState } from 'react';
import { Button, Panel, SectionTitle } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { runFirebaseDiagnostic } from '@/services/firebase/diagnostics';
import { diagnosticDetails, firebaseChecks, showConnectionDiagnostics, type CheckResult, type FirebaseCheck } from '@/services/firebase/diagnostics-model';

const titles: Record<FirebaseCheck, string> = {
  configuration: 'Development loyiha',
  sdk: 'Native SDK',
  auth: 'Firebase Auth',
  google: 'Google OAuth',
  firestore: 'Firestore',
  functions: 'Cloud Functions',
  appCheck: 'App Check',
  network: 'Firebase tarmoq aloqasi',
};

export function FirebaseDiagnostics() {
  const [values, setValues] = useState<Partial<Record<FirebaseCheck, CheckResult>>>({});
  const [running, setRunning] = useState<FirebaseCheck>();
  const lock = useRef(false);
  if (!showConnectionDiagnostics()) return null;

  function run(check: FirebaseCheck) {
    if (lock.current) return;
    lock.current = true;
    setRunning(check);
    void runFirebaseDiagnostic(check).then(value => setValues(current => ({ ...current, [check]: value })))
      .finally(() => { lock.current = false; setRunning(undefined); });
  }

  return <Panel>
    <SectionTitle>Firebase diagnostikasi</SectionTitle>
    {firebaseChecks.map(check => <Button key={check} label={titles[check] + ' · ' + (values[check]?.status ?? 'NOT TESTED')}
      busy={running === check} disabled={!!running} onPress={() => run(check)} />)}
    {firebaseChecks.filter(check => values[check]).map(check => {
      const value = values[check];
      return value ? <ThemedText key={check} accessibilityLiveRegion="polite" type="small">
        {titles[check]} · {diagnosticDetails[value.detail]}
      </ThemedText> : null;
    })}
  </Panel>;
}
