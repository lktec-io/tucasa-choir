// Request handling of the member-attendance function, without any Firebase
// credentials: it must reject bad requests and read nothing.
//   npm test
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';

let handler;
before(async () => {
  for (const k of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_PROJECT_ID',
    'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']) delete process.env[k];
  handler = (await import('../functions/member-attendance.mjs')).default;
});

const URL_ = 'https://choir.example/.netlify/functions/member-attendance';
const post = (body, headers = {}) => new Request(URL_, {
  method: 'POST',
  headers: { 'content-type': 'application/json', host: 'choir.example', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
let ip = 0;
const ctx = () => ({ ip: `10.0.0.${++ip}` });

describe('member-attendance handler', () => {
  test('GET is refused', async () => {
    const res = await handler(new Request(URL_), ctx());
    assert.equal(res.status, 405);
  });
  test('another website is refused', async () => {
    const res = await handler(post({ action: 'search', name: 'john' }, { origin: 'https://evil.example' }), ctx());
    assert.equal(res.status, 403);
  });
  test('a "null" origin is refused, not a crash', async () => {
    const res = await handler(post({ action: 'search', name: 'john' }, { origin: 'null' }), ctx());
    assert.equal(res.status, 403);
  });
  test('malformed JSON and unknown actions are bad requests', async () => {
    assert.equal((await handler(post('{nope'), ctx())).status, 400);
    assert.equal((await handler(post({ action: 'list' }), ctx())).status, 400);
  });
  test('oversized bodies are refused', async () => {
    assert.equal((await handler(post({ action: 'search', name: 'x'.repeat(3000) }), ctx())).status, 413);
  });
  test('without credentials it answers not-configured, with no-store', async () => {
    const res = await handler(post({ action: 'search', name: 'john' }, { origin: 'https://choir.example' }), ctx());
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'not-configured' });
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });
  test('rate limit: the 31st request in 5 minutes from one client is refused', async () => {
    const same = { ip: '10.9.9.9' };
    for (let i = 0; i < 30; i++) await handler(post({ action: 'search', name: 'john' }), same);
    const res = await handler(post({ action: 'search', name: 'john' }), same);
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  });
});
