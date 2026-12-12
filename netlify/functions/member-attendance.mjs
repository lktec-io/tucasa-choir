/* Public "My Attendance" lookup: POST /.netlify/functions/member-attendance

   Runs on Netlify's server with the Firebase Admin SDK, so the browser never
   reads the private `members` or `attendanceRecords` collections and the
   Firestore security rules stay closed to the public.

   Requests (JSON body):
     { "action": "search",  "name": "john mw" }
       -> { result: "ok" | "too-short" | "too-many", members: [{ id, name, voicePart, membershipId }] }
     { "action": "records", "memberId": "<id from a search result>" }
       -> { member: { id, name, voicePart, membershipId }, records: [{ id, sessionDate, sessionTitle, sessionType, status }] }

   Configuration (Netlify environment variables, Functions scope):
     FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
       from a Firebase service account key (Project settings -> Service accounts).
     or FIREBASE_SERVICE_ACCOUNT with the whole key file as JSON.
   Without them the function answers 503 "not-configured" and reads nothing.
   For local tests, FIRESTORE_EMULATOR_HOST points it at the emulator. */

import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  searchMembers, publicMember, publicRecord, sortRecords, createRateLimiter,
  MEMBER_ID_RE, MAX_QUERY_LENGTH,
} from '../lib/attendanceLookup.mjs';

const MEMBERS_TTL_MS = 60 * 1000;
const searchLimiter = createRateLimiter({ limit: 30, windowMs: 5 * 60 * 1000 });
const recordLimiter = createRateLimiter({ limit: 30, windowMs: 5 * 60 * 1000 });

let db = null;
let membersCache = { at: 0, list: [] };

function credentials() {
  const env = process.env;
  if (env.FIRESTORE_EMULATOR_HOST) {
    return { projectId: env.FIREBASE_PROJECT_ID || env.GCLOUD_PROJECT || 'demo-tucasa' };
  }
  if (env.FIREBASE_SERVICE_ACCOUNT) {
    const key = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
    return { credential: cert(key), projectId: key.project_id };
  }
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: env.FIREBASE_PROJECT_ID,
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        // Netlify stores the key on one line with literal "\n"
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    };
  }
  return null;
}

function database() {
  if (db) return db;
  const options = credentials();
  if (!options) return null;
  const app = getApps()[0] || initializeApp(options);
  db = getFirestore(app);
  return db;
}

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });
}

async function allMembers(firestore) {
  if (Date.now() - membersCache.at < MEMBERS_TTL_MS) return membersCache.list;
  // Only the fields the lookup needs are read
  const snap = await firestore.collection('members').select('name', 'voicePart', 'membershipId').get();
  membersCache = { at: Date.now(), list: snap.docs.map(d => ({ id: d.id, ...d.data() })) };
  return membersCache.list;
}

async function memberRecords(firestore, memberId) {
  const memberSnap = await firestore.collection('members').doc(memberId).get();
  if (!memberSnap.exists) return null;
  const recordsSnap = await firestore.collection('attendanceRecords').where('memberId', '==', memberId).get();
  const records = recordsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const sessionIds = [...new Set(records.map(r => r.sessionId).filter(id => typeof id === 'string' && MEMBER_ID_RE.test(id)))];
  const sessions = new Map();
  for (let i = 0; i < sessionIds.length; i += 100) {
    const refs = sessionIds.slice(i, i + 100).map(id => firestore.collection('attendanceSessions').doc(id));
    const snaps = await firestore.getAll(...refs);
    snaps.forEach(s => { if (s.exists) sessions.set(s.id, s.data()); });
  }

  return {
    member: publicMember({ id: memberSnap.id, ...memberSnap.data() }),
    records: sortRecords(records.map(r => publicRecord(r, sessions.get(r.sessionId)))),
  };
}

// "null" (sandboxed pages) or a malformed Origin never matches
function originHost(origin) {
  try { return new URL(origin).host; } catch { return null; }
}

function clientKey(req, context) {
  return context?.ip
    || req.headers.get('x-nf-client-connection-ip')
    || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
}

export default async function handler(req, context) {
  if (req.method !== 'POST') return json(405, { error: 'method-not-allowed' }, { Allow: 'POST' });

  // Browsers on other websites may not use this endpoint
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (origin && host && originHost(origin) !== host) return json(403, { error: 'forbidden' });

  let body;
  try {
    const text = await req.text();
    if (text.length > 2000) return json(413, { error: 'too-large' });
    body = JSON.parse(text || '{}');
  } catch {
    return json(400, { error: 'bad-request' });
  }

  const action = body?.action;
  if (action !== 'search' && action !== 'records') return json(400, { error: 'bad-request' });

  const limiter = action === 'search' ? searchLimiter : recordLimiter;
  const allowed = limiter(clientKey(req, context));
  if (!allowed.ok) return json(429, { error: 'rate-limited', retryAfter: allowed.retryAfter }, { 'Retry-After': String(allowed.retryAfter) });

  const firestore = database();
  if (!firestore) {
    console.error('[member-attendance] not configured: Firebase service account variables are missing');
    return json(503, { error: 'not-configured' });
  }

  try {
    if (action === 'search') {
      const name = typeof body.name === 'string' ? body.name.slice(0, MAX_QUERY_LENGTH) : '';
      return json(200, searchMembers(await allMembers(firestore), name));
    }

    const memberId = typeof body.memberId === 'string' ? body.memberId : '';
    if (!MEMBER_ID_RE.test(memberId)) return json(400, { error: 'bad-request' });
    const result = await memberRecords(firestore, memberId);
    if (!result) return json(404, { error: 'not-found' });
    return json(200, result);
  } catch (err) {
    // Error code only: never names, ids or member data
    console.error('[member-attendance] lookup failed:', err?.code || err?.name || 'error');
    return json(500, { error: 'server-error' });
  }
}
