import { HttpsError } from 'firebase-functions/v2/https';

export function requireVerifiedEmail(auth: { token: { email_verified?: boolean; firebase?: { sign_in_provider?: string } } }) {
  if (auth.token.firebase?.sign_in_provider === 'password' && auth.token.email_verified !== true) {
    throw new HttpsError('permission-denied', 'Email verification required.');
  }
}
