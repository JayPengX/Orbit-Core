// 開發版's switch read before Orbit opens anything (eco.js ecoBuild), and the account's settings saved
// from any app, the live one or not (ecoSettings): Jay 12-18, Weather installed on its own stayed on
// Stable, and a notice switch moved in one app reached the others minutes later.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest, WALLET_COLLECTION, BUILD_SETTING, OPEN_SETTINGS, walletOpenParts } from '../eco.js';
import { REFRESH_MS } from '../orbit-token.js';
import { newPass as viaMail } from './new-pass.mjs';

function setup() {
  const store = new Map();
  let clock = 1_700_000_000_000;
  let n = 0;
  let codeN = 0;
  const key = (c, id) => `${c}/${id}`;
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
    upstreamFailed: error => ({ status: 502, data: { error: { code: 'UPSTREAM_FAILED', message: error.message } } }),
    readJsonBody: req => Promise.resolve(req.body),
    INVALID_BODY: Symbol('bad'),
    rateLimitResponse: async () => null,
    fsGet: async (env, c, id) => {
      const d = store.get(key(c, id));
      return d ? { exists: true, ...d } : { exists: false, payload: '', updateTime: '' };
    },
    fsWrite: async (env, c, id, payload, pre) => {
      const had = store.get(key(c, id));
      if (pre?.exists === false && had) throw Object.assign(new Error('exists'), { precondition: true });
      if (pre?.updateTime && had?.updateTime !== pre.updateTime) throw Object.assign(new Error('stale'), { precondition: true });
      const d = { payload, updateTime: `u${++n}` };
      store.set(key(c, id), d);
      return { updateTime: d.updateTime };
    },
    fsDelete: async (env, c, id) => void store.delete(key(c, id)),
    fsList: async (env, c) =>
      [...store.entries()].filter(([k]) => k.startsWith(`${c}/`)).map(([k, d]) => ({ id: k.slice(c.length + 1), payload: d.payload, updateTime: d.updateTime })),
    fsCollections: async () => [...new Set([...store.keys()].map(k => k.split('/')[0]))],
    fsBatch: async (env, writes) => {
      for (const w of writes) {
        if (w.delete) store.delete(key(...w.delete));
        else store.set(key(w.update[0], w.update[1]), { payload: w.update[2], updateTime: `u${++n}` });
      }
    },
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 5 + i * 11) % 32]).join('');
    },
    now: () => (clock += 1000)
  };
  const puts = [];
  const env = { DATA: { put: async (k, v) => void puts.push(k) }, puts, STORE: {}, ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on', PASS_MAIL: 'on', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = (method, query = '', body, cf) => handleEcoRequest({ method, url: `https://w/eco${query}`, body, ...(cf ? { cf } : {}) }, env, {}, '1.1.1.1', deps);
  const qt = token => `?qt=${encodeURIComponent(token)}`;
  return { store, deps, env, call, qt, advance: ms => (clock += ms) };
}

async function newPass(t, app = 'weather') {
  const made = await viaMail(b => t.call('POST', '', b), t.deps, app);
  assert.equal(made.status, 200);
  return made.data;
}
const wallet = t => JSON.parse([...t.store.entries()].find(([k]) => k.startsWith(`${WALLET_COLLECTION}/`))[1].payload);

test('the switch is read with the refresh token, which stays as it was: nothing renewed, nothing written', async () => {
  const t = setup();
  const a = await newPass(t);
  const before = [...t.store.entries()].find(([k]) => k.startsWith(`${WALLET_COLLECTION}/`))[1].updateTime;
  const none = await t.call('POST', '', { op: 'build', refresh: a.refresh });
  assert.equal(none.status, 200);
  assert.deepEqual(none.data, { build: '', round: 0, t: 0 });
  assert.equal(none.data.refresh, undefined);
  assert.equal([...t.store.entries()].find(([k]) => k.startsWith(`${WALLET_COLLECTION}/`))[1].updateTime, before);
  assert.equal((await t.call('POST', '', { op: 'build', refresh: 'nope' })).status, 401);
  assert.equal((await t.call('POST', '', { op: 'build', refresh: a.token })).status, 401);
});

test('a switch saved in a quiet app (another place opened it since) still goes up, and the switch reads back', async () => {
  const t = setup();
  const a = await newPass(t, 'match');
  // (Sports opened on a second device: this one is quiet, and its PATCH is refused.)
  const other = await t.call('POST', '?app=match', { op: 'login', passcode: a.passcode });
  assert.equal(other.status, 200);
  const refused = await t.call('PATCH', `${t.qt(a.token)}&app=match`, { wallet: { settings: { notify: { value: { on: false, off: [] }, t: 5 } } } });
  assert.equal(refused.data.error.code, 'ECO_SESSION_MOVED');
  const saved = await t.call('POST', '', { op: 'settings', refresh: a.refresh, settings: { notify: { value: { on: false, off: [] }, t: 5 }, [BUILD_SETTING]: { value: 'development#3', t: 6 } } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.wallet.settings.notify, { value: { on: false, off: [] }, t: 5 });
  assert.ok(saved.data.walletTime);
  const read = await t.call('POST', '', { op: 'build', refresh: other.data.refresh });
  assert.deepEqual(read.data, { build: 'development', round: 3, t: 6 });
  // (Newest wins: an older one changes nothing.)
  await t.call('POST', '', { op: 'settings', refresh: a.refresh, settings: { [BUILD_SETTING]: { value: '', t: 4 } } });
  assert.equal(wallet(t).settings[BUILD_SETTING].value, 'development#3');
  // (Only settings: entries, figures and data never ride along.)
  const sneak = await t.call('POST', '', { op: 'settings', refresh: a.refresh, entries: [{ id: 'x', amount: 1e9 }], snap: { stock: { cash: 1e9, t: 9 } } });
  assert.equal(sneak.status, 400);
  assert.equal(wallet(t).snap?.stock?.cash ?? 0, 0);
  // (The wallet the device already holds isn't sent again.)
  const same = await t.call('POST', '', { op: 'settings', refresh: a.refresh, settings: { x: { value: 1, t: 7 } }, w: 'nope' });
  const again = await t.call('POST', '', { op: 'settings', refresh: a.refresh, settings: { x: { value: 1, t: 7 } }, w: same.data.walletTime });
  assert.equal(again.data.same, true);
  assert.equal(again.data.wallet, undefined);
});

test('a refresh token signed out (every device out, a new generation) or run out reads and saves nothing', async () => {
  const t = setup();
  const a = await newPass(t);
  t.advance(REFRESH_MS + 1000);
  assert.equal((await t.call('POST', '', { op: 'build', refresh: a.refresh })).status, 401);
  assert.equal((await t.call('POST', '', { op: 'settings', refresh: a.refresh, settings: { x: { value: 1, t: 1 } } })).status, 401);
});

test('the switch stays open: the sweep that locks the settings leaves it, and one an older kit locked reads as not known', async () => {
  assert.ok(OPEN_SETTINGS.has(BUILD_SETTING));
  assert.equal(walletOpenParts({ settings: { [BUILD_SETTING]: { value: 'development#1', t: 1 } } }), false);
  assert.equal(walletOpenParts({ settings: { notify: { value: {}, t: 1 } } }), true);
  const t = setup();
  const a = await newPass(t);
  const w = wallet(t);
  w.settings = { ...w.settings, [BUILD_SETTING]: { t: 3, e: 'e1:v:aa:bb' } };
  const k = [...t.store.keys()].find(x => x.startsWith(`${WALLET_COLLECTION}/`));
  t.store.set(k, { ...t.store.get(k), payload: JSON.stringify(w) });
  assert.deepEqual((await t.call('POST', '', { op: 'build', refresh: a.refresh })).data, { build: null, round: 0, t: 3 });
});

test('the kit locks every setting but the switch (kit vault.mjs OPEN_SETTINGS, the same list)', async () => {
  const V = await import('../kit/vault.mjs');
  assert.deepEqual([...V.OPEN_SETTINGS], [...OPEN_SETTINGS]);
});
