// A page that finds a newer version tells the other open pages once, and a page out of sight told
// of it doesn't look. Each look that found it told them again, and each page told looked at once
// and told back, so after a kit deploy two of Orbit's kept frames asked for version.json six times
// a second until the one in sight swapped (12-22, tools/speed.mjs keep).
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('a newer version is told to the other pages once, and a page out of sight told of it never looks', async () => {
  const { watchUpdates } = await import('../kit/orbit.mjs');
  const keys = ['document', 'fetch', 'setInterval', 'BroadcastChannel', 'ORBIT_KIT', 'location', 'sessionStorage', 'navigator', '__bootCheck', '__bootChecked', 'addEventListener'];
  const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const realNow = Date.now;
  let clock = realNow();
  const posts = [];
  let hear = null;
  let tick = null;
  let looks = 0;
  let version = 'new';
  const store = new Map();
  const settle = () => new Promise(done => setTimeout(done, 30));
  try {
    const doc = { visibilityState: 'visible', addEventListener: () => {}, getElementById: () => null, querySelector: () => null };
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
    globalThis.location = { pathname: '/money/', hash: '', href: 'https://x.test/money/', replace: () => {}, reload: () => {} };
    globalThis.sessionStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
    globalThis.setInterval = f => ((tick = f), 0);
    globalThis.BroadcastChannel = class {
      postMessage(m) {
        posts.push(m);
      }
      addEventListener(type, f) {
        if (type === 'message') hear = f;
      }
    };
    globalThis.ORBIT_KIT = undefined;
    globalThis.addEventListener = () => {};
    globalThis.__bootCheck = undefined;
    globalThis.__bootChecked = 0;
    globalThis.fetch = async url => {
      const u = String(url);
      if (u.endsWith('version.json')) return looks++, new Response(JSON.stringify({ version }), { status: 200 });
      return new Response(`<meta name="build-version" content="${version}">`, { status: 200 });
    };
    Date.now = () => clock;
    watchUpdates({ current: 'old', key: 'told' });
    await settle();
    assert.equal(posts.length, 1, 'the newer version found: the other pages told');
    // The watch's next looks (each 15 s), and another page's word: the same version, not told again.
    for (let i = 0; i < 3; i++) {
      clock += 15_000;
      tick();
      await settle();
    }
    hear({ data: { update: '/news/' } });
    await settle();
    assert.equal(posts.length, 1, 'told once, not on every look (a page told back would look and tell again)');
    // Out of sight: told of an update, it doesn't look (it never swaps out of sight; back on screen, it looks).
    doc.visibilityState = 'hidden';
    const before = looks;
    clock += 5_000;
    hear({ data: { update: '/news/' } });
    await settle();
    assert.equal(looks, before, 'a page out of sight told of an update asks nothing');
    // A newer deploy still: told again.
    doc.visibilityState = 'visible';
    version = 'newer';
    clock += 15_000;
    tick();
    await settle();
    assert.equal(posts.length, 2, 'a newer version told too');
  } finally {
    Date.now = realNow;
    for (const [k, d] of Object.entries(saved)) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  }
});
