// Usage counts (kit/usage.mjs → usage.js): nothing about a person gets in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanBeacon, errAt, errSig, loadBucket, weekOf } from '../kit/usage.mjs';
import { countPass, flushUsage, readUsage, takeUsage, _pending, _reset } from '../usage.js';
import { fakeD1 } from './fake-d1.mjs';

const NOW = Date.parse('2026-11-14T09:00:00Z'); // Saturday, Taiwan 17:00

test('a beacon keeps only what the shapes allow', () => {
  assert.equal(cleanBeacon(null), null);
  assert.equal(cleanBeacon({ v: 1, app: 'evil' }), null);
  const b = cleanBeacon({
    v: 1,
    app: 'money',
    open: 1,
    day: [1, 1],
    dims: { dev: 'phone', os: 'ios', where: 'mars', who: 'jay' },
    tabs: { today: 3, 'qh=SECRETPASS1': 1, 'stock=2330': 2 },
    step: { 'pass:signin-ok': 1, 'free text here': 1 },
    sec: 99999999,
    pass: 'ABCDEFGHJK',
    acct: 'f00dfeed'
  });
  assert.deepEqual(b.dims, { dev: 'phone', os: 'ios' });
  assert.deepEqual(b.tabs, { today: 3 });
  assert.deepEqual(b.step, { 'pass:signin-ok': 1 });
  assert.equal(b.sec, 6 * 3600);
  assert.equal('pass' in b || 'acct' in b, false);
});

test('an error is said without what a person typed', () => {
  const s = errSig('Cannot read "王小明的帳戶" of 12345 at https://orbit.jaypengx.com/money/#qh=ABC a@b.co deadbeefdeadbeef', 'https://x/y/app.js?v=9', 42);
  assert.doesNotMatch(s, /王小明|12345|https|qh=|a@b|deadbeef/);
  assert.match(s, /@app\.js:42$/);
});

test('beacons add up per Taiwan day, app and any app; retention by cohort week', () => {
  _reset();
  for (let i = 0; i < 3; i++) takeUsage({ v: 1, app: 'transit', open: 1, day: [1, i === 0 ? 1 : 0], week: [1, 1], dims: { dev: 'phone' }, coh: '2026-11-02', tabs: { map: 2 }, load: 1200 }, NOW);
  const n = (...k) => _pending().get(k.join('\t'));
  assert.equal(n('2026-11-14', 'transit', 'us', '', 'day', ''), 3);
  assert.equal(n('2026-11-14', '*', 'us', '', 'day', ''), 1);
  assert.equal(n('2026-11-14', 'transit', 'us', '', 'tab', 'map'), 6);
  assert.equal(n('2026-11-14', 'transit', 'us', 'dev:phone', 'tab', 'map'), 6, 'and for phones alone');
  assert.equal(n('2026-11-14', 'transit', 'us', '', 'dim', 'dev:phone'), 3);
  assert.equal(n('2026-11-14', 'transit', 'us', '', 'load', loadBucket(1200)), 3);
  assert.equal(n(weekOf('2026-11-14'), '*', 'us', '', 'ret', '2026-11-02'), 3);
  assert.equal(weekOf('2026-11-14'), '2026-11-09');
  _reset();
});

// Jay 11-26, the 使用 tab's commonest errors: 9 in 10 were the browser's ResizeObserver note and reads called off
// on purpose, none of them breakage. Not counted, from a phone of any kit.
test("a ResizeObserver note or a read called off isn't counted as an error", () => {
  const b = cleanBeacon({ v: 1, app: 'match', open: 1, day: [1, 1], err: { 'ResizeObserver loop completed with undelivered notifications.': 4, 'The operation was aborted.': 2, "TypeError: Cannot read properties of undefined (reading 'x') @app.js:12": 1 } });
  assert.deepEqual(Object.keys(b.err).length, 1);
  assert.match(Object.keys(b.err)[0], /Cannot read properties/);
});

// Jay 12-30: "collect more data aggressively… the only thing we have to protect is actual data privacy…
// so it gotta be no personal stamp"; his own use left out; Orbit Passes, not only devices.
test('what is used is counted by names from the code or a public list only', () => {
  const b = cleanBeacon({ v: 1, app: 'match', use: { 'league:nba': 2, 'tap:follow': 1, 'place:我家': 1, 'q:Hsinchu Station': 1, 'x:a@b.co': 1 }, has: { 'league:cpbl': 9 }, perf: { slow: 2, who: 1 }, mine: 'yes' });
  assert.deepEqual(b.use, { 'league:nba': 2, 'tap:follow': 1 });
  assert.deepEqual(b.has, { 'league:cpbl': 1 }, 'followed: once a device a week');
  assert.deepEqual(b.perf, { slow: 2 });
  assert.equal(b.mine, false);
});

test('no count ever joins two things about a device', () => {
  _reset();
  takeUsage({ v: 1, app: 'law', open: 1, day: [1, 1], dims: { dev: 'tablet', os: 'android', where: 'home', signed: 'yes', lang: 'en' }, tabs: { ask: 1 }, use: { 'tap:ask': 1 } }, NOW);
  const segs = new Set([..._pending().keys()].map(k => k.split('\t')[3]));
  assert.deepEqual([...segs].sort(), ['', 'dev:tablet', 'os:android', 'signed:yes', 'where:home']);
  _reset();
});

test('an error says which function, and on what: the system, the tab, the kit', () => {
  const at = errAt('copyToChannel@[native code]\nbuffer@https://orbit.jaypengx.com/beats/lib/studio.mjs:1:27701\nfire@https://orbit.jaypengx.com/beats/lib/studio.mjs:1:28237');
  assert.deepEqual(at, { file: 'studio.mjs', at: 'buffer' });
  assert.deepEqual(errAt("TypeError: x\n    at Object.fire (https://o.co/beats/lib/studio.mjs?v=1:12:3)"), { file: 'studio.mjs', at: 'fire' });
  const k = errSig('TypeError: no', at.file, at.at);
  const b = cleanBeacon({ v: 1, app: 'beats', err: { [k]: 2 }, at: { [k]: { os: 'ios27', tab: 'studio', kit: '5a0739', who: 'jay' } } });
  assert.deepEqual(b.err, { [k]: 2 });
  assert.deepEqual(b.at, { [k]: { os: 'ios27', tab: 'studio', kit: '5a0739' } });
});

test('Orbit Passes a day, a week, a month and new, by the last use the wallet notes; the owner’s own left out; the older counts kept', async () => {
  _reset();
  const env = { STORE: fakeD1('') };
  await env.STORE.prepare('CREATE TABLE usage (day TEXT, app TEXT, kind TEXT, key TEXT, n INTEGER)').run();
  await env.STORE.prepare("INSERT INTO usage VALUES ('2026-11-13', 'match', 'open', '', 7)").run();
  countPass({ app: 'match', apps: {}, now: NOW });
  countPass({ app: 'match', apps: { match: { last: NOW - 3_600_000 } }, now: NOW }); // again today: not again
  countPass({ app: 'match', apps: { match: { last: NOW - 86_400_000 }, law: { last: NOW - 60_000 } }, now: NOW });
  countPass({ app: 'match', apps: {}, mine: true, now: NOW });
  await flushUsage(env, null, { force: true, now: NOW });
  const read = async o => Object.fromEntries((await readUsage(env, { now: NOW, ...o })).rows.map(r => [r.slice(0, 3).join(' '), r[4]]));
  const all = await read({});
  assert.equal(all['2026-11-14 match pday'], 3);
  assert.equal(all['2026-11-14 * pday'], 2, 'one of them had opened another app today');
  assert.equal(all['2026-11-14 match pweek'], 2);
  assert.equal(all['2026-11-14 match pnew'], 2);
  assert.equal(all['2026-11-13 match open'], 7, 'from before the split');
  const us = await read({ who: 'us' });
  assert.equal(us['2026-11-14 match pday'], 2);
  assert.equal((await readUsage(env, { now: NOW, who: 'us' })).marked, true);
  _reset();
});
