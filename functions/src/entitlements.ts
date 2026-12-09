import { requireVerifiedEmail } from './session-policy';
import { createHash } from 'node:crypto';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

export type Tier = 'free' | 'premium' | 'business';
const verifiedForMs = 6 * 60 * 60 * 1000;
const opts = { region: 'us-central1', enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' };

export function billingId(project: string, uid: string) {
  return createHash('sha256').update(project + ':' + uid).digest('hex');
}

export function resolveSubscription(value: unknown, allowProduction: boolean, now: number) {
  const subscriber = (value as { subscriber?: unknown })?.subscriber;
  if (!subscriber || typeof subscriber !== 'object') throw new Error('Invalid subscriber response.');
  const record = subscriber as { entitlements?: Record<string, { product_identifier?: string; expires_date?: string }>;
    subscriptions?: Record<string, { is_sandbox?: boolean; refunded_at?: string | null }> };
  let expired = false;
  for (const tier of ['business', 'premium'] as const) {
    const entry = record.entitlements?.[tier];
    if (!entry?.product_identifier || !entry.expires_date) continue;
    const expiration = Date.parse(entry.expires_date);
    const purchase = record.subscriptions?.[entry.product_identifier];
    if (!purchase || purchase.refunded_at || (purchase.is_sandbox !== true && !allowProduction)) continue;
    if (Number.isFinite(expiration) && expiration > now) return { tier, expiresAt: expiration, expired: false };
    if (Number.isFinite(expiration)) expired = true;
  }
  return { tier: 'free' as const, expiresAt: null, expired };
}

export function effectiveTier(snapshot: FirebaseFirestore.DocumentData | undefined, now = Date.now()): Tier {
  if (!snapshot || (snapshot.tier !== 'business' && snapshot.tier !== 'premium') ||
      !(snapshot.expiresAt instanceof Timestamp) || snapshot.expiresAt.toMillis() <= now ||
      !(snapshot.verifiedAt instanceof Timestamp) || now - snapshot.verifiedAt.toMillis() > verifiedForMs) return 'free';
  return snapshot.tier;
}

export const getBillingEntitlement = onCall(opts, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  requireVerifiedEmail(request.auth);
  const uid = request.auth.uid;
  const project = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) throw new HttpsError('failed-precondition', 'Project unavailable.');
  const appUserId = billingId(project, uid);
  const ref = getFirestore().collection('_entitlements').doc(uid);
  const token = process.env.REVENUECAT_SECRET_API_KEY;
  const enabled = process.env.BILLING_VERIFICATION_ENABLED === 'true' && !!token;
  if (request.data?.refresh === true) {
    if (!enabled) throw new HttpsError('failed-precondition', 'Store verification unavailable.');
    const now = Date.now();
    // Reserve a short refresh interval atomically to limit concurrent attempts from a valid account.
    const reserved = await getFirestore().runTransaction(async tx => {
      const current = await tx.get(ref);
      const attemptedAt = current.get('attemptedAt');
      if (attemptedAt instanceof Timestamp && now - attemptedAt.toMillis() < 4000) return false;
      tx.set(ref, { attemptedAt: Timestamp.fromMillis(now) }, { merge: true });
      return true;
    });
    if (!reserved) throw new HttpsError('resource-exhausted', 'Retry after a few seconds.');
    const response = await fetch('https://api.revenuecat.com/v1/subscribers/' + appUserId, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    }).catch(() => null);
    if (!response?.ok) throw new HttpsError('unavailable', 'Store verification failed.');
    const result = resolveSubscription(await response.json(), process.env.BILLING_ACCEPT_PRODUCTION === 'true', now);
    await ref.set({
      tier: result.tier, expiresAt: result.expiresAt === null ? null : Timestamp.fromMillis(result.expiresAt),
      expired: result.expired, verifiedAt: Timestamp.fromMillis(now), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  const state = (await ref.get()).data();
  const expiresAt = state?.expiresAt instanceof Timestamp ? state.expiresAt.toDate().toISOString() : null;
  const verified = state?.verifiedAt instanceof Timestamp && Date.now() - state.verifiedAt.toMillis() <= verifiedForMs;
  return { appUserId, tier: effectiveTier(state), expiresAt, expired: state?.expired === true || (!!expiresAt && Date.parse(expiresAt) <= Date.now()),
    verified: !!verified, verificationAvailable: enabled };
});
