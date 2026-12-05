export type Tier = 'free' | 'premium' | 'business';
export interface Entitlement {
  tier: Tier;
  verified: boolean;
  expiresAt: string | null;
  expired: boolean;
  verificationAvailable: boolean;
  appUserId: string;
}

export interface Offer {
  id: string;
  tier: 'premium' | 'business';
  period: 'monthly' | 'annual';
  price: string;
}

export interface Store {
  offers(): Promise<readonly Offer[]>;
  purchase(id: string): Promise<'submitted' | 'cancelled' | 'pending'>;
  restore(): Promise<void>;
  manage(): Promise<void>;
}

export function canUsePaidFeatures(value: Entitlement | null, now = Date.now()): boolean {
  return !!value?.verified && (value.tier === 'premium' || value.tier === 'business') &&
    !!value.expiresAt && Date.parse(value.expiresAt) > now;
}
