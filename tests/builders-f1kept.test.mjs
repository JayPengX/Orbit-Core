// Every finished F1 session kept before anyone opens it, slowly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { f1ToKeep, f1SessionUrl, f1LapsUrl, runF1Kept } from '../builders/f1kept.js';
import { mirrorPath } from '../kit/mirror.mjs';
import { r2Store } from '../builders/store.js';
import { memoryBucket } from './fixtures/bucket.mjs';

const ev = (...cs) => ({ competitions: cs.map(([date, abbreviation]) => ({ date, type: { abbreviation } })) });
const events = [ev(['2026-10-09T08:30Z', 'FP1'], ['2026-10-10T09:00Z', 'SR'], ['2026-10-11T12:00Z', 'Race']), ev(['2026-10-25T20:00Z', 'Race'], ['2026-11-01T20:00Z', 'Race'])];
const now = Date.parse('2026-10-26T04:00Z');

test('the sessions over, newest first, at the app’s own addresses, each with its every lap', () => {
  const list = f1ToKeep(events, now);
  assert.deepEqual(list.map(x => x.length), [2, 2, 2, 2]);
  assert.equal(list[0][0], 'https://f1-live.orbit/session.json?start=2026-10-25T20%3A00%3A00.000Z&v=5');
  assert.equal(list[0][1], 'https://f1-live.orbit/laps.json?start=2026-10-25T20%3A00%3A00.000Z&final=1&v=2');
  // A session called off: nothing to keep.
  const off = { date: '2026-10-24T20:00Z', type: { abbreviation: 'Race' }, status: { type: { name: 'STATUS_CANCELED' } } };
  assert.equal(f1ToKeep([...events, { competitions: [off] }], now).length, 4);
  // A race over only three hours on; a practice or a qualifying two (Saturday's FP3 before qualifying starts).
  assert.equal(f1ToKeep(events, Date.parse('2026-10-25T22:00Z'))[0][0], f1SessionUrl('2026-10-11T12:00Z'));
  const sat = [ev(['2026-10-31T17:30Z', 'FP3'], ['2026-10-31T21:00Z', 'Qual'])];
  assert.deepEqual(f1ToKeep(sat, Date.parse('2026-10-31T19:20Z')), []);
  assert.equal(f1ToKeep(sat, Date.parse('2026-10-31T19:40Z'))[0][0], f1SessionUrl('2026-10-31T17:30Z'));
});

test('a run reads the sessions not kept, skips what’s kept, until its time is up, tries a refused one once more then stops', async () => {
  const bucket = memoryBucket({ 'sports/f1/2026.json': { events } });
  // The newest kept already.
  for (const url of [f1SessionUrl('2026-10-25T20:00Z'), f1LapsUrl('2026-10-25T20:00Z')]) await bucket.put(`${mirrorPath(url, '')}.gz`, new Uint8Array([1]));
  const asked = [];
  const r = await runF1Kept({ store: r2Store(bucket), proxy: async url => (asked.push(url), {}), now, per: 2, clock: () => now, sleep: async () => {} });
  // (Counted as kept once read: the proxy keeps what it reads.)
  assert.deepEqual(r, { sessions: 4, kept: 3, read: 2, again: 0 });
  assert.deepEqual(asked, [f1SessionUrl('2026-10-11T12:00Z'), f1LapsUrl('2026-10-11T12:00Z'), f1SessionUrl('2026-10-10T09:00Z'), f1LapsUrl('2026-10-10T09:00Z')]);
  let waited = 0;
  const shut = await runF1Kept({ store: r2Store(bucket), proxy: async () => null, now, clock: () => now, sleep: async ms => (waited += ms) });
  // Each tried once more 20 seconds on, the three left each failing: stopped at the third.
  assert.ok(waited >= 3 * 20_000);
  assert.equal(shut.read, 0);
  // (The fake proxy keeps nothing: the three still missing.)
  assert.equal(shut.kept, 1);
  assert.equal(shut.failed.length, 3);
  assert.equal(shut.stopped, f1SessionUrl('2026-10-09T08:30Z'));
  // Counted only: nothing read.
  assert.deepEqual(await runF1Kept({ store: r2Store(bucket), proxy: async () => assert.fail(), now, per: 0 }), { sessions: 4, kept: 1, read: 0, again: 0 });
  // What's found kept is listed and never looked for again (55 s of the Runner three times an hour, 11-14).
  const heads = [];
  const listed = r2Store(bucket);
  const has = listed.has.bind(listed);
  listed.has = async p => (heads.push(p), has(p));
  await runF1Kept({ store: listed, proxy: async () => assert.fail(), now, per: 0 });
  assert.equal(heads.length, 6, 'only the three not kept looked for');
  // OpenF1 refusing (a race weekend's 401, its 429 on Cloudflare's addresses; Las Vegas, 11-20):
  // waiting, never a failure (no alert mailed)...
  const refused = async () => ({ error: 'archive 401; openf1 429' });
  const soon = Date.parse('2026-10-12T04:00Z');
  const locked = await runF1Kept({ store: r2Store(bucket), proxy: refused, now: soon, clock: () => soon, sleep: async () => {} });
  assert.equal(locked.failed, undefined);
  assert.equal(locked.waiting, f1SessionUrl('2026-10-11T12:00Z'));
  // ...until 4 days after: then a failure, so a block that never lifts is told.
  const stale = await runF1Kept({ store: r2Store(bucket), proxy: refused, now, clock: () => now, sleep: async () => {} });
  assert.ok(stale.failed?.length);
  // Any other refusal (the proxy's own error) a failure at once.
  const broken = await runF1Kept({ store: r2Store(bucket), proxy: async () => ({ error: 'archive 500' }), now, clock: () => now, sleep: async () => {} });
  assert.ok(broken.failed?.length);
  // Its time up: none read.
  assert.equal((await runF1Kept({ store: r2Store(bucket), proxy: async () => ({}), now, until: now, clock: () => now, sleep: async () => {} })).read, 0);
});

// Jay 11-25, the alert mails: Las Vegas's FP1 (11-20) has nothing in OpenF1 (no results), and
// every run three times an hour failed on it, mailing "F1 過去的賽段 一直失敗" for days.
test('a session OpenF1 has nothing for is waited for, then set aside for good, never a failure', async () => {
  const bucket = memoryBucket({ 'sports/f1/2026.json': { events: [ev(['2026-10-25T20:00Z', 'FP1'])] } });
  const asked = [];
  const empty = async url => (asked.push(url), { error: 'archive 401; openf1 no session_result' });
  const run = at => runF1Kept({ store: r2Store(bucket), proxy: empty, now: at, clock: () => at, sleep: async () => {} });
  const soon = await run(Date.parse('2026-10-26T04:00Z'));
  assert.equal(soon.failed, undefined);
  assert.equal(soon.none, undefined, 'not set aside yet: OpenF1 may still fill it');
  const late = await run(Date.parse('2026-10-30T04:00Z'));
  assert.equal(late.failed, undefined);
  assert.deepEqual(late.none, [f1SessionUrl('2026-10-25T20:00Z')]);
  asked.length = 0;
  const after = await run(Date.parse('2026-10-30T05:00Z'));
  assert.deepEqual(asked, [], 'never asked again');
  assert.equal(after.failed, undefined);
});

// Jay 12-06: F1's 數據 still the slowest tab (six Jolpica pages, the proxy turned away, the phone waiting).
test("F1's season results in one file for 數據, read at the app's own addresses; a page unread leaves the last", async () => {
  const { runF1Results, F1_RESULTS, f1ResultsUrl, f1PolesUrl } = await import('../builders/f1kept.js');
  const page = (offset, races) => ({ MRData: { total: '230', offset: String(offset), RaceTable: { season: '2026', Races: Array.from({ length: races }, (_, i) => ({ round: String(i + 1), Results: [] })) } } });
  const asked = [];
  const answers = new Map([[f1ResultsUrl(), page(0, 5)], [f1ResultsUrl(100), page(100, 5)], [f1ResultsUrl(200), page(200, 2)], [f1PolesUrl(), page(0, 12)]]);
  const proxy = async (url, trim) => (asked.push([url, trim]), answers.get(url) || null);
  const bucket = memoryBucket({});
  const store = r2Store(bucket);
  const t = Date.parse('2026-12-06T15:06Z');
  assert.deepEqual(await runF1Results({ store, proxy, now: t, sleep: async () => {} }), { results: 230, races: 12 });
  const kept = await store.json(F1_RESULTS);
  assert.equal(kept.at, t);
  assert.deepEqual(kept.pages.map(p => p.MRData.offset), ['0', '100', '200']);
  assert.equal(kept.poles.MRData.RaceTable.Races.length, 12);
  assert.ok(asked.every(([, trim]) => trim === 'jolpica-results'));
  // The app's addresses (Orbit Sports lib/leaders.mjs), so the proxy's cache is the same one.
  // (Checked where Orbit Sports is checked out beside this repo.)
  const fs = await import('node:fs');
  const at = new URL('../../Orbit-Sports/public/lib/leaders.mjs', import.meta.url);
  const app = fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : "f1ResultsUrl = (offset = 0) => `${JOLPICA}/current/results.json?limit=100${offset ? `&offset=${offset}` : ''}` f1PolesUrl = () => `${JOLPICA}/current/qualifying/1.json?limit=100`";
  assert.ok(app.includes("f1ResultsUrl = (offset = 0) => `${JOLPICA}/current/results.json?limit=100${offset ? `&offset=${offset}` : ''}`"));
  assert.ok(app.includes('f1PolesUrl = () => `${JOLPICA}/current/qualifying/1.json?limit=100`'));
  // A page turned away (asked twice): nothing written, the last file stands.
  answers.delete(f1ResultsUrl(200));
  assert.deepEqual(await runF1Results({ store, proxy, now: t + 3_600_000, sleep: async () => {} }), { unread: 'results 200', why: 'no answer' });
  assert.equal((await store.json(F1_RESULTS)).at, t);
});

// 12-07: Jolpica turned the run's fifth page away twice ("results 400"), so 數據's file was never written.
test("F1's season results: a page turned away twice is asked a third time, the pages spaced out", async () => {
  const { runF1Results, f1ResultsUrl, f1PolesUrl } = await import('../builders/f1kept.js');
  const page = offset => ({ MRData: { total: '150', offset: String(offset), RaceTable: { season: '2026', Races: [{ round: '1', Results: [] }] } } });
  let refused = 0;
  const proxy = async url => (url === f1ResultsUrl(100) && refused++ < 2 ? null : url === f1PolesUrl() ? page(0) : page(url === f1ResultsUrl() ? 0 : 100));
  const waits = [];
  const got = await runF1Results({ store: r2Store(memoryBucket({})), proxy, now: Date.parse('2026-12-07T12:06Z'), sleep: async ms => waits.push(ms) });
  assert.deepEqual(got, { results: 150, races: 2 });
  assert.deepEqual(waits, [1_500, 4_000, 10_000, 1_500]);
});
