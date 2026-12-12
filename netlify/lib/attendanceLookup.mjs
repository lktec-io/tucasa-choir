/* Pure logic for the public attendance lookup (no Firebase here, so it can
   be unit-tested). Used by netlify/functions/member-attendance.mjs.

   Privacy rules enforced here:
   - Search results carry only: id, name, voice part, membership ID.
   - Attendance carries only: date, session title and type, status.
   - Phone numbers, email addresses, gender and any other member field are
     never copied into a response.
   - A search needs at least 3 letters, and if more than MAX_RESULTS members
     match, nothing is listed (the visitor is asked to type more of the
     name), so the member list cannot be paged through with short queries. */

export const MIN_QUERY_LETTERS = 3;
export const MAX_RESULTS = 8;
export const MAX_QUERY_LENGTH = 80;
export const MEMBER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const STATUSES = new Set(['present', 'absent', 'late', 'excused']);

// Lower case, accents removed, anything that is not a letter or digit becomes a space
export function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokens(text) {
  return normalize(text).split(' ').filter(Boolean);
}

/* Every word typed must be the start of a different word of the member's
   name: "jo ma" finds "John Mwakalinga"; "ohn" finds nothing. */
export function nameMatches(name, queryTokens) {
  const words = tokens(name);
  const used = new Set();
  return queryTokens.every(q => {
    const i = words.findIndex((w, idx) => !used.has(idx) && w.startsWith(q));
    if (i === -1) return false;
    used.add(i);
    return true;
  });
}

export function publicMember(m) {
  return {
    id: m.id,
    name: String(m.name || '').trim(),
    voicePart: typeof m.voicePart === 'string' ? m.voicePart : '',
    membershipId: typeof m.membershipId === 'string' ? m.membershipId : '',
  };
}

// Returns { result: 'ok' | 'too-short' | 'too-many', members: [...] }
export function searchMembers(members, query) {
  const q = tokens(String(query || '').slice(0, MAX_QUERY_LENGTH));
  if (q.join('').length < MIN_QUERY_LETTERS) return { result: 'too-short', members: [] };
  const found = members.filter(m => m.name && nameMatches(m.name, q));
  if (found.length > MAX_RESULTS) return { result: 'too-many', members: [] };
  return {
    result: 'ok',
    members: found.map(publicMember).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* One attendance record for the public dashboard. Session details come
   from the live session document when it exists (so an edited session shows
   its new title), else from the copy stored on the record. */
export function publicRecord(record, session) {
  const s = session || {};
  return {
    id: record.id,
    sessionDate: s.date || record.sessionDate || '',
    sessionTitle: s.title || record.sessionTitle || '',
    sessionType: s.type || record.sessionType || '',
    status: STATUSES.has(record.status) ? record.status : '',
  };
}

export function sortRecords(records) {
  return records.sort((a, b) => (b.sessionDate || '').localeCompare(a.sessionDate || ''));
}

/* Small sliding-window limiter, per function instance. It slows down
   automated guessing; Netlify may run several instances, so it is a brake,
   not a hard quota. */
export function createRateLimiter({ limit, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  return function allow(key) {
    const t = now();
    const recent = (hits.get(key) || []).filter(x => t - x < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return { ok: false, retryAfter: Math.ceil((windowMs - (t - recent[0])) / 1000) };
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 5000) hits.clear();   // bound memory
    return { ok: true };
  };
}
