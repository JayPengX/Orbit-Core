// The kit's reads (proxyJson, packJson): a failed read is never "nothing
// there" and never saved; it answers the copy the device has, of any age.
import test from 'node:test';
import assert from 'node:assert/strict';

// The device: Cache Storage and localStorage, as a phone has them.
const stores = new Map();
globalThis.caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async key => (m.has(String(key)) ? m.get(String(key)).clone() : undefined),
      put: async (key, res) => void m.set(String(key), res),
      keys: async () => [...m.keys()],
      delete: async key => m.delete(String(key))
    };
  },
  delete: async name => stores.delete(name)
};
const local = new Map();
globalThis.localStorage = { getItem: k => (local.has(k) ? local.get(k) : null), setItem: (k, v) => local.set(k, String(v)), removeItem: k => local.delete(k), key: i => [...local.keys()][i] ?? null, get length() { return local.size; } };
let answer = () => new Response('{}');
const asked = [];
globalThis.fetch = async (url, init) => {
  asked.push(String(url));
  return answer(String(url), init);
};
const kit = await import('../kit/orbit.mjs');
const settle = () => new Promise(r => setTimeout(r, 5));
// Saves and wipes finish after the read answers; a slow runner needs more than one settle.
const until = async ok => { for (let i = 0; i < 100 && !(await ok()); i++) await settle(); };
const kept = () => [...(stores.get('orbit-data-v1') || new Map()).keys()];

test('a good read is kept on the device; a fresh read that fails answers that copy, whatever failed', async () => {
  const url = 'https://example.test/league.json';
  answer = () => new Response(JSON.stringify({ games: [1, 2, 3] }));
  assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { games: [1, 2, 3] });
  await settle();
  assert.equal(kept().length, 1);
  // A 404 (the source's answer, not asked twice), then an answer that isn't JSON (a cut-off body, a captive portal's page).
  for (const bad of [() => new Response('nope', { status: 404 }), () => new Response('<html>Wi-Fi sign in</html>'), () => new Response('{"games":[1,')]) {
    await new Promise(r => setTimeout(r, 20));
    answer = bad;
    assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { games: [1, 2, 3] });
    await settle();
    const copy = await (await caches.open('orbit-data-v1')).match(kept()[0]);
    assert.deepEqual(await copy.json(), { games: [1, 2, 3] }, 'the good copy is never saved over');
  }
});

test('an answer that is not the source\'s shape (`valid`) is a failed read: the good copy answers and is never saved over', async () => {
  const url = 'https://example.test/stories.json';
  const valid = d => Array.isArray(d?.stories) && d.stories.length > 0;
  answer = () => new Response(JSON.stringify({ stories: [1, 2] }));
  assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true, valid }), { stories: [1, 2] });
  const own = k => k.includes(encodeURIComponent(url));
  await until(() => kept().some(own));
  // An empty object, an empty list, an error's JSON, the list gone empty: each the kept copy.
  for (const bad of ['{}', '[]', '{"error":"upstream"}', '{"stories":[]}']) {
    await new Promise(r => setTimeout(r, 20));
    answer = () => new Response(bad);
    assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true, valid }), { stories: [1, 2] }, bad);
    await settle();
    const copy = await (await caches.open('orbit-data-v1')).match(kept().find(own));
    assert.deepEqual(await copy.json(), { stories: [1, 2] }, 'never saved over');
  }
  // Nothing kept: a failure, as any failed read (a pack too).
  answer = () => new Response('{}');
  await assert.rejects(kit.packJson('news/never.json', { valid }), e => e.status === 0);
});

test('a failed read with nothing kept is a failure, never an empty answer, and nothing is saved', async () => {
  const url = 'https://example.test/never.json';
  const before = kept().length;
  answer = () => new Response('<html></html>');
  await assert.rejects(kit.proxyJson(url, { alone: true }));
  answer = () => new Response('', { status: 404 });
  await assert.rejects(kit.proxyJson('https://example.test/never2.json', { alone: true }));
  await settle();
  assert.equal(kept().length, before);
});

test('a read within its ttl is answered from memory; a failed one is held, not asked by every part of the page', async () => {
  const url = 'https://example.test/once.json';
  answer = () => new Response('[1]');
  const n = asked.length;
  await Promise.all([kit.proxyJson(url, { alone: true }), kit.proxyJson(url, { alone: true })]);
  await kit.proxyJson(url, { alone: true });
  assert.equal(asked.length - n, 1);
  const down = 'https://example.test/down.json';
  answer = () => new Response('', { status: 404 });
  await assert.rejects(kit.proxyJson(down, { alone: true }));
  const m = asked.length;
  await assert.rejects(kit.proxyJson(down, { alone: true }));
  assert.equal(asked.length, m, 'held, not asked again at once');
});

test('a phone whose Cache Storage never answers still reads; a read that never ends is asked anew after a while, not waited on for good', async () => {
  // Cache Storage that never answers (iOS, now and then): the read goes on after a moment.
  const open = globalThis.caches.open;
  globalThis.caches.open = async () => ({ match: () => new Promise(() => {}), put: async () => {}, keys: async () => [], delete: async () => false });
  try {
    answer = () => new Response('{"ok":1}');
    const t = Date.now();
    assert.deepEqual(await kit.proxyJson('https://example.test/stuck-cache.json', { alone: true }), { ok: 1 });
    assert.ok(Date.now() - t < 3000, 'not held by the device');
    assert.equal(await kit.peekJson('https://example.test/stuck-cache.json'), null);
  } finally {
    globalThis.caches.open = open;
  }
  // A read that never ends: later asks share it for a while, then ask anew.
  const url = 'https://example.test/hangs.json';
  answer = () => new Promise(() => {});
  kit.proxyJson(url, { alone: true, ttl: 86_400_000, timeout: 50 }).catch(() => {});
  await settle();
  const n = asked.length;
  kit.proxyJson(url, { alone: true, ttl: 86_400_000, timeout: 50 }).catch(() => {});
  await settle();
  assert.equal(asked.length, n, 'shared while on its way');
  const now = Date.now;
  const later = now() + 46_000;
  Date.now = () => later;
  try {
    answer = () => new Response('{"back":1}');
    assert.deepEqual(await kit.proxyJson(url, { alone: true, ttl: 86_400_000, timeout: 50 }), { back: 1 });
    assert.equal(asked.length, n + 1, 'asked anew');
  } finally {
    Date.now = now;
  }
});

test("the family's packs: read from R2, kept under their own address, a missing pack a failure", async () => {
  let mode;
  answer = (url, init) => ((mode = init?.cache), url.endsWith('/sports/mlb/2026.json') ? new Response('{"season":2026}') : new Response('', { status: 404 }));
  assert.deepEqual(await kit.packJson('sports/mlb/2026.json'), { season: 2026 });
  // (Past the browser's own copy: the domain gives it 4 hours where the pack says 2 minutes.)
  assert.equal(mode, 'no-cache');
  const own = k => k.includes(encodeURIComponent(`${kit.PACKS_URL}sports/mlb/2026.json`));
  await until(() => kept().some(own));
  await assert.rejects(kit.packJson('sports/zzz/2026.json'), /404/);
});

// (12-22: one copy written every 4 s on a page never idle; Sports, open 15 s, had kept none of its
// season packs, and every reopen asked for them all again.)
test('a board of reads is kept within a few turns, not one copy a turn', async () => {
  answer = url => new Response(JSON.stringify({ url }));
  const paths = Array.from({ length: 40 }, (_, i) => `sports/board/${i}.json`);
  await Promise.all(paths.map(p => kit.packJson(p)));
  const own = p => k => k.includes(encodeURIComponent(`${kit.PACKS_URL}${p}`));
  for (let i = 0; i < 4; i++) await settle();
  const have = paths.filter(p => kept().some(own(p))).length;
  assert.equal(have, paths.length, `${have} of ${paths.length} kept`);
});

test('signing out wipes the device but its language, safe area and kit version', async () => {
  for (const k of ['orbit.lang', 'orbit.safeBottom', 'orbit.kit', 'orbit.refresh', 'orbit.account', 'orbit.wallet', 'fx.day.v4']) localStorage.setItem(k, '1');
  kit.wipeDevice();
  await until(() => !stores.has('orbit-data-v1'));
  assert.deepEqual([...local.keys()].sort(), ['orbit.kit', 'orbit.lang', 'orbit.safeBottom']);
  assert.equal(stores.has('orbit-data-v1'), false);
});

// ESPN's core API refuses the proxy (403, 2026-10-22): read from the device itself.
test('an ESPN core API read goes straight to ESPN, never through the proxy', async () => {
  const url = 'https://sports.core.api.espn.com/v2/sports/racing/leagues/f1/events/1/competitions/2/competitors/3/statistics';
  asked.length = 0;
  answer = () => new Response('{"splits":{}}');
  assert.deepEqual(await kit.proxyJson(url, { ttl: 1 }), { splits: {} });
  assert.deepEqual(asked, [url]);
});

// Jolpica turns the proxy away (its limit counts per address; Cloudflare's are
// shared, 429 on every path, 2026-11-03) but answers a phone: read it from the
// device at once, then straight from the device for a while; a 404 is its own.
test('a Jolpica read the proxy is turned away from is read from the device at once, and from the device after', async () => {
  const url = 'https://api.jolpi.ca/ergast/f1/2026/drivers.json?limit=60';
  asked.length = 0;
  answer = u => (u.startsWith('https://api.jolpi.ca/') ? new Response('{"MRData":{"total":"22"}}') : new Response('', { status: 429 }));
  assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { MRData: { total: '22' } });
  assert.equal(asked.length, 2);
  assert.ok(asked[0].includes(encodeURIComponent(url)) && !asked[0].startsWith('https://api.jolpi.ca/'), 'the proxy first');
  assert.equal(asked[1], url);
  // Then straight from the device: the proxy isn't asked.
  asked.length = 0;
  const next = 'https://api.jolpi.ca/ergast/f1/2026/results.json?limit=100';
  assert.deepEqual(await kit.proxyJson(next, { ttl: 1, alone: true, trim: 'jolpica-results' }), { MRData: { total: '22' } });
  assert.deepEqual(asked, [next]);
  // Another host is never read from the device.
  asked.length = 0;
  await assert.rejects(kit.proxyJson('https://example.test/turned-away.json', { alone: true }));
  assert.ok(asked.every(u => !u.startsWith('https://example.test/')));
});

// Turned away for too many asks, the proxy says when its minute turns: the kit waits that
// long, not a flat minute (2026-12-29: a list stayed empty a minute for a limit 5 s from over).
test('a read refused with a time to wait is asked again once it is over', async t => {
  const url = 'https://example.test/busy.json';
  let n = 0;
  answer = () => (++n === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '5' } }) : new Response('{"ok":1}'));
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + shift);
  let shift = 0;
  await assert.rejects(kit.proxyJson(url, { alone: true, persist: false }));
  shift = 4_000;
  await assert.rejects(kit.proxyJson(url, { alone: true, persist: false }));
  assert.equal(n, 1, 'not asked while it waits');
  shift = 5_500;
  assert.deepEqual(await kit.proxyJson(url, { alone: true, persist: false }), { ok: 1 });
});

// ESPN's site API and MLB's own answer any page (2026-11-06): read from the
// device, no trip through the proxy; a trimmed read stays the proxy's (its
// trim saves the phone's data); a read the device can't get is the proxy's
// at once, and that host's reads the proxy's for a while; a 404 is the source's.
// Polymarket's lines, OpenF1's tables, Open-Meteo's and ELTA's list answer
// any page too (2026-11-10, Jay: what a phone can read, it reads): the device's.
test("Polymarket's lines, OpenF1, Open-Meteo and ELTA's list are read from the device", async () => {
  answer = () => new Response('[{"ok":1}]');
  for (const url of [
    'https://clob.polymarket.com/prices-history?market=1&interval=1d&fidelity=30',
    'https://api.openf1.org/v1/meetings?year=2026',
    'https://api.open-meteo.com/v1/forecast?latitude=25&longitude=121&daily=weather_code',
    'https://piceltaott-elta.cdn.hinet.net/production/json/program_list/sports_live_program_list.json'
  ]) {
    asked.length = 0;
    assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), [{ ok: 1 }]);
    assert.deepEqual(asked, [url], `${new URL(url).hostname}: straight from the source`);
  }
  // (Polymarket's games list stays trimmed by the proxy.)
  asked.length = 0;
  const games = 'https://gamma-api.polymarket.com/events?series_id=3&limit=100';
  await kit.proxyJson(games, { ttl: 1, trim: 'polymarket-games', alone: true });
  assert.ok(asked[0].includes(encodeURIComponent(games)) && asked[0].includes('trim=polymarket-games'));
});

test("ESPN's site API and MLB's are read from the device; the proxy only for a trim or what the device can't get", async () => {
  const sb = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/1/stats';
  asked.length = 0;
  answer = () => new Response('{"ok":1}');
  assert.deepEqual(await kit.proxyJson(sb, { ttl: 1 }), { ok: 1 });
  assert.deepEqual(asked, [sb], 'straight from ESPN');
  // A trimmed read is the proxy's.
  asked.length = 0;
  const roster = 'https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/teams/1/roster';
  assert.deepEqual(await kit.proxyJson(roster, { ttl: 1, trim: 'espn-roster', alone: true }), { ok: 1 });
  assert.equal(asked.length, 1);
  assert.ok(asked[0].includes(encodeURIComponent(roster)) && asked[0].includes('trim=espn-roster'));
  // Not there: ESPN's own answer, never asked of the proxy.
  asked.length = 0;
  answer = () => new Response('', { status: 404 });
  const gone = 'https://statsapi.mlb.com/api/v1/game/1/boxscore';
  await assert.rejects(kit.proxyJson(gone, { ttl: 1 }), /404/);
  assert.deepEqual(asked, [gone]);
  // A network that keeps the host out (a block page, no answer, turned away):
  // the proxy at once, then that host's reads the proxy's.
  const cases = [
    ['https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261105', () => new Response('<html>blocked</html>')],
    ['https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=2026-10-30', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/2/stats', () => new Response('', { status: 403 })]
  ];
  for (const [url, blocked] of cases) {
    const host = new URL(url).hostname;
    asked.length = 0;
    answer = u => (u.startsWith(`https://${host}/`) ? blocked() : new Response('{"events":[]}'));
    assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { events: [] });
    assert.equal(asked[0], url, 'the device first');
    assert.ok(asked[1].includes(encodeURIComponent(url)), 'then the proxy');
    const next = `${url}&next=1`;
    asked.length = 0;
    assert.deepEqual(await kit.proxyJson(next, { ttl: 1, alone: true }), { events: [] });
    assert.deepEqual(asked.length, 1);
    assert.ok(asked[0].includes(encodeURIComponent(next)) && !asked[0].startsWith(`https://${host}/`), 'the proxy at once');
  }
  // The source answering without its shape (`valid`: an empty object): the proxy's copy, as if blocked.
  const f1 = 'https://api.openf1.org/v1/sessions?year=2026';
  asked.length = 0;
  answer = u => (u.startsWith('https://api.openf1.org/') ? new Response('{}') : new Response('{"events":[]}'));
  assert.deepEqual(await kit.proxyJson(f1, { ttl: 1, alone: true, valid: j => Array.isArray(j?.events) }), { events: [] });
  assert.equal(asked[0], f1, 'the device first');
  assert.ok(asked[1].includes(encodeURIComponent(f1)), 'then the proxy');
});

test("a big answer still coming on a slow link is read to its end; one that has gone quiet fails in its time", async () => {
  // (Its pieces `gap` ms apart; the read's signal ends it.)
  const trickle = (pieces, gap) => (url, init) =>
    new Response(
      new ReadableStream({
        async start(c) {
          init?.signal?.addEventListener('abort', () => c.error(init.signal.reason));
          for (const p of pieces) {
            await new Promise(r => setTimeout(r, gap));
            if (init?.signal?.aborted) return;
            c.enqueue(new TextEncoder().encode(p));
          }
          c.close();
        }
      })
    );
  const games = Array.from({ length: 13 }, (_, i) => i);
  // 14 pieces 15 ms apart: 210 ms in all, over its 60 ms, never quiet that long (a season's pack on a busy 3G link).
  answer = trickle(['{"games":[', ...games.slice(0, -1).map(g => `${g},`), '12]}'], 15);
  assert.deepEqual(await kit.packJson('slow/big.json', { timeout: 60 }), { games });
  // Quiet longer than its time: a failure, never left waiting.
  answer = trickle(['{"games":[', '1]}'], 150);
  const t = Date.now();
  await assert.rejects(kit.packJson('slow/stalled.json', { timeout: 60 }), e => e?.name === 'TimeoutError');
  assert.ok(Date.now() - t < 140, `failed in ${Date.now() - t} ms`);
});

test('each answer is parsed once: an answer the same as the copy is the copy, a short-lived one is not written again, and a copy a new answer replaces is never parsed', async () => {
  const url = 'https://example.test/board-same.json';
  const own = k => String(k).includes(encodeURIComponent(url));
  const body = JSON.stringify({ games: [7, 8, 9] });
  const next = JSON.stringify({ games: [7, 8, 9, 10] });
  answer = () => new Response(body);
  assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { games: [7, 8, 9] });
  await until(() => kept().some(own));
  // What each read parses (of these two answers) and writes (of this copy).
  const parse = JSON.parse;
  let parses = 0;
  JSON.parse = (text, ...rest) => ((text === body || text === next) && (parses += 1), parse(text, ...rest));
  const store = stores.get('orbit-data-v1');
  let writes = 0;
  store.set = (k, v) => ((writes += own(k) ? 1 : 0), Map.prototype.set.call(store, k, v));
  const later = () => new Promise(r => setTimeout(r, 30));
  try {
    // The same page asks again (a live board every few seconds): the copy it has, nothing parsed or written.
    await later();
    assert.deepEqual(await kit.proxyJson(url, { ttl: 1, alone: true }), { games: [7, 8, 9] });
    await later();
    assert.deepEqual([parses, writes], [0, 0], 'an unchanged answer on the same page: no parse, no write');
    // A reopen (a fresh page): the device's copy parsed once, the same answer never.
    const fresh = await import('../kit/orbit.mjs?same-answer');
    assert.deepEqual(await fresh.proxyJson(url, { ttl: 1, alone: true }), { games: [7, 8, 9] });
    await later();
    assert.deepEqual([parses, writes], [1, 0], 'one parse (the copy), and a short-lived copy unchanged is not written again');
    // A changed answer on a fresh page: only it is parsed (never the old copy), and it is kept.
    const changed = await import('../kit/orbit.mjs?new-answer');
    parses = 0;
    answer = () => new Response(next);
    assert.deepEqual(await changed.proxyJson(url, { ttl: 1, alone: true }), { games: [7, 8, 9, 10] });
    await until(() => writes > 0);
    assert.deepEqual([parses, writes], [1, 1], 'the new answer parsed once and kept; the copy it replaced never parsed');
  } finally {
    JSON.parse = parse;
    delete store.set;
  }
});
