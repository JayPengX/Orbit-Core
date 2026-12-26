// 開發版's own server (dev-api-worker.js, orbit-api-dev): a route on trial answered by the trial's code,
// every other request passed on to the live proxy as the phone's own, and a config that can't copy a
// key only Cloudflare holds, run a cron or send mail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import front, { devFront, OWN, LIVE, Runner } from '../dev-api-worker.js';
import { DOMAIN, TRIAL_ROOT, homes } from '../kit/domain.mjs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const answer = (body, init) => new Response(body, init);
// A live proxy and a trial that each say who answered, and keep what they were asked.
function servers() {
  const asked = { live: [], trial: [] };
  const env = { PROXY: { fetch: async req => (asked.live.push(req), answer(`live ${new URL(req.url).pathname}`, { headers: { 'Content-Type': 'text/plain' } })) } };
  const trial = { fetch: async (req, e) => (asked.trial.push([req, e]), answer(`trial ${new URL(req.url).pathname}`)) };
  return { asked, env, trial };
}

test("a route not on trial goes to the live proxy at its own /api address, as the phone asked it", async () => {
  const { asked, env, trial } = servers();
  const dev = devFront({ own: ['/law-chat'], trial });
  const res = await dev.fetch(new Request('https://orbit.example.com/__dev/api/sports-today?d=20261222', { headers: { 'X-Test': '1' } }), env, {});
  assert.equal(await res.text(), 'live /api/sports-today');
  assert.equal(res.headers.get('X-Orbit-Server'), 'live');
  assert.equal(res.headers.get('Content-Type'), 'text/plain');
  assert.equal(asked.live[0].url, 'https://orbit.example.com/api/sports-today?d=20261222');
  assert.equal(asked.live[0].headers.get('X-Test'), '1');
  assert.equal(asked.trial.length, 0);
  // (A POST's body goes on whole.)
  await dev.fetch(new Request('https://orbit.example.com/__dev/api/eco', { method: 'POST', body: '{"op":"build"}' }), env, {});
  assert.equal(asked.live[1].method, 'POST');
  assert.equal(await asked.live[1].text(), '{"op":"build"}');
});

test('a route on trial, and its sub-paths, are the trial code\'s, with this Worker\'s own bindings; LIVE asks the proxy instead', async () => {
  const { asked, env, trial } = servers();
  const dev = devFront({ own: ['/law-chat'], trial });
  const res = await dev.fetch(new Request('https://orbit.example.com/__dev/api/law-chat', { method: 'POST', body: '{}' }), env, {});
  assert.equal(await res.text(), 'trial /api/law-chat');
  assert.equal(res.headers.get('X-Orbit-Server'), 'trial');
  assert.equal(asked.trial[0][1], env);
  assert.equal(await (await dev.fetch(new Request('https://orbit.example.com/__dev/api/law-chat/more'), env, {})).text(), 'trial /api/law-chat/more');
  // (Only the route itself: a longer name is another route.)
  assert.equal(await (await dev.fetch(new Request('https://orbit.example.com/__dev/api/law-chatter'), env, {})).text(), 'live /api/law-chatter');
  const live = await dev.fetch(new Request('https://orbit.example.com/__dev/api/law-chat', { headers: { [LIVE]: '1' } }), env, {});
  assert.equal(live.headers.get('X-Orbit-Server'), 'live');
});

test('nothing outside /__dev/api is answered, and a WebSocket upgrade passes through untouched', async () => {
  const { env, trial } = servers();
  const dev = devFront({ own: [], trial });
  assert.equal((await dev.fetch(new Request('https://orbit.example.com/api/eco'), env, {})).status, 404);
  assert.equal((await dev.fetch(new Request('https://orbit.example.com/__dev/apis'), env, {})).status, 404);
  const upgrade = { status: 101, webSocket: {}, headers: new Headers() };
  const passed = await devFront({ own: [], trial }).fetch(new Request('https://orbit.example.com/__dev/api/f1'), { PROXY: { fetch: async () => upgrade } }, {});
  assert.equal(passed, upgrade);
});

test('the Worker is the front over the trial\'s own proxy code, with the Runner its config binds', () => {
  assert.equal(typeof front.fetch, 'function');
  assert.equal(typeof Runner, 'function');
  assert.ok(Array.isArray(OWN));
  for (const r of OWN) assert.match(r, /^\/[a-z0-9/-]+$/);
});

test("a trial server's failing route is never counted as the family's (the owner's alerts stay the live proxy's)", async () => {
  const proxy = (await import('../worker.js')).default;
  const { usage, resetMeter } = await import('../transit.js');
  resetMeter();
  const day = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const st = { bind: () => st, first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) };
  const store = { prepare: () => st, batch: async () => [] };
  // (The route's errors as the admin panel counts them, worker.js countError.)
  const errors = async () => (await usage({ STORE: store }))[`err:/push:${day}`] || 0;
  const run = async extra => {
    const done = [];
    // (The route's own read fails; the meter's copy reads as empty, so its count can be seen.)
    const kv = { get: async k => { if (String(k).startsWith('transit:use:')) return null; throw new Error('KV down'); }, put: async () => {} };
    const env = { RATE_LIMIT_KV: kv, STORE: store, ...extra };
    const before = await errors();
    const res = await proxy.fetch(new Request('https://orbit.example.com/api/push/key', { headers: { Origin: 'https://orbit.jaypengx.com' } }), env, { waitUntil: p => done.push(p) });
    // (The count itself, the first thing handed over; not the meter's write 2 s later, which takes it out of memory.)
    await Promise.allSettled(done.slice(0, 1));
    return { status: res.status, counted: (await errors()) - before };
  };
  assert.deepEqual(await run({}), { status: 500, counted: 1 });
  assert.deepEqual(await run({ TRIAL_SERVER: 'on' }), { status: 500, counted: 0 });
});

test('its config: the apps\' host at /__dev/api only, no workers.dev, no crons, no mail, the live proxy bound', () => {
  const toml = read('wrangler.api-dev.toml');
  assert.match(toml, /^name = "orbit-api-dev"$/m);
  assert.match(toml, /^main = "dev-api-worker\.js"$/m);
  assert.match(toml, /^workers_dev = false$/m);
  assert.match(toml, /^preview_urls = false$/m);
  const routes = [...toml.matchAll(/pattern = "([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(routes, [`orbit.${DOMAIN}/__dev/api/*`]);
  // (Where 開發版's pages ask: kit/domain.mjs.)
  const asks = new URL(homes(DOMAIN, `orbit.${DOMAIN}`, `${TRIAL_ROOT}/money/`).api);
  assert.equal(`${asks.host}${asks.pathname}/*`, routes[0]);
  assert.doesNotMatch(toml, /^\[triggers\]|^crons|\[\[send_email\]\]/m);
  assert.match(toml, /^RUNNER_CRONS = "off"$/m);
  assert.match(toml, /^TRIAL_SERVER = "on"$/m);
  assert.match(toml, /binding = "PROXY"\nservice = "orbit-workers-proxy"/);
  assert.match(toml, /name = "RUNNER"\nclass_name = "Runner"/);
});

test('its deploy: with the shared 開發版 or by hand, never on a push, its own config only, the Pass secret checked, and only the keys GitHub holds', () => {
  const yml = read('.github/workflows/api-dev.yml');
  assert.doesNotMatch(yml.slice(0, yml.indexOf('jobs:')), /^\s*push:/m);
  assert.match(yml, /workflow_call:/);
  assert.match(yml, /ref: \$\{\{ inputs\.ref \}\}/);
  assert.match(read('.github/workflows/development.yml'), /uses: \.\/\.github\/workflows\/api-dev\.yml/);
  assert.deepEqual([...yml.matchAll(/wrangler@[\d.]+ (deploy|secret bulk)[^\n]*/g)].map(m => m[0].replace(/^wrangler@[\d.]+ /, '')), ['deploy --config wrangler.api-dev.toml', 'secret bulk /tmp/s.json --config wrangler.api-dev.toml']);
  assert.match(yml, /orbit-eco-pepper/);
  const sent = yml.match(/for\(const k of (\[[^\]]+\])\)/)[1];
  assert.deepEqual(JSON.parse(sent), ['ECO_TOKEN_SECRET', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY']);
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_MAPS_KEY', 'GOOGLE_WEATHER_KEY', 'TDX_CLIENT_SECRET', 'CWA_KEY', 'MOENV_KEY', 'RESEND_API_KEY', 'ECO_ADMIN_TOKEN']) assert.ok(!yml.includes(key), key);
});
