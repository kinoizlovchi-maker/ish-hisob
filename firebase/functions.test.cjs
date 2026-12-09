const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const adminRequire = createRequire(require('node:path').resolve('functions/package.json'));

const base = 'http://127.0.0.1:5001/demo-ishhisob/us-central1/';
const authUrl = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo';

async function user(verified = true) {
  const credentials = { email: 'test-' + require('node:crypto').randomUUID() + '@example.test', password: 'emulator-only-password' };
  const response = await fetch(authUrl, { method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({...credentials,returnSecureToken:true}) });
  const value = await response.json();
  assert.ok(value.idToken);
  if (!verified) return { ...value, credentials };
  const { getApps, initializeApp } = adminRequire('firebase-admin/app');
  const { getAuth } = adminRequire('firebase-admin/auth');
  const app = getApps().find(item => item.name === 'verified-fixtures') ??
    initializeApp({ projectId: 'demo-ishhisob' }, 'verified-fixtures');
  await getAuth(app).updateUser(value.localId, { emailVerified: true });
  return { ...await reauthenticate({ credentials }), credentials };
}

async function reauthenticate(actor) {
  const response = await fetch(authUrl.replace('accounts:signUp', 'accounts:signInWithPassword'), {
    method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({...actor.credentials,returnSecureToken:true}),
  });
  const result = await response.json();
  assert.ok(result.idToken);
  return result;
}

async function call(name, actor, data) {
  const headers = {'content-type':'application/json'};
  if (actor) headers.authorization = 'Bearer ' + actor.idToken;
  const response = await fetch(base + name, { method: 'POST', headers, body: JSON.stringify({data}) });
  const result = await response.json();
  return { status: response.status, ...result };
}

test('callables enforce UID, idempotency, revisions, computed earnings, locks and receipts', {timeout: 60000}, async () => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127[.]0[.]0[.]1|localhost):[0-9]+$/);
  assert.equal((await call('provisionPersonal', null, {})).status, 401);
  const unverified = await user(false);
  assert.equal((await call('provisionPersonal', unverified, {})).status, 403);
  const reset = await fetch(authUrl.replace('accounts:signUp', 'accounts:sendOobCode'), {
    method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: unverified.credentials.email }),
  });
  assert.equal(reset.status, 200);
  const alice = await user();
  const bob = await user();
  assert.equal((await call('provisionPersonal', bob, {})).status, 200);
  const provision = await call('provisionPersonal', alice, {uid: bob.localId, role:'owner'});
  const accountId = 'personal_' + alice.localId;
  assert.equal(provision.result.accountId, accountId);
  assert.equal(provision.result.adaptivePayrollVersion, 1);
  assert.equal((await call('provisionPersonal', alice, {})).result.accountId, accountId);
  assert.equal((await call('fetchWork', bob, {accountId,collection:'shifts',after:null})).status, 403);
  assert.equal((await call('setOrganizationMembership', alice, {accountId,memberUid:bob.localId,expectedRevision:0,role:'owner',status:'active'})).status, 400);
  const workplace = {accountId,operationId:'office-op',entity:'workplaces',id:'office',action:'put',expectedRevision:0,
    payload:{lat:41,lon:69,accuracy:4,previousWorkplaceId:null}};
  assert.equal((await call('mutateWork', alice, workplace)).result.kind, 'applied');
  assert.equal((await call('mutateWork', alice, workplace)).result.revision, 1);
  assert.equal((await call('mutateWork', alice, {...workplace,payload:{...workplace.payload,accuracy:5}})).status, 409);
  const date = new Date();
  const start = new Date(date.getTime() - 61_000);
  const end = new Date(start.getTime() + 60_000);
  const shift = {accountId,operationId:'open-shift',entity:'shifts',id:'shift-a',action:'put',expectedRevision:0,
    payload:{startedAt:start.toISOString(),endedAt:null,hourlyRate:25000,
      workplaceSnapshot:{workplaceId:'office',sampledAt:date.toISOString(),checkedAt:date.toISOString(),accuracy:4,distance:0,mocked:null}}};
  assert.equal((await call('mutateWork', alice, shift)).result.kind, 'applied');
  assert.equal((await call('mutateWork', alice, {...shift,id:'shift-b',operationId:'another-shift'})).result.kind, 'conflict');
  const finish = {...shift,operationId:'close-shift',expectedRevision:1,
    payload:{...shift.payload,endedAt:end.toISOString(),earnings:999999}};
  assert.equal((await call('mutateWork', alice, finish)).result.kind, 'applied');
  const second = {...shift,id:'shift-after-close',operationId:'after-close',
    payload:{...shift.payload, startedAt:new Date().toISOString(), workplaceSnapshot:null}};
  assert.equal((await call('mutateWork', alice, second)).result.reason, 'shift-cooldown');
  const extension = {...finish, operationId:'extend-shift', expectedRevision:2, payload:{
    ...finish.payload, expectedEnd:end.toISOString(), endedAt:new Date(end.getTime() + 500).toISOString(),
  }};
  assert.equal((await call('mutateWork', alice, extension)).result.revision, 3);
  assert.equal((await call('mutateWork', alice, extension)).result.revision, 3);
  const snapshot = await call('fetchWork', alice, {accountId,collection:'shifts',after:null});
  assert.equal(snapshot.result.rows[0].subjectUid, alice.localId);
  assert.equal(snapshot.result.rows[0].earnings, 420);
  assert.equal(snapshot.result.rows[0].extensions.length, 1);
  assert.equal((await call('mutateWork', alice, {...finish,operationId:'stale',expectedRevision:1})).result.reason, 'revision');
  const { businessDay } = adminRequire('./lib/policy.js');
  const selectedDate = businessDay(date);
  const advance = {accountId,operationId:'create-advance',entity:'advances',id:'advance',action:'put',expectedRevision:0,
    payload:{occurredAt:date.toISOString(),date:selectedDate,amount:200,note:''}};
  assert.equal((await call('mutateWork', alice, advance)).result.kind, 'applied');
  assert.equal((await call('mutateWork', alice, {...advance,operationId:'delete-advance',action:'remove',expectedRevision:1})).result.kind, 'applied');
  const exported = await call('exportPersonalPage', alice, {accountId:'personal_' + bob.localId,collection:'advances',after:null});
  assert.ok(exported.result.rows[0].deletedAt);
  assert.equal(exported.result.rows[0].date, selectedDate);
  assert.equal(exported.result.account.id, accountId);
  assert.equal((await call('requestAccountDeletion', alice, {confirmation:'yes'})).status, 400);
  const prepared = await call('prepareAccountDeletion', alice, {});
  const deletion = { confirmation:'DELETE MY ACCOUNT', challengeId:prepared.result.challengeId };
  assert.equal((await call('requestAccountDeletion', alice, deletion)).status, 400);
  await new Promise(resolve => setTimeout(resolve, 1100));
  const fresh = await reauthenticate(alice);
  const imported = {...advance, operationId:'guest-import', id:'guest-id',
    payload:{...advance.payload, imported:true, date:'2026-01-22'}};
  assert.equal((await call('mutateWork', alice, imported)).result.kind, 'applied');
  const checked = await call('exportPersonalPage', alice, {collection:'advances',after:null});
  assert.equal(checked.result.rows.find(row => row.id === 'guest-id').date, '2026-01-22');
  const requested = (await call('requestAccountDeletion', fresh, deletion)).result;
  assert.equal(requested.status, 'pending-review');
  assert.equal((await call('getDeletionStatus', null, {receipt: requested.receipt})).result.status, 'pending-review');
  assert.equal((await call('mutateWork', alice, {...imported, operationId:'after-deletion'})).status, 400);
  const { initializeApp, deleteApp } = adminRequire('firebase-admin/app');
  const { getFirestore } = adminRequire('firebase-admin/firestore');
  const { getAuth } = adminRequire('firebase-admin/auth');
  const app = initializeApp({projectId:'demo-ishhisob'});
  try {
    const db = getFirestore(app);
    const { processDeletion } = require('../functions/lib/deletion');
    const request = db.collection('_deletionRequests').doc(alice.localId);
    await processDeletion(request);
    await processDeletion(request);
    assert.equal((await call('getDeletionStatus', null, {receipt: requested.receipt})).result.status, 'completed');
    assert.equal((await db.doc('accounts/' + accountId + '/advances/guest-id').get()).exists, false);
    assert.equal((await db.doc('accounts/personal_' + bob.localId).get()).exists, true);
    await assert.rejects(getAuth(app).getUser(alice.localId), {code:'auth/user-not-found'});
  } finally {
    await deleteApp(app);
  }
});

test('organization membership and payroll approval are independently authorized', {timeout: 30000}, async () => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127[.]0[.]0[.]1|localhost):[0-9]+$/);
  const { initializeApp, deleteApp } = adminRequire('firebase-admin/app');
  const { getFirestore } = adminRequire('firebase-admin/firestore');
  const admin = initializeApp({projectId:'demo-ishhisob'}, 'rules-fixtures');
  try {
    const owner = await user();
    const employee = await user();
    const payroll = await user();
    for (const identity of [owner, employee, payroll]) await call('provisionPersonal', identity, {});
    const database = getFirestore(admin);
    const organization = { name: 'Phase 8 emulator', operationId: 'organization-creation' };
    assert.equal((await call('createOrganization', employee, organization)).status, 400);
    const { Timestamp } = adminRequire('firebase-admin/firestore');
    await database.collection('_entitlements').doc(owner.localId).set({ tier: 'business', verifiedAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + 86_400_000) });
    const created = await call('createOrganization', owner, organization);
    assert.equal(created.status, 200);
    const { accountId } = created.result;
    assert.match(accountId, /^org_/);
    assert.equal((await call('createOrganization', owner, organization)).result.accountId, accountId);
    const forbidden = { accountId, operationId:'spoof-business-payroll', entity:'shifts', id:'override', action:'put', expectedRevision:0,
      payload:{ startedAt:new Date(Date.now() - 10000).toISOString(), endedAt:null, hourlyRate:25000, workplaceSnapshot:null,
        payroll:{method:'daily', currency:'USD', amount:1000} } };
    assert.equal((await call('mutateWork', owner, forbidden)).status, 400);
    for (const [identity, role] of [[employee,'employee'],[payroll,'payroll']]) {
      const input = {accountId,memberUid:identity.localId,role,status:'active',expectedRevision:0};
      assert.equal((await call('setOrganizationMembership', employee, input)).status, 403);
      assert.equal((await call('setOrganizationMembership', owner, input)).result.revision, 1);
    }
    const choices = await call('listMyAccounts', employee, {after:null});
    assert.equal(choices.result.organizations[0].id, accountId);
    const write = {accountId,operationId:'employee-advance',entity:'advances',action:'put',id:'advance-one',
      expectedRevision:0,payload:{occurredAt:new Date().toISOString(),amount:500,note:''}};
    assert.equal((await call('mutateWork', employee, write)).result.kind, 'applied');
    const approval = {...write,operationId:'approval',action:'approve',expectedRevision:1,payload:{}};
    assert.equal((await call('mutateWork', employee, approval)).status, 403);
    assert.equal((await call('mutateWork', payroll, approval)).result.kind, 'applied');
    assert.equal((await call('readOrganizationPage', employee, {accountId, collection:'advances', after:null})).status, 403);
    assert.equal((await call('readOrganizationPage', payroll, {accountId, collection:'advances', after:null})).result.values[0].approval, 'approved');
    assert.equal((await call('mutateWork', employee, {...write,operationId:'attempt-edit',expectedRevision:2})).result.reason, 'approved');
    assert.equal((await call('setOrganizationMembership', owner, {
      accountId,memberUid:employee.localId,status:'revoked',role:'employee',expectedRevision:1,
    })).result.revision, 2);
    assert.equal((await call('fetchWork', employee, {accountId,collection:'advances',after:null})).status, 403);
  } finally {
    await deleteApp(admin);
  }
});
test('personal adaptive shifts and advance currencies are validated by callable', {timeout: 30000}, async () => {
  const actor = await user();
  const accountId = 'personal_' + actor.localId;
  assert.equal((await call('provisionPersonal', actor, {})).status, 200);
  const startedAt = new Date(Date.now() - 60000).toISOString();
  const shift = { accountId, operationId:'adaptive-start', entity:'shifts', id:'adaptive', action:'put', expectedRevision:0,
    payload:{ startedAt, endedAt:null, hourlyRate:25000, workplaceSnapshot:null, payroll:{method:'shift', currency:'USD', amount:1251} } };
  assert.equal((await call('mutateWork', actor, {...shift, payload:{...shift.payload, payroll:{...shift.payload.payroll, amount:1.5}}})).status, 400);
  assert.equal((await call('mutateWork', actor, shift)).result.kind, 'applied');
  const finish = {...shift, operationId:'adaptive-end', expectedRevision:1, payload:{...shift.payload, endedAt:new Date().toISOString()}};
  assert.equal((await call('mutateWork', actor, {...finish, payload:{...finish.payload,payroll:{...shift.payload.payroll, amount:2000}}})).result.reason, 'payroll-changed');
  assert.equal((await call('mutateWork', actor, finish)).result.kind, 'applied');
  const result = await call('fetchWork', actor, {accountId,collection:'shifts',after:null});
  assert.equal(result.result.rows[0].earnings, 1251);
  assert.equal(result.result.rows[0].currency, 'USD');
  const advance = { accountId, operationId:'adaptive-advance', entity:'advances', id:'adv', action:'put', expectedRevision:0,
    payload:{ occurredAt:new Date().toISOString(), amount:1251, currency:'USD', note:'', startDay:1 } };
  assert.equal((await call('mutateWork', actor, advance)).result.kind, 'applied');
  assert.equal((await call('mutateWork', actor, {...advance, operationId:'currency-change', expectedRevision:1, payload:{...advance.payload,currency:'EUR'}})).status, 400);
});
