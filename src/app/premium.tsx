import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, PageHeading, Panel, Screen, SectionTitle, StateCard, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/localization/preferences';
import { authSession, useAuth } from '@/services/auth';
import { useEntitlement } from '@/features/billing/use-entitlement';
import { openTestStore } from '@/features/billing/store';
import type { Offer, Store } from '@/features/billing/model';
import { refreshFeatureFlags, track } from '@/features/telemetry/runtime';

export default function PremiumScreen() {
  const { t, date } = useI18n();
  const auth = useAuth();
  const entitlement = useEntitlement();
  const [catalog, setCatalog] = useState<{ id: string; store: Store; offers: readonly Offer[] }>();
  const [catalogAttempt, retryCatalog] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<'purchasePending' | 'purchaseVerified' | 'purchaseNoChange'>();
  const lock = useRef(false);
  const user = auth.user;
  const current = entitlement.data;

  useEffect(() => { track('premium_opened'); }, []);
  useEffect(() => {
    if (!current?.verificationAvailable || !user) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      setError(false);
      setCatalog(undefined);
      const flags = await refreshFeatureFlags();
      if (!flags.premium || flags.maintenance) return;
      const adapter = await openTestStore(current.appUserId);
      const listing = await adapter?.offers() ?? [];
      if (active && adapter) setCatalog({ id: current.appUserId, store: adapter,
        offers: listing.filter(offer => offer.tier !== 'business' || flags.business) });
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [current?.verificationAvailable, current?.appUserId, user, catalogAttempt]);

  const activeCatalog = catalog?.id === current?.appUserId ? catalog : undefined;
  const store = activeCatalog?.store;
  const offers = activeCatalog?.offers ?? [];
  const eligible = !!user && !!current?.verificationAvailable && !!store && !loading;
  async function act(action: 'restore' | 'manage' | Offer) {
    if (!eligible || !store || lock.current || authSession.getSnapshot().user?.uid !== user?.uid) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    setNotice(undefined);
    try {
      if (action === 'manage') { await store.manage(); return; }
      if (action === 'restore') { await store.restore(); track('subscription_restored'); }
      else {
        const result = await store.purchase(action.id);
        if (result === 'cancelled') return;
        if (result === 'pending') { setNotice('purchasePending'); return; }
        track('subscription_submitted');
      }
      if (authSession.getSnapshot().user?.uid !== user?.uid) return;
      const verified = await entitlement.verify?.();
      setNotice(verified?.verified && verified.tier !== 'free' ? 'purchaseVerified' : 'purchaseNoChange');
    } catch { setError(true); } finally { lock.current = false; setBusy(false); }
  }

  return (
    <Screen>
      <PageHeading title={t('plans')} />
      <Badge label={t(current?.verified ? current.tier : user ? 'planUnknown' : 'free')} active />
      {current?.expired ? <ThemedText type="small" themeColor="textSecondary">{t('purchaseExpired')}</ThemedText> : null}
      {current?.expiresAt ? <ThemedText type="small" themeColor="textSecondary">{date(current.expiresAt)}</ThemedText> : null}
      <StateCard loading={loading && !error} error={error || entitlement.error ? t('workError') : ''}
        retry={() => {
          retryCatalog(attempt => attempt + 1);
          return (entitlement.verify?.() ?? entitlement.refresh()).catch(() => setError(true));
        }} />
      {(['free','premium','business'] as const).map(tier => (
        <Panel key={tier}>
          <SectionTitle>{t(tier)}</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">{t(tier === 'free' ? 'freeFeatures' : tier === 'premium' ? 'premiumFeatures' : 'businessFeatures')}</ThemedText>
          {eligible ? offers.filter(item => item.tier === tier).map(offer => <Button key={offer.id} tone="primary"
            label={t(offer.period) + ' · ' + offer.price} disabled={busy} onPress={() => void act(offer)} />) : null}
        </Panel>
      ))}
      {!loading && (!eligible || !offers.length) ? <StateCard empty={t('storeUnavailable')} /> : null}
      {eligible ? <View style={layout.section}>
        <Button label={t('restorePurchase')} disabled={busy} onPress={() => void act('restore')} />
        <Button label={t('managePlan')} disabled={busy} onPress={() => void act('manage')} />
      </View> : null}
      {notice ? <ThemedText accessibilityLiveRegion="polite">{t(notice)}</ThemedText> : null}
    </Screen>
  );
}
