let verifiedUid: string | undefined;

export function recordGoogleSignIn(uid?: string) {
  verifiedUid = uid;
}

export function googleSignInVerified(uid: string) {
  return verifiedUid === uid;
}
