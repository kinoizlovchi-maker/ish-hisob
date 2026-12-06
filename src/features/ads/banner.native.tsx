import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useEntitlement } from '@/features/billing/use-entitlement';
import { useAuth } from '@/services/auth';
import { getFeatureFlags } from '@/features/telemetry/runtime';

type Library = typeof import('react-native-google-mobile-ads');
let consent: Promise<Library | null> | undefined;

function prepareAds() {
  consent ??= import('react-native-google-mobile-ads').then(async library => {
    const response = await library.AdsConsent.gatherConsent();
    if (!response.canRequestAds) return null;
    await library.default().initialize();
    return library;
  }).catch(() => null);
  return consent;
}

export function TestBanner({ hidden }: { hidden?: boolean }) {
  const auth = useAuth();
  const entitlement = useEntitlement();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const allowed = __DEV__ && process.env.EXPO_PUBLIC_ADS_TEST_ENABLED === 'true' && getFeatureFlags().ads && !getFeatureFlags().maintenance &&
    !hidden && (auth.mode === 'guest' || (auth.mode === 'authenticated' && entitlement.data?.verified && entitlement.data.tier === 'free'));

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void prepareAds().then(result => { if (active) setLibrary(result); });
    return () => { active = false; };
  }, [allowed]);

  if (!allowed || !library || failed) return null;
  const Banner = library.BannerAd;
  return (
    <View style={loaded ? { height: 50, alignItems: 'center' } : { height: 0, overflow: 'hidden' }}>
      <Banner unitId={library.TestIds.BANNER} size={library.BannerAdSize.BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => { setLoaded(false); setFailed(true); }} />
    </View>
  );
}
