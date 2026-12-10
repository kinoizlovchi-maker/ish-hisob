import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import {
  FieldPath, FieldValue, Timestamp, getFirestore, type DocumentReference, type Transaction,
} from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { effectiveTier } from './entitlements';
import { anchoredPeriod, isCurrency, payrollAmount, payrollKey, validPayroll } from './payroll';
import { deletionReceiptId } from './deletion';
export { getBillingEntitlement } from './entitlements';
export { createOrganization, inviteEmployee, acceptEmployeeInvite, transferOrganization, readOrganizationPage } from './business';
export { getDeletionStatus, accountDeletionWorker } from './deletion';
import { bad, businessDay, dateTime, finite, id, integer, object, operation, payrollPeriod, RADIUS, RATE, ZONE, shiftsOverlap } from './policy';
import { requireVerifiedEmail } from './session-policy';
import { SHIFT_COOLDOWN_MS } from './shift-rules';
import { entities, type JsonRecord, type MutationResult, type ReadCollection } from './protocol';

initializeApp();
const db = getFirestore();
const callableOptions = { region: 'us-central1', enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' };
const roles = ['owner', 'manager', 'payroll', 'employee'];
const stamp = () => FieldValue.serverTimestamp();
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const fields = object(value);
    return Object.fromEntries(Object.keys(fields).sort().map(key => [key, canonical(fields[key])]));
  }
  return value;
}

function signer(request: CallableRequest<unknown>) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  requireVerifiedEmail(request.auth);
  return request.auth;
}

function meta(key: string) {
  return { id: key, schemaVersion: 1, revision: 1, createdAt: stamp(), updatedAt: stamp() };
}

async function access(tx: Transaction, accountId: string, uid: string) {
  const root = db.collection('accounts').doc(accountId);
  const account = (await tx.get(root)).data();
  if (!account) throw new HttpsError('permission-denied', 'Account unavailable.');
  if (account.kind === 'personal' && accountId === 'personal_' + uid && account.ownerUid === uid) {
    return { root, personal: true, role: 'owner' };
  }
  if (account.kind === 'organization') {
    const member = (await tx.get(root.collection('memberships').doc(uid))).data();
    if (member?.status === 'active' && member.uid === uid && member.accountId === accountId && roles.includes(member.role) &&
        (member.role !== 'owner' || account.ownerUid === uid)) {
      return { root, personal: false, role: String(member.role) };
    }
  }
  throw new HttpsError('permission-denied', 'Account unavailable.');
}

export const provisionPersonal = onCall(callableOptions, async (request) => {
  const auth = signer(request);
  const uid = id(auth.uid);
  const accountId = 'personal_' + uid;
  const profile = db.collection('users').doc(uid);
  const root = db.collection('accounts').doc(accountId);
  const settings = root.collection('settings').doc('settings');
  await db.runTransaction(async tx => {
    if ((await tx.get(db.collection('_deletionRequests').doc(uid))).exists) throw new HttpsError('failed-precondition', 'Deletion requested.');
    const [savedUser, savedAccount, savedSettings] = await tx.getAll(profile, root, settings);
    if (savedAccount.exists && (savedAccount.get('ownerUid') !== uid || savedAccount.get('kind') !== 'personal')) {
      throw new HttpsError('permission-denied', 'Account unavailable.');
    }
    if (!savedUser.exists) {
      tx.create(profile, { ...meta(uid), uid,
        displayName: typeof auth.token.name === 'string' ? auth.token.name.slice(0, 200) : null,
        email: typeof auth.token.email === 'string' ? auth.token.email.slice(0, 320) : null,
        photoURL: typeof auth.token.picture === 'string' && auth.token.picture.startsWith('https://') ? auth.token.picture.slice(0, 1000) : null,
      });
    }
    if (!savedAccount.exists) {
      tx.create(root, { ...meta(accountId), kind: 'personal', ownerUid: uid, timeZone: ZONE, currency: 'UZS' });
    }
    if (!savedSettings.exists) {
      tx.create(settings, { ...meta('settings'), accountId, payday: 5, workplaceId: null, timeZone: ZONE, currency: 'UZS' });
    }
  });
  return { accountId, adaptivePayrollVersion: 1 };
});

function idMatchesWorkplace(row: JsonRecord, expected: string) {
  return row.id === expected && row.timeZone === ZONE;
}

function audit(tx: Transaction, root: DocumentReference, eventId: string, values: JsonRecord) {
  tx.create(root.collection('auditLogs').doc(eventId), { ...meta(eventId), accountId: root.id, ...values });
}

export const setOrganizationMembership = onCall(callableOptions, async (request) => {
  const actor = signer(request);
  const input = object(request.data);
  const accountId = id(input.accountId);
  const target = id(input.memberUid);
  const expected = integer(input.expectedRevision, 0, 1_000_000_000);
  const role = input.role;
  const status = input.status;
  if (role !== 'manager' && role !== 'payroll' && role !== 'employee') return bad('Invalid role.');
  if (status !== 'active' && status !== 'revoked') return bad('Invalid membership status.');
  const eventId = db.collection('accounts').doc().id;
  return db.runTransaction(async tx => {
    const { root, personal, role: actorRole } = await access(tx, accountId, id(actor.uid));
    if (personal || actorRole !== 'owner' || target === actor.uid) throw new HttpsError('permission-denied', 'Owner required.');
    const [plan, deletion] = await tx.getAll(db.collection('_entitlements').doc(actor.uid), db.collection('_deletionRequests').doc(target));
    if (effectiveTier(plan.data()) !== 'business' || (deletion.exists && status === 'active')) throw new HttpsError('failed-precondition', 'Membership unavailable.');
    const ref = root.collection('memberships').doc(target);
    const previous = (await tx.get(ref)).data();
    if (status === 'active' && !(await tx.get(db.collection('users').doc(target))).exists) {
      throw new HttpsError('failed-precondition', 'Member must provision a profile first.');
    }
    if (previous?.role === 'owner' || (previous?.revision ?? 0) !== expected) {
      throw new HttpsError('failed-precondition', 'Membership changed.');
    }
    tx.set(ref, { ...meta(target), uid: target, accountId, role, status,
      revision: expected + 1, createdAt: previous?.createdAt ?? stamp() });
    audit(tx, root, eventId, { actorUid: actor.uid, subjectUid: target, entityId: target, action: 'membership.' + status });
    return { revision: expected + 1 };
  });
});

async function checkShiftOverlap(tx: Transaction, root: DocumentReference, uid: string, start: Date, end: Date | null, excludeId: string | null): Promise<{ type: 'active' | 'completed'; shiftId: string } | null> {
  const shiftsSnap = await tx.get(root.collection('shifts').where('subjectUid', '==', uid));
  for (const doc of shiftsSnap.docs) {
    const shift = doc.data();
    if (doc.id === excludeId) continue;
    const shiftStart = shift.startedAt instanceof Timestamp ? shift.startedAt.toDate() : new Date(shift.startedAt);
    const shiftEnd = shift.endedAt instanceof Timestamp ? shift.endedAt.toDate() : (shift.endedAt ? new Date(shift.endedAt) : null);
    if (shiftsOverlap(start, end, shiftStart, shiftEnd)) {
      return { type: shift.endedAt ? 'completed' : 'active', shiftId: shift.id };
    }
  }
  return null;
}

export const mutateWork = onCall(callableOptions, async (request): Promise<MutationResult> => {
  const auth = signer(request);
  const uid = id(auth.uid);
  const op = operation(request.data);
  const receiptId = digest(uid + ':' + op.operationId);
  const fingerprint = digest(JSON.stringify(canonical(op)));

  return db.runTransaction(async tx => {
    if ((await tx.get(db.collection('_deletionRequests').doc(uid))).exists) throw new HttpsError('failed-precondition', 'Deletion requested.');
    const { root, personal, role } = await access(tx, op.accountId, uid);
    const receipt = root.collection('_operations').doc(receiptId);
    const recorded = (await tx.get(receipt)).data();
    if (recorded) {
      if (recorded.fingerprint !== fingerprint) throw new HttpsError('already-exists', 'Operation already used.');
      return { kind: 'applied', revision: integer(recorded.revision, 1, 1_000_000_001) };
    }

    const ref = root.collection(op.entity).doc(op.id);
    const previous = (await tx.get(ref)).data();
    const oldRevision = previous?.revision ?? 0;
    const conflict = (reason: string): MutationResult => ({ kind: 'conflict', revision: oldRevision, reason });
    const financial = op.entity === 'shifts' || op.entity === 'advances';
    if (op.action === 'approve' || op.action === 'reject') {
      if (personal || !financial || !['owner', 'payroll'].includes(role)) {
        throw new HttpsError('permission-denied', 'Payroll approval required.');
      }
      const ownerUid = id((await tx.get(root)).get('ownerUid'));
      const plan = await tx.get(db.collection('_entitlements').doc(ownerUid));
      if (effectiveTier(plan.data()) !== 'business') throw new HttpsError('failed-precondition', 'Business subscription required.');
    } else if (financial && previous && previous.subjectUid !== uid) {
      throw new HttpsError('permission-denied', 'Record owner required.');
    }
    if (!financial && !['owner', 'manager'].includes(role)) throw new HttpsError('permission-denied', 'Manager required.');
    if (oldRevision !== op.expectedRevision) return conflict('revision');
    if (previous?.deletedAt) return conflict('deleted');
    if (previous?.approval === 'approved') return conflict('approved');
    if (previous?.approval === 'rejected') return conflict('rejected');

    const now = new Date();
    const settingsRef = root.collection('settings').doc('settings');
    const settings = (await tx.get(settingsRef)).data();
    let values: JsonRecord = {};
    let activeLock: DocumentReference | undefined;
    let activeAction: 'open' | 'close' | undefined;

    if (op.action === 'approve' || op.action === 'reject') {
      if (!previous || (op.entity === 'shifts' && !previous.endedAt)) return conflict('not-ready');
      values = op.action === 'approve' ? { approval: 'approved', approvedBy: uid, approvedAt: stamp() }
        : { approval: 'rejected', rejectedBy: uid, rejectedAt: stamp() };
    } else if (op.entity === 'settings') {
      if (op.action !== 'put' || op.id !== 'settings') return bad('Invalid settings operation.');
      values = { payday: integer(op.payload.payday, 1, 31), workplaceId: settings?.workplaceId ?? null };
    } else if (op.entity === 'workplaces') {
      if (op.action !== 'put' || previous) return conflict('workplace-immutable');
      const baseWorkplace = op.payload.previousWorkplaceId === null ? null : id(op.payload.previousWorkplaceId);
      if (baseWorkplace !== (settings?.workplaceId ?? null)) return conflict('workplace-pointer');
      values = { lat: finite(op.payload.lat, -90, 90), lon: finite(op.payload.lon, -180, 180),
        accuracy: finite(op.payload.accuracy, 0.01, RADIUS), previousId: settings?.workplaceId ?? null };
    } else if (op.entity === 'advances') {
      if (!personal && (op.payload.startDay !== undefined || (op.payload.currency !== undefined && op.payload.currency !== 'UZS'))) return bad('Organization payroll is managed by the server.');
      const [periodStart, periodEnd] = personal && op.payload.startDay !== undefined
        ? anchoredPeriod(businessDay(now), integer(op.payload.startDay, 1, 31)) : payrollPeriod(businessDay(now), settings?.payday ?? 5);
      const currency = op.payload.currency ?? previous?.currency ?? 'UZS';
      if (!isCurrency(currency) || (previous && (previous.currency ?? 'UZS') !== currency)) return bad('Invalid advance currency.');
      const oldDate = previous?.date;
      if (previous && (typeof oldDate !== 'string' || oldDate < periodStart || oldDate > periodEnd)) return conflict('pay-period-closed');
      if (op.action === 'remove') {
        if (!previous) return conflict('missing');
        values = { deletedAt: stamp() };
      } else {
        const imported = op.payload.imported === true;
        if (imported && (!personal || previous)) return conflict('import-not-allowed');
        const occurredAt = previous ? null : dateTime(op.payload.occurredAt);
        const date = previous?.date ?? (occurredAt ? businessDay(occurredAt) : null);
        let ledgerDate = date;
        if (imported || op.payload.date !== undefined) {
          const value = op.payload.date;
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
              businessDay(dateTime(value + 'T00:00:00.000Z')) !== value || value > businessDay(now)) return bad('Invalid import date.');
          ledgerDate = value;
        }
        if (occurredAt && occurredAt.getTime() > now.getTime() + 5_000) return bad('Advance date is in the future.');
        if (typeof op.payload.note !== 'string' || op.payload.note.length > 500) return bad('Invalid note.');
        if (!imported && (typeof ledgerDate !== 'string' || ledgerDate < periodStart || ledgerDate > periodEnd)) return conflict('pay-period-closed');
        values = { subjectUid: uid, date: ledgerDate, currency, amount: integer(op.payload.amount, 1, Number.MAX_SAFE_INTEGER),
          note: op.payload.note, deletedAt: null, approval: 'pending', imported: previous?.imported ?? imported,
          occurredAt: occurredAt ? Timestamp.fromDate(occurredAt) : previous?.occurredAt ?? null };
      }
    } else {
      if (op.action !== 'put') return bad('Invalid shift operation.');
      const extending = previous?.endedAt instanceof Timestamp;
      if (extending && op.payload.expectedEnd !== previous.endedAt.toDate().toISOString()) return conflict('shift-closed');
      if (!extending && op.payload.expectedEnd !== undefined) return conflict('shift-state');
      const start = dateTime(op.payload.startedAt);
      const end = op.payload.endedAt === null ? null : dateTime(op.payload.endedAt);
      if (start.getTime() > now.getTime() + 5_000 || (end && (end <= start || end.getTime() > now.getTime() + 5_000))) {
        return bad('Invalid shift interval.');
      }
      const snapshot = op.payload.payroll;
      if (snapshot !== undefined && (!personal || !validPayroll(snapshot) || (snapshot.monthly &&
          (businessDay(start) < snapshot.monthly.start || businessDay(start) > snapshot.monthly.end)))) return bad('Invalid payroll snapshot.');
      if (previous && payrollKey(previous.payroll) !== payrollKey(snapshot)) return conflict('payroll-changed');
      const imported = op.payload.imported === true;
      if (imported && (!personal || previous || !end || op.payload.hourlyRate !== RATE)) return conflict('import-not-allowed');
      activeLock = root.collection('_activeShifts').doc(uid);
      const active = (await tx.get(activeLock)).data();
      if (!previous) {
        if (!imported) {
          if (end || active?.id) return conflict('active-shift');
          if (businessDay(start) !== businessDay(now) || start > now) return conflict('shift-date');
          if (active?.closedAt instanceof Timestamp && now.getTime() < active.closedAt.toMillis() + SHIFT_COOLDOWN_MS) return conflict('shift-cooldown');
          if (!personal || op.payload.workplaceSnapshot !== null) {
            const proof = object(op.payload.workplaceSnapshot);
            const locationId = id(proof.workplaceId);
            if (settings?.workplaceId !== locationId) return conflict('workplace-changed');
            const workplace = (await tx.get(root.collection('workplaces').doc(locationId))).data();
            const sampled = dateTime(proof.sampledAt);
            const checked = dateTime(proof.checkedAt);
            if (!workplace || (proof.mocked !== false && proof.mocked !== null) || !idMatchesWorkplace(workplace, locationId) || checked.getTime() > now.getTime() + 5_000 ||
                Math.abs(checked.getTime() - sampled.getTime()) > 10_000 || businessDay(start) !== businessDay(checked) ||
                finite(proof.accuracy, 0.01, RADIUS) + finite(proof.distance, 0, RADIUS) > RADIUS) {
              return bad('Invalid workplace evidence.');
            }
            values.workplaceId = locationId;
            values.workplaceSnapshot = { workplaceId: locationId, radius: RADIUS, sampledAt: sampled.toISOString(),
              checkedAt: checked.toISOString(), accuracy: proof.accuracy, distance: proof.distance, mocked: proof.mocked };
          }
          const overlap = await checkShiftOverlap(tx, root, uid, start, end, null);
          if (overlap) {
            if (overlap.type === 'active') return conflict('active-shift');
            if (overlap.type === 'completed') return { kind: 'conflict', revision: oldRevision, reason: 'shift-overlap-completed' };
          }
          activeAction = 'open';
        }
        if (imported && await checkShiftOverlap(tx, root, uid, start, end, null)) return conflict('shift-overlap-completed');
      } else {
        if (!end || previous.startedAt?.toMillis() !== start.getTime()) return conflict('shift-state');
        if (end > now) return conflict('shift-date');
        if (extending) {
          if (businessDay(previous.endedAt.toDate()) !== businessDay(now) || end.getTime() <= previous.endedAt.toMillis()) return conflict('shift-date');
          values.extensions = [...(Array.isArray(previous.extensions) ? previous.extensions : []), {
            previousEnd: previous.endedAt, newEnd: Timestamp.fromDate(end), editedAt: Timestamp.fromDate(now),
          }];
        } else {
          if (active?.id !== op.id) return conflict('shift-state');
          values.closedAt = Timestamp.fromDate(now);
        }
        const overlap = await checkShiftOverlap(tx, root, uid, start, end, op.id);
        if (overlap) {
          if (overlap.type === 'active') return conflict('active-shift');
          if (overlap.type === 'completed') return { kind: 'conflict', revision: oldRevision, reason: 'shift-overlap-completed' };
        }
        if (!extending) activeAction = 'close';
      }
      const hourlyRate = previous?.hourlyRate ?? RATE;
      if (op.payload.hourlyRate !== hourlyRate) return conflict('rate-changed');
      const workedMs = end ? end.getTime() - start.getTime() : 0;
      const earnings = end && snapshot?.method !== 'daily' && snapshot?.method !== 'monthly'
        ? payrollAmount(snapshot, hourlyRate, workedMs) : null;
      if (earnings !== null && earnings > BigInt(Number.MAX_SAFE_INTEGER)) return bad('Amount exceeds precision.');
      values = { ...values, subjectUid: uid, startedAt: Timestamp.fromDate(start),
        endedAt: end ? Timestamp.fromDate(end) : null, hourlyRate, workedMs, earnings: earnings === null ? null : Number(earnings),
        ...(snapshot ? { payroll: snapshot, currency: snapshot.currency } : {}), approval: 'pending', imported };
    }

    const revision = oldRevision + 1;
    tx.set(ref, { currency: previous?.currency ?? 'UZS', ...values, id: op.id, accountId: root.id, schemaVersion: 1, revision, timeZone: ZONE,
      createdAt: previous?.createdAt ?? stamp(), updatedAt: stamp() }, { merge: true });
    if (activeLock && activeAction === 'open') tx.set(activeLock, { id: op.id });
    if (activeLock && activeAction === 'close') tx.set(activeLock, { id: null, closedAt: Timestamp.fromDate(now) });
    if (op.entity === 'workplaces') {
      tx.set(settingsRef, { workplaceId: op.id, revision: (settings?.revision ?? 0) + 1, updatedAt: stamp() }, { merge: true });
    }
    tx.create(receipt, { fingerprint, revision, createdAt: stamp() });
    audit(tx, root, receiptId, { actorUid: uid, subjectUid: previous?.subjectUid ?? uid,
      entityId: op.id, collection: op.entity, action: op.action, operationId: op.operationId, entityRevision: revision,
      ...(op.entity === 'shifts' && typeof op.payload.expectedEnd === 'string' ? {
        previousEnd: previous?.endedAt, newEnd: values.endedAt,
      } : {}) });
    return { kind: 'applied', revision };
  });
});

function json(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(json);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, json(field)]));
  return value;
}

const readable = [...entities, 'memberships', 'auditLogs'];

async function fetchPage(request: CallableRequest<unknown>, exportOnly = false) {
  const actor = signer(request);
  const uid = id(actor.uid);
  const input = object(request.data);
  const accountId = exportOnly ? 'personal_' + uid : id(input.accountId);
  const collection = input.collection as ReadCollection;
  if (!readable.includes(collection)) return bad('Invalid collection.');
  const after = input.after === null ? null : id(input.after);
  return db.runTransaction(async tx => {
    const { root, personal, role } = await access(tx, accountId, uid);
    const [account, user] = await tx.getAll(root, db.collection('users').doc(uid));
    let query = root.collection(collection).orderBy(FieldPath.documentId()).limit(100);
    if (collection === 'shifts' || collection === 'advances' || (collection === 'auditLogs' && !personal && !['owner', 'payroll'].includes(role))) {
      query = query.where('subjectUid', '==', uid);
    }
    if (collection === 'memberships' && !personal && !['owner', 'manager'].includes(role)) {
      query = query.where(FieldPath.documentId(), '==', uid);
    }
    if (after) query = query.startAfter(after);
    const page = await tx.get(query);
    return {
      profile: json(user.data() ?? null), account: json(account.data() ?? null),
      rows: page.docs.map(doc => json({ ...doc.data(), id: doc.id })),
      next: page.size === 100 ? page.docs.at(-1)?.id ?? null : null,
    };
  }, { readOnly: true });
}

export const listMyAccounts = onCall(callableOptions, async request => {
  const uid = id(signer(request).uid);
  const input = object(request.data);
  const after = input.after === null ? null : id(input.after);
  return db.runTransaction(async tx => {
    let query = db.collectionGroup('memberships').where('uid', '==', uid).where('status', '==', 'active')
      .orderBy(FieldPath.documentId()).limit(50);
    if (after) query = query.startAfter(db.collection('accounts').doc(after).collection('memberships').doc(uid));
    const page = await tx.get(query);
    const verified = [];
    for (const doc of page.docs) {
      const parent = doc.ref.parent.parent;
      const member = doc.data();
      if (!parent || parent.parent.id !== 'accounts' || parent.path.split('/').length !== 2 ||
          doc.id !== uid || member.accountId !== parent.id || !roles.includes(member.role)) continue;
      const root = (await tx.get(parent)).data();
      if (root?.kind !== 'organization' || (member.role === 'owner' && root.ownerUid !== uid)) continue;
      verified.push({ id: parent.id, name: root.name ?? parent.id, role: member.role, timeZone: root.timeZone, currency: root.currency });
    }
    const personal = (await tx.get(db.collection('accounts').doc('personal_' + uid))).data();
    return {
      personal: personal?.kind === 'personal' && personal.ownerUid === uid ? 'personal_' + uid : null,
      organizations: verified,
      next: page.size === 50 ? page.docs.at(-1)?.ref.parent.parent?.id ?? null : null,
    };
  }, { readOnly: true });
});

export const fetchWork = onCall(callableOptions, request => fetchPage(request));
export const exportPersonalPage = onCall(callableOptions, request => fetchPage(request, true));

export const prepareAccountDeletion = onCall(callableOptions, async request => {
  const uid = id(signer(request).uid);
  const ref = db.collection('_deletionRequests').doc(uid);
  const challenge = db.collection('_deletionChallenges').doc(uid);
  return db.runTransaction(async tx => {
    const [existing, issued] = await tx.getAll(ref, challenge);
    const issuedAt = issued.get('createdAt');
    if (existing.exists) return { challengeId: id(existing.get('challengeId')) };
    if (issuedAt instanceof Timestamp && Date.now() - issuedAt.toMillis() < 240_000) {
      return { challengeId: id(issued.get('challengeId')) };
    }
    const challengeId = db.collection('_deletionChallenges').doc().id;
    tx.set(challenge, { ...meta(uid), challengeId });
    return { challengeId };
  });
});

export const requestAccountDeletion = onCall(callableOptions, async (request) => {
  const actor = signer(request);
  const uid = id(actor.uid);
  const input = object(request.data);
  const confirmation = input.confirmation;
  const challengeId = input.challengeId;
  const authTime = actor.token.auth_time ?? 0;
  const authAge = Date.now() / 1_000 - authTime;
  if (confirmation !== 'DELETE MY ACCOUNT' || !Number.isFinite(authAge) || authAge < -5 || authAge > 300) {
    throw new HttpsError('failed-precondition', 'Recent authentication and explicit confirmation required.');
  }
  const ref = db.collection('_deletionRequests').doc(uid);
  const challenge = db.collection('_deletionChallenges').doc(uid);
  await db.runTransaction(async tx => {
    const [existing, issued] = await tx.getAll(ref, challenge);
    if (existing.exists && existing.get('challengeId') === challengeId) return;
    const issuedAt = issued.get('createdAt');
    if (typeof challengeId !== 'string' || issued.get('challengeId') !== challengeId ||
        !(issuedAt instanceof Timestamp) || authTime <= issuedAt.seconds || Date.now() - issuedAt.toMillis() > 300_000) {
      throw new HttpsError('failed-precondition', 'Reauthenticate after requesting an account deletion challenge.');
    }
    if (existing.exists) throw new HttpsError('already-exists', 'Deletion request already exists.');
    tx.create(ref, { ...meta(uid), uid, challengeId, status: 'pending-review' });
    tx.create(db.collection('_deletionReceipts').doc(deletionReceiptId(challengeId)), { status: 'pending-review', createdAt: stamp(), updatedAt: stamp() });
    tx.delete(challenge);
  });
  return { status: 'pending-review', receipt: challengeId };
});
