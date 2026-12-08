// One live copy of an app (Jay 2026-11-06: "our system that stop a session
// when you have two same app open is no longer there"). The same app open
// twice: only the one in use reads; the others go quiet, 在這裡繼續 takes it.
import test from 'node:test';
import assert from 'node:assert/strict';

const kit = await import('../kit/orbit.mjs');

test('a quiet copy holds back reads to our Worker only, never the Pass itself', () => {
  const api = 'https://orbit-workers-proxy.pengzjay.workers.dev';
  assert.equal(kit.pausable(`${api}/sports-proxy?url=x&app=match`), true);
  assert.equal(kit.pausable(`${api}/transit/route?a=1`), true);
  assert.equal(kit.pausable(`${api}/data/sports/nba/2026.json`), true);
  assert.equal(kit.pausable('https://orbit.jaypengx.com/api/weather?lat=1'), true);
  // The Pass (claims, the heartbeat) and the speeds go on: they're how a copy gets live again.
  assert.equal(kit.pausable(`${api}/eco`), false);
  assert.equal(kit.pausable('https://orbit.jaypengx.com/api/eco?qt=1'), false);
  assert.equal(kit.pausable(`${api}/config`), false);
  // Other sites (ESPN read from the phone) and the page's own files: not ours to count.
  assert.equal(kit.pausable('https://site.api.espn.com/apis/site/v2/x'), false);
  assert.equal(kit.pausable('https://orbit.jaypengx.com/sports/app.js'), false);
});

test('live by default: nothing held while no other copy took the app', async () => {
  assert.equal(kit.quiet(), false);
  await kit.liveAgain();
});

test("another device's live copy: a save from here is refused before it's sent", async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const claims = Buffer.from(JSON.stringify({ k: 'ref', d: 'abcdef0123456789abcdef', s: 'S', g: 0, e: 9e15 })).toString('base64url');
  store.set('orbit.refresh', `${claims}.sig`);
  store.set('orbit.account', 'abcdef0123456789');
  let reply = { token: 'tok', wallet: { entries: [] }, active: false, live: { app: 'beats', t: 1 } };
  const ops = [];
  globalThis.fetch = async (url, init = {}) => {
    ops.push(JSON.parse(init.body || '{}').op);
    return new Response(JSON.stringify(reply), { status: 200 });
  };
  const s = kit.orbitSession('beats', { heartbeat: 1e9 });
  await s.claim();
  assert.equal(s.active, false);
  assert.equal(s.canSave, false);
  await assert.rejects(s.write({ payload: '{}' }), e => e.code === 'ECO_SESSION_MOVED');
  assert.ok(!ops.includes('write'), 'refused here, never sent');
  // (Never started here: never quiet, whatever the Worker said.)
  assert.equal(kit.quiet(), false);
});
