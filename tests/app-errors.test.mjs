// The apps' own errors (app-errors.js, Jay 2026-12-07): sent by every page,
// grouped (the same app, words and place), counted, never a network drop or
// another site's script, scrubbed, limited, listed in the admin panel, and
// 處理好了 until it happens again on a newer kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest } from '../eco.js';
import { docStore, SCHEMA } from '../doc-store.js';
import { noise, groupKey, cleanError, appOf } from '../app-errors.js';
import { fakeD1 } from './fake-d1.mjs';

const T0 = Date.parse('2026-12-07T02:00:00Z');
function setup(ip = '9.9.9.9') {
  const DOCS = docStore();
  let clock = T0;
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
    readJsonBody: req => Promise.resolve(req.body),
    INVALID_BODY: Symbol('bad'),
    rateLimitResponse: async () => null,
    fsGet: DOCS.get,
    fsWrite: DOCS.write,
    fsDelete: DOCS.delete,
    fsList: DOCS.list,
    fsCollections: DOCS.collections,
    fsBatch: DOCS.batch,
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    upstreamFailed: e => {
      throw e;
    },
    now: () => clock
  };
  const env = { STORE: fakeD1(SCHEMA), ECO_TOKEN_SECRET: 'test-secret', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, ip, deps);
  const admin = async (action, extra = {}) => (await call({ op: 'admin', token: 'o'.repeat(40), action, ...extra })).data;
  return { call, admin, advance: ms => (clock += ms) };
}
const boom = (n = 1) => ({ message: `TypeError: Cannot read properties of undefined (reading 'score') at row ${1000 + n}`, where: 'https://orbit.jaypengx.com/Orbit-Core/kit/ui.mjs:120:9', stack: 'TypeError\n    at draw (https://orbit.jaypengx.com/Orbit-Core/kit/ui.mjs:120:9)', page: '/sports/?qt=secret-token#home' });

test('not ours: a dropped network, another site’s script, an extension, the resize loop', () => {
  for (const message of ['Script error.', 'Load failed', 'TypeError: Failed to fetch', 'AbortError: The user aborted a request.', 'ResizeObserver loop completed with undelivered notifications.', ''])
    assert.ok(noise({ message }), message);
  assert.ok(noise({ message: 'x is undefined', stack: 'at safari-web-extension://abc/x.js:1:1' }));
  assert.ok(!noise(boom()), 'our own bug is kept');
});

test('one group for the same bug, whatever its numbers; the address loses its query', () => {
  assert.equal(groupKey('match', boom(1)), groupKey('match', boom(2)));
  assert.notEqual(groupKey('match', boom(1)), groupKey('weather', boom(1)));
  assert.notEqual(groupKey('match', boom(1)), groupKey('match', { ...boom(1), stack: 'at f (https://x/kit/orbit.mjs:9:1)' }));
  assert.doesNotMatch(JSON.stringify(cleanError(boom())), /secret-token/);
  assert.equal(appOf('sports'), 'match', 'a page named by its address');
  assert.equal(appOf('match'), 'match');
  assert.equal(appOf('evil'), 'other');
});

test('sent by the pages, listed in the panel, counted; 處理好了 until it comes back on a newer kit', async () => {
  const t = setup();
  const send = (kit, errors) => t.call({ op: 'errors', app: 'sports', kit, ua: 'iPhone', errors });
  assert.equal((await send('k1', [boom(1), { message: 'Load failed' }])).data.kept, 1, 'the network drop is not kept');
  await send('k1', [boom(2)]);
  let list = await t.admin('app-errors');
  assert.equal(list.groups.length, 1);
  assert.equal(list.open, 1);
  const g = list.groups[0];
  assert.equal(g.app, 'match');
  assert.equal(g.n, 2);
  assert.equal(g.week, 2);
  assert.deepEqual(g.kits, ['k1']);
  assert.ok(!JSON.stringify(g).includes('secret-token'));

  await t.admin('app-errors-set', { id: g.id, solved: true });
  list = await t.admin('app-errors');
  assert.equal(list.open, 0, 'marked done');
  t.advance(60_000);
  await send('k1', [boom(3)]);
  assert.equal((await t.admin('app-errors')).open, 0, 'again on the same kit: still done (an old page)');
  t.advance(60_000);
  await send('k2', [boom(4)]);
  list = await t.admin('app-errors');
  assert.equal(list.open, 1, 'on a newer kit: back');
  assert.equal(list.groups[0].back, true);

  await t.admin('app-errors-set', { id: g.id, drop: true });
  assert.equal((await t.admin('app-errors')).groups.length, 0);
});

test('one address can’t flood it', async () => {
  const t = setup('8.8.4.4');
  let kept = 0;
  for (let i = 0; i < 40; i++) kept += (await t.call({ op: 'errors', app: 'weather', kit: 'k', errors: [{ message: `Error ${i}abc`, where: `a.js:${i}` }] })).data.kept;
  assert.equal(kept, 30);
  assert.equal((await t.call({ op: 'errors', app: 'weather', errors: Array.from({ length: 20 }, (_, i) => ({ message: `E${i}x` })) })).status, 200);
});
