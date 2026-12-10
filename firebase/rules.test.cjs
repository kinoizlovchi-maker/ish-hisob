const { readFileSync } = require('node:fs');
const { after, before, test } = require('node:test');
const { assertFails, assertSucceeds, initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { collection, deleteDoc, doc, documentId, getDoc, getDocs, orderBy, query, setDoc, updateDoc, where } = require(require.resolve('firebase/firestore', { paths: [require('node:path').dirname(require.resolve('@firebase/rules-unit-testing'))] }));

const projectId = 'demo-ishhisob';
const org = 'accounts/org_test';
const personal = 'accounts/personal_ali';
let env;

before(async () => {
  if (!/^(127[.]0[.]0[.]1|localhost):[0-9]+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) throw new Error('Run with Firestore Emulator (demo-ishhisob).');
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8') },
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const accountId = 'org_test';
    const entries = [
      ['users/ali', { id: 'ali' }],
      ['users/vali', { id: 'vali' }],
      [personal, { kind: 'personal', ownerUid: 'ali' }],
      [personal + '/shifts/s1', { subjectUid: 'ali', createdAt: new Date() }],
      [org, { kind: 'organization', ownerUid: 'owner' }],
      [org + '/shifts/s1', { subjectUid: 'ali', createdAt: new Date() }],
      [org + '/shifts/s2', { subjectUid: 'vali', createdAt: new Date() }],
      [org + '/advances/a1', { subjectUid: 'ali', deletedAt: null, createdAt: new Date() }],
      [org + '/advances/a2', { subjectUid: 'vali', deletedAt: null, createdAt: new Date() }],
      [org + '/advances/a3', { subjectUid: 'ali', deletedAt: new Date(), createdAt: new Date() }],
      [org + '/workplaces/w1', { id: 'w1', createdAt: new Date() }],
      [org + '/auditLogs/l1', { id: 'l1' }],
      [org + '/settings/settings', { payday: 5 }],
      [org + '/settings/other', { payday: 6 }],
      ['unknown/default', { id: 'default' }],
    ];
    for (const [uid, role, status = 'active'] of [
      ['ali', 'employee'], ['vali', 'employee'], ['owner', 'owner'], ['admin-payroll', 'payroll'],
      ['manager', 'manager'], ['revoked', 'employee', 'revoked'],
    ]) entries.push([org + '/memberships/' + uid, { accountId, uid, role, status }]);
    await Promise.all(entries.map(([name, data]) => setDoc(doc(db, name), data)));
  });
});

after(async () => { if (env) await env.cleanup(); });

const dbFor = (uid) => env.authenticatedContext(uid).firestore();
const get = (uid, path) => getDoc(doc(dbFor(uid), path));

test('default deny, authentication and personal isolation', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), org + '/shifts/s1')));
  await assertSucceeds(get('ali', 'users/ali'));
  await assertFails(get('ali', 'users/vali'));
  await assertSucceeds(get('ali', personal + '/shifts/s1'));
  await assertFails(get('vali', personal + '/shifts/s1'));
  await assertFails(get('ali', 'unknown/default'));
});

test('organization membership, own-list query and role boundaries', async () => {
  const db = dbFor('ali');
  await assertFails(get('outsider', org + '/workplaces/w1'));
  await assertFails(get('revoked', org + '/workplaces/w1'));
  await assertSucceeds(get('ali', org + '/workplaces/w1'));
  await assertSucceeds(get('ali', org + '/settings/settings'));
  await assertFails(get('ali', org + '/settings/other'));
  await assertFails(get('ali', org + '/shifts/s2'));
  await assertFails(getDocs(collection(db, org + '/shifts')));
  await assertSucceeds(getDocs(query(collection(db, org + '/shifts'), where('subjectUid', '==', 'ali'), orderBy('createdAt', 'desc'), orderBy(documentId(), 'desc'))));
  await assertFails(getDocs(query(collection(db, org + '/advances'), where('subjectUid', '==', 'ali'))));
  await assertSucceeds(getDocs(query(collection(db, org + '/advances'), where('subjectUid', '==', 'ali'), where('deletedAt', '==', null), orderBy('createdAt', 'desc'), orderBy(documentId(), 'desc'))));
  await assertFails(get('ali', org + '/advances/a3'));
  await assertSucceeds(get('manager', org + '/shifts/s2'));
  await assertFails(get('manager', org + '/advances/a2'));
  await assertSucceeds(get('admin-payroll', org + '/advances/a2'));
  await assertSucceeds(get('admin-payroll', org + '/auditLogs/l1'));
  await assertFails(get('ali', org + '/auditLogs/l1'));
});

test('all client writes stay closed, including owner writes and role changes', async () => {
  const owner = dbFor('owner');
  const employee = dbFor('ali');
  await assertFails(updateDoc(doc(employee, org + '/memberships/ali'), { role: 'owner' }));
  await assertFails(setDoc(doc(owner, org + '/shifts/new'), { subjectUid: 'ali' }));
  await assertFails(updateDoc(doc(owner, org + '/advances/a1'), { amount: 999 }));
  await assertFails(deleteDoc(doc(owner, org + '/advances/a1')));
  await assertFails(setDoc(doc(owner, org + '/auditLogs/new'), { action: 'unauthorized' }));
  for (const entity of ['attendance', 'commission', 'payments', 'reminders']) {
    await assertFails(setDoc(doc(employee, personal + '/' + entity + '/new'), { subjectUid: 'ali', amount: 100 }));
    await assertFails(getDoc(doc(employee, personal + '/' + entity + '/new')));
  }
});
