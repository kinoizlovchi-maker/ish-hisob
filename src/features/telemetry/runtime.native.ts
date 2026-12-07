import { configuredNativeApp } from '@/services/firebase/native-app.native';
import { serialQueue } from '@/data/storage/keyValue';
import { localStorage } from '@/data/storage/asyncStorage';
import { fallback, type Metric } from './model';

const consentKey = 'ishhisob:diagnostic-consent:v1';
let consent = false;
let flags = fallback;
let initialized = false;
let consentRevision = 0;
const run = serialQueue();
const enabled = () => process.env.EXPO_PUBLIC_DIAGNOSTICS_ENABLED === 'true';

async function apply() {
  if (!enabled()) return;
  await configuredNativeApp();
  const [analytics, crash] = await Promise.all([
    import('@react-native-firebase/analytics'), import('@react-native-firebase/crashlytics'),
  ]);
  await Promise.all([
    analytics.setAnalyticsCollectionEnabled(analytics.getAnalytics(), consent),
    crash.setCrashlyticsCollectionEnabled(crash.getCrashlytics(), consent && !__DEV__),
  ]);
}

async function initialize() {
  if (initialized) return;
  consent = await localStorage.get(consentKey) === 'yes';
  await apply();
  initialized = true;
}

export async function setDiagnosticConsent(value: boolean) {
  consentRevision++;
  if (!value) consent = false;
  await run(async () => {
    await localStorage.set(consentKey, value ? 'yes' : 'no');
    consent = value;
    await apply();
    initialized = true;
  });
}

export function track(event: Metric) {
  if (!enabled()) return;
  const revision = consentRevision;
  void run(async () => {
    await initialize();
    if (!consent) return;
    const analytics = await import('@react-native-firebase/analytics');
    if (event === 'onboarding' && await localStorage.get('ishhisob:onboarding-logged:v1')) return;
    if (!consent || revision !== consentRevision) return;
    await analytics.logEvent(analytics.getAnalytics(), event);
    if (event === 'onboarding') await localStorage.set('ishhisob:onboarding-logged:v1', 'yes');
  }).catch(() => undefined);
}

export function reportRuntimeFailure() {
  if (!enabled() || __DEV__) return;
  const revision = consentRevision;
  void run(async () => {
    await initialize();
    if (!consent) return;
    const library = await import('@react-native-firebase/crashlytics');
    const sanitized = new Error('IshHisob runtime failure');
    sanitized.stack = 'Error: IshHisob runtime failure';
    if (!consent || revision !== consentRevision) return;
    library.recordError(library.getCrashlytics(), sanitized);
  }).catch(() => undefined);
}

export const getFeatureFlags = () => flags;
export async function refreshFeatureFlags() {
  if (process.env.EXPO_PUBLIC_REMOTE_CONFIG_ENABLED !== 'true') return flags;
  try {
    await configuredNativeApp();
    const remote = await import('@react-native-firebase/remote-config');
    const config = remote.getRemoteConfig();
    await remote.fetchAndActivate(config);
    const values = remote.getAll(config);
    const read = (key: string, prior: boolean) => values[key]?.getSource() === 'remote' ? values[key].asBoolean() : prior;
    flags = { ads: read('ads_enabled', fallback.ads), premium: read('premium_enabled', fallback.premium),
      business: read('business_enabled', fallback.business), maintenance: read('maintenance_mode', fallback.maintenance) };
  } catch { /* Local functionality is independent of Remote Config. */ }
  return flags;
}
