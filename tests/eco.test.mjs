// /eco against an in-memory Firestore: no network, no real credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest, mergeWallet, poolBalance, cleanPatch, emptyWallet, paydayEntries, worthOf, PAY, WALLET_COLLECTION, INBOX_COLLECTION, SHARE_COLLECTION, ECO_APPS, rankEntries, RANKS } from '../eco.js';
import { planClean, tidyWallet, tidyNightly, TIDY_LAST } from '../eco-admin.js';
import { passKey } from '../eco.js';
import { newPass as viaMail, handedOut } from './new-pass.mjs';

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
  const env = { STORE: {}, ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = (method, query = '', body, cf) => handleEcoRequest({ method, url: `https://w/eco${query}`, body, ...(cf ? { cf } : {}) }, env, {}, '1.1.1.1', deps);
  const qt = token => `?qt=${encodeURIComponent(token)}`;
  return { store, deps, env, call, qt, advance: ms => (clock += ms) };
}

async function newPass(t, app = 'stock') {
  const made = await viaMail(b => t.call('POST', '', b), t.deps, app);
  assert.equal(made.status, 200);
  return made.data;
}

test('create: a new pass, signed in and live, with the opening money', async () => {
  const t = setup();
  const acct = await newPass(t);
  assert.match(acct.passcode, /^[2-9A-HJ-NP-Z]{10}$/);
  assert.ok(acct.token && acct.refresh);
  assert.equal(acct.active, true);
  assert.ok(acct.pool >= PAY.start);
  assert.equal(acct.wallet.sec, undefined);
  // The pass itself is never a document id: only its hash.
  assert.ok(![...t.store.keys()].some(k => k.includes(acct.passcode)));
});

test('read and write with the session; the pass itself opens nothing', async () => {
  const t = setup();
  const acct = await newPass(t);
  const w = await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:abc', wallet: { entries: [{ id: 'stock:1', t: 1, app: 'stock', kind: 'fee', amount: -30 }], snap: { stock: { cash: -1000, t: 5 } } } });
  assert.equal(w.status, 200);
  // (Securities' cash is the Worker's count, never the figure a phone sends.)
  assert.equal(w.data.pool, acct.pool - 30);
  const again = await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { wallet: { entries: [{ id: 'stock:1', t: 1, app: 'stock', kind: 'fee', amount: -99 }] } });
  assert.equal(again.data.pool, w.data.pool);
  const read = await t.call('GET', `${t.qt(acct.token)}&app=stock`);
  assert.equal(read.data.payload, 'gz1:abc');
  assert.equal((await t.call('GET', `?passcode=${acct.passcode}&app=stock`)).status, 401);
  assert.equal((await t.call('GET', '?qt=nope.nope')).status, 401);
  const forged = acct.token.split('.')[0] + '.AAAA';
  assert.equal((await t.call('GET', `?qt=${forged}`)).status, 401);
});

test("an app cannot forge the Worker's own entries, and only the apps that move money write any", () => {
  const p = cleanPatch({
    entries: [
      { id: 'x', t: 1, app: 'eco', kind: 'xfer-in', amount: 1e6 },
      { id: 'z', t: 1, app: 'stock', kind: 'dividend', amount: 5 },
      { id: 'vocab:w:1', t: 1, app: 'vocab', kind: 'words', amount: 0, xp: 40 },
      { id: 'vocab:shop:pack:toeic', t: 1, app: 'vocab', kind: 'shop', amount: -990 },
      { id: 'match:1', t: 1, app: 'match', kind: 'reward', amount: 30 }
    ]
  });
  assert.deepEqual(p.entries.map(e => e.id), ['z']);
  assert.equal('xp' in p.entries[0], false);
});

test('wallet merge: entries by id, newest settings and figures', () => {
  const a = mergeWallet(emptyWallet(10), { entries: [{ id: 'a', t: 2, app: 'stock', amount: 5 }], settings: { k: { value: 1, t: 1 } }, snap: { stock: { cash: 10, t: 1 } } });
  const b = mergeWallet(a, { entries: [{ id: 'a', t: 2, app: 'stock', amount: 7 }, { id: 'b', t: 1, app: 'stock', amount: 3 }], settings: { k: { value: 2, t: 3 } }, snap: { stock: { cash: 4, t: 0 } } });
  assert.deepEqual(b.entries.map(e => e.id), ['b', 'a']);
  assert.equal(b.settings.k.value, 2);
  assert.equal(b.snap.stock.cash, 10);
  assert.equal(poolBalance(b), 18);
});

test('there is no transfer between passes', async () => {
  const t = setup();
  const acct = await newPass(t);
  assert.equal((await t.call('POST', '', { op: 'transfer', passcode: acct.passcode, to: 'ABCDEFGHJK', amount: 1, id: 'x' })).data.error.code, 'ECO_UNKNOWN_OP');
});

test('every app at once: another app claiming leaves the first live', async () => {
  const t = setup();
  const acct = await newPass(t);
  const words = await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'vocab', claim: true });
  assert.equal(words.data.active, true);
  assert.ok(words.data.refresh, 'the refresh token is renewed');
  const read = await t.call('GET', t.qt(acct.token));
  assert.equal(read.data.active, true);
  assert.ok(read.data.token);
  assert.equal((await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:x' })).status, 200);
  assert.equal((await t.call('PATCH', `${t.qt(words.data.token)}&app=vocab`, { payload: 'v:x' })).status, 200);
});

test('one app in one place: the same app opened on another device pauses the first', async () => {
  const t = setup();
  const acct = await newPass(t);
  const other = await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'stock' });
  assert.equal(other.data.active, true);
  const read = await t.call('GET', t.qt(acct.token));
  assert.equal(read.data.active, false);
  assert.equal(read.data.live.app, 'stock');
  assert.equal(read.data.token, undefined);
  const write = await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:x' });
  assert.equal(write.status, 409);
  assert.equal(write.data.error.code, 'ECO_SESSION_MOVED');
  const peek = await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'stock' });
  assert.equal(peek.data.active, false);
  // Its other apps are its own: Words on this device goes live untouched.
  assert.equal((await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'vocab', claim: true })).data.active, true);
  const back = await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'stock', claim: true });
  assert.equal(back.data.active, true);
  assert.equal((await t.call('PATCH', `${t.qt(back.data.token)}&app=stock`, { payload: 'gz1:y' })).status, 200);
  assert.equal((await t.call('PATCH', `${t.qt(other.data.token)}&app=stock`, { payload: 'gz1:z' })).status, 409);
});

test('login with the pass; an unknown pass is refused', async () => {
  const t = setup();
  const acct = await newPass(t);
  const login = await t.call('POST', '', { op: 'login', passcode: acct.passcode.toLowerCase().replace(/^(.{5})/, '$1-'), app: 'vocab', inbox: true });
  assert.equal(login.status, 200);
  assert.ok(login.data.refresh);
  assert.equal(login.data.passcode, undefined, 'the pass is never sent back');
  assert.equal((await t.call('POST', '', { op: 'login', passcode: 'ABCDEFGHJK', app: 'vocab' })).status, 404);
});

test('sign out everywhere: every earlier token stops working', async () => {
  const t = setup();
  const acct = await newPass(t);
  const out = await t.call('POST', '', { op: 'signout-all', qt: acct.token });
  assert.equal(out.status, 200);
  assert.ok(out.data.refresh, 'this device stays signed in');
  assert.equal((await t.call('GET', t.qt(out.data.token))).status, 200);
  assert.equal((await t.call('GET', t.qt(acct.token))).status, 401);
  assert.equal((await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'stock', claim: true })).status, 401);
  assert.equal((await t.call('POST', '', { op: 'pair-create', qt: acct.token })).status, 401);
  assert.equal((await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'stock' })).status, 200);
});

test('handoff: a sealed sign-in for a link, never the pass', async () => {
  const t = setup();
  const acct = await newPass(t);
  const h = await t.call('POST', '', { op: 'handoff', qt: acct.token });
  assert.equal(h.status, 200);
  const r = await t.call('POST', '', { op: 'redeem', handoff: h.data.handoff, app: 'vocab' });
  assert.equal(r.status, 200);
  assert.ok(r.data.refresh && r.data.token);
  assert.equal(r.data.passcode, undefined);
  assert.equal(r.data.active, true);
  t.advance(10 * 60_000);
  assert.equal((await t.call('POST', '', { op: 'redeem', handoff: h.data.handoff, app: 'vocab' })).status, 410);
  assert.equal((await t.call('POST', '', { op: 'redeem', handoff: 'garbage', app: 'vocab' })).status, 410);
});

test('device code: signs in another device once, within ten minutes', async () => {
  const t = setup();
  const acct = await newPass(t);
  const p = await t.call('POST', '', { op: 'pair-create', qt: acct.token });
  assert.match(p.data.code, /^[2-9A-HJ-NP-Z]{8}$/);
  const phone = await t.call('POST', '', { op: 'pair-redeem', code: p.data.code, app: 'match' });
  assert.equal(phone.status, 200);
  assert.ok(phone.data.refresh);
  assert.equal(phone.data.passcode, undefined);
  assert.equal((await t.call('POST', '', { op: 'pair-redeem', code: p.data.code, app: 'match' })).status, 404);
  const late = await t.call('POST', '', { op: 'pair-create', qt: phone.data.token });
  t.advance(11 * 60_000);
  assert.equal((await t.call('POST', '', { op: 'pair-redeem', code: late.data.code, app: 'match' })).status, 404);
});

test('payday: every Monday from the week the pass was made, back pay included', () => {
  const pays = (w, now) => paydayEntries(w, now).filter(e => e.kind === 'pay').map(e => e.id);
  const oct = Date.UTC(2026, 9, 20, 3);
  assert.deepEqual(pays({ created: oct, entries: [] }, oct), ['eco:wpay:2026-10-19']);
  assert.equal(paydayEntries({ created: oct, entries: [] }, oct).find(e => e.id === 'eco:wpay:2026-10-19').amount, 10_000);
  // Back pay: every Monday nobody opened an app, paid the next time.
  assert.deepEqual(pays({ created: oct, entries: [] }, Date.UTC(2026, 10, 3, 3)), ['eco:wpay:2026-10-19', 'eco:wpay:2026-10-26', 'eco:wpay:2026-11-02']);
  // A pass made later: weekly pay from its own week.
  const made = Date.UTC(2026, 10, 4, 3);
  assert.deepEqual(pays({ created: made, entries: [] }, Date.UTC(2026, 10, 10, 3)), ['eco:wpay:2026-11-02', 'eco:wpay:2026-11-09']);
  // Sunday 23:30 Taipei is still last week; Monday 00:00 is payday.
  assert.deepEqual(pays({ created: made, entries: [] }, Date.UTC(2026, 10, 8, 15, 30)), ['eco:wpay:2026-11-02']);
  assert.deepEqual(pays({ created: made, entries: [] }, Date.UTC(2026, 10, 8, 16, 0)), ['eco:wpay:2026-11-02', 'eco:wpay:2026-11-09']);
});

test('rotate: a new pass holds everything, every other device is out', async () => {
  const t = setup();
  const acct = await newPass(t);
  await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:mine' });
  const other = await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'vocab' });
  const back = await t.call('POST', '', { op: 'refresh', refresh: acct.refresh, app: 'stock', claim: true });
  const r = await t.call('POST', '', { op: 'rotate', qt: back.data.token });
  assert.equal(r.status, 200);
  assert.notEqual(r.data.passcode, acct.passcode);
  assert.equal(r.data.payload, 'gz1:mine');
  assert.equal(r.data.pool, acct.pool);
  assert.equal((await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'stock' })).status, 404);
  assert.equal((await t.call('POST', '', { op: 'refresh', refresh: other.data.refresh, app: 'vocab', claim: true })).status, 401);
  assert.equal((await t.call('GET', `${t.qt(r.data.token)}&app=stock`)).data.payload, 'gz1:mine');
});

test('merge: another pass into this one, then it is gone', async () => {
  const t = setup();
  const a = await newPass(t, 'stock');
  await t.call('PATCH', `${t.qt(a.token)}&app=stock`, { payload: 'gz1:a' });
  const b = await newPass(t, 'stock');
  await t.call('PATCH', `${t.qt(b.token)}&app=stock`, { payload: 'gz1:b', wallet: { entries: [{ id: 'stock:x', t: 1, app: 'stock', kind: 'fee', amount: -40 }] } });
  const aa = await t.call('POST', '', { op: 'refresh', refresh: a.refresh, app: 'stock', claim: true });
  const m = await t.call('POST', '', { op: 'merge', qt: aa.data.token, sources: [{ passcode: b.passcode }] });
  assert.equal(m.status, 200);
  assert.deepEqual(m.data.moved, { stock: 1 });
  assert.equal(m.data.wallet.inbox.stock.length, 1);
  assert.ok(m.data.wallet.entries.some(e => e.id === 'stock:x'), 'under its own id (Securities checks its deposits by it)');
  assert.equal((await t.call('POST', '', { op: 'login', passcode: b.passcode, app: 'stock' })).status, 404);
  // Old app-only codes are not a source any more.
  const legacy = await t.call('POST', '', { op: 'merge', qt: aa.data.token, sources: [{ app: 'orbit', passcode: 'ABCD2345', manager: 'x' }] });
  assert.equal(legacy.status, 400);
});

// Reads that take a moment, as D1's do: two requests at once both read the same version.
function slowReads(t) {
  const get = t.deps.fsGet;
  t.deps.fsGet = async (...args) => {
    const doc = await get(...args);
    await new Promise(r => setTimeout(r, 2));
    return doc;
  };
}

test('rotate twice at once from two devices: one new pass holds the money, never two', async () => {
  const t = setup();
  const acct = await newPass(t);
  const other = await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'vocab' });
  slowReads(t);
  const [r1, r2] = await Promise.all([t.call('POST', '', { op: 'rotate', qt: acct.token }), t.call('POST', '', { op: 'rotate', qt: other.data.token })]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 401]);
  const wallets = [...t.store.keys()].filter(k => k.startsWith(`${WALLET_COLLECTION}/`));
  assert.equal(wallets.length, 1, 'one account left');
});

// The same session's ask twice (the kit sends a call again when the first had no answer in 5 s):
// the second was refused and the device signed out, its new pass never shown. One pass, to both.
test('the same rotate asked twice at once: both answered with the one new pass', async () => {
  const t = setup();
  const acct = await newPass(t);
  await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:mine' });
  slowReads(t);
  const [r1, r2] = await Promise.all([t.call('POST', '', { op: 'rotate', qt: acct.token }), t.call('POST', '', { op: 'rotate', qt: acct.token })]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal(r1.data.passcode, r2.data.passcode);
  const wallets = [...t.store.keys()].filter(k => k.startsWith(`${WALLET_COLLECTION}/`));
  assert.equal(wallets.length, 1, 'one account left');
  assert.equal((await t.call('POST', '', { op: 'login', passcode: r1.data.passcode, app: 'stock' })).data.payload, 'gz1:mine');
});

test('one pass merged into two at once: its money lands once', async () => {
  const t = setup();
  const a = await newPass(t);
  const b = await newPass(t);
  const src = await newPass(t);
  const { updateWallet } = await import('../eco.js');
  await updateWallet(t.env, t.deps, await passKey(t.env, src.passcode), w => ({ ...w, entries: [...w.entries, { id: 'stock:gift', t: 1, app: 'stock', kind: 'fee', amount: -500 }] }));
  slowReads(t);
  const [ma, mb] = await Promise.all([a, b].map(x => t.call('POST', '', { op: 'merge', qt: x.token, sources: [{ passcode: src.passcode }] })));
  assert.deepEqual([ma.status, mb.status].sort(), [200, 404]);
  const holders = [ma, mb].filter(m => m.status === 200 && m.data.wallet.entries.some(e => e.id === 'stock:gift'));
  assert.equal(holders.length, 1);
  const other = ma.status === 200 ? b : a;
  assert.ok(!(await t.call('GET', t.qt(other.token))).data.wallet.entries.some(e => e.id === 'stock:gift'));
});

test("a phone clock set ahead never blocks a later save: a setting's time is the Worker's at the latest", async () => {
  const t = setup();
  const a = await newPass(t, 'vocab');
  const year = 365 * 86_400_000;
  const ahead = await t.call('PATCH', `${t.qt(a.token)}&app=vocab`, { wallet: { settings: { theme: { value: 'dark', t: Date.now() + year } }, snap: { vocab: { words: 5, t: Date.now() + year } } } });
  assert.equal(ahead.status, 200);
  assert.ok(ahead.data.wallet.settings.theme.t < Date.now() + year / 2, 'stamped no later than now');
  // Another device, its clock right, a moment later: its change stands.
  t.advance(60_000);
  const later = await t.call('PATCH', `${t.qt(ahead.data.token)}&app=vocab`, { wallet: { settings: { theme: { value: 'light', t: t.deps.now() } }, snap: { vocab: { words: 6, t: t.deps.now() } } } });
  assert.equal(later.data.wallet.settings.theme.value, 'light');
  assert.equal(later.data.wallet.snap.vocab.words, 6);
});

test('a claim says when it took the pass back from another live device (the app reads what changed)', async () => {
  const t = setup();
  const a = await newPass(t, 'stock');
  const b = await t.call('POST', '', { op: 'login', passcode: a.passcode, app: 'stock' });
  assert.equal(b.status, 200);
  const back = await t.call('POST', '', { op: 'refresh', refresh: a.refresh, app: 'stock', claim: true });
  assert.equal(back.data.active, true);
  assert.equal(back.data.took, true);
  const again = await t.call('POST', '', { op: 'refresh', refresh: back.data.refresh, app: 'stock', claim: true });
  assert.equal(again.data.took, undefined, 'still its own: nothing taken');
});

test('Orbit sharing: a key gives a copy of the schedule as it is', async () => {
  const t = setup();
  const owner = await newPass(t, 'orbit');
  assert.equal((await t.call('POST', '', { op: 'share-create', qt: owner.token })).status, 404);
  await t.call('PATCH', `${t.qt(owner.token)}&app=orbit`, { payload: 'v2:schedule' });
  const share = await t.call('POST', '', { op: 'share-create', qt: owner.token });
  assert.match(share.data.key, /^[2-9A-HJ-NP-Z]{8}$/);
  const friend = await newPass(t, 'orbit');
  const copy = await t.call('POST', '', { op: 'share-redeem', qt: friend.token, key: share.data.key });
  assert.equal(copy.data.payload, 'v2:schedule');
  assert.equal(copy.data.own, false);
  assert.equal(copy.data.link, undefined);
  assert.equal((await t.call('POST', '', { op: 'follow', qt: friend.token, link: 'X' })).status, 400);
  t.advance(25 * 3_600_000);
  const again = await t.call('POST', '', { op: 'refresh', refresh: friend.refresh, app: 'orbit', claim: true });
  assert.equal((await t.call('POST', '', { op: 'share-redeem', qt: again.data.token, key: share.data.key })).status, 404);
});

test('deleting the account removes everything', async () => {
  const t = setup();
  const acct = await newPass(t);
  await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:x' });
  assert.equal((await t.call('DELETE', t.qt(acct.token))).status, 200);
  assert.equal([...t.store.keys()].filter(k => k.startsWith(WALLET_COLLECTION) || k.startsWith(ECO_APPS.stock.collection)).length, 0);
});

test('clean-up: only Orbit data stays, and wallets lose retired settings', async () => {
  const t = setup();
  const acct = await newPass(t, 'vocab');
  await t.call('PATCH', `${t.qt(acct.token)}&app=vocab`, { payload: 'gz1:mine', wallet: { settings: { 'bests:vocab': { value: 2000, t: 1 }, 'act:vocab': { value: {}, t: 1 } } } });
  const env = {};
  await t.deps.fsWrite(env, ECO_APPS.vocab.collection, 'oldhash', 'gz1:old');
  await t.deps.fsWrite(env, 'orbit-schedules', 'ABCD2345', 'x');
  await t.deps.fsWrite(env, INBOX_COLLECTION, 'nobody-vocab-X', 'x');
  await t.deps.fsWrite(env, SHARE_COLLECTION, 'KEYKEYKE', JSON.stringify({ link: 'L', exp: 1 }));
  await t.deps.fsWrite(env, 'someone-elses', 'doc', 'x');
  const plan = await planClean(env, t.deps);
  const del = plan.deletes.map(d => d.join('/')).sort();
  assert.deepEqual(del, [`${INBOX_COLLECTION}/nobody-vocab-X`, `${SHARE_COLLECTION}/KEYKEYKE`, `${ECO_APPS.vocab.collection}/oldhash`, 'orbit-schedules/ABCD2345'].sort());
  assert.equal(plan.tidy.length, 1);
  assert.equal(plan.tidy[0].wallet.settings['bests:vocab'], undefined);
  assert.equal(plan.tidy[0].wallet.settings['act:vocab'], undefined);
  // The admin op itself needs the token.
  assert.equal((await t.call('POST', '', { op: 'admin', token: 'wrong', action: 'scan' })).status, 403);
  const again = tidyWallet(plan.tidy[0].wallet, t.deps.now());
  assert.deepEqual(again.wallet, plan.tidy[0].wallet);
  assert.deepEqual(again.gone, { entries: 0, money: 0, settings: 0, looks: 0, apps: 0 });
});

// 資料整理 by itself (Jay 12-10: "confused… make it automatic or stronger manually"): each night it takes
// what no account owns, and keeps what it did for the panel; when the night looks wrong it takes nothing.
const kv = () => {
  const m = new Map();
  return { m, get: async k => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), delete: async k => void m.delete(k) };
};
test('資料整理 at night: what no account owns goes, what it did is kept for the panel, the next night finds nothing', async () => {
  const t = setup();
  await newPass(t, 'vocab');
  const env = { RATE_LIMIT_KV: kv() };
  await t.deps.fsWrite(env, ECO_APPS.vocab.collection, 'goneaccount', 'gz1:old');
  await t.deps.fsWrite(env, 'orbit-schedules', 'ABCD2345', 'x');
  const night = await tidyNightly(env, t.deps);
  assert.equal(night.stopped, undefined);
  assert.equal(night.kinds.gone, 1);
  assert.equal(night.kinds.retired, 1);
  assert.equal(night.done, true);
  assert.equal((await t.deps.fsGet(env, ECO_APPS.vocab.collection, 'goneaccount')).exists, false);
  assert.equal(JSON.parse(await env.RATE_LIMIT_KV.get(TIDY_LAST)).by, 'night');
  const next = await tidyNightly(env, t.deps);
  assert.equal(next.deleted, 0);
});
test("資料整理 at night stops and takes nothing when an account can't be read or too much of an app's data would go", async () => {
  const t = setup();
  const acct = await newPass(t, 'vocab');
  await t.call('PATCH', `${t.qt(acct.token)}&app=vocab`, { payload: 'gz1:mine' });
  const env = { RATE_LIMIT_KV: kv() };
  // (An account the store can't read: its app data would be taken for a gone account's.)
  await t.deps.fsWrite(env, WALLET_COLLECTION, 'unreadable', '{not json');
  await t.deps.fsWrite(env, ECO_APPS.vocab.collection, 'unreadable', 'gz1:theirs');
  const before = t.store.size;
  const night = await tidyNightly(env, t.deps);
  assert.match(night.stopped, /1 個帳戶讀不出來/);
  assert.equal(t.store.size, before);
  assert.match(JSON.parse(await env.RATE_LIMIT_KV.get(TIDY_LAST)).stopped, /讀不出來/);
  // More of an app's data than a night's gone accounts leave (here 25 of 26).
  await t.deps.fsDelete(env, WALLET_COLLECTION, 'unreadable');
  for (let i = 0; i < 24; i++) await t.deps.fsWrite(env, ECO_APPS.vocab.collection, `gone${i}`, 'gz1:x');
  const many = await tidyNightly(env, t.deps);
  assert.match(many.stopped, /比平常多（25 份）/);
  assert.equal(t.store.size, before + 23);
});

test('the clean retires what no app writes any more: Hub entries (their money kept), voucher markers, settings (looks stay: they’re free)', () => {
  const at = Date.UTC(2026, 9, 1);
  const now = Date.UTC(2026, 9, 2);
  const vocab = (id, kind, amount, extra = {}) => ({ id, t: at, app: 'vocab', kind, amount, ...extra });
  const wallet = {
    ...emptyWallet(at),
    entries: [
      { id: 'eco:pay:2026-10', t: at, app: 'eco', kind: 'pay', amount: 6_000 },
      { id: 'eco:plus:2026-09', t: at, app: 'eco', kind: 'plus', amount: 0, note: 'points' },
      { id: 'odds:stake-1', t: at, app: 'odds', kind: 'stake', amount: -500 },
      { id: 'stock:xs-vocab:xs:fee:a', t: at, app: 'stock', kind: 'voucher', amount: 0 },
      vocab('vocab:w:1', 'words', 0, { xp: 400 }),
      vocab('vocab:r:old', 'reward', 240),
      vocab('vocab:g:1', 'game', 0, { xp: 900 }),
      vocab('vocab:m:2026-10-01:game1', 'mission', 0, { xp: 10 }),
      vocab('vocab:shop:pack:toeic', 'shop', -990),
      vocab('vocab:shop:freeze:a', 'shop', -300),
      vocab('vocab:xs:bet100:b', 'redeem', 0, { note: '5000' }),
      vocab('vocab:xp:debit:x', 'redeem', 0, { note: '300' })
    ],
    settings: {
      avatar: { value: { id: 'cat' }, t: at },
      frame: { value: { id: 'gold' }, t: at },
      'bests:vocab': { value: { puzzle: 42 }, t: at },
      'hub:cleanup:v1': { value: true, t: at },
      'act:stock': { value: { day: '2026-10-01' }, t: at },
      'aff:vocab': { value: {}, t: at },
      'aff:stock': { value: { 'league:mlb': 1 }, t: at },
      plus: { value: { on: false }, t: at }
    }
  };
  const { wallet: clean, gone } = tidyWallet(wallet, now);
  // Every Hub and Play entry goes; the NT$ they moved (240 paid, 1,290 spent, 500 staked) stays as one entry.
  assert.deepEqual(clean.entries.map(e => e.id), ['eco:pay:2026-10', 'eco:plus:2026-09', 'eco:rebase:hub']);
  assert.deepEqual(clean.entries.at(-1), { id: 'eco:rebase:hub', t: now, app: 'eco', kind: 'rebase', amount: -1_550, note: 'hub' });
  assert.equal(poolBalance(clean), poolBalance(wallet));
  // A Plus month bought with points is a month like any.
  assert.equal(clean.entries[1].note, undefined);
  assert.deepEqual(Object.keys(clean.settings).sort(), ['aff:stock', 'avatar', 'frame', 'plus']);
  assert.deepEqual(gone, { entries: 10, money: -1_550, settings: 4, looks: 0, apps: 0 });
  // A second clean changes nothing.
  assert.deepEqual(tidyWallet(clean, now).wallet, clean);
});

test('admin scan reports what the clean would retire before changing a wallet', async () => {
  const t = setup();
  await newPass(t);
  const env = {};
  const [doc] = await t.deps.fsList(env, WALLET_COLLECTION);
  const wallet = JSON.parse(doc.payload);
  wallet.settings = { ...wallet.settings, avatar: { value: { id: 'cat' }, t: 1 }, 'bests:vocab': { value: {}, t: 1 } };
  wallet.entries.push({ id: 'vocab:g:old', t: 1, app: 'vocab', kind: 'game', amount: 0, xp: 20 }, { id: 'vocab:shop:boost:a', t: 2, app: 'vocab', kind: 'shop', amount: -150 });
  await t.deps.fsWrite(env, WALLET_COLLECTION, doc.id, JSON.stringify(wallet));
  const plan = await planClean(env, t.deps);
  assert.deepEqual(plan.retired, { entries: 2, money: -150, settings: 1, looks: 0, apps: 0 });
  assert.equal(plan.tidy.length, 1);
  assert.equal(plan.tidy[0].wallet.entries.some(e => e.app === 'vocab'), false);
  assert.equal(JSON.parse((await t.deps.fsList(env, WALLET_COLLECTION))[0].payload).entries.some(e => e.app === 'vocab'), true);
});

test('a gone app (Slips: apps.slip) never shows in the admin panel, and the clean takes it out (Jay 2026-11-06)', async () => {
  const t = setup();
  await newPass(t);
  const env = {};
  const [doc] = await t.deps.fsList(env, WALLET_COLLECTION);
  const wallet = JSON.parse(doc.payload);
  wallet.apps = { ...wallet.apps, slip: { first: 1, last: t.deps.now() } };
  await t.deps.fsWrite(env, WALLET_COLLECTION, doc.id, JSON.stringify(wallet));
  const admin = action => t.call('POST', '', { op: 'admin', token: 'o'.repeat(40), action });
  const [row] = (await admin('wallets')).data.wallets;
  assert.equal(row.apps.includes('slip'), false);
  assert.ok(row.apps.length, 'the real apps stay');
  assert.equal('slip' in (await admin('overview')).data.apps, false);
  const plan = await planClean(env, t.deps);
  assert.equal(plan.retired.apps, 1);
  assert.equal('slip' in plan.tidy[0].wallet.apps, false);
  assert.deepEqual(Object.keys(plan.tidy[0].wallet.apps), Object.keys(wallet.apps).filter(a => a !== 'slip'));
});

test('the pay is fixed, like a salary: the same however much the account holds', () => {
  assert.equal(PAY.week, 10_000);
  assert.equal(PAY.start, 200_000);
  // Worth still counts Securities' holdings, not only cash.
  const w = { entries: [{ id: 'a', t: 1, app: 'eco', amount: 20_000 }], snap: { stock: { cash: 5_000, held: 300_000, t: 1 } } };
  assert.equal(worthOf(w), 325_000);
  const mon = Date.UTC(2026, 10, 2, 3);
  const rich = { ...w, created: mon, snap: { stock: { cash: 5_000_000, held: 9_000_000, t: 1 } } };
  assert.equal(paydayEntries(rich, mon).find(e => e.kind === 'pay').amount, 10_000);
  assert.equal(paydayEntries({ ...w, created: mon }, mon).find(e => e.kind === 'pay').amount, 10_000);
});

test('a new pass today opens with NT$200,000', async () => {
  const t = setup();
  const acct = await newPass(t, 'stock');
  assert.equal(acct.wallet.entries.find(e => e.id === 'eco:start').amount, 200_000);
});

test('wealth levels: each level reached pays its reward once, from what the account is worth', () => {
  const now = Date.UTC(2026, 9, 21, 3);
  const at = (amount, holdings = 0, extra = []) => ({ entries: [{ id: 'eco:start', amount }, ...extra], snap: { stock: { cash: 0, held: holdings } } });
  // The opening money alone is the start: no level, no reward.
  assert.deepEqual(rankEntries(at(200_000), now), []);
  assert.deepEqual(rankEntries(at(290_000), now), []);
  // 350,000 in cash and 200,000 in shares: worth 550,000, two levels at once.
  assert.deepEqual(rankEntries(at(350_000, 200_000), now).map(e => [e.id, e.amount, e.kind]), [['eco:rank:thrifty', 30_000, 'rank'], ['eco:rank:solid', 50_000, 'rank']]);
  // Paid already, or fallen back: nothing again.
  assert.deepEqual(rankEntries(at(600_000, 0, [{ id: 'eco:rank:thrifty', app: 'eco', kind: 'rank', amount: 30_000 }, { id: 'eco:rank:solid', app: 'eco', kind: 'rank', amount: 50_000 }]), now), []);
  assert.equal(RANKS.length, 7);
  // In the payday's entries, after the pay.
  assert.ok(paydayEntries({ entries: [{ id: 'eco:start', amount: 295_000 }] }, now).some(e => e.id === 'eco:rank:thrifty'));
});

test('setting ECO_TOKEN_SECRET signs nobody out: tokens signed the old way (from the Firebase key) still read', async () => {
  const { tokenSecret, signToken, readToken } = await import('../orbit-token.js');
  const before = { FIREBASE_PRIVATE_KEY: 'k' };
  const old = await signToken(await tokenSecret(before), { k: 'ref', d: 'd', s: 's', e: Date.now() + 60_000 });
  const after = { FIREBASE_PRIVATE_KEY: 'k', ECO_TOKEN_SECRET: 'new-secret' };
  const secret = await tokenSecret(after);
  assert.equal(secret, 'new-secret');
  assert.ok(await readToken(secret, old, 'ref'), 'an old sign-in still reads');
  assert.ok(await readToken(secret, await signToken(secret, { k: 'ref', e: Date.now() + 60_000 }), 'ref'));
  assert.equal(await readToken('other', old, 'ref'), null);
});

test('anyone makes a pass in an app unless the panel closed it (0 a day); the owner hands none out (Jay 12-09)', async () => {
  const t = setup();
  assert.equal((await viaMail(b => t.call('POST', '', b), t.deps, 'stock')).status, 200);
  await t.deps.fsWrite(t.env, 'orbit-config', 'dev', JSON.stringify({ passNewDay: 0 }));
  const closed = await viaMail(b => t.call('POST', '', b), t.deps, 'stock');
  assert.equal(closed.status, 403);
  assert.match(JSON.stringify(closed.data), /ECO_CREATE_CLOSED/);
  const before = [...t.store.keys()].filter(k => k.startsWith(`${WALLET_COLLECTION}/`)).length;
  const issued = await t.call('POST', '', { op: 'admin', token: 'o'.repeat(40), action: 'issue', count: 3 });
  assert.notEqual(issued.status, 200, 'no passes handed out');
  assert.equal(issued.data.passes, undefined);
  assert.equal([...t.store.keys()].filter(k => k.startsWith(`${WALLET_COLLECTION}/`)).length, before, 'no account made');
});

test('the admin panel: an overview, an account in full, money by hand, sign-out, an unused pass taken back', async () => {
  const t = setup();
  const admin = (action, extra = {}) => t.call('POST', '', { op: 'admin', token: 'o'.repeat(40), action, ...extra });
  const acct = await newPass(t);
  const unused = await handedOut(t.env, (id, p) => t.deps.fsWrite(t.env, WALLET_COLLECTION, id, p), t.deps.now());
  const wallets = (await admin('wallets')).data.wallets;
  const ref = wallets.find(w => w.lastUsed).ref;
  const idle = wallets.find(w => !w.lastUsed).ref;
  // The overview.
  const ov = await admin('overview');
  assert.equal(ov.status, 200);
  assert.equal(ov.data.accounts, 2);
  assert.equal(ov.data.used, 1);
  assert.equal(ov.data.active.day, 1);
  assert.equal(ov.data.days.length, 14);
  // By Pass, not money (Jay 12-09): levels and ways back in; no balance anywhere in the overview or the list.
  assert.deepEqual(ov.data.pass, { ownAi: 0, passkey: 0, mail: 1 }, 'one kind of account: none with its own AI quota; the one made with an email has it');
  assert.equal(ov.data.recent.length, 1);
  assert.ok(!/balance|money|flows/.test(JSON.stringify(ov.data)), 'the overview carries no money');
  assert.ok(wallets.every(w => !('balance' in w)), 'the account list carries no money');
  // One account.
  const one = await admin('wallet', { wallet: ref });
  assert.equal(one.status, 200);
  assert.equal(one.data.balance, acct.pool);
  assert.ok(one.data.apps.some(a => a.app === 'stock'));
  assert.equal((await admin('wallet', { wallet: 'zz' })).status, 404, 'a reference too short names nobody');
  // Money by hand: needs a reason; lands as an 'eco' entry.
  assert.equal((await admin('grant', { wallet: ref, amount: 500 })).status, 400);
  const g = await admin('grant', { wallet: ref, amount: 500, note: '比賽獎金' });
  assert.equal(g.status, 200);
  assert.equal(g.data.balance, acct.pool + 500);
  assert.equal((await admin('grant', { wallet: ref, amount: -200, note: '更正' })).data.balance, acct.pool + 300);
  // Plus is gone: no tool gives it.
  assert.notEqual((await admin('plus', { wallet: ref, months: 3 })).status, 200);
  // Every device signed out: the session stops working.
  assert.equal((await t.call('GET', `${t.qt(acct.token)}&app=stock`)).status, 200);
  assert.equal((await admin('signout', { wallet: ref })).status, 200);
  assert.equal((await t.call('GET', `${t.qt(acct.token)}&app=stock`)).status, 401);
  // A pass in use can't be taken back; a never-used one can, and stops working.
  assert.equal((await admin('remove', { wallet: ref })).status, 409);
  assert.equal((await admin('remove', { wallet: idle })).status, 200);
  assert.equal((await t.call('POST', '', { op: 'login', passcode: unused, app: 'stock' })).status, 404);
});

test('the admin panel: an account found by its pass, a record undone, one app cleared, an export, an account deleted', async () => {
  const t = setup();
  const admin = (action, extra = {}) => t.call('POST', '', { op: 'admin', token: 'o'.repeat(40), action, ...extra });
  const acct = await newPass(t);
  const other = await newPass(t, 'vocab');
  await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:abc', wallet: { entries: [{ id: 'stock:1', t: 1, app: 'stock', kind: 'fee', amount: -30 }] } });
  // Found by the pass someone reads out (dashes and lower case all right).
  const found = await admin('find', { passcode: `${acct.passcode.slice(0, 5).toLowerCase()}-${acct.passcode.slice(5)}` });
  assert.equal(found.status, 200);
  const ref = found.data.ref;
  assert.equal(ref.length, 8);
  assert.equal((await admin('find', { passcode: 'ZZZZZZZZZZ' })).status, 404);
  // A record undone, once.
  const before = (await admin('wallet', { wallet: ref })).data;
  const div = before.recent.find(e => e.id === 'stock:1');
  assert.ok(div && !div.undone);
  const u = await admin('undo', { wallet: ref, entry: 'stock:1' });
  assert.equal(u.status, 200);
  assert.equal(u.data.balance, before.balance + 30);
  assert.equal((await admin('undo', { wallet: ref, entry: 'stock:1' })).status, 409, 'not twice');
  assert.ok((await admin('wallet', { wallet: ref })).data.recent.find(e => e.id === 'stock:1').undone);
  // An export: the wallet and each app's document.
  const ex = await admin('export', { wallet: ref });
  assert.equal(ex.status, 200);
  assert.ok(ex.data.wallet.entries.length && 'stock' in ex.data.apps);
  // One app cleared: its data gone, the money stays, devices signed out.
  const c = await admin('clear-app', { wallet: ref, app: 'stock' });
  assert.equal(c.status, 200);
  assert.ok(!c.data.apps.includes('stock'));
  assert.equal((await admin('wallet', { wallet: ref })).data.balance, before.balance + 30);
  assert.equal((await t.call('GET', `${t.qt(acct.token)}&app=stock`)).status, 401, 'signed out');
  // Deleted: needs the full reference typed; then everything of it is gone.
  assert.equal((await admin('delete', { wallet: ref })).status, 400);
  assert.equal((await admin('delete', { wallet: ref, confirm: ref.slice(0, 6) })).status, 400);
  const fullId = [...t.store.keys()].find(k => k.startsWith(`${WALLET_COLLECTION}/${ref}`)).split('/')[1];
  t.store.set(`${SHARE_COLLECTION}/k1`, { payload: JSON.stringify({ owner: fullId, exp: Date.now() + 1e9 }), updateTime: 'x' });
  const d = await admin('delete', { wallet: ref, confirm: ref });
  assert.equal(d.status, 200);
  assert.equal(d.data.shares, 1);
  assert.ok(![...t.store.keys()].some(k => k.includes(fullId)), 'nothing of it left');
  assert.equal((await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'stock' })).status, 404, 'its pass opens nothing');
  assert.equal((await admin('wallets')).data.wallets.length, 1, 'the other account untouched');
  assert.ok(other.token);
});

test('the lock-down: an app adds no money to the pool (the Worker does), not even a refund', async () => {
  const t = setup();
  // (The clock after the lock-down.)
  t.advance(Date.parse('2026-10-13T00:00:00Z') - 1_700_000_000_000);
  const acct = await newPass(t, 'stock');
  acct.docId = await passKey(t.env, acct.passcode);
  const send = entries => t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { wallet: { entries } });
  const before = Date.parse('2026-10-10T00:00:00Z');
  const w = await send([
    { id: 'stock:payout-forged', t: 2, app: 'stock', kind: 'payout', amount: 1_000_000 },
    { id: 'stock:prize-forged', t: 2, app: 'stock', kind: 'prize', amount: 50_000 },
    { id: 'stock:stake-old', t: before, app: 'stock', kind: 'stake', amount: -300 },
    { id: 'stock:stake-new', t: Date.parse('2026-10-13T00:00:00Z'), app: 'stock', kind: 'stake', amount: -300 }
  ]);
  assert.equal(w.status, 200);
  assert.equal(w.data.pool, acct.pool - 600);
  // The phone's date isn't the entry's: dated before the lock-down, it's still new.
  assert.ok(w.data.wallet.entries.filter(e => e.id.startsWith('stock:stake-')).every(e => e.t > before));
  const r0 = await send([{ id: 'stock:refund-old', t: 3, app: 'stock', kind: 'refund', amount: 300 }]);
  assert.equal(r0.data.pool, acct.pool - 600);
  // Not even for a stake really in the wallet from before.
  const doc = t.store.get(`eco-wallets/${acct.docId}`);
  const wallet = JSON.parse(doc.payload);
  wallet.entries.push({ id: 'stock:stake-older', t: before, app: 'stock', kind: 'stake', amount: -300 });
  t.store.set(`eco-wallets/${acct.docId}`, { ...doc, payload: JSON.stringify(wallet) });
  const r = await send([
    { id: 'stock:refund-older', t: 3, app: 'stock', kind: 'refund', amount: 300 },
    { id: 'stock:refund-new', t: 3, app: 'stock', kind: 'refund', amount: 300 }
  ]);
  assert.equal(r.data.pool, acct.pool - 900);
});

test('a save and an inbox drop as a plain POST (one request, no preflight): the same as PATCH and DELETE; a drop never deletes more', async () => {
  const t = setup();
  const a = await newPass(t, 'stock');
  const w = await t.call('POST', '?app=stock', { op: 'write', qt: a.token, payload: 'gz1:posted' });
  assert.equal(w.status, 200);
  assert.ok(w.data.updateTime && w.data.token);
  assert.equal((await t.call('GET', `${t.qt(w.data.token)}&app=stock`)).data.payload, 'gz1:posted');
  assert.equal((await t.call('POST', '?app=stock', { op: 'write', qt: 'forged', payload: 'gz1:x' })).status, 401);
  // An item in the inbox (another pass merged in), dropped by POST.
  const b = await newPass(t, 'stock');
  await t.call('POST', '?app=stock', { op: 'write', qt: b.token, payload: 'gz1:b' });
  const aa = await t.call('POST', '', { op: 'refresh', refresh: a.refresh, app: 'stock', claim: true });
  const m = await t.call('POST', '', { op: 'merge', qt: aa.data.token, sources: [{ passcode: b.passcode }] });
  const id = m.data.wallet.inbox.stock[0];
  assert.equal((await t.call('POST', '?app=stock', { op: 'drop-inbox', qt: aa.data.token })).status, 400, 'no item: nothing deleted');
  assert.equal((await t.call('GET', `${t.qt(aa.data.token)}&app=stock`)).data.payload, 'gz1:posted', "the app's data still there");
  assert.equal((await t.call('POST', '?app=stock', { op: 'drop-inbox', qt: aa.data.token, inbox: id })).status, 200);
  const after = await t.call('GET', `${t.qt(aa.data.token)}&app=stock&inbox=1`);
  assert.deepEqual(after.data.wallet.inbox?.stock || [], []);
});

test("a save of an app's data alone doesn't rewrite the wallet (unless its last use is 10 minutes old, or the wallet has news)", async () => {
  const t = setup();
  const a = await newPass(t, 'vocab');
  let walletWrites = 0;
  const fsWrite = t.deps.fsWrite;
  t.deps.fsWrite = (env, collection, ...rest) => (collection === 'eco-wallets' && walletWrites++, fsWrite(env, collection, ...rest));
  await t.call('POST', '?app=vocab', { op: 'write', qt: a.token, payload: 'v:1' });
  const w1 = walletWrites;
  for (let i = 2; i < 5; i++) assert.equal((await t.call('POST', '?app=vocab', { op: 'write', qt: a.token, payload: `v:${i}` })).status, 200);
  assert.equal(walletWrites, w1, 'data alone: no wallet write');
  assert.equal((await t.call('GET', `${t.qt(a.token)}&app=vocab`)).data.payload, 'v:4');
  // An entry: written.
  await t.call('POST', '?app=vocab', { op: 'write', qt: a.token, payload: 'v:5', wallet: { settings: { x: { value: 1, t: 1 } } } });
  assert.equal(walletWrites, w1 + 1);
  // Ten minutes on: the last use noted again.
  t.advance(11 * 60_000);
  await t.call('POST', '?app=vocab', { op: 'write', qt: a.token, payload: 'v:6' });
  assert.equal(walletWrites, w1 + 2);
});

test('a read that says which wallet it holds (w) gets no wallet back while it is the same; a changed one comes whole', async () => {
  const t = setup();
  const a = await newPass(t, 'vocab');
  const first = await t.call('GET', `${t.qt(a.token)}&app=vocab`);
  assert.ok(first.data.wallet && first.data.walletTime);
  const again = await t.call('GET', `${t.qt(first.data.token)}&w=${encodeURIComponent(first.data.walletTime)}`);
  assert.equal(again.data.same, true);
  assert.equal(again.data.wallet, undefined);
  assert.ok(Number.isFinite(again.data.pool));
  await t.call('POST', '?app=vocab', { op: 'write', qt: again.data.token, payload: 'v', wallet: { settings: { x: { value: 1, t: 1 } } } });
  const changed = await t.call('GET', `${t.qt(again.data.token)}&w=${encodeURIComponent(first.data.walletTime)}`);
  assert.ok(changed.data.wallet && !changed.data.same);
  // A save of the data alone, the wallet as held: not sent back.
  const saved = await t.call('POST', '?app=vocab', { op: 'write', qt: changed.data.token, payload: 'v2', w: changed.data.walletTime });
  assert.equal(saved.data.same, true);
  assert.equal(saved.data.wallet, undefined);
});

test('a read or a wake claim that says which data it holds (since) gets { unchanged, updateTime } and no payload while it is the same; the claim takes w too', async () => {
  const t = setup();
  const a = await newPass(t, 'vocab');
  const saved = await t.call('POST', '?app=vocab', { op: 'write', qt: a.token, payload: 'v:1' });
  const held = saved.data.updateTime;
  assert.ok(held);
  const same = await t.call('GET', `${t.qt(saved.data.token)}&app=vocab&since=${encodeURIComponent(held)}`);
  assert.equal(same.data.unchanged, true);
  assert.equal(same.data.updateTime, held);
  assert.equal(same.data.payload, undefined);
  // No since (nothing held yet): the data.
  const plain = await t.call('GET', `${t.qt(same.data.token)}&app=vocab`);
  assert.equal(plain.data.payload, 'v:1');
  assert.equal(plain.data.unchanged, undefined);
  // Changed since: the data comes whole.
  await t.call('POST', '?app=vocab', { op: 'write', qt: plain.data.token, payload: 'v:2' });
  const changed = await t.call('GET', `${t.qt(plain.data.token)}&app=vocab&since=${encodeURIComponent(held)}`);
  assert.equal(changed.data.payload, 'v:2');
  assert.equal(changed.data.unchanged, undefined);
  // The wake: one request, the claim with the data and the wallet as held.
  const now = changed.data.updateTime;
  const peek = await t.call('POST', '', { op: 'refresh', refresh: a.refresh, app: 'vocab' });
  const wake = await t.call('POST', '', { op: 'refresh', refresh: a.refresh, app: 'vocab', claim: true, data: true, since: now, w: peek.data.walletTime });
  assert.equal(wake.data.active, true);
  assert.equal(wake.data.unchanged, true);
  assert.equal(wake.data.updateTime, now);
  assert.equal(wake.data.payload, undefined);
  assert.equal(wake.data.same, true);
  assert.equal(wake.data.wallet, undefined);
  assert.ok(wake.data.token && wake.data.refresh);
  const stale = await t.call('POST', '', { op: 'refresh', refresh: wake.data.refresh, app: 'vocab', claim: true, data: true, since: held, w: 'old' });
  assert.equal(stale.data.payload, 'v:2');
  assert.ok(stale.data.wallet && !stale.data.same);
});

test("a session writes its own app's data only: never another app's save or figures", async () => {
  const t = setup();
  const acct = await newPass(t, 'vocab');
  const other = await t.call('PATCH', `${t.qt(acct.token)}&app=stock`, { payload: 'gz1:forged', wallet: { snap: { stock: { t: 5, pl: { tw: 1e9 } } } } });
  assert.equal(other.status, 403);
  assert.ok(![...t.store.keys()].some(k => k.startsWith(ECO_APPS.stock.collection)));
  const posted = await t.call('POST', '?app=orbit', { op: 'write', qt: acct.token, payload: 'gz1:x' });
  assert.equal(posted.status, 403);
  // Its own: saved.
  assert.equal((await t.call('PATCH', `${t.qt(acct.token)}&app=vocab`, { payload: 'gz1:mine' })).status, 200);
});

test('op relief: the Worker pays only an account that qualifies; there is no op loan', async () => {
  const t = setup();
  t.advance(Date.UTC(2026, 10, 4, 4) - 1_700_000_000_000);
  const acct = await newPass(t);
  const loan = await t.call('POST', '', { op: 'loan', qt: acct.token, action: 'borrow', amount: 100_000, weeks: 52 });
  assert.notEqual(loan.status, 200);
  // Relief: not with NT$200,000 in the account.
  const relief = await t.call('POST', '', { op: 'relief', qt: acct.token });
  assert.equal(relief.data.error.why, 'worth');
});

test('a session run out still reads public data for READ_GRACE_MS, never past it', async () => {
  const { signToken, readToken, READ_GRACE_MS } = await import('../orbit-token.js');
  const secret = 'grace-test-secret';
  const now = Date.now();
  const ranOut = await signToken(secret, { k: 'ses', d: 'x', e: now - 3_600_000 });
  assert.equal(await readToken(secret, ranOut, 'ses', now), null);
  assert.ok(await readToken(secret, ranOut, 'ses', now - READ_GRACE_MS));
  const long = await signToken(secret, { k: 'ses', d: 'x', e: now - READ_GRACE_MS - 60_000 });
  assert.equal(await readToken(secret, long, 'ses', now - READ_GRACE_MS), null);
});

test("Class's schedule ([ORBIT]…[/ORBIT], starts with '[' but isn't JSON) saves over itself", async () => {
  // Taken for JSON, every save after the first was refused (ECO_PAYLOAD_INVALID)
  // and the phone said 同步上傳失敗：無法連線到 Orbit (2026-11-03).
  const t = setup();
  const a = await newPass(t, 'orbit');
  const save = body => t.call('POST', '?app=orbit', { op: 'write', qt: a.token, ...body });
  assert.equal((await save({ payload: '[ORBIT]abc[/ORBIT]' })).status, 200);
  assert.equal((await save({ payload: '[ORBIT]def[/ORBIT]' })).status, 200);
  assert.equal(t.store.get(`${ECO_APPS.orbit.collection}/${await passKey(t.env, a.passcode)}`).payload, '[ORBIT]def[/ORBIT]');
});

test('a save never breaks or blindly replaces the stored data: JSON stays JSON, a stale `base` is refused, a `seen` the Pass moved past keeps the old version', async () => {
  const t = setup();
  const a = await newPass(t, 'law');
  const save = body => t.call('POST', '?app=law', { op: 'write', qt: a.token, ...body });
  const kept = [];
  const write = t.deps.fsWrite;
  t.deps.fsWrite = (env, c, id, p, pre, o) => (o?.why && kept.push(o.why), write(env, c, id, p, pre, o));
  const first = await save({ payload: '{"marks":[1]}' });
  assert.equal(first.status, 200);
  // Not JSON over JSON: refused, the stored copy untouched.
  assert.equal((await save({ payload: 'oops' })).data.error.code, 'ECO_PAYLOAD_INVALID');
  assert.equal((await save({ payload: 'null' })).status, 400);
  // Merged over the version stored: saved; over an older one: refused, nothing written.
  const second = await save({ payload: '{"marks":[1,2]}', base: first.data.updateTime });
  assert.equal(second.status, 200);
  const stale = await save({ payload: '{"marks":[9]}', base: first.data.updateTime });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error.code, 'ECO_DATA_CHANGED');
  assert.equal(stale.data.updateTime, second.data.updateTime);
  assert.equal(t.store.get(`${ECO_APPS.law.collection}/${(await passKey(t.env, a.passcode))}`).payload, '{"marks":[1,2]}');
  // A kit that says what it last saw: saved, and the version it replaced kept.
  assert.equal((await save({ payload: '{"marks":[3]}', seen: first.data.updateTime })).status, 200);
  assert.deepEqual(kept, ['overwrite']);
  assert.equal((await save({ payload: '{"marks":[4]}', seen: t.store.get(`${ECO_APPS.law.collection}/${(await passKey(t.env, a.passcode))}`).updateTime })).status, 200);
  assert.deepEqual(kept, ['overwrite']);
});

test('admin 備份: a deleted account listed, its wallet and app data put back from kept versions, every device signed out after', async () => {
  const { fakeD1 } = await import('./fake-d1.mjs');
  const { docStore, SCHEMA } = await import('../doc-store.js');
  const t = setup();
  const DOCS = docStore({ keep: new Set([WALLET_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)]) });
  t.env.STORE = fakeD1(SCHEMA);
  Object.assign(t.deps, { fsGet: DOCS.get, fsWrite: DOCS.write, fsDelete: DOCS.delete, fsList: DOCS.list, fsCollections: DOCS.collections, fsBatch: DOCS.batch, store: DOCS });
  const a = await newPass(t, 'law');
  assert.equal((await t.call('POST', '?app=law', { op: 'write', qt: a.token, payload: '{"marks":[1,2,3]}' })).status, 200);
  assert.equal((await t.call('DELETE', `${t.qt(a.token)}`)).status, 200);
  const admin = (action, extra = {}) => t.call('POST', '', { op: 'admin', token: 'o'.repeat(40), action, ...extra }).then(r => r.data);
  const { gone } = await admin('versions');
  assert.equal(gone.length, 1);
  const { versions } = await admin('versions', { wallet: gone[0].ref });
  assert.deepEqual([...new Set(versions.map(v => v.app))].sort(), ['law', 'wallet']);
  assert.equal(versions.find(v => v.app === 'wallet').why, 'delete');
  for (const v of versions.filter((v, i) => versions.findIndex(x => x.coll === v.coll) === i)) assert.equal((await admin('restore', { wallet: gone[0].ref, coll: v.coll, updated: v.updated })).restored, true);
  // The pass works again, on its data; the old devices are signed out.
  assert.equal((await t.call('GET', `${t.qt(a.token)}&app=law`)).status, 401);
  const back = await t.call('POST', '', { op: 'login', passcode: a.passcode, app: 'law' });
  assert.equal(back.status, 200);
  assert.equal(back.data.payload, '{"marks":[1,2,3]}');
  assert.equal((await admin('restore', { wallet: gone[0].ref, coll: 'eco-pairs', updated: 'x' })).error.code, 'ECO_PAIR_NOT_FOUND');
});

test('past: an app reads its own kept versions, never another app\'s or another account\'s', async () => {
  const { fakeD1 } = await import('./fake-d1.mjs');
  const { docStore, SCHEMA } = await import('../doc-store.js');
  const t = setup();
  const DOCS = docStore({ keep: new Set([WALLET_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)]) });
  t.env.STORE = fakeD1(SCHEMA);
  Object.assign(t.deps, { fsGet: DOCS.get, fsWrite: DOCS.write, fsDelete: DOCS.delete, fsList: DOCS.list, fsCollections: DOCS.collections, fsBatch: DOCS.batch, store: DOCS });
  const a = await newPass(t, 'money');
  const save = payload => t.call('POST', '?app=money', { op: 'write', qt: a.token, payload });
  assert.equal((await save('{"v":1}')).status, 200);
  assert.equal((await save('{"v":2}')).status, 200);
  const list = await t.call('POST', '?app=money', { op: 'past', qt: a.token });
  assert.equal(list.status, 200);
  assert.ok(list.data.versions.length >= 1);
  const one = await t.call('POST', '?app=money', { op: 'past', qt: a.token, updated: list.data.versions.at(-1).updated });
  assert.equal(one.data.payload, '{"v":1}');
  // Another app's session: refused; a bad token: refused; no such version: 404.
  assert.equal((await t.call('POST', '?app=law', { op: 'past', qt: a.token })).status, 403);
  assert.equal((await t.call('POST', '?app=money', { op: 'past', qt: 'x' })).status, 401);
  assert.equal((await t.call('POST', '?app=money', { op: 'past', qt: a.token, updated: 'nope' })).status, 404);
});

test('a pass someone handed over (before 12-09) is replaced at its first sign-in, before any app opens (Jay 2026-11-03)', async () => {
  const t = setup();
  const code = await handedOut(t.env, (id, p) => t.deps.fsWrite(t.env, WALLET_COLLECTION, id, p), t.deps.now());
  const first = await t.call('POST', '', { op: 'login', passcode: code, app: 'stock' });
  assert.equal(first.status, 200);
  assert.equal(first.data.fresh, true);
  assert.equal(first.data.payload, '', 'no app data with a fresh pass');
  const { tokenSecret, readToken } = await import('../orbit-token.js');
  const secret = await tokenSecret(t.env);
  assert.equal(await readToken(secret, first.data.token, 'ses', t.deps.now()), null, 'its session opens no route that reads a session');
  assert.ok(await readToken(secret, first.data.token, 'new', t.deps.now()));
  // Nothing of the account is used or handed on with it.
  for (const [method, q, body] of [
    ['GET', `${t.qt(first.data.token)}&app=stock`],
    ['PATCH', `${t.qt(first.data.token)}&app=stock`, { payload: '{"a":1}' }],
    ['POST', '', { op: 'relief', qt: first.data.token }],
    ['POST', '', { op: 'pair-create', qt: first.data.token }],
    ['POST', '', { op: 'handoff', qt: first.data.token }],
    ['POST', '', { op: 'share-create', qt: first.data.token }],
    ['POST', '', { op: 'merge', qt: first.data.token, sources: [] }],
    ['POST', '', { op: 'signout-all', qt: first.data.token }]
  ])
    assert.equal((await t.call(method, q, body)).status, 401, `${method} ${body?.op || ''} refused`);
  // Signing in again (another device, a refresh) is still fresh.
  const again = await t.call('POST', '', { op: 'refresh', refresh: first.data.refresh, app: 'stock', claim: true, data: true });
  assert.equal(again.data.fresh, true);
  assert.equal(await readToken(secret, again.data.token, 'ses', t.deps.now()), null);
  assert.equal((await t.call('POST', '', { op: 'login', passcode: code, app: 'vocab' })).data.fresh, true);
  // Replaced: the handed-over pass stops working, the new one is the person's.
  const rot = await t.call('POST', '', { op: 'rotate', qt: again.data.token });
  assert.equal(rot.status, 200);
  assert.ok(rot.data.passcode && rot.data.passcode !== code);
  assert.equal(rot.data.fresh, undefined);
  assert.ok(await readToken(secret, rot.data.token, 'ses', t.deps.now()));
  assert.ok(rot.data.pool >= PAY.start, 'the opening money comes along');
  assert.equal((await t.call('POST', '', { op: 'login', passcode: code, app: 'stock' })).status, 404);
  const mine = await t.call('POST', '', { op: 'login', passcode: rot.data.passcode, app: 'stock' });
  assert.equal(mine.status, 200);
  assert.equal(mine.data.fresh, undefined);
  assert.equal((await t.call('PATCH', `${t.qt(mine.data.token)}&app=stock`, { payload: '{"a":1}' })).status, 200);
});

test('fresh: passes issued before the mark count while never used; used accounts and a pass shown to its maker never do', async () => {
  const t = setup();
  // An issued pass from before the mark: a wallet nobody opened.
  const code = await handedOut(t.env, (id, p) => t.deps.fsWrite(t.env, WALLET_COLLECTION, id, p), t.deps.now());
  const id = await passKey(t.env, code);
  const doc = t.store.get(`${WALLET_COLLECTION}/${id}`);
  const w = JSON.parse(doc.payload);
  delete w.sec;
  doc.payload = JSON.stringify(w);
  assert.equal((await t.call('POST', '', { op: 'login', passcode: code, app: 'match' })).data.fresh, true);
  // An account in use: as before.
  const acct = await newPass(t);
  assert.equal(acct.fresh, undefined, 'a pass made and shown here is its maker’s');
  const back = await t.call('POST', '', { op: 'login', passcode: acct.passcode, app: 'vocab' });
  assert.equal(back.data.fresh, undefined);
  assert.equal((await t.call('GET', `${t.qt(back.data.token)}&app=vocab`)).status, 200);
});

