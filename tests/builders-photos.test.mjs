import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plNames, runPhotos, jobsOf, PHOTO_JOBS, sameNameish } from '../builders/photos.js';

test("the Premier League's players under each name ESPN may use, trialists left out", () => {
  const list = [
    { name: { display: 'Trialist 1', first: 'Trialist', last: '1' }, altIds: { opta: 'p244719' } },
    { name: { display: 'Max Aarons', first: 'Max', middle: 'James', last: 'Aarons' }, altIds: { opta: 'p232980' } },
    { name: { display: 'Gabriel', first: 'Gabriel', last: 'dos Santos Magalhães' }, altIds: { opta: 'p226597' } },
    { name: { display: 'Gabriel', first: 'Gabriel', last: 'Jesus' }, altIds: { opta: 'p205651' } },
    { name: { display: 'No Id' }, altIds: {} }
  ];
  assert.deepEqual(plNames(list), [['Max Aarons', 232980], ['Max James Aarons', 232980], ['Gabriel dos Santos Magalhães', 226597], ['Gabriel Magalhães', 226597], ['Gabriel Jesus', 205651]]);
});

test('two players with one name: the one at a club in the league this season', () => {
  const list = [
    { name: { display: 'Ben Davies', first: 'Ben', last: 'Davies' }, altIds: { opta: 'p1' }, currentTeam: { name: 'Rangers' } },
    { name: { display: 'Ben Davies', first: 'Ben', last: 'Davies' }, altIds: { opta: 'p2' }, currentTeam: { name: 'Tottenham Hotspur' } }
  ];
  assert.deepEqual(plNames(list, new Set(['Tottenham Hotspur'])), [['Ben Davies', 2]]);
  assert.deepEqual(plNames(list), []);
});

// Jay 12-13: FotMob locked its API; its faces' lists are no longer built.
test('the photo lists are the leagues\' own and the cutouts, none from FotMob', () => {
  assert.deepEqual(PHOTO_JOBS, ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1', 'mls', 'cutouts:names']);
});

test('the photo lists in turn: a few a day, every one about weekly; a list unread keeps the last', async () => {
  assert.equal(new Set(Array.from({ length: Math.ceil(PHOTO_JOBS.length / 4) }, (_, d) => jobsOf(d * 86_400_000)).flat()).size, PHOTO_JOBS.length);
  assert.ok(PHOTO_JOBS.length / 4 <= 7);
  const { r2Store } = await import('../builders/store.js');
  const { memoryBucket } = await import('./fixtures/bucket.mjs');
  const store = r2Store(memoryBucket({ 'sports/laliga/photos.json': { built: 'x', players: [['Kept', 'u']] } }));
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 500 });
  try {
    const done = await runPhotos({ store, proxy: async () => null, jobs: ['laliga'], now: Date.parse('2026-10-13T18:17:00Z') });
    assert.equal(done.laliga, 'kept');
    assert.deepEqual((await store.json('sports/laliga/photos.json')).players, [['Kept', 'u']]);
  } finally {
    globalThis.fetch = real;
  }
});

test('a name ESPN spells otherwise is the same player when one fits the other', () => {
  assert.ok(sameNameish('pio esposito', 'francesco pio esposito'));
  assert.ok(sameNameish('matt edwards', 'matthew edwards'));
  assert.ok(sameNameish('bremer', 'gleison bremer'));
  assert.ok(sameNameish('laurtaro giaccone', 'lautaro giaccone'));
  assert.ok(!sameNameish('riccardo radu', 'dragusin radu'));
  assert.ok(!sameNameish('ben davies', 'tom davies'));
});
