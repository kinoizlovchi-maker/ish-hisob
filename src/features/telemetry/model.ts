export type Metric = 'onboarding' | 'login_success' | 'shift_started' | 'shift_completed' | 'premium_opened' | 'subscription_submitted' | 'subscription_restored';
export interface FeatureFlags { ads: boolean; premium: boolean; business: boolean; maintenance: boolean }
export const fallback: FeatureFlags = { ads: true, premium: true, business: true, maintenance: false };
