import type { PurchasesPackage } from 'react-native-purchases';
import type { Offer, Store } from './model';

let configured = false;
let tail: Promise<unknown> = Promise.resolve();

export async function openTestStore(appUserId: string): Promise<Store | null> {
  const key = process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY;
  if (!__DEV__ || process.env.EXPO_PUBLIC_BILLING_TEST_ENABLED !== 'true' || !key?.startsWith('test_')) return null;
  const library = await import('react-native-purchases');
  const Purchases = library.default;
  const packages = new Map<string, PurchasesPackage>();
  const run = <T,>(action: () => Promise<T>): Promise<T> => {
    const result = tail.then(async () => {
      if (!configured) { Purchases.configure({ apiKey: key, appUserID: appUserId }); configured = true; }
      if (await Purchases.getAppUserID() !== appUserId) await Purchases.logIn(appUserId);
      return action();
    });
    tail = result.catch(() => undefined);
    return result;
  };

  return {
    offers: () => run(async () => {
      const all = (await Purchases.getOfferings()).all;
      packages.clear();
      const output: Offer[] = [];
      for (const tier of ['premium', 'business'] as const) {
        const offering = all[tier];
        if (!offering) continue;
        for (const period of ['monthly', 'annual'] as const) {
          const pkg = offering[period];
          if (!pkg) continue;
          const id = tier + ':' + period;
          packages.set(id, pkg);
          output.push({ id, tier, period, price: pkg.product.priceString });
        }
      }
      return output;
    }),
    purchase: id => run(async () => {
      const pkg = packages.get(id);
      if (!pkg) throw new Error('Store product unavailable.');
      try {
        await Purchases.purchasePackage(pkg);
        return 'submitted';
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'userCancelled' in error && error.userCancelled === true) return 'cancelled';
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === library.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
        throw error;
      }
    }),
    restore: () => run(async () => { await Purchases.restorePurchases(); }),
    manage: () => run(async () => { await Purchases.showManageSubscriptions(); }),
  };
}
