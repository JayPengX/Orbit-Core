// Web Push: the message encryption against RFC 8291's own example, and the
// notice lists the Worker keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptPush, cleanItems, sendDue, handlePush, runCheck, wasTold, offCheck, offWatched, pushEndpoint, overNow, placedTitle } from '../push.js';

const unb64u = t => Buffer.from(t, 'base64url');
async function pairFrom(priv, pub) {
  const raw = unb64u(pub);
  const jwk = { kty: 'EC', crv: 'P-256', d: priv, x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33, 65).toString('base64url'), ext: true };
  const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  return { privateKey, publicKey };
}

test('encrypts as RFC 8291 section 5 does', async () => {
  const sub = { keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };
  const pair = await pairFrom('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const out = await encryptPush(sub, 'When I grow up, I want to be a watermelon', { salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), pair });
  assert.equal(
    Buffer.from(out).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
  );
});

test('a notice about wherever the phone is: its place goes into the app’s title with one space, and the words around it go when nowhere is found', () => {
  // (Weather's four titles, pins.mjs. An English phone showed "信義區  today" and "Rain soon at 信義區  · …", 11-18.)
  assert.equal(placedTitle('{place}今天天氣', '信義區'), '信義區 今天天氣');
  assert.equal(placedTitle('{place} today', 'Xinyi'), 'Xinyi today');
  assert.equal(placedTitle('{place}快下雨了', '信義區'), '信義區 快下雨了');
  assert.equal(placedTitle('Rain soon in {place}', 'Xinyi'), 'Rain soon in Xinyi');
  assert.equal(placedTitle('Rain soon at {place}', 'Xinyi'), 'Rain soon at Xinyi', 'the title a phone saved before 11-18, until it next opens Weather');
  // Nowhere found (abroad, no township): never a leading space, a small first letter or "at" left hanging.
  assert.equal(placedTitle('{place}今天天氣', ''), '今天天氣');
  assert.equal(placedTitle('{place} today', ''), 'Today');
  assert.equal(placedTitle('{place}快下雨了'), '快下雨了');
  assert.equal(placedTitle('Rain soon in {place}', ''), 'Rain soon');
  assert.equal(placedTitle('Rain soon at {place}', ''), 'Rain soon');
  // A title that names no place is the app's own, as it is.
  assert.equal(placedTitle('iPad lab  today', 'Xinyi'), 'iPad lab  today');
  assert.equal(placedTitle('', 'Xinyi'), '');
});

test('notice lists keep only sane items, in time order', () => {
  const now = Date.parse('2026-09-29T00:00:00Z');
  const list = cleanItems(
    [
      { at: now + 3_600_000, title: 'later', url: 'https://evil.example/' },
      { at: now + 60_000, title: 'soon', url: 'https://orbit.jaypengx.com/Orbit-Sports/#home' },
      { at: now - 86_400_000, title: 'old' },
      { at: now + 120_000, check: { espn: 'football/nfl', event: '401' } },
      { at: now + 120_000, check: { yahoo: '2330.TW', op: 'above', price: 1200 }, title: '台積電' },
      { at: now + 120_000, check: { espn: '../x', event: 'a' } },
      { at: now + 7_200_000, title: 'domain', url: 'https://orbit.jaypengx.com/money/#cal' }
    ],
    now
  );
  assert.deepEqual(list.map(x => x.title), ['soon', '', '台積電', 'later', 'domain']);
  assert.equal(list[3].url, '');
  assert.equal(list[4].url, 'https://orbit.jaypengx.com/money/#cal');
  assert.deepEqual(list[1].check, { espn: 'football/nfl', event: '401' });
});

// A KV that lives in memory.
// KV as Workers has it: a key's metadata comes back with a list.
const memoryKv = () => {
  const m = new Map();
  const meta = new Map();
  return {
    get: async (k, type) => (m.has(k) ? (type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v, o) => void (m.set(k, v), meta.set(k, o?.metadata)),
    delete: async k => void (m.delete(k), meta.delete(k)),
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name, ...(meta.get(name) ? { metadata: meta.get(name) } : {}) })), list_complete: true }),
    m,
    meta
  };
};

test('subscribe, schedule, then the due notices go out', async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const session = { d: 'acct', a: 'match' };
  const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal((await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: subKeys }, lang: 'zh' })).status, 200);
  const now = Date.now();
  await post('/push/schedule', { items: [{ at: now + 30_000, title: '開賽', body: 'Eagles vs Bears' }, { at: now + 86_400_000, title: 'tomorrow' }] });
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (sent.push({ url, init }), new Response(null, { status: 201 }));
  try {
    assert.equal((await sendDue(env, now)).sent, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(sent[0].url, 'https://fcm.googleapis.com/fcm/send/abc');
  assert.match(sent[0].init.headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  const record = JSON.parse(kv.m.get('push:acct:match'));
  assert.deepEqual(record.items.map(x => x.title), ['tomorrow']);
  assert.equal(kv.meta.get('push:acct:match').due, record.items[0].at, "the list's next time on its own key");
  assert.equal(kv.m.has('push:due'), false, 'no shared key every phone rewrites');
});

test('a kind switched off in any app (or notices off) is never sent', async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const stock = { d: 'acct', a: 'stock' };
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  await post(stock, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/s', keys: subKeys } });
  const now = Date.now();
  await post(stock, '/push/schedule', { items: [{ at: now + 10_000, title: '到價', kind: 'alert' }, { at: now + 20_000, title: '定期定額', kind: 'fill' }] });
  assert.equal(JSON.parse(kv.m.get('push:acct:stock')).items[0].kind, 'alert');
  // Turned off in another app (Sports' account sheet).
  await post({ d: 'acct', a: 'match' }, '/push/prefs', { on: true, off: ['stock:alert', 'bad key'] });
  assert.deepEqual(JSON.parse(kv.m.get('push:prefs:acct')), { on: true, off: ['stock:alert'] });
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (sent.push({ url, init }), new Response(null, { status: 201 }));
  try {
    assert.equal((await sendDue(env, now)).sent, 1);
    await post(stock, '/push/schedule', { items: [{ at: now + 10_000, title: '成交', kind: 'fill' }] });
    await post(stock, '/push/prefs', { on: false, off: [] });
    assert.equal((await sendDue(env, now)).sent, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(JSON.parse(kv.m.get('push:acct:stock')).items.length, 0);
});

test('Orbit Transit’s bus alert: checked each run until the bus is that close, then sent once', async () => {
  const path = 'advanced/v2/Bus/EstimatedTimeOfArrival/City/Hsinchu/PassThrough/Station/1234?$select=RouteUID,Direction,EstimateTime,StopStatus';
  const bus = { path, route: 'HSZ0058', dir: 0, min: 5 };
  const now = Date.now();
  // Only a station's arrivals, a sane route and minutes.
  const clean = cleanItems(
    [
      { at: now, until: now + 7_200_000, title: '5608 快到了', check: { bus } },
      { at: now, title: 'any TDX ask', check: { bus: { ...bus, path: 'basic/v2/Bus/Route/City/Hsinchu' } } },
      { at: now, title: 'an hour', check: { bus: { ...bus, min: 60 } } }
    ],
    now
  );
  assert.deepEqual(clean.map(x => Boolean(x.check)), [true, false, false]);
  assert.deepEqual(clean[0].check, { bus });

  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv, TDX_CLIENT_ID: 'id', TDX_CLIENT_SECRET: 'secret', TDX_PER_MIN: '100' };
  const session = { d: 'acct', a: 'transit' };
  const post = (p, body) => handlePush(new Request(`https://w/${p}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, p);
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal((await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: subKeys } })).status, 200, 'Transit may push');
  await post('/push/schedule', { items: [{ at: now, until: now + 7_200_000, title: '5608 快到了', body: '{result}（台北車站）', check: { bus } }] });

  let sec = 600;
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('openid-connect/token')) return Response.json({ access_token: 'T', expires_in: 86400 });
    if (String(url).startsWith('https://tdx.')) return Response.json([{ RouteUID: 'HSZ0058', Direction: 1, EstimateTime: 60, StopStatus: 0 }, { RouteUID: 'HSZ0058', Direction: 0, EstimateTime: sec, StopStatus: 0 }]);
    sent.push({ url, init });
    return new Response(null, { status: 201 });
  };
  try {
    assert.equal((await sendDue(env, now)).sent, 0, '10 minutes away: not yet');
    const again = JSON.parse(kv.m.get('push:acct:transit')).items[0];
    assert.ok(again.at - now <= 60_000, 'asked again on the next run, not in 15 minutes');
    sec = 330; // within 5 minutes, give or take the run's 2
    assert.equal((await sendDue(env, again.at)).sent, 1);
    assert.equal((await sendDue(env, again.at + 120_000)).sent, 0, 'once');
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(kv.m.get('push:acct:transit')).items.length, 0);
});

test("a game's final score is told once, however often the app schedules it again", async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const match = { d: 'acct', a: 'match' };
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  await post(match, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/s', keys: subKeys } });
  const now = Date.now();
  // The app still has the game on: the final's check, a minute from now.
  const end = () => ({ items: [{ at: Date.now() + 60_000, title: '勇士 vs 快艇', body: 'NBA · {result}', tag: 'end:nba:401918010', kind: 'end', check: { espn: 'basketball/nba', event: '401918010' } }] });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url =>
    String(url).includes('espn.com')
      ? new Response(JSON.stringify({ header: { competitions: [{ status: { type: { state: 'post', completed: true } }, competitors: [{ homeAway: 'away', score: '96', team: { shortDisplayName: '勇士' } }, { homeAway: 'home', score: '111', winner: true, team: { shortDisplayName: '快艇' } }] }] } }), { status: 200 })
      : new Response(null, { status: 201 });
  try {
    await post(match, '/push/schedule', end());
    assert.equal((await sendDue(env, now + 120_000)).sent, 1);
    // Opened again, its copy still 'on': scheduled again, never sent again.
    await post(match, '/push/schedule', end());
    assert.equal(JSON.parse(kv.m.get('push:acct:match')).items.length, 0);
    assert.equal((await sendDue(env, now + 240_000)).sent, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a race's final: the winner and the podium from the day's board, once it's over", async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const match = { d: 'acct', a: 'match' };
  await post(match, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/s', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
  const item = { at: Date.now() + 60_000, title: '新加坡站 · 正賽', body: 'F1 · {result}', tag: 'end:f1:600', kind: 'end', check: { espn: 'racing/f1', event: '600', session: 'Race', day: '20261011' } };
  assert.deepEqual(cleanItems([item])[0].check, { espn: 'racing/f1', event: '600', session: 'Race', day: '20261011' });
  let state = 'in';
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (!String(url).includes('espn.com')) return new Response(null, { status: 201 });
    asked.push(String(url));
    const driver = (n, order) => ({ order, athlete: { shortName: n } });
    return new Response(JSON.stringify({ events: [{ id: '600', competitions: [{ type: { abbreviation: 'Qual' }, status: { type: { state: 'post' } }, competitors: [driver('G. Russell', 1)] }, { type: { abbreviation: 'Race' }, status: { type: { state } }, competitors: [driver('L. Norris', 3), driver('K. Antonelli', 1), driver('G. Russell', 2)] }] }] }), { status: 200 });
  };
  try {
    await post(match, '/push/schedule', { items: [item] });
    const now = Date.now();
    assert.equal((await sendDue(env, now + 120_000)).sent, 0);
    state = 'post';
    assert.equal((await sendDue(env, now + 120_000 + 16 * 60_000)).sent, 1);
    assert.match(asked[0], /racing\/f1\/scoreboard\?dates=20261011/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a race's podium in the app's own names for the drivers", async () => {
  const check = cleanItems([{ at: Date.now() + 60_000, title: 't', check: { espn: 'racing/f1', event: '600', session: 'Race', day: '20261011', zh: { Antonelli: '安東內利', Russell: '羅素', Hulkenberg: '霍肯伯格', 'bad<': 'x' } } }])[0].check;
  assert.deepEqual(Object.keys(check.zh), ['Antonelli', 'Russell', 'Hulkenberg']);
  const realFetch = globalThis.fetch;
  const d = (name, short, order) => ({ order, athlete: { displayName: name, shortName: short } });
  globalThis.fetch = async () => new Response(JSON.stringify({ events: [{ id: '600', competitions: [{ type: { abbreviation: 'Race' }, status: { type: { state: 'post' } }, competitors: [d('Kimi Antonelli', 'K. Antonelli', 1), d('Nico Hülkenberg', 'N. Hülkenberg', 2), d('Lando Norris', 'L. Norris', 3)] }] }] }), { status: 200 });
  try {
    assert.equal((await runCheck(check, 'zh', {})).result, '安東內利奪冠 · 頒獎台：安東內利、霍肯伯格、L. Norris');
    assert.equal((await runCheck(check, 'en', {})).result, 'K. Antonelli wins · podium: K. Antonelli, N. Hülkenberg, L. Norris');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a pick starting is sent once, even when the open app sends its list again just after the start', async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const match = { d: 'acct', a: 'match' };
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  await post(match, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/s', keys: subKeys } });
  const start = Date.now() - 30_000;
  const pick = at => ({ items: [{ at, title: '新加坡站 排位賽 開始', body: 'F1 · MAX5台', tag: 'match:pick:f1:600~Qual', kind: 'pick' }] });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 201 });
  try {
    // The app open at the start: its list sent again with the start just passed, the item still on it.
    await post(match, '/push/schedule', pick(start));
    assert.equal((await sendDue(env, Date.now())).sent, 1);
    await post(match, '/push/schedule', pick(start));
    assert.equal(JSON.parse(kv.m.get('push:acct:match')).items.length, 0, 'told already');
    // Tomorrow's of the same tag is another notice.
    await post(match, '/push/schedule', pick(start + 86_400_000));
    assert.equal(JSON.parse(kv.m.get('push:acct:match')).items.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("each list's due time is its own: two phones scheduling at once both keep theirs", async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const now = Date.now();
  const a = { d: 'a1', a: 'match' };
  const b = { d: 'b2', a: 'orbit' };
  await Promise.all([post(a, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys } }), post(b, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/b', keys } })]);
  await Promise.all([post(a, '/push/schedule', { items: [{ at: now + 10_000, title: 'a' }] }), post(b, '/push/schedule', { items: [{ at: now + 20_000, title: 'b' }] })]);
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => (sent.push(String(url)), new Response(null, { status: 201 }));
  try {
    assert.equal((await sendDue(env, now + 60_000)).sent, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(sent.sort(), ['https://fcm.googleapis.com/fcm/send/a', 'https://fcm.googleapis.com/fcm/send/b']);
});

test("a bus alert is told once: its list sent again by the app (opened from the notice) isn't told again", async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv, TDX_CLIENT_ID: 'id', TDX_CLIENT_SECRET: 's', TDX_PER_MIN: '100' };
  const session = { d: 'acct', a: 'transit' };
  const post = (p, body) => handlePush(new Request(`https://w${p}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, p);
  await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
  const now = Date.now();
  const bus = { path: 'advanced/v2/Bus/EstimatedTimeOfArrival/City/Hsinchu/PassThrough/Station/1234', route: 'HSZ0058', dir: 0, min: 5 };
  const item = { at: now, until: now + 3_600_000, title: '5608 快到了', body: '{result}', tag: 'bus:abc', kind: 'bus', check: { bus } };
  await post('/push/schedule', { items: [item] });
  let sec = 600;
  let pushes = 0;
  const was = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).includes('openid-connect/token')) return Response.json({ access_token: 'T', expires_in: 86400 });
    if (String(url).startsWith('https://tdx.')) return Response.json([{ RouteUID: 'HSZ0058', Direction: 0, EstimateTime: sec, StopStatus: 0 }]);
    pushes++;
    return new Response(null, { status: 201 });
  };
  try {
    await sendDue(env, now); // 10 minutes off: moved on a run
    sec = 200;
    await sendDue(env, now + 120_000);
    assert.equal(pushes, 1);
    await post('/push/schedule', { items: [item] });
    await sendDue(env, now + 240_000);
    assert.equal(pushes, 1);
  } finally {
    globalThis.fetch = was;
  }
});

test('按下車鈴: once your own bus is nearly at your stop, never by a time set ahead (it rang with 5 stops to go, the bus slow)', async () => {
  const now = Date.now();
  const before = ['HSZ1', 'HSZ2', 'HSZ3', 'HSZ4', 'HSZ5'];
  const off = { city: 'Hsinchu', route: 'HSZ0058', dir: 0, stop: 'HSZ6', before, by: now - 60_000, plate: 'AAA-001' };
  // Your bus `n` stops off (its live times at the last n), each `secs` from yours back.
  const rows = (secs, plate = 'AAA-001', x = {}) => secs.map((sec, k) => ({ StopUID: `HSZ${6 - k}`, RouteUID: 'HSZ0058', Direction: 0, StopStatus: 0, EstimateTime: sec, PlateNumb: plate, DataTime: new Date(now).toISOString(), ...x }));
  const told = (list, o = off, t = now) => offCheck(list, o, 'zh', t)?.result ?? null;
  assert.equal(told(rows([300, 240, 180, 120, 60])), null, 'past the time set, 5 stops to go: not yet');
  assert.equal(told(rows([60, 60, 60, 60, 60])), null, '即將進站 at five stops at once: not yet');
  assert.equal(told(rows([120, 60, 60])), null);
  assert.equal(told(rows([120, 60])), '再 2 站到，準備按下車鈴');
  assert.equal(told(rows([60])), '下一站就到，按下車鈴');
  assert.equal(told(rows([60, 0]), { ...off, by: now + 200_000 }), '再 2 站到，準備按下車鈴', 'an early bus: before the time set');
  assert.equal(told(rows([80, 60, 30])), '再 3 站到，準備按下車鈴', 'stops close together: there before the next look');
  assert.equal(told(rows([600])), null, 'a long way from the stop before yours');
  assert.equal(told(rows([60], 'BBB-002')), null, 'the bus ahead of yours');
  assert.equal(told([...rows([60], 'BBB-002', { Estimates: [{ PlateNumb: 'BBB-002', EstimateTime: 60 }, { PlateNumb: 'AAA-001', EstimateTime: 170 }] })]), '下一站就到，按下車鈴');
  assert.equal(told([...rows([60], 'AAA-001', { Direction: 1 }), ...rows([400])]), null, 'the other way');
  assert.equal(told(rows([60, 600], ''), { ...off, plate: '' }), '下一站就到，按下車鈴', 'no plates: the first bus; the one behind not counted');
  // No live word of it: a guess by the clock, never nothing; before it, quiet.
  assert.match(told([]), /應該快到了/);
  assert.equal(told([], { ...off, by: now + 60_000 }), null);
  assert.equal(told(rows([400], 'BBB-002')), null);
  assert.match(told(rows([400], 'BBB-002'), { ...off, by: now - 11 * 60_000 }), /應該快到了/, 'its GPS off: ten minutes on');
  // Taken in as sent, and nothing else.
  const clean = c => cleanItems([{ at: now, until: now + 3_600_000, title: 'x', check: c }], now)[0].check;
  assert.deepEqual(clean({ off }), { off });
  assert.equal(clean({ off: { ...off, stop: 'a&b=c' } }), undefined);
  assert.deepEqual(clean({ off: { ...off, plate: '<b>', before: ['HSZ1', 'a,b'] } }).off, { ...off, plate: '', before: ['HSZ1'] });
  // Held: looked at again a minute on, and the odd minutes woken for it (worker.js).
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  assert.equal(await offWatched(env, now), false);
  const kept = { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: {} } };
  await kv.put('push:acct:transit', JSON.stringify({ ...kept, items: [{ at: now, until: now + 3_600_000, title: 'x', body: '{result}', tag: 'nav:off:1', kind: 'nav', check: { off: { ...off, city: 'Nowhere', by: now + 200_000 } } }] }), { metadata: { due: now } });
  const was = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 503 });
  try {
    assert.equal((await sendDue(env, now)).sent, 0);
  } finally {
    globalThis.fetch = was;
  }
  assert.ok(JSON.parse(kv.m.get('push:acct:transit')).items[0].at - now <= 60_000);
  assert.equal(await offWatched(env, now + 60_000), true);
});

test('one bell a ride: each new estimate from the app is no new notice; the same ride tomorrow rings again', async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const session = { d: 'acct', a: 'transit' };
  const post = (p, body) => handlePush(new Request(`https://w/${p}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, p);
  const subKeys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: subKeys } });
  const now = Date.now();
  const bell = (by, k = 1) => ({ at: by - 300_000, until: by + 3_600_000, title: '示範國中 快到了', body: '{result}', tag: `nav:off:${k}`, kind: 'nav', check: { off: { city: 'Hsinchu', route: 'HSZ0058', dir: 0, stop: 'HSZ6', before: [], by, plate: '' } } });
  const list = () => JSON.parse(kv.m.get('push:acct:transit')).items.length;
  let pushes = 0;
  let during = null;
  const was = globalThis.fetch;
  // (No live word of the bus here: told by the clock.)
  globalThis.fetch = async url => (String(url).startsWith('https://fcm.') ? (await during?.(), pushes++, new Response(null, { status: 201 })) : new Response('', { status: 503 }));
  try {
    await post('/push/schedule', { items: [bell(now - 1000)] });
    // The app's new estimate in while the bell is being sent.
    during = () => ((during = null), post('/push/schedule', { items: [bell(now + 90_000)] }));
    await sendDue(env, now);
    assert.equal(pushes, 1);
    assert.equal(list(), 0, 'the new estimate is the same bell');
    for (const min of [1, 3, 6]) {
      // (Another step of the trip by then: its number changed too.)
      await post('/push/schedule', { items: [bell(now + min * 60_000, min % 2)] });
      await sendDue(env, now + (min + 1) * 60_000);
    }
    assert.equal(pushes, 1, 'once');
    assert.equal(wasTold(JSON.parse(kv.m.get('push:acct:transit')).told, bell(now + 86_400_000), now + 86_400_000), false);
  } finally {
    globalThis.fetch = was;
  }
});

test("a bus alert isn't told from a copy kept while TDX fails (the bus has gone by): it waits for a fresh one", async () => {
  const path = 'advanced/v2/Bus/EstimatedTimeOfArrival/City/Hsinchu/PassThrough/Station/1234';
  const now = Date.now();
  const nineAgo = now - 9 * 60_000;
  const store = new Map();
  const cache = {
    match: async req => (store.has(req.url) ? new Response(store.get(req.url).body, { headers: store.get(req.url).headers }) : undefined),
    put: async (req, res) => void store.set(req.url, { body: await res.text(), headers: Object.fromEntries(res.headers) })
  };
  await cache.put(new Request(`https://transit-cache.orbit/${path}?$format=JSON`), new Response(JSON.stringify([{ RouteUID: 'HSZ0058', Direction: 0, EstimateTime: 120, StopStatus: 0, DataTime: new Date(nineAgo).toISOString() }]), { headers: { 'X-Fetched-At': String(nineAgo) } }));
  const [wasFetch, wasCaches] = [globalThis.fetch, globalThis.caches];
  globalThis.caches = { default: cache };
  globalThis.fetch = async url => (String(url).includes('token') ? Response.json({ access_token: 'T', expires_in: 86400 }) : new Response('err', { status: 503 }));
  try {
    assert.equal(await runCheck({ bus: { path, route: 'HSZ0058', dir: 0, min: 5 } }, 'zh', { RATE_LIMIT_KV: memoryKv(), TDX_CLIENT_ID: 'id', TDX_CLIENT_SECRET: 's', TDX_PER_MIN: '100' }), null);
  } finally {
    globalThis.fetch = wasFetch;
    globalThis.caches = wasCaches;
  }
});

test('a subscription only to a real push service (Apple, FCM, Mozilla, Windows), https only; an old record elsewhere is never sent to', async () => {
  for (const ok of ['https://web.push.apple.com/QGuQ', 'https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(pushEndpoint(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/fcm/send/abc', 'https://push.example/abc', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/fcm.googleapis.com', 'https://notify.windows.com.evil.com/x', 'https://evilnotify.windows.com/x', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://127.0.0.1/x', 'not a url', null, 42]) assert.ok(!pushEndpoint(bad), String(bad));
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const session = { d: 'acct', a: 'match' };
  const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal((await post('/push/subscribe', { sub: { endpoint: 'https://internal.example/admin', keys } })).status, 400);
  assert.equal((await post('/push/subscribe', { sub: { endpoint: 'http://fcm.googleapis.com/fcm/send/a', keys } })).status, 400);
  const now = Date.now();
  kv.m.set('push:old:match', JSON.stringify({ sub: { endpoint: 'https://internal.example/admin', keys }, items: [{ at: now - 1000, title: 'x' }] }));
  kv.meta.set('push:old:match', { due: now - 1000 });
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => (sent.push(String(url)), new Response(null, { status: 201 }));
  try {
    await sendDue(env, now);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(sent, []);
});

test('a check or a push that hangs is given up on (the cron sends the rest)', async () => {
  const real = globalThis.fetch;
  const signals = [];
  globalThis.fetch = async (url, o) => (signals.push(o?.signal), { ok: true, status: 200, json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: 10 } }] } }) });
  try {
    await runCheck({ yahoo: '2330.TW', op: 'above', price: 5 }, 'zh', {});
    await runCheck({ espn: 'baseball/mlb', event: '1' }, 'zh', {});
    await runCheck({ espn: 'racing/f1', event: '1', session: 'Race', day: '20261018' }, 'zh', {});
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(signals.length, 3);
  assert.ok(signals.every(s => s instanceof AbortSignal));
});

test("a game's final: asked at every run while it runs long, not written each time, told at the next run once over", async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (session, path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, session, path);
  const match = { d: 'acct', a: 'match' };
  await post(match, '/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/s', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
  const now = Date.now();
  await post(match, '/push/schedule', { items: [{ at: now, title: '道奇 vs 教士', body: '{result}', tag: 'end:mlb:1', kind: 'end', check: { espn: 'baseball/mlb', event: '1' } }] });
  let state = { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: 'Top 9th' };
  let asks = 0;
  const pushes = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (!String(url).includes('espn.com')) return pushes.push(url), new Response(null, { status: 201 });
    asks++;
    return new Response(JSON.stringify({ header: { competitions: [{ status: { period: 9, type: state }, competitors: [{ homeAway: 'away', score: '3', team: { shortDisplayName: '教士' } }, { homeAway: 'home', score: '5', team: { shortDisplayName: '道奇' } }] }] } }), { status: 200 });
  };
  const puts = [];
  const put = kv.put;
  kv.put = async (k, v, o) => (puts.push(k), put(k, v, o));
  try {
    assert.equal((await sendDue(env, now + 60_000)).sent, 0);
    assert.equal((await sendDue(env, now + 180_000)).sent, 0);
    assert.equal((await sendDue(env, now + 300_000)).sent, 0);
    assert.equal(asks, 3, 'asked at every run, not every 15 minutes');
    assert.equal(puts.length, 1, 'written once (its first miss), not at every run');
    // The top of the 9th done, the home side ahead: ESPN still says 'in', the game is over.
    state = { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: 'Mid 9th' };
    assert.equal((await sendDue(env, now + 420_000)).sent, 1);
    assert.equal(JSON.parse(kv.m.get('push:acct:match')).items.length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('over from the score while ESPN still says in, only when nothing can change it (the kit rule)', () => {
  const comp = (period, type, away, home) => ({ status: { period, type: { state: 'in', name: 'STATUS_IN_PROGRESS', ...type } }, competitors: [{ homeAway: 'away', score: String(away) }, { homeAway: 'home', score: String(home) }] });
  const mlb = 'baseball/mlb';
  assert.equal(overNow(comp(9, { shortDetail: 'Mid 9th' }, 2, 4), mlb), true);
  assert.equal(overNow(comp(9, { shortDetail: 'Mid 9th' }, 4, 2), mlb), false, 'the home side still bats');
  assert.equal(overNow(comp(9, { shortDetail: 'Bot 9th' }, 4, 5), mlb), true, 'a walk-off');
  assert.equal(overNow(comp(9, { shortDetail: 'Bot 9th' }, 5, 4), mlb), false);
  assert.equal(overNow(comp(10, { shortDetail: 'End 10th' }, 5, 4), mlb), true);
  assert.equal(overNow(comp(9, { shortDetail: 'Top 9th' }, 1, 4), mlb), false);
  assert.equal(overNow(comp(8, { shortDetail: 'Mid 8th' }, 1, 4), mlb), false);
  assert.equal(overNow(comp(8, { shortDetail: 'Bot 8th' }, 1, 4), mlb), false);
  assert.equal(overNow(comp(9, { shortDetail: 'End 9th' }, 4, 4), mlb), false, 'level: extra innings');
  const nba = 'basketball/nba';
  assert.equal(overNow(comp(4, { name: 'STATUS_END_PERIOD', shortDetail: 'End of 4th' }, 100, 98), nba), true);
  assert.equal(overNow(comp(4, { name: 'STATUS_END_PERIOD', shortDetail: 'End of 4th' }, 100, 100), nba), false, 'overtime');
  assert.equal(overNow(comp(4, { shortDetail: '0.4 - 4th' }, 100, 98), nba), false, 'the clock still running');
  assert.equal(overNow(comp(3, { name: 'STATUS_END_PERIOD', shortDetail: 'End of 3rd' }, 100, 70), nba), false);
  assert.equal(overNow(comp(2, { name: 'STATUS_END_PERIOD', shortDetail: 'End of 2nd Half' }, 1, 0), 'soccer/eng.1'), false, "soccer waits for ESPN's full time");
  assert.equal(overNow({ ...comp(9, { shortDetail: 'Mid 9th' }, 2, 4), status: { period: 9, type: { state: 'post' } } }, mlb), false);
});

test("a CPBL game's final from TheSportsDB's day list (ESPN doesn't carry CPBL), asked at every run", async () => {
  const item = { at: Date.now() - 60_000, until: Date.now() + 3_600_000, title: '味全龍 vs 中信兄弟', body: '{result} · 中華職棒', tag: 'end:cpbl:cpbl-tsdb-2618131', kind: 'end', check: { tsdb: '2618131', day: '2026-10-21', names: ['味全龍', '中信兄弟'] } };
  assert.deepEqual(cleanItems([item])[0].check, item.check);
  assert.equal(cleanItems([{ ...item, check: { tsdb: 'x/../', day: '2026-10-21' } }])[0].check, undefined);
  let status = '';
  const urls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async url => (urls.push(String(url)), new Response(JSON.stringify({ events: [{ idEvent: '2618131', strHomeTeam: 'CTBC Brothers', strAwayTeam: 'Wei Chuan Dragons', strStatus: status, intHomeScore: '5', intAwayScore: null }] }), { status: 200 }));
  try {
    status = 'NS';
    assert.equal(await runCheck(item.check, 'zh', {}), null);
    status = 'IN7';
    assert.equal(await runCheck(item.check, 'zh', {}), null);
    status = 'FT';
    assert.deepEqual(await runCheck(item.check, 'zh', {}), { title: '中信兄弟 擊敗 味全龍', body: '5–0', result: '5–0' });
    status = 'POST';
    assert.equal((await runCheck(item.check, 'en', {})).result, 'Postponed');
  } finally {
    globalThis.fetch = real;
  }
  assert.ok(urls.every(u => u.includes('eventsday.php?d=2026-10-21&l=5111')));
});

test("a CPBL final when TheSportsDB turns the proxy away (429): asked again through the Taiwan relay", async () => {
  const check = { tsdb: '2618131', day: '2026-10-21', names: ['味全龍', '中信兄弟'] };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 429 });
  const via = [];
  const env = { RELAY: { fetch: async url => (via.push(String(url)), new Response(JSON.stringify({ events: [{ idEvent: '2618131', strStatus: 'FT', intHomeScore: '5', intAwayScore: '4' }] }), { status: 200 })) } };
  try {
    assert.equal((await runCheck(check, 'zh', env)).title, '中信兄弟 擊敗 味全龍');
    await assert.rejects(runCheck(check, 'zh', {}), /tsdb 429/);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(via.length, 1);
  assert.ok(via[0].startsWith('https://relay/?to=' + encodeURIComponent('https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=2026-10-21&l=5111')));
});

test('the notices kept in D1 (push_kv): KV moved in once, the due lists without a KV list, expired ones gone', async () => {
  const { pushStore } = await import('../push.js');
  const { fakeD1 } = await import('./fake-d1.mjs');
  const kvm = new Map([['push:a1:transit', { v: JSON.stringify({ sub: { endpoint: 'x' }, items: [{ at: 5 }] }), meta: { due: 5 } }], ['push:prefs:a1', { v: '{"on":true,"off":[]}' }]]);
  let lists = 0;
  const kv = {
    get: async (k, t) => (kvm.has(k) ? (t === 'json' ? JSON.parse(kvm.get(k).v) : kvm.get(k).v) : null),
    list: async () => (lists++, { keys: [...kvm].map(([name, x]) => ({ name, metadata: x.meta })), list_complete: true })
  };
  const env = { STORE: fakeD1(), RATE_LIMIT_KV: kv };
  const st = pushStore(env);
  assert.deepEqual((await st.get('push:a1:transit', 'json')).items, [{ at: 5 }]);
  assert.equal(await st.get('push:prefs:a1'), '{"on":true,"off":[]}');
  assert.deepEqual((await st.list({ prefix: 'push:' })).keys, [{ name: 'push:a1:transit', metadata: { due: 5 } }]);
  await st.put('push:a2:weather', '{"items":[]}', { expirationTtl: -1, metadata: { due: 9 } });
  assert.equal(await st.get('push:a2:weather'), null);
  assert.equal((await st.list()).keys.length, 1);
  await st.delete('push:a1:transit');
  assert.equal((await st.list()).keys.length, 0);
  // A second binding (another isolate): KV isn't listed again.
  await pushStore(env).get('push:prefs:a1');
  assert.equal(lists, 1);
});

// Jay 2026-11-24: a final 16 minutes after the game, a start that never came, and nothing said why.
test("each notice's timing is kept: late ones with how many runs looked, and one due that a newer list dropped", async () => {
  const { pushLate } = await import('../push.js');
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, { d: 'acct', a: 'match' }, path);
  await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
  const now = Date.now();
  const start = { at: now - 5 * 60_000, title: '拓荒者 vs 76 人', body: 'NBA', tag: 'start:nba:401910037', kind: 'start' };
  const final = { at: now - 3 * 60_000, title: '拓荒者 vs 76 人', body: '{result} · NBA', tag: 'end:nba:401910037', kind: 'end', check: { espn: 'basketball/nba', event: '401910037' } };
  let state = 'in';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (!String(url).includes('espn.com')) return new Response(null, { status: 201 });
    const side = (h, abbr, score) => ({ homeAway: h, score, winner: h === 'away' && state === 'post', team: { shortDisplayName: abbr } });
    return new Response(JSON.stringify({ header: { competitions: [{ status: { type: { state, name: state === 'post' ? 'STATUS_FINAL' : 'STATUS_IN_PROGRESS', completed: state === 'post' }, period: 4, displayClock: '5:00' }, competitors: [side('away', '拓荒者', '128'), side('home', '76 人', '111')] }] } }), { status: 200 });
  };
  try {
    await post('/push/schedule', { items: [start, final] });
    // The phone's list again, the start no longer on it (its 10 minutes' grace gone), never sent.
    await post('/push/schedule', { items: [final] });
    for (let k = 1; k <= 3; k++) await sendDue(env, now + k * 120_000);
    state = 'post';
    assert.equal((await sendDue(env, now + 8 * 120_000)).sent, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  const late = await pushLate(env, { since: now - 3_600_000 });
  assert.deepEqual(late.map(x => [x.tag, x.dropped ? 'dropped' : 'late']), [['start:nba:401910037', 'dropped'], ['end:nba:401910037', 'late']]);
  assert.equal(late[1].runs, 3, 'three runs looked at it before it went');
});

// Jay 11-25: 巡檢 mailed an MLS final '42 min late': the game kicked off 45 minutes behind and the
// final went 1.5 minutes after the whistle. Late counts from the last look that found it not over.
test("a final sent at the first run after the whistle isn't late, however long past its guessed end", async () => {
  const { pushLate } = await import('../push.js');
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, { d: 'acct', a: 'match' }, path);
  await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
  const now = Date.now();
  const final = { at: now + 60_000, title: 'San Jose vs Houston', body: '{result} · MLS', tag: 'end:mls:401933738', kind: 'end', check: { espn: 'soccer/usa.1', event: '401933738' } };
  let state = 'in';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (!String(url).includes('espn.com')) return new Response(null, { status: 201 });
    const side = (h, abbr, score) => ({ homeAway: h, score, winner: h === 'away' && state === 'post', team: { shortDisplayName: abbr } });
    return new Response(JSON.stringify({ header: { competitions: [{ status: { type: { state, name: state === 'post' ? 'STATUS_FULL_TIME' : 'STATUS_SECOND_HALF', completed: state === 'post' }, period: 2, displayClock: "88'" }, competitors: [side('away', 'SJ', '2'), side('home', 'HOU', '1')] }] } }), { status: 200 });
  };
  try {
    await post('/push/schedule', { items: [final] });
    // (Its guessed end long past: the runs from 40 minutes on find the game still on, then over.)
    for (let k = 0; k < 5; k++) await sendDue(env, now + 40 * 60_000 + k * 120_000);
    state = 'post';
    assert.equal((await sendDue(env, now + 40 * 60_000 + 5 * 120_000)).sent, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(await pushLate(env, { since: now - 3_600_000 }), []);
});

// Jay 12-13: two MLS conference finals and an NBA game were mailed 26 to 51 minutes late, each sent
// a minute after its last play: the Runner's copy that sent it had no memory of the looks before.
test("a final is late from the game's real end, even when no look before it is remembered", async () => {
  const { pushLate } = await import('../push.js');
  const send = async (ended, sentAt) => {
    const kv = memoryKv();
    const env = { RATE_LIMIT_KV: kv };
    const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, { d: 'acct', a: 'match' }, path);
    await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
    const final = { at: Date.now() + 60_000, title: 'New England vs Charlotte', body: '{result} · MLS', tag: 'end:mls:401938766', kind: 'end', check: { espn: 'soccer/usa.1', event: '401938766' } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async url => {
      if (!String(url).includes('espn.com')) return new Response(null, { status: 201 });
      const side = (h, abbr, score) => ({ homeAway: h, score, winner: h === 'home', team: { shortDisplayName: abbr } });
      const at = ms => new Date(ms).toISOString();
      return new Response(JSON.stringify({ header: { competitions: [{ status: { type: { state: 'post', name: 'STATUS_FULL_TIME', completed: true } }, competitors: [side('away', 'CLT', '0'), side('home', 'NE', '2')] }] }, keyEvents: [{ wallclock: at(ended - 30 * 60_000) }, { wallclock: at(ended) }], commentary: [{ play: { wallclock: at(ended - 60_000) } }] }), { status: 200 });
    };
    try {
      await post('/push/schedule', { items: [final] });
      assert.equal((await sendDue(env, sentAt)).sent, 1);
    } finally {
      globalThis.fetch = realFetch;
    }
    return pushLate(env, { since: Date.now() - 3_600_000 });
  };
  const sentAt = Date.now() + 40 * 60_000;
  assert.deepEqual(await send(sentAt - 60_000, sentAt), [], 'sent a minute after the last play');
  const late = await send(sentAt - 20 * 60_000, sentAt);
  assert.equal(late.length, 1, 'sent 20 minutes after the last play');
  assert.equal(Math.round(late[0].by / 60_000), 20);
});

// Jay 11-26: a followed team's notices went at any hour; now they wait out the person's quiet hours unless let through.
test("a notice due in the person's quiet hours waits till they end", async () => {
  const { cleanItems, inQuiet, quietEnds } = await import('../push.js');
  const q = { from: 0, to: 7, tz: 480 };
  const at3 = Date.parse('2026-11-27T03:00:00+08:00');
  assert.equal(inQuiet(q, at3), true);
  assert.equal(inQuiet(q, Date.parse('2026-11-27T08:00:00+08:00')), false);
  assert.equal(quietEnds(q, at3), Date.parse('2026-11-27T07:00:00+08:00'));
  assert.equal(inQuiet({ from: 23, to: 6, tz: 480 }, Date.parse('2026-11-27T23:30:00+08:00')), true);
  const [item] = cleanItems([{ at: at3 + 60_000, title: 'x', quiet: { from: 0, to: 7, tz: 480 } }], at3);
  assert.deepEqual(item.quiet, q);
  assert.equal(cleanItems([{ at: at3 + 60_000, title: 'x', quiet: { from: 0, to: 99, tz: 480 } }], at3)[0].quiet, undefined);
});

// Jay's alert mails, 12-06 to 12-10: 巡檢 mailed Weather's rain notices late almost every day, each
// sent at the first 15-minute look that saw rain (a check without an answer is looked at again 15
// minutes on). Late counts from when the look that sent it was due; a look that came late still is.
test('a checked notice sent at its next look is on time; one whose look came 14 minutes behind is late', async () => {
  const { pushLate } = await import('../push.js');
  const realFetch = globalThis.fetch;
  let price = 90;
  globalThis.fetch = async url => (String(url).includes('yahoo.com') ? new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: now/1000, currentTradingPeriod: {regular: {start: now/1000-1,end: now/1000+4000}} } }] } }), { status: 200 }) : new Response(null, { status: 201 }));
  const now = Date.now();
  const alert = { at: now, title: '2330 到價', body: '漲到 100', tag: 'price:2330.TW', kind: 'price', check: { yahoo: '2330.TW', op: 'above', price: 100 } };
  const setUp = async () => {
    const env = { RATE_LIMIT_KV: memoryKv() };
    const post = (path, body) => handlePush(new Request(`https://w/${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, { d: 'acct', a: 'stock' }, path);
    await post('/push/subscribe', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/t', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } });
    await post('/push/schedule', { items: [alert] });
    return env;
  };
  try {
    // Every 2 minutes from its time: looked at its time and 15 minutes on, then the price is there.
    const onTime = await setUp();
    let sent = 0;
    for (let m = 0; m <= 32; m += 2) {
      if (m === 20) price = 101;
      sent += (await sendDue(onTime, now + m * 60_000 + 1000)).sent;
    }
    assert.equal(sent, 1);
    assert.deepEqual(await pushLate(onTime, { since: now - 3_600_000 }), []);
    // No run till 14 minutes past its time: late.
    const behind = await setUp();
    assert.equal((await sendDue(behind, now + 14 * 60_000)).sent, 1);
    assert.deepEqual((await pushLate(behind, { since: now - 3_600_000 })).map(x => x.tag), ['price:2330.TW']);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Weather's morning brief keeps the day's 我的行程 places, cleaned (Jay 12-14)", () => {
  const at = Date.now() + 3_600_000;
  const stop = (name, h, lat = 25.03412, lon = 121.56489) => ({ lat, lon, name, from: at + h * 3_600_000, to: at + (h + 1) * 3_600_000 });
  const item = { at, title: '我的行程 今天天氣', tag: 'brief:x', kind: 'brief', check: { weather: { lat: 25.034, lon: 121.565, kind: 'brief', stops: [stop('家', 0), stop('學校'.repeat(20), 1, 24.8386, 121.0177), { lat: 999, lon: 0, name: 'bad', from: at, to: at + 1 }, stop('家', 2)] } } };
  const w = cleanItems([item])[0].check.weather;
  assert.deepEqual(w.stops.map(s => [s.name.length, s.lat]), [[1, 25.0341], [20, 24.8386], [1, 25.0341]], 'names cut, a place off the map dropped');
  // A rain watch never carries places; one place is the place's own brief.
  assert.equal(cleanItems([{ ...item, check: { weather: { ...item.check.weather, kind: 'rain' } } }])[0].check.weather.stops, undefined);
  assert.equal(cleanItems([{ ...item, check: { weather: { ...item.check.weather, stops: [stop('家', 0)] } } }])[0].check.weather.stops, undefined);
});

test('stock notices catch a brief crossing but exclude pre-alert bars and stale quotes', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const chart = { meta: { regularMarketPrice: 99, regularMarketTime: 900, currentTradingPeriod: {regular: {start: 300,end: 1200}} }, timestamp: [300, 600, 900], indicators: { quote: [{ high: [110, 102, 99], low: [80, 96, 98] }] } };
  globalThis.fetch = async () => Response.json({ chart: { result: [chart] } });
  const check = (op, price, since) => runCheck({ yahoo: 'TEST', op, price, since }, 'en', {}, {now: 900000});
  for (const now of [299000,1200000]) assert.equal(await runCheck({yahoo:'TEST', op:'above', price:90}, 'en', {}, {now}), null);
  assert.equal((await runCheck({yahoo:"TEST", op:"above", price:90}, "en", {}, {now:1195000})).ttl, 5);
  assert.ok(await check('above', 100, 500000));
  assert.ok(await check('below', 97, 500000));
  assert.equal(await check('above', 100, 610000), null);
  assert.equal(await check('below', 100, 950000), null);
});
