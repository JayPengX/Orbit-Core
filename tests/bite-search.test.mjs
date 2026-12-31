// Bite's place search (bite-search.js): Transit's own answers, never where the person is, and never past its share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBiteSearch } from '../bite-search.js';
import { CAPS, resetMeter, usage } from '../transit.js';
import { fakeD1 } from './fake-d1.mjs';

const NOW = Date.parse('2027-01-06T04:00:00Z'), S = 'abcdefgh12', ID = 'ChIJdemoplace01';
const env = () => (resetMeter(), { GOOGLE_MAPS_KEY: 'k', STORE: fakeD1() });
function google() {
  const asked = [];
  return {
    asked,
    fetchFn: async (url, o = {}) => {
      asked.push({ url, body: o.body });
      if (url.includes(':autocomplete')) return Response.json({ suggestions: [{ placePrediction: { placeId: ID, structuredFormat: { mainText: { text: '示範高中' }, secondaryText: { text: '示範市示範區' } }, types: ['school'] } }] });
      if (url.includes(':searchText')) return Response.json({ places: [{ id: 'ChIJdemoplace02', displayName: { text: '示範高中站' }, formattedAddress: '300台灣示範市示範區示範里示範路No. 1號', location: { latitude: 24.5, longitude: 121.2 }, types: ['subway_station'] }] });
      return Response.json({ id: ID, location: { latitude: 24.51, longitude: 121.21 } });
    }
  };
}
const ask = (e, g, b, o = {}) => handleBiteSearch(new Request('https://example.com/bite/search', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }), e, {}, { fetchFn: g.fetchFn, now: NOW, cache: null, ...o });

test('places by name, best first, the ones with a position carrying it', async () => {
  const e = env(), g = google(), r = await ask(e, g, { q: '示範高中', s: S });
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual((await r.json()).items, [
    { id: ID, n: '示範高中', a: '示範市示範區', k: 'big' },
    { id: 'ChIJdemoplace02', n: '示範高中站', a: '示範市示範區示範路1號', at: [24.5, 121.2], k: 'rail' }
  ]);
  assert.ok(!g.asked.some(a => /locationBias|origin/.test(a.body)), 'no place of the person’s');
  const used = await usage(e, NOW);
  assert.deepEqual([used.biteSearch, used.autocomplete, used.textSearch], [1, 1, 1]);
});

test('one found without its position: asked for when it is chosen', async () => {
  const g = google();
  assert.deepEqual(await (await ask(env(), g, { id: ID, s: S })).json(), { at: [24.51, 121.21] });
  assert.match(g.asked[0].url, /sessionToken=abcdefgh12/);
});

test('its own share of the month, and nothing asked past it', async () => {
  const e = env();
  await e.STORE.prepare('CREATE TABLE IF NOT EXISTS meter (month TEXT NOT NULL, k TEXT NOT NULL, n REAL NOT NULL, PRIMARY KEY (month, k))').run();
  await e.STORE.prepare("INSERT INTO meter VALUES ('2027-01', 'biteSearch', ?)").bind(CAPS.biteSearch - 1).run();
  const g = google();
  assert.equal((await ask(e, g, { q: '示範高中', s: S })).status, 200);
  const n = g.asked.length;
  assert.equal((await ask(e, g, { q: '示範高中', s: S })).status, 429);
  assert.equal(g.asked.length, n);
  assert.ok(CAPS.biteSearch * 2 < CAPS.textSearch, 'most of it stays Transit’s');
});

test('nothing to look for, no key, no count or too many a minute: Google isn’t asked', async () => {
  const g = google();
  for (const b of ['', 'x', {}, { q: '示' }, { q: 3 }, { q: '示'.repeat(61) }]) assert.equal((await ask(env(), g, b)).status, 400);
  assert.equal((await ask(env(), g, { id: '../x', s: S })).status, 400);
  assert.equal((await ask({ STORE: fakeD1() }, g, { q: '示範', s: S })).status, 503);
  resetMeter();
  assert.equal((await ask({ GOOGLE_MAPS_KEY: 'k' }, g, { q: '示範', s: S })).status, 429);
  assert.equal((await ask(env(), g, { q: '示範', s: S }, { limited: () => true })).status, 429);
  assert.equal(g.asked.length, 0);
});
