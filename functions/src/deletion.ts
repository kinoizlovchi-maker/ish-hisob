import { createHash } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { id, object } from './policy';

export function deletionReceiptId(receipt: string) {
  return createHash('sha256').update(receipt).digest('hex');
}
const stamp = () => FieldValue.serverTimestamp();
const opts = { region: 'us-central1', enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' };

export const getDeletionStatus = onCall(opts, async request => {
  const receipt = id(object(request.data).receipt);
  if (!/^[A-Za-z0-9_-]{20}$/.test(receipt)) throw new HttpsError('invalid-argument', 'Invalid receipt.');
  const state = (await getFirestore().collection('_deletionReceipts').doc(deletionReceiptId(receipt)).get()).data();
  const status = state?.status;
  return { status: ['pending-review', 'processing', 'ownership-transfer-required', 'failed', 'completed'].includes(status) ? status : 'unavailable' };
});

async function state(ref: DocumentReference, status: string) {
  const db = getFirestore();
  await db.runTransaction(async tx => {
    const request = await tx.get(ref);
    const receipt = request.get('challengeId');
    if (typeof receipt !== 'string') return;
    tx.set(ref, { status, updatedAt: stamp(), ...(status === 'completed' ? { completedAt: stamp() } : {}) }, { merge: true });
    tx.set(db.collection('_deletionReceipts').doc(deletionReceiptId(receipt)), {
      status, updatedAt: stamp(), ...(status === 'completed' ? { expiresAt: Timestamp.fromMillis(Date.now() + 30 * 86400000) } : {}),
    }, { merge: true });
  });
}

export async function processDeletion(ref: DocumentReference) {
  const db = getFirestore();
  const request = await ref.get();
  const uid = id(request.get('uid'));
  if (uid !== ref.id || request.get('status') === 'completed') return;
  const organizations = await db.collection('accounts').where('ownerUid', '==', uid).where('kind', '==', 'organization').limit(1).get();
  if (!organizations.empty) {
    await state(ref, 'ownership-transfer-required');
    return;
  }
  // Business creation and ownership transfer refuse claimed deletion targets.
  await state(ref, 'processing');
  const personal = db.collection('accounts').doc('personal_' + uid);
  const account = await personal.get();
  if (account.exists && (account.get('kind') !== 'personal' || account.get('ownerUid') !== uid)) {
    await state(ref, 'failed');
    return;
  }
  try {
    // The Auth account is removed last so account identity remains verifiable while purging.
    try { await getAuth().updateUser(uid, { disabled: true }); } catch (error) {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 'auth/user-not-found')) throw error;
    }
    // recursiveDelete also covers leftover subcollections after a partially failed prior attempt.
    await db.recursiveDelete(personal);
    await db.recursiveDelete(db.collection('users').doc(uid));
    const memberships = await db.collectionGroup('memberships').where('uid', '==', uid).get();
    for (const member of memberships.docs) {
      const parent = member.ref.parent.parent;
      if (!parent || parent.path.split('/').length !== 2 || parent.parent.id !== 'accounts' ||
          member.id !== uid || member.get('accountId') !== parent.id || member.get('role') === 'owner') continue;
      await db.runTransaction(async tx => {
        const current = await tx.get(member.ref);
        if (current.exists && current.get('uid') === uid && current.get('role') !== 'owner' && current.get('status') !== 'revoked') {
          tx.update(member.ref, { status: 'revoked', revision: (current.get('revision') ?? 1) + 1, updatedAt: stamp() });
        }
      });
    }
    await Promise.all([db.collection('_entitlements').doc(uid).delete(), db.collection('_deletionChallenges').doc(uid).delete()]);
    await getAuth().deleteUser(uid).catch((error: unknown) => {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 'auth/user-not-found')) throw error;
    });
    await state(ref, 'completed');
  } catch {
    await state(ref, 'failed');
  }
}

export const accountDeletionWorker = onSchedule({
  schedule: 'every 24 hours', region: 'us-central1', maxInstances: 1, timeoutSeconds: 540,
}, async () => {
  // Both operation and legal-retention approval are explicit server-side controls.
  if (process.env.DELETION_WORKER_ENABLED !== 'true' || process.env.DELETION_RETENTION_POLICY_APPROVED !== 'true') return;
  const requests = await getFirestore().collection('_deletionRequests')
    .where('status', 'in', ['pending-review', 'processing', 'failed', 'ownership-transfer-required']).limit(10).get();
  for (const request of requests.docs) await processDeletion(request.ref);
});
