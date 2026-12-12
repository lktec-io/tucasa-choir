// Unit tests for the public attendance lookup logic (no Firebase needed).
//   npm test
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize, nameMatches, tokens, searchMembers, publicMember, publicRecord,
  sortRecords, createRateLimiter, MAX_RESULTS, MEMBER_ID_RE,
} from '../lib/attendanceLookup.mjs';

const member = (id, name, extra = {}) => ({
  id, name, voicePart: 'Alto', membershipId: `TIA-${id.toUpperCase()}`,
  phone: '+255700000000', email: `${id}@example.com`, gender: 'Female', ...extra,
});

const MEMBERS = [
  member('a1', 'John Mwakalinga'),
  member('a2', 'John Mwakyusa', { voicePart: 'Bass' }),
  member('a3', 'Neema Joseph'),
  member('a4', 'Éliane Kimaro'),
  member('a5', ''),
];

describe('normalize and matching', () => {
  test('lower-cases, strips accents and punctuation', () => {
    assert.equal(normalize('  Éliane  O\'Neil-Kimaro '), 'eliane o neil kimaro');
  });
  test('each query word must start a different name word', () => {
    assert.ok(nameMatches('John Mwakalinga', tokens('jo mwa')));
    assert.ok(nameMatches('John Mwakalinga', tokens('mwakalinga john')));
    assert.ok(!nameMatches('John Mwakalinga', tokens('ohn')));
    assert.ok(!nameMatches('John Mwakalinga', tokens('john john')));
  });
});

describe('searchMembers', () => {
  test('needs at least 3 letters', () => {
    assert.deepEqual(searchMembers(MEMBERS, 'jo'), { result: 'too-short', members: [] });
    assert.deepEqual(searchMembers(MEMBERS, '  !! '), { result: 'too-short', members: [] });
  });
  test('finds matching members, sorted by name', () => {
    const r = searchMembers(MEMBERS, 'john');
    assert.equal(r.result, 'ok');
    assert.deepEqual(r.members.map(m => m.id), ['a1', 'a2']);
  });
  test('duplicate first names are told apart by voice part and membership ID only', () => {
    const [a, b] = searchMembers(MEMBERS, 'john').members;
    assert.notEqual(`${a.voicePart}${a.membershipId}`, `${b.voicePart}${b.membershipId}`);
  });
  test('accent-insensitive', () => {
    assert.deepEqual(searchMembers(MEMBERS, 'eliane').members.map(m => m.id), ['a4']);
  });
  test('no match returns an empty ok result', () => {
    assert.deepEqual(searchMembers(MEMBERS, 'zzzz'), { result: 'ok', members: [] });
  });
  test('never returns phone, email, gender or other fields', () => {
    for (const m of searchMembers(MEMBERS, 'john').members) {
      assert.deepEqual(Object.keys(m).sort(), ['id', 'membershipId', 'name', 'voicePart']);
      const text = JSON.stringify(m);
      assert.ok(!text.includes('@') && !text.includes('+255'));
    }
  });
  test('too many matches lists nothing, so the member list cannot be paged through', () => {
    const many = Array.from({ length: MAX_RESULTS + 1 }, (_, i) => member(`m${i}`, `Maria Number${i}`));
    assert.deepEqual(searchMembers(many, 'maria'), { result: 'too-many', members: [] });
    assert.equal(searchMembers(many.slice(0, MAX_RESULTS), 'maria').members.length, MAX_RESULTS);
  });
  test('over-long input is cut, not rejected', () => {
    assert.equal(searchMembers(MEMBERS, 'john ' + 'x'.repeat(500)).result, 'ok');
  });
});

describe('publicMember and publicRecord', () => {
  test('publicMember tolerates missing fields', () => {
    assert.deepEqual(publicMember({ id: 'x', name: ' A ' }), { id: 'x', name: 'A', voicePart: '', membershipId: '' });
  });
  test('publicRecord prefers the live session over the stored copy', () => {
    const rec = { id: 'r', sessionId: 's', status: 'late', sessionTitle: 'Old', sessionDate: '2026-01-01', memberId: 'a1', notes: 'private' };
    assert.deepEqual(publicRecord(rec, { title: 'New', date: '2026-02-02', type: 'Rehearsal' }),
      { id: 'r', sessionDate: '2026-02-02', sessionTitle: 'New', sessionType: 'Rehearsal', status: 'late' });
    assert.deepEqual(publicRecord(rec, undefined),
      { id: 'r', sessionDate: '2026-01-01', sessionTitle: 'Old', sessionType: '', status: 'late' });
  });
  test('unknown statuses are blanked', () => {
    assert.equal(publicRecord({ id: 'r', status: '<script>' }).status, '');
  });
  test('sortRecords puts the newest first', () => {
    const out = sortRecords([{ sessionDate: '2026-01-01' }, { sessionDate: '2026-03-01' }, { sessionDate: '' }]);
    assert.deepEqual(out.map(r => r.sessionDate), ['2026-03-01', '2026-01-01', '']);
  });
  test('member id format check rejects paths and oversized ids', () => {
    assert.ok(MEMBER_ID_RE.test('AbC123_-x'));
    assert.ok(!MEMBER_ID_RE.test('../members'));
    assert.ok(!MEMBER_ID_RE.test('a/b'));
    assert.ok(!MEMBER_ID_RE.test('x'.repeat(65)));
  });
});

describe('createRateLimiter', () => {
  test('allows up to the limit per key inside the window, then recovers', () => {
    let t = 0;
    const allow = createRateLimiter({ limit: 3, windowMs: 1000, now: () => t });
    assert.ok(allow('ip1').ok && allow('ip1').ok && allow('ip1').ok);
    const blocked = allow('ip1');
    assert.equal(blocked.ok, false);
    assert.equal(blocked.retryAfter, 1);
    assert.ok(allow('ip2').ok, 'other clients are not affected');
    t = 1001;
    assert.ok(allow('ip1').ok);
  });
});
