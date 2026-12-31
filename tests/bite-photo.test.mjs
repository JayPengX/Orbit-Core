// Bite's shop photos (bite-photo.js): the very shop's photo or none, and never one past the month's cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askOf, cidOf, handleBitePhoto } from '../bite-photo.js';
import { CAPS, resetMeter, usage } from '../transit.js';
import { fakeD1 } from './fake-d1.mjs';

const NOW = Date.parse('2027-01-06T04:00:00Z');
const placeId = cid => {
  const b = Buffer.alloc(20);
  b.set([0x0a, 0x12, 0x09]);
  b.writeBigUInt64LE(0x346e0000deadbeefn, 3);
  b[11] = 0x11;
  b.writeBigUInt64LE(cid, 12);
  return b.toString('base64url');
};
const CID = 12345678901234567890n;
const shop = { id: CID.toString(36), n: '示範牛肉麵', at: [24.5, 121.5] };
const env = () => (resetMeter(), { GOOGLE_MAPS_KEY: 'k', STORE: fakeD1() });
const post = b => new Request('https://example.com/bite/photo', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) });
function google({ ids = [placeId(7n), placeId(CID)], photos = [{ name: `places/${placeId(CID)}/photos/abc`, authorAttributions: [{ displayName: '示範客人', uri: 'https://maps.google.com/maps/contrib/1' }] }], uri = 'https://lh3.googleusercontent.com/x', type = 'image/jpeg', fail = '' } = {}) {
  const asked = [];
  const say = b => Response.json(b);
  return {
    asked,
    fetchFn: async (url, o = {}) => {
      asked.push({ url, ...o });
      if (fail && url.includes(fail)) return new Response('', { status: 403 });
      if (url.endsWith(':searchText')) return say({ places: ids.map(id => ({ id })) });
      if (url.includes('/media?')) return say({ photoUri: uri });
      if (url.startsWith('https://places.')) return say({ photos });
      return new Response('jpg', { headers: { 'Content-Type': type } });
    }
  };
}
const ask = (e, g, b = shop, o = {}) => handleBitePhoto(post(b), e, {}, { fetchFn: g.fetchFn, now: NOW, ...o });

test('a place id gives the shop’s number', () => {
  // (Google's own example place, its Sydney office.)
  assert.equal(cidOf('ChIJN1t_tDeuEmsRUsoyG83frY4'), 10281119596374313554n.toString(36));
  assert.equal(cidOf(placeId(CID)), CID.toString(36));
  for (const x of ['', null, 'EicxMyBNYXJrZXQgU3Q', 'ChIJshort']) assert.equal(cidOf(x), '');
});

test('the shop’s own photo, its author, and only the free fields asked', async () => {
  const e = env(), g = google(), r = await ask(e, g);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'jpg');
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(JSON.parse(decodeURIComponent(r.headers.get('X-Photo-By'))), ['示範客人', 'https://maps.google.com/maps/contrib/1']);
  assert.deepEqual(g.asked.map(a => a.headers?.['X-Goog-FieldMask']), ['places.id', 'photos', undefined, undefined]);
  assert.equal(g.asked[3].headers, undefined, 'the key stays with the API');
  assert.equal((await usage(e, NOW)).bitePhotos, 1);
});

test('another shop of the same name is no photo, and costs nothing', async () => {
  const e = env(), g = google({ ids: [placeId(7n)] }), r = await ask(e, g);
  assert.equal(r.status, 404);
  assert.equal(g.asked.length, 1);
  assert.equal((await usage(e, NOW)).bitePhotos, 0);
});

test('no photo, a refusal, or something not a picture says so', async () => {
  assert.equal((await ask(env(), google({ photos: [] }))).status, 404);
  for (const o of [{ fail: ':searchText' }, { fail: '/media?' }, { uri: 'https://example.com/x' }, { type: 'text/html' }]) assert.equal((await ask(env(), google(o))).status, 502, JSON.stringify(o));
});

test('it stops at the month’s cap, however many ask at once', async () => {
  const e = env();
  await e.STORE.prepare('CREATE TABLE IF NOT EXISTS meter (month TEXT NOT NULL, k TEXT NOT NULL, n REAL NOT NULL, PRIMARY KEY (month, k))').run();
  // (Another isolate's count, which this one hasn't seen.)
  await e.STORE.prepare("INSERT INTO meter VALUES ('2027-01', 'bitePhotos', ?)").bind(CAPS.bitePhotos - 2).run();
  const g = google();
  const all = [];
  for (let i = 0; i < 5; i++) all.push((await ask(e, g)).status);
  assert.deepEqual(all, [200, 200, 429, 429, 429]);
  assert.equal(g.asked.filter(a => a.url.includes('/media?')).length, 2);
  assert.ok(CAPS.bitePhotos < 1000);
  const many = env(), h = google();
  await many.STORE.prepare('CREATE TABLE IF NOT EXISTS meter (month TEXT NOT NULL, k TEXT NOT NULL, n REAL NOT NULL, PRIMARY KEY (month, k))').run();
  await many.STORE.prepare("INSERT INTO meter VALUES ('2027-01', 'bitePhotos', ?)").bind(CAPS.bitePhotos - 3).run();
  await Promise.all(Array.from({ length: 8 }, () => ask(many, h)));
  assert.ok(h.asked.filter(a => a.url.includes('/media?')).length <= 3);
});

test('without the count (D1 failing or none), the key, or a real shop: nothing is asked of a photo', async () => {
  for (const [e, status] of [[{ ...env(), STORE: undefined }, 429], [{ ...env(), STORE: { prepare: () => { throw new Error('down'); } } }, 429], [{ STORE: fakeD1() }, 503]]) {
    resetMeter();
    const g = google();
    assert.equal((await ask(e, g)).status, status);
    assert.equal(g.asked.filter(a => !a.url.endsWith(':searchText')).length, 0);
  }
  const g = google();
  for (const b of ['', 'x', {}, { ...shop, id: 'A-1' }, { ...shop, n: '' }, { ...shop, at: [35, 139] }, { ...shop, at: null }]) assert.equal((await ask(env(), g, b)).status, 400);
  assert.equal((await ask(env(), g, shop, { limited: () => true })).status, 429);
  assert.equal(g.asked.length, 0);
  assert.equal(askOf(shop).id, shop.id);
});
