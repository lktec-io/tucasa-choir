// Security tests for ../firestore.rules, run against the Firestore emulator.
// Uses only fake data in a demo project; never touches production.
//
//   cd firestore-tests && npm install
//   npx firebase emulators:exec --only firestore --project demo-tucasa "node --test rules.test.mjs"
//
// Requires Java 11+ on PATH (the Firestore emulator is a Java program).

import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  collection, query, where, orderBy, limit, serverTimestamp,
} from 'firebase/firestore';

// The rules are tested exactly as they will be published (no substitution).
// ADMIN_UID must be one of the UIDs listed in isAdmin().
const ADMIN_UID = 'A1JjK1SMT2e2dmkG6cq6HB2PzRQ2';
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

let env;

before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-tucasa',
    firestore: { rules, host, port: Number(port) },
  });

  // Seed fake data shaped exactly like the app writes it
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'members/memberA'), {
      name: 'Member A', gender: 'Female', voicePart: 'Soprano',
      phone: '+255000000001', email: 'a@example.com', membershipId: 'TIA-AAAAAA',
    });
    await setDoc(doc(db, 'members/memberB'), {
      name: 'Member B', gender: 'Male', voicePart: 'Bass',
      phone: '+255000000002', email: 'b@example.com', membershipId: 'TIA-BBBBBB',
    });
    await setDoc(doc(db, 'members/memberNoEmail'), { name: 'No Email', email: '' });
    await setDoc(doc(db, 'attendanceSessions/session1'), { title: 'Rehearsal', type: 'Rehearsal', date: '2026-11-01' });
    await setDoc(doc(db, 'attendanceRecords/recA1'), {
      memberId: 'memberA', sessionId: 'session1', status: 'present',
      sessionTitle: 'Rehearsal', sessionDate: '2026-11-01', timestamp: serverTimestamp(),
    });
    await setDoc(doc(db, 'attendanceRecords/recB1'), {
      memberId: 'memberB', sessionId: 'session1', status: 'absent',
      sessionTitle: 'Rehearsal', sessionDate: '2026-11-01', timestamp: serverTimestamp(),
    });
    await setDoc(doc(db, 'hymns/hymn1'), { title: 'Hymn', trackCount: 1 });
    await setDoc(doc(db, 'audioTracks/track1'), { hymnId: 'hymn1', title: 'Soprano' });
  });
});

after(async () => { await env?.cleanup(); });

const anon = () => env.unauthenticatedContext().firestore();
const memberA = () => env.authenticatedContext('uid-a', { email: 'a@example.com', email_verified: true }).firestore();
const admin = () => env.authenticatedContext(ADMIN_UID, { email: 'admin@example.com' }).firestore();

// The exact queries the member portal (MemberAttendance.jsx) runs
const ownMemberQuery = (db, email) => query(collection(db, 'members'), where('email', '==', email));
const recordsQuery = (db, memberId) =>
  query(collection(db, 'attendanceRecords'), where('memberId', '==', memberId));

describe('1-2. Unauthenticated visitor', () => {
  test('cannot list members', () => assertFails(getDocs(collection(anon(), 'members'))));
  test('cannot read a member by id', () => assertFails(getDoc(doc(anon(), 'members/memberA'))));
  test('cannot query members by email', () => assertFails(getDocs(ownMemberQuery(anon(), 'a@example.com'))));
  test('cannot list attendance', () => assertFails(getDocs(collection(anon(), 'attendanceRecords'))));
  test('cannot query attendance by memberId', () => assertFails(getDocs(recordsQuery(anon(), 'memberA'))));
  test('cannot read sessions', () => assertFails(getDocs(collection(anon(), 'attendanceSessions'))));
});

describe('3-4. Member reading member records', () => {
  test('A can query own record by verified email', () => assertSucceeds(getDocs(ownMemberQuery(memberA(), 'a@example.com'))));
  test('A can get own record by id', () => assertSucceeds(getDoc(doc(memberA(), 'members/memberA'))));
  test("A cannot get B's record", () => assertFails(getDoc(doc(memberA(), 'members/memberB'))));
  test("A cannot query by B's email", () => assertFails(getDocs(ownMemberQuery(memberA(), 'b@example.com'))));
  test('A cannot list all members', () => assertFails(getDocs(collection(memberA(), 'members'))));
  test('A cannot read members with empty email', () => assertFails(getDoc(doc(memberA(), 'members/memberNoEmail'))));
});

describe('5-6. Member reading attendance', () => {
  test('A can query own attendance (portal query)', () => assertSucceeds(getDocs(recordsQuery(memberA(), 'memberA'))));
  test('A can get own record by id', () => assertSucceeds(getDoc(doc(memberA(), 'attendanceRecords/recA1'))));
  test('A can query own attendance with orderBy too', () =>
    assertSucceeds(getDocs(query(collection(memberA(), 'attendanceRecords'), where('memberId', '==', 'memberA'), orderBy('timestamp', 'desc')))));
  test("A cannot query B's attendance by changing memberId", () => assertFails(getDocs(recordsQuery(memberA(), 'memberB'))));
  test("A cannot get B's record by id", () => assertFails(getDoc(doc(memberA(), 'attendanceRecords/recB1'))));
  test('A cannot list all attendance', () => assertFails(getDocs(collection(memberA(), 'attendanceRecords'))));
  test('A cannot query attendance by session', () =>
    assertFails(getDocs(query(collection(memberA(), 'attendanceRecords'), where('sessionId', '==', 'session1')))));
  test('A cannot read sessions', () => assertFails(getDocs(collection(memberA(), 'attendanceSessions'))));
});

describe('7. Member writing', () => {
  test('A cannot create attendance', () =>
    assertFails(addDoc(collection(memberA(), 'attendanceRecords'), { memberId: 'memberA', status: 'present' })));
  test('A cannot update own attendance', () => assertFails(updateDoc(doc(memberA(), 'attendanceRecords/recA1'), { status: 'present' })));
  test('A cannot delete own attendance', () => assertFails(deleteDoc(doc(memberA(), 'attendanceRecords/recA1'))));
  test('A cannot edit own member record', () => assertFails(updateDoc(doc(memberA(), 'members/memberA'), { email: 'b@example.com' })));
  test('A cannot create a member', () => assertFails(addDoc(collection(memberA(), 'members'), { name: 'X', email: 'a@example.com' })));
  test('A cannot write hymns', () => assertFails(updateDoc(doc(memberA(), 'hymns/hymn1'), { title: 'x' })));
});

describe('Identity spoofing', () => {
  test("unverified account using A's email cannot read A's record", () =>
    assertFails(getDoc(doc(env.authenticatedContext('uid-x', { email: 'a@example.com', email_verified: false }).firestore(), 'members/memberA'))));
  test("unverified account using A's email cannot read A's attendance", () =>
    assertFails(getDocs(recordsQuery(env.authenticatedContext('uid-x', { email: 'a@example.com', email_verified: false }).firestore(), 'memberA'))));
  test('account with no email cannot read members', () =>
    assertFails(getDoc(doc(env.authenticatedContext('uid-y', {}).firestore(), 'members/memberA'))));
  test("non-admin UID using the admin's email is not admin", () =>
    assertFails(getDocs(collection(env.authenticatedContext('uid-z', { email: 'admin@example.com', email_verified: true }).firestore(), 'members'))));
  test('any signed-in verified stranger sees no members', () =>
    assertFails(getDocs(collection(env.authenticatedContext('uid-s', { email: 's@example.com', email_verified: true }).firestore(), 'members'))));
});

describe('8. Admin workflows (as used by Admin.jsx / AttendanceAdmin.jsx)', () => {
  test('list members ordered by createdAt', () => assertSucceeds(getDocs(query(collection(admin(), 'members'), orderBy('createdAt', 'asc')))));
  test('add member', () => assertSucceeds(addDoc(collection(admin(), 'members'), { name: 'New', email: 'n@example.com' })));
  test('update member', () => assertSucceeds(updateDoc(doc(admin(), 'members/memberB'), { phone: '+255000000003' })));
  test('list sessions', () => assertSucceeds(getDocs(query(collection(admin(), 'attendanceSessions'), orderBy('createdAt', 'desc')))));
  test('create session', () => assertSucceeds(addDoc(collection(admin(), 'attendanceSessions'), { title: 'Service' })));
  test('query records by session', () =>
    assertSucceeds(getDocs(query(collection(admin(), 'attendanceRecords'), where('sessionId', '==', 'session1')))));
  test('list all records by timestamp (history view)', () =>
    assertSucceeds(getDocs(query(collection(admin(), 'attendanceRecords'), orderBy('timestamp', 'desc')))));
  test('create attendance record', () =>
    assertSucceeds(addDoc(collection(admin(), 'attendanceRecords'), { memberId: 'memberA', sessionId: 'session1', status: 'late' })));
  test('update attendance record', () => assertSucceeds(updateDoc(doc(admin(), 'attendanceRecords/recB1'), { status: 'excused' })));
  test('delete attendance record', async () => {
    const ref = await addDoc(collection(admin(), 'attendanceRecords'), { memberId: 'memberB', status: 'absent' });
    await assertSucceeds(deleteDoc(ref));
  });
  test('manage hymns and tracks', async () => {
    await assertSucceeds(addDoc(collection(admin(), 'hymns'), { title: 'New hymn', trackCount: 0 }));
    await assertSucceeds(updateDoc(doc(admin(), 'hymns/hymn1'), { trackCount: 2 }));
    await assertSucceeds(addDoc(collection(admin(), 'audioTracks'), { hymnId: 'hymn1', title: 'Alto' }));
  });
});

describe('9. Public library', () => {
  test('anyone reads hymns', () => assertSucceeds(getDocs(collection(anon(), 'hymns'))));
  test('anyone reads tracks for a hymn', () =>
    assertSucceeds(getDocs(query(collection(anon(), 'audioTracks'), where('hymnId', '==', 'hymn1')))));
  test('visitors cannot write hymns', () => assertFails(updateDoc(doc(anon(), 'hymns/hymn1'), { title: 'x' })));
  test('visitors cannot write tracks', () => assertFails(addDoc(collection(anon(), 'audioTracks'), { hymnId: 'hymn1' })));
  test('unlisted collections are closed', () => assertFails(getDocs(collection(admin(), 'somethingElse'))));
});

describe('More admin workflows (full Admin.jsx / AttendanceAdmin.jsx coverage)', () => {
  before(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members/mDel'), { name: 'Delete me', email: 'del@example.com' });
      await setDoc(doc(db, 'attendanceSessions/sDel'), { title: 'Old', createdAt: serverTimestamp() });
      await setDoc(doc(db, 'attendanceRecords/rDel'), { memberId: 'memberA', sessionId: 'sDel', status: 'present', timestamp: serverTimestamp() });
      await setDoc(doc(db, 'hymns/hDel'), { title: 'Old hymn', trackCount: 1, createdAt: serverTimestamp() });
      await setDoc(doc(db, 'audioTracks/tDel'), { hymnId: 'hDel', title: 'Old track' });
    });
  });

  test('add member then set membershipId', async () => {
    const ref = await assertSucceeds(addDoc(collection(admin(), 'members'),
      { name: 'N', email: 'n2@example.com', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { membershipId: 'TIA-' + ref.id.slice(0, 6).toUpperCase() }));
  });
  test('delete member', () => assertSucceeds(deleteDoc(doc(admin(), 'members/mDel'))));
  test('history view: records by timestamp, limit 500', () =>
    assertSucceeds(getDocs(query(collection(admin(), 'attendanceRecords'), orderBy('timestamp', 'desc'), limit(500)))));
  test('delete session together with its records', async () => {
    const snap = await assertSucceeds(getDocs(query(collection(admin(), 'attendanceRecords'), where('sessionId', '==', 'sDel'))));
    await Promise.all(snap.docs.map(d => assertSucceeds(deleteDoc(doc(admin(), 'attendanceRecords', d.id)))));
    await assertSucceeds(deleteDoc(doc(admin(), 'attendanceSessions/sDel')));
  });
  test('admin hymn list ordered by createdAt', () =>
    assertSucceeds(getDocs(query(collection(admin(), 'hymns'), orderBy('createdAt', 'desc')))));
  test('delete hymn together with its tracks', async () => {
    const snap = await assertSucceeds(getDocs(query(collection(admin(), 'audioTracks'), where('hymnId', '==', 'hDel'))));
    await Promise.all(snap.docs.map(d => assertSucceeds(deleteDoc(doc(admin(), 'audioTracks', d.id)))));
    await assertSucceeds(deleteDoc(doc(admin(), 'hymns/hDel')));
  });
  test('public: home hymn list and hymn page reads', async () => {
    await assertSucceeds(getDocs(query(collection(anon(), 'hymns'), orderBy('createdAt', 'desc'))));
    await assertSucceeds(getDoc(doc(anon(), 'hymns/hymn1')));
  });
});

describe('Edge cases', () => {
  test('mixed-case stored email: portal query returns nothing, direct read denied', async () => {
    await env.withSecurityRulesDisabled(ctx =>
      setDoc(doc(ctx.firestore(), 'members/mCase'), { name: 'C', email: 'Case@Example.com' }));
    const db = env.authenticatedContext('uid-c', { email: 'case@example.com', email_verified: true }).firestore();
    const snap = await assertSucceeds(getDocs(ownMemberQuery(db, 'case@example.com')));
    if (snap.size !== 0) throw new Error(`expected 0 documents, got ${snap.size}`);
    await assertFails(getDoc(doc(db, 'members/mCase')));
  });
  test('admin list holds real UIDs only, and an unlisted UID gets no admin access', async () => {
    if (rules.includes('ADMIN_UID_HERE')) throw new Error('placeholder admin UID still in firestore.rules');
    const other = env.authenticatedContext('some-other-uid', { email: 'admin@example.com', email_verified: true }).firestore();
    await assertFails(getDocs(collection(other, 'attendanceSessions')));
    await assertFails(addDoc(collection(other, 'hymns'), { title: 'x' }));
  });
});

describe('Admin list consistency', () => {
  test('src/config/access.js ADMIN_UIDS matches the isAdmin() list in firestore.rules', () => {
    const uids = text => [...text.matchAll(/'([A-Za-z0-9]{20,40})'/g)].map(m => m[1]).sort();
    const rulesList = rules.match(/function isAdmin\(\)[\s\S]*?\[([\s\S]*?)\]/)[1];
    const appSource = readFileSync(new URL('../src/config/access.js', import.meta.url), 'utf8');
    const appList = appSource.match(/ADMIN_UIDS = \[([\s\S]*?)\]/)[1];
    const fromRules = uids(rulesList);
    const fromApp = uids(appList);
    if (!fromRules.length) throw new Error('no admin UIDs found in firestore.rules');
    if (JSON.stringify(fromRules) !== JSON.stringify(fromApp)) {
      throw new Error(`admin lists differ: rules ${fromRules.join(',')} vs app ${fromApp.join(',')}`);
    }
    if (!fromRules.includes(ADMIN_UID)) throw new Error('test ADMIN_UID is not in the rules list');
  });
});
