import { requireVerifiedEmail } from './session-policy';
import { createHash, randomBytes } from 'node:crypto';
import { getFirestore, FieldValue, Timestamp, FieldPath, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { effectiveTier } from './entitlements';
import { bad, id, object, ZONE } from './policy';

const db = () => getFirestore();
const opts = { region: 'us-central1', enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' };
const stamp = () => FieldValue.serverTimestamp();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const metadata = (key: string) => ({ id: key, schemaVersion: 1, revision: 1, createdAt: stamp(), updatedAt: stamp() });

function user(request: CallableRequest<unknown>) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  requireVerifiedEmail(request.auth);
  return request.auth;
}

function recent(auth: ReturnType<typeof user>) {
  const age = Date.now() / 1000 - (auth.token.auth_time ?? 0);
  if (!Number.isFinite(age) || age <= -5 || age > 300) throw new HttpsError('failed-precondition', 'Recent authentication required.');
}

async function ensureNotDeleting(tx: Transaction, uid: string) {
  if ((await tx.get(db().collection('_deletionRequests').doc(uid))).exists) {
    throw new HttpsError('failed-precondition', 'Account deletion has been requested.');
  }
}

async function authorize(tx: Transaction, accountId: string, uid: string, roles: readonly string[], requirePlan = true) {
  const account = db().collection('accounts').doc(accountId);
  const [parent, member] = await tx.getAll(account, account.collection('memberships').doc(uid));
  const ownerUid = parent.get('ownerUid');
  if (parent.get('kind') !== 'organization' || typeof ownerUid !== 'string' ||
      member.get('status') !== 'active' || member.get('uid') !== uid || member.get('accountId') !== accountId ||
      !roles.includes(member.get('role')) || (member.get('role') === 'owner' && ownerUid !== uid)) {
    throw new HttpsError('permission-denied', 'Organization unavailable.');
  }
  const plan = await tx.get(db().collection('_entitlements').doc(ownerUid));
  if (requirePlan && effectiveTier(plan.data()) !== 'business') throw new HttpsError('failed-precondition', 'Business subscription required.');
  return { account, ownerUid };
}

function audit(tx: Transaction, account: DocumentReference, actorUid: string, action: string, subjectUid: string) {
  const event = account.collection('auditLogs').doc();
  tx.create(event, { ...metadata(event.id), accountId: account.id, actorUid, action, subjectUid });
}

export const createOrganization = onCall(opts, async request => {
  const uid = id(user(request).uid);
  const input = object(request.data);
  if (typeof input.name !== 'string' || input.name.trim().length < 2 || input.name.trim().length > 80) return bad('Invalid organization name.');
  const name = input.name.trim();
  const key = 'org_' + hash(uid + ':' + id(input.operationId)).slice(0, 36);
  const account = db().collection('accounts').doc(key);
  await db().runTransaction(async tx => {
    await ensureNotDeleting(tx, uid);
    const [current, plan] = await tx.getAll(account, db().collection('_entitlements').doc(uid));
    if (effectiveTier(plan.data()) !== 'business') throw new HttpsError('failed-precondition', 'Business subscription required.');
    if (current.exists) {
      if (current.get('ownerUid') !== uid || current.get('name') !== name) throw new HttpsError('already-exists', 'Operation already used.');
      return;
    }
    tx.create(account, { ...metadata(key), kind: 'organization', ownerUid: uid, name, timeZone: ZONE, currency: 'UZS' });
    tx.create(account.collection('memberships').doc(uid), { ...metadata(uid), uid, accountId: key, role: 'owner', status: 'active' });
    tx.create(account.collection('settings').doc('settings'), { ...metadata('settings'), accountId: key, payday: 5, workplaceId: null, timeZone: ZONE, currency: 'UZS' });
    audit(tx, account, uid, 'organization.created', uid);
  });
  return { accountId: key };
});

export const inviteEmployee = onCall(opts, async request => {
  const uid = id(user(request).uid);
  const input = object(request.data);
  const accountId = id(input.accountId);
  const role = input.role;
  if (role !== 'employee' && role !== 'payroll') return bad('Invalid role.');
  if (typeof input.email !== 'string' || input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return bad('Invalid email.');
  const emailHash = hash(input.email.trim().toLowerCase());
  const code = randomBytes(18).toString('base64url');
  await db().runTransaction(async tx => {
    await ensureNotDeleting(tx, uid);
    const { account } = await authorize(tx, accountId, uid, ['owner']);
    const invite = db().collection('_organizationInvites').doc(hash(code));
    tx.create(invite, { ...metadata(invite.id), accountId, role, emailHash, expiresAt: Timestamp.fromMillis(Date.now() + 86_400_000) });
    audit(tx, account, uid, 'membership.invited', uid);
  });
  return { code };
});

export const acceptEmployeeInvite = onCall(opts, async request => {
  const actor = user(request);
  const uid = id(actor.uid);
  const code = object(request.data).code;
  if (typeof code !== 'string' || !/^[\w-]{24}$/.test(code.trim())) return bad('Invalid code.');
  const email = actor.token.email;
  if (!actor.token.email_verified || typeof email !== 'string') throw new HttpsError('failed-precondition', 'Verified email required.');
  const ref = db().collection('_organizationInvites').doc(hash(code.trim()));
  return db().runTransaction(async tx => {
    await ensureNotDeleting(tx, uid);
    const invite = (await tx.get(ref)).data();
    if (!invite || invite.emailHash !== hash(email.trim().toLowerCase()) ||
        !(invite.expiresAt instanceof Timestamp) || invite.expiresAt.toMillis() <= Date.now() ||
        (invite.redeemedBy && invite.redeemedBy !== uid)) throw new HttpsError('permission-denied', 'Invite unavailable.');
    const account = db().collection('accounts').doc(id(invite.accountId));
    const member = account.collection('memberships').doc(uid);
    const [parent, previous] = await tx.getAll(account, member);
    if (parent.get('kind') !== 'organization') throw new HttpsError('permission-denied', 'Organization unavailable.');
    const owner = id(parent.get('ownerUid'));
    const entitlement = await tx.get(db().collection('_entitlements').doc(owner));
    if (effectiveTier(entitlement.data()) !== 'business') throw new HttpsError('failed-precondition', 'Business subscription required.');
    if (invite.redeemedBy === uid) {
      if (previous.get('status') !== 'active') throw new HttpsError('permission-denied', 'Membership inactive.');
      return { accountId: account.id };
    }
    if (previous.get('status') === 'active') throw new HttpsError('already-exists', 'Membership exists.');
    tx.set(member, { ...metadata(uid), uid, accountId: account.id,
      role: invite.role === 'payroll' ? 'payroll' : 'employee', status: 'active', revision: (previous.get('revision') ?? 0) + 1,
      createdAt: previous.get('createdAt') ?? stamp() });
    tx.update(ref, { redeemedBy: uid, updatedAt: stamp() });
    audit(tx, account, uid, 'membership.accepted', uid);
    return { accountId: account.id };
  });
});

export const transferOrganization = onCall(opts, async request => {
  const actor = user(request);
  recent(actor);
  const uid = id(actor.uid);
  const input = object(request.data);
  const target = id(input.targetUid);
  if (target === uid || input.confirmation !== 'TRANSFER OWNERSHIP') return bad('Explicit confirmation required.');
  await db().runTransaction(async tx => {
    const { account } = await authorize(tx, id(input.accountId), uid, ['owner'], false);
    await ensureNotDeleting(tx, target);
    const next = account.collection('memberships').doc(target);
    const old = account.collection('memberships').doc(uid);
    const [newMember, oldMember, current] = await tx.getAll(next, old, account);
    if (newMember.get('status') !== 'active' || newMember.get('uid') !== target || newMember.get('accountId') !== account.id) throw new HttpsError('failed-precondition', 'Active organization member required.');
    tx.update(account, { ownerUid: target, revision: (current.get('revision') ?? 1) + 1, updatedAt: stamp() });
    tx.update(old, { role: 'employee', revision: (oldMember.get('revision') ?? 1) + 1, updatedAt: stamp() });
    tx.update(next, { role: 'owner', revision: (newMember.get('revision') ?? 1) + 1, updatedAt: stamp() });
    audit(tx, account, uid, 'organization.transferred', target);
  });
  return { status: 'transferred' };
});

function plain(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, plain(child)]));
  return value;
}

export const readOrganizationPage = onCall(opts, async request => {
  const uid = id(user(request).uid);
  const input = object(request.data);
  const collection = input.collection;
  if (typeof collection !== 'string' || !['memberships','workplaces','shifts','advances','settings','auditLogs'].includes(collection)) return bad('Invalid collection.');
  const after = input.after == null ? null : id(input.after);
  return db().runTransaction(async tx => {
    const { account, ownerUid } = await authorize(tx, id(input.accountId), uid, ['owner','payroll']);
    const accountSnapshot = await tx.get(account);
    let query = account.collection(collection).orderBy(FieldPath.documentId()).limit(100);
    if (after) query = query.startAfter(after);
    const records = await tx.get(query);
    return { ownerUid, name: accountSnapshot.get('name') ?? account.id, values: records.docs.map(row => plain({ ...row.data(), id: row.id })),
      next: records.size === 100 ? records.docs.at(-1)?.id ?? null : null };
  }, { readOnly: true });
});
