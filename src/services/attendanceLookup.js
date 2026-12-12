/* Browser side of the public attendance lookup. Talks only to our own
   Netlify Function (netlify/functions/member-attendance.mjs); member data
   is never read from Firestore directly by visitors. */

const ENDPOINT = '/.netlify/functions/member-attendance';

export class LookupError extends Error {
  constructor(code, retryAfter = 0) {
    super(code);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function call(body) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new LookupError('offline');
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
    });
  } catch {
    throw new LookupError(navigator.onLine === false ? 'offline' : 'network');
  }
  let data = null;
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    try { data = await res.json(); } catch { data = null; }
  }
  if (res.ok && data) return data;
  // A missing function (e.g. plain `vite dev`) answers with HTML or 404
  if (!data) throw new LookupError('unavailable');
  throw new LookupError(data.error || 'server-error', Number(data.retryAfter) || 0);
}

export const searchMemberNames = name => call({ action: 'search', name });
export const fetchMemberAttendance = memberId => call({ action: 'records', memberId });
