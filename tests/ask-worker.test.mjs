// An app's own answers for the AI apps' door (deploy/ask-worker.mjs, cf-ask.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { whereTo, makeAsk, DIRECT } from '../deploy/ask-worker.mjs';
import { askConfig, askFor } from '../deploy/cf-ask.mjs';

test('the app’s calls go where they must from a Worker: the proxy and its own files by their bindings', () => {
  const at = (u, token = 'T') => whereTo(u, 'sports', 'match', token);
  assert.deepEqual(at('https://api.jaypengx.com/sports-proxy?url=x'), { to: 'proxy', url: 'https://api.jaypengx.com/sports-proxy?url=x&qt=T&app=match' });
  assert.deepEqual(at('https://orbit.jaypengx.com/api/transit/plan'), { to: 'proxy', url: 'https://api.jaypengx.com/transit/plan?qt=T&app=match' });
  // Public data carries nobody’s token; an app that signs its own asks (its stand-in here) goes by the door’s.
  assert.equal(at('https://api.jaypengx.com/data/sports/watch.json').url, 'https://api.jaypengx.com/data/sports/watch.json');
  assert.equal(at('https://api.jaypengx.com/x?qt=door&app=stock').url, 'https://api.jaypengx.com/x?qt=T&app=stock');
  assert.deepEqual(at('./nba-elta.json'), { to: 'site', url: 'https://orbit.jaypengx.com/sports/nba-elta.json' });
  assert.deepEqual(at('https://site.api.espn.com/a'), { to: 'out', url: 'https://site.api.espn.com/a' });
});

// The object as the platform runs it: its bindings, and itself for the relays.
function made(asks) {
  const seen = [];
  const outside = globalThis.fetch;
  globalThis.fetch = async (url, init) => (seen.push({ to: 'out', url: String(url), init }), new Response('{}'));
  const bind = to => ({ fetch: async (url, init) => (seen.push({ to, url: String(url), init }), new Response('{}')) });
  const { worker, Ask } = makeAsk(async () => ({ default: asks }), 'sports', 'match');
  const env = { PROXY: bind('proxy'), SITE: bind('site') };
  const objects = new Map();
  const relayed = [];
  env.ASK = {
    idFromName: n => n,
    get: n => ({
      fetch: (r, init) => {
        if (n.startsWith('relay')) relayed.push(n);
        if (!objects.has(n)) objects.set(n, new Ask({}, env));
        return objects.get(n).fetch(r instanceof Request ? r : new Request(r, init));
      }
    })
  };
  const { setInterval: interval } = globalThis;
  const caches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const done = () => {
    globalThis.fetch = outside;
    globalThis.setInterval = interval;
    if (caches) Object.defineProperty(globalThis, 'caches', caches);
    else delete globalThis.caches;
  };
  const ask = (name, args = {}, token = 'T', headers = {}) => worker.fetch(new Request(`https://ask/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { 'X-Orbit-Ask': token, ...headers } }), env).then(async r => [r.status, await r.json()]);
  return { ask, seen, relayed, done };
}

test('a question answered; an unknown one, a sentence for the person and a fault each said as what it is', async () => {
  const log = console.log;
  console.log = () => {};
  const w = made({
    hi: async a => ({ hello: a.name }),
    no: async () => Promise.reject(Object.assign(new Error('找不到這支球隊。'), { say: true })),
    broken: async () => null.x
  });
  try {
    assert.deepEqual(await w.ask('hi', { name: '甲' }), [200, { ok: true, data: { hello: '甲' } }]);
    assert.deepEqual(await w.ask('no'), [200, { ok: false, error: '找不到這支球隊。', say: true }]);
    assert.equal((await w.ask('nope'))[0], 404);
    assert.equal((await w.ask('constructor'))[0], 404);
    const [, broken] = await w.ask('broken');
    assert.equal(broken.ok, false);
    assert.equal(broken.say, undefined);
  } finally {
    w.done();
    console.log = log;
  }
});

test('two people asking at once: each one’s calls carry their own token, never the other’s', async () => {
  const w = made({
    slow: async a => {
      for (let i = 0; i < 5; i++) {
        await fetch(`https://api.jaypengx.com/transit/plan?who=${a.who}`);
        await new Promise(r => setTimeout(r, Math.random() * 4));
      }
      return a.who;
    }
  });
  try {
    const got = await Promise.all(['A', 'B', 'C'].map(who => w.ask('slow', { who }, `token-${who}`)));
    assert.deepEqual(got.map(g => g[1].data), ['A', 'B', 'C']);
    assert.equal(w.seen.length, 15);
    for (const { url } of w.seen) {
      const u = new URL(url);
      assert.equal(u.searchParams.get('qt'), `token-${u.searchParams.get('who')}`);
    }
  } finally {
    w.done();
  }
});

test('past the platform’s outside calls each goes through a relay; a relay’s mark from outside means nothing', async () => {
  const w = made({ many: async () => (await Promise.all(Array.from({ length: DIRECT + 7 }, (_, i) => fetch(`https://example.com/${i}`))), 'done') });
  try {
    assert.equal((await w.ask('many'))[1].data, 'done');
    assert.equal(w.relayed.length, 7);
    assert.equal(w.seen.length, DIRECT + 7);
    assert.ok(w.seen.every(s => !new Headers(s.init?.headers).has('x-orbit-ask-relay')));
    const before = w.seen.length;
    assert.equal((await w.ask('nope', {}, 'T', { 'x-orbit-ask-relay': 'out' }))[0], 404);
    assert.equal(w.seen.length, before);
  } finally {
    w.done();
  }
});

test('its Worker has no address: only the door’s binding reaches it', () => {
  const c = askConfig('Orbit-Sports');
  assert.equal(c.name, 'orbit-ask-sports');
  assert.equal(c.workers_dev, false);
  assert.equal(c.preview_urls, false);
  assert.equal(c.routes, undefined);
  assert.deepEqual(c.services.map(s => s.service), ['orbit-workers-proxy', 'orbit-sports']);
  assert.deepEqual([askFor('Orbit-Securities').app, askFor('Orbit-Class').app, askFor('Apply').name], ['stock', 'orbit', 'orbit-ask-apply']);
});
