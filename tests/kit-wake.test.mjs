// Back on screen, an app asks the Pass whether another device has it meanwhile (wake). Shown
// a moment after its own opening read, as Orbit raises the frame it just opened, there is
// nothing to catch up on: each such opening asked the Worker a second time (12-23, Transit in
// Orbit, every reopen: tools/speed.mjs transit --orbit, 5 Pass calls → 4).
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const events = new EventTarget();
globalThis.addEventListener ??= events.addEventListener.bind(events);
globalThis.dispatchEvent ??= events.dispatchEvent.bind(events);
// (No word between tabs here: an open channel keeps the test running.)
globalThis.BroadcastChannel = undefined;
const kit = await import('../kit/orbit.mjs');
// (The heartbeat is not what this is about.)
globalThis.setInterval = () => 0;

const wait = ms => new Promise(r => setTimeout(r, ms));
const claims = Buffer.from(JSON.stringify({ k: 'ref', d: 'abcdef0123456789abcdef', s: 'S', g: 0, e: 9e15 })).toString('base64url');
store.set('orbit.refresh', `${claims}.sig`);
store.set('orbit.account', 'abcdef0123456789');

test('shown again within moments of its opening read, an app reads nothing; later, it asks once', async () => {
  const sent = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = JSON.parse(init.body || '{}');
    sent.push(body);
    return new Response(JSON.stringify(body.op === 'refresh' ? { token: 'tok', active: true, wallet: { entries: [] } } : {}), { status: 200 });
  };
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    const s = kit.orbitSession('transit', { side: true });
    // (A page, once the session is made: its visibility events kept, to be fired here.)
    const on = {};
    globalThis.document = { visibilityState: 'visible', addEventListener: (type, fn) => (on[type] ||= []).push(fn) };
    await s.start();
    await wait(0);
    const refreshes = () => sent.filter(b => b.op === 'refresh');
    assert.equal(refreshes().length, 1, 'the opening read');
    const shown = () => on.visibilitychange.forEach(fn => fn());
    clock += 2_000;
    shown();
    await wait(10);
    assert.equal(refreshes().length, 1, 'shown 2 s after it: not read again');
    clock += 60_000;
    shown();
    await wait(10);
    assert.equal(refreshes().length, 2, 'a minute later: asked');
    assert.equal(refreshes()[1].claim, false);
  } finally {
    Date.now = realNow;
  }
});
