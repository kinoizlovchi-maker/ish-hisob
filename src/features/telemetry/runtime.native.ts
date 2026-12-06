import { configuredNativeApp } from '@/services/firebase/native-app.native';
import { localStorage } from '@/data/storage/asyncStorage';
import { fallback, type Metric } from './model';

const consentKey = 'ishhisob:diagnostic-consent:v1';
let consent = false;
let flags = fallback;
let ready: Promise<void> | undefined;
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
  ready ??= localStorage.get(consentKey).then(async value => { consent = value === 'yes'; await apply(); });
  await ready;
}

export async function setDiagnosticConsent(value: boolean) {
  await localStorage.set(consentKey, value ? 'yes' : 'no');
  consent = value;
  await apply();
}

export function track(event: Metric) {
  if (!enabled()) return;
  void initialize().then(async () => {
    if (!consent) return;
    const analytics = await import('@react-native-firebase/analytics');
    if (event === 'onboarding' && await localStorage.get('ishhisob:onboarding-logged:v1')) return;
    await analytics.logEvent(analytics.getAnalytics(), event);
    if (event === 'onboarding') await localStorage.set('ishhisob:onboarding-logged:v1', 'yes');
  }).catch(() => undefined);
}

export function reportRuntimeFailure() {
  if (!enabled() || __DEV__) return;
  void initialize().then(async () => {
    if (!consent) return;
    const library = await import('@react-native-firebase/crashlytics');
    const sanitized = new Error('IshHisob runtime failure');
    sanitized.stack = 'Error: IshHisob runtime failure';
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
