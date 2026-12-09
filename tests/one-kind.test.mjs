// One kind of account (Jay 2026-12-09: "remove account tier separation, no more full,
// but I can still set separate AI quota for certain accounts"; "all full account move to
// default"): what a pass may spend on AI is its own quota, set in the admin panel, or
// every account's (ai-allow.js). Nothing a phone sends lifts it: not a patch, a rotate,
// a merge, a forged or stale token, or a call straight to an AI route.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest, WALLET_COLLECTION } from '../eco.js';
import { aiMay } from '../ai-allow.js';
import { signToken, readToken } from '../orbit-token.js';
import { fakeD1 } from './fake-d1.mjs';
import { SCHEMA } from '../doc-store.js';
import worker from '../worker.js';
import { newPass, handedOut } from './new-pass.mjs';

function setup({ dayCount = null } = {}) {
  const store = new Map();
  let clock = 1_700_000_000_000;
  let n = 0;
  let codeN = 0;
  const key = (c, id) => `${c}/${id}`;
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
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
    fsList: async (env, c) => [...store.entries()].filter(([k]) => k.startsWith(`${c}/`)).map(([k, d]) => ({ id: k.slice(c.length + 1), payload: d.payload, updateTime: d.updateTime })),
    fsCollections: async () => [...new Set([...store.keys()].map(k => k.split('/')[0]))],
    fsBatch: async () => {},
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 7 + i * 13) % 32]).join('');
    },
    now: () => (clock += 1000),
    ...(dayCount ? { dayCount } : {})
  };
  const env = { STORE: {}, ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, '1.1.1.1', deps);
  const admin = (action, extra = {}) => call({ op: 'admin', token: 'o'.repeat(40), action, ...extra });
  const walletOf = async qt => {
    const c = await readToken('test-secret', qt, 'ses', 0);
    return JSON.parse(store.get(key(WALLET_COLLECTION, c.d)).payload);
  };
  const may = async qt => (await aiMay(env, deps, await readToken('test-secret', qt, 'ses', 0))) === true;
  return { store, deps, env, call, admin, walletOf, may };
}
const signedIn = async (t, code) => {
  const r = await t.call({ op: 'login', passcode: code, app: 'stock' });
  assert.equal(r.status, 200);
  if (!r.data.fresh) return r.data;
  const rot = await t.call({ op: 'rotate', qt: r.data.token });
  assert.equal(rot.status, 200);
  return rot.data;
};

test('a pass made in an app has no tier: none said on sign-in, none kept; with no AI money and no quota of its own, it may not spend', async () => {
  const t = setup();
  const made = await newPass(t.call, t.deps, 'stock');
  assert.equal(made.status, 200);
  assert.equal('level' in made.data, false);
  const w = await t.walletOf(made.data.token);
  assert.equal('level' in (w.sec || {}), false);
  assert.equal(await t.may(made.data.token), false);
});

test('a pass the owner handed out (before 12-09) is like any other, through its first sign-in\'s replacement (priority kept)', async () => {
  const t = setup();
  const code = await handedOut(t.env, (id, p) => t.deps.fsWrite(t.env, WALLET_COLLECTION, id, p), t.deps.now());
  const first = await t.call({ op: 'login', passcode: code, app: 'stock' });
  assert.equal(first.data.fresh, true);
  const ref = (await t.admin('wallets')).data.wallets[0].ref;
  await t.admin('priority', { wallet: ref, on: true });
  const mine = await t.call({ op: 'rotate', qt: first.data.token });
  assert.equal('level' in mine.data, false);
  assert.equal(await t.may(mine.data.token), false);
  const w = await t.walletOf(mine.data.token);
  assert.equal(w.sec.priority, true);
  assert.equal(w.sec.fresh, undefined);
  assert.equal(w.sec.level, undefined);
});

test('nothing a phone sends lifts it: a wallet patch carrying sec, a quota or a level', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  const r = await handleEcoRequest({ method: 'PATCH', url: `https://w/eco?qt=${encodeURIComponent(made.token)}&app=stock`, body: { wallet: { sec: { level: 'full', priority: true, ai: { n: null, per: 'day' } }, level: 'full', created: 1 } } }, t.env, {}, '1.1.1.1', t.deps);
  assert.equal(r.status, 200);
  const w = await t.walletOf(made.token);
  assert.equal(w.sec.ai, undefined);
  assert.equal(w.sec.priority, undefined);
  assert.equal(await t.may(made.token), false);
});

test("a forged, another account's or signed-out token may not spend; nor the Worker's own read sessions", async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  const ref = (await t.admin('wallets')).data.wallets[0].ref;
  await t.admin('ai-grant', { wallet: ref, rule: { n: null, per: 'day' } });
  assert.equal(await t.may(made.token), true);
  const c = await readToken('test-secret', made.token, 'ses', 0);
  assert.equal((await aiMay(t.env, t.deps, { ...c, d: 'someone-else' })) === true, false);
  assert.equal((await aiMay(t.env, t.deps, { k: 'ses', d: 'worker', s: 'worker:stock' })) === true, false);
  assert.equal((await aiMay(t.env, t.deps, { k: 'ses', d: 'ops-shots', s: 'x' })) === true, false);
  assert.equal((await aiMay(t.env, t.deps, { k: 'ses', d: 'ops-shots', s: 'ops-shots' })) === true, true);
  assert.equal((await aiMay(t.env, t.deps, null)) === true, false);
  // Every device signed out: its old token may no longer.
  await t.call({ op: 'signout-all', qt: made.token });
  assert.equal((await aiMay(t.env, t.deps, c)) === true, false);
});

test('the panel gives an account its own quota, shown on its row; it holds at the next ask (no new sign-in); the tier action is gone', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  const ref = (await t.admin('wallets')).data.wallets[0].ref;
  assert.equal((await t.admin('wallets')).data.wallets[0].ownAi, false);
  await t.admin('ai-grant', { wallet: ref, rule: { n: null, per: 'day' } });
  assert.equal(await t.may(made.token), true);
  assert.equal((await t.admin('wallets')).data.wallets[0].ownAi, true);
  assert.equal((await t.admin('overview')).data.pass.ownAi, 1);
  await t.admin('ai-grant', { wallet: ref, rule: null });
  assert.equal(await t.may(made.token), false);
  assert.notEqual((await t.admin('level', { wallet: ref, level: 'full' })).status, 200);
});

test("a merge brings a source's own quota where this pass has none (all the same person's)", async () => {
  const t = setup();
  const mine = (await newPass(t.call, t.deps, 'stock')).data;
  const other = (await newPass(t.call, t.deps, 'stock')).data;
  const refOf = async qt => (await readToken('test-secret', qt, 'ses', 0)).d.slice(0, 8);
  await t.admin('ai-grant', { wallet: await refOf(other.token), rule: { n: null, per: 'day' } });
  assert.equal((await t.call({ op: 'merge', qt: mine.token, sources: [{ passcode: other.passcode }] })).status, 200);
  assert.equal(await t.may(mine.token), true);
});

test('making passes stops at the day the panel set, everyone together', async () => {
  let n = 0;
  const t = setup({ dayCount: async (env, k) => (k === 'pass-new' ? ++n : 0) });
  await t.deps.fsWrite(t.env, 'orbit-config', 'dev', JSON.stringify({ passNewDay: 2 }));
  assert.equal((await newPass(t.call, t.deps, 'stock')).status, 200);
  assert.equal((await newPass(t.call, t.deps, 'stock')).status, 200);
  const third = await newPass(t.call, t.deps, 'stock');
  assert.equal(third.status, 429);
  assert.equal(third.data.error.code, 'ECO_CREATE_FULL');
});

// The routes themselves, as a phone calls them: a pass with no AI is refused before anything is asked.
test('every AI route refuses a pass with no AI (a former 完整 one too) before any model is asked; one with its own quota goes on', async () => {
  const db = fakeD1(SCHEMA);
  const put = (id, sec) => db.prepare('INSERT INTO docs (coll, id, payload, updated) VALUES (?1, ?2, ?3, ?4)').bind(WALLET_COLLECTION, id, JSON.stringify({ v: 1, created: 1, entries: [], sec }), 'v1').run();
  await put('noneacct', { level: 'full' });
  await put('ownacct', { ai: { n: null, per: 'day' } });
  let asked = 0;
  const env = { ECO_TOKEN_SECRET: 'lv-secret', STORE: db, GEMINI_API_KEY: 'k', ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o', GEMINI_RELAY: { fetch: async () => (asked++, new Response('{}', { status: 500 })) } };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const qt = (d, a) => signToken('lv-secret', { k: 'ses', d, a, s: `s-${d}-${a}`, e: Date.now() + 600_000 });
  const post = async (path, d, a, body) =>
    worker.fetch(new Request(`https://api.jaypengx.com${path}?qt=${encodeURIComponent(await qt(d, a))}`, { method: 'POST', headers: { Origin: 'https://orbit.jaypengx.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.8' }, body: JSON.stringify(body) }), env, ctx);
  const say = { feature: 'money-say', input: { text: '午餐一百二', today: '2026-11-14', cats: [{ id: 'c1', name: '餐飲', k: 'out' }] } };
  const cases = [
    ['/ai', 'money', say, 'level'],
    ['/law-chat', 'law', { q: '房東不還押金怎麼辦？', lang: 'zh' }, 'level'],
    // (A quick question may be kept, anyone's: refused only where a model would be asked, law.js.)
    ['/law-ask', 'law', { law: 'B0000001', arts: ['1'], lang: 'zh' }, 'kept-first'],
    ['/money-read', 'money', { image: { mime_type: 'image/jpeg', data: 'AAAA' } }, 'level'],
    ['/gemini', 'orbit', { model: 'gemini-x' }, null],
    ['/nl-edit', 'orbit', { text: '把星期一第一節改成數學' }, null]
  ];
  for (const [path, app, body, err] of cases) {
    const r = await post(path, 'noneacct', app, body);
    if (err === 'kept-first') {
      assert.notEqual(r.status, 200, path);
      continue;
    }
    assert.equal(r.status, 403, path);
    const j = await r.json();
    if (err) assert.equal(j.error, err, path);
    else assert.equal(j.error.code, 'PASS_LEVEL', path);
  }
  assert.equal(asked, 0, 'no model was asked for a pass with no AI');
  // One with its own quota gets past the gate (whatever the handler then says, never the gate's).
  for (const [path, app, body] of cases) {
    const r = await post(path, 'ownacct', app, body);
    const j = await r.json().catch(() => ({}));
    assert.notEqual(j.error, 'level', path);
    assert.notEqual(j.error?.code, 'PASS_LEVEL', path);
  }
});

// A Pass's name (Jay 12-09: "the user names their pass, used as identity across apps and searchable in admin").
test('a Pass is named as it is made: kept by the Worker alone, shown to its phone and to the admin panel, found there by it', async () => {
  const { passName, NAME_MAX } = await import('../eco.js');
  const kit = await import('../kit/orbit.mjs');
  for (const [typed, kept] of [['  小明  ', '小明'], ['Jay\n Peng', 'Jay Peng'], ['a​b', 'ab'], ['🙂'.repeat(NAME_MAX), '🙂'.repeat(NAME_MAX)], ['x'.repeat(NAME_MAX + 1), ''], ['​', ''], [42, '']]) {
    assert.equal(passName(typed), kept, JSON.stringify(typed));
    assert.equal(kit.nameOk(typed), Boolean(kept), `the kit agrees: ${JSON.stringify(typed)}`);
  }
  const t = setup();
  const bad = await newPass(t.call, t.deps, 'stock', 'bad@example.com', { name: 'x'.repeat(NAME_MAX + 1) });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error.code, 'ECO_NAME_INVALID');
  const made = await newPass(t.call, t.deps, 'stock', 'ming@example.com', { name: '  小明 ' });
  assert.equal(made.status, 200);
  assert.equal(made.data.wallet.name, '小明', 'the phone sees it');
  assert.equal((await t.walletOf(made.data.token)).sec.name, '小明', 'kept where only the Worker writes');
  const row = (await t.admin('wallets')).data.wallets[0];
  assert.equal(row.name, '小明');
  assert.equal((await t.admin('wallet', { wallet: row.ref })).data.name, '小明');
  // (A kit from before 12-09 sends none: made all the same, named later.)
  const old = await newPass(t.call, t.deps, 'stock', 'old@example.com');
  assert.equal(old.status, 200);
  assert.equal(old.data.wallet.name, undefined);
});

test('a Pass renamed by its own signed-in device only; nothing else a phone sends changes it', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock', 'a@example.com', { name: '小明' })).data;
  const named = await t.call({ op: 'name', qt: made.token, name: ' 大明 ' });
  assert.equal(named.status, 200);
  assert.equal(named.data.wallet.name, '大明');
  assert.equal((await t.call({ op: 'name', qt: made.token, name: '' })).data.error.code, 'ECO_NAME_INVALID');
  assert.equal((await t.call({ op: 'name', qt: 'nope', name: '壞人' })).status, 401);
  await handleEcoRequest({ method: 'PATCH', url: `https://w/eco?qt=${encodeURIComponent(made.token)}&app=stock`, body: { wallet: { name: '壞人', sec: { name: '壞人' } } } }, t.env, {}, '1.1.1.1', t.deps);
  assert.equal((await t.walletOf(made.token)).sec.name, '大明');
  // Signed out everywhere: the old token renames nothing.
  const c = await readToken('test-secret', made.token, 'ses', 0);
  await t.call({ op: 'signout-all', qt: made.token });
  assert.equal((await t.call({ op: 'name', qt: made.token, name: '壞人' })).status, 401);
  assert.equal(c.d.length > 0, true);
});
