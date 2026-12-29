// Orbit AI allowances (ai-allow.js, Jay 11-14): every account's rule, an account's
// own, a day, a month or in all, until a date; none without a verified email
// unless its own; counted only when a model is asked, never past the rule,
// in D1 so it holds on every Worker; set from the admin panel for every account,
// one account or every account there is now. One kind of account (Jay 12-09).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ruleOf, cleanRule, aiSpend, aiBack, aiMay, allowanceOf, forgetAllow, forgetMoney, publicDay, priceOf } from '../ai-allow.js';
import { costOf } from '../ai.js';
import { handleEcoRequest, WALLET_COLLECTION } from '../eco.js';
import { docStore, SCHEMA } from '../doc-store.js';
import { readToken } from '../orbit-token.js';
import { fakeD1 } from './fake-d1.mjs';
import { newPass } from './new-pass.mjs';

const DAY = 86_400_000;
const T0 = Date.parse('2026-11-14T02:00:00Z');

function setup() {
  forgetAllow();
  forgetMoney();
  const DOCS = docStore();
  let clock = T0;
  let codeN = 0;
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
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 7 + i * 13) % 32]).join('');
    },
    now: () => clock
  };
  const env = { STORE: fakeD1(SCHEMA), ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, '1.1.1.1', deps);
  const admin = async (action, extra = {}) => (await call({ op: 'admin', token: 'o'.repeat(40), action, ...extra })).data;
  const ses = async qt => readToken('test-secret', qt, 'ses', 0);
  const own = async (made, rule) => admin('ai-grant', { wallet: (await ses(made.token)).d.slice(0, 8), rule });
  return { env, deps, call, admin, ses, own, advance: ms => (clock += ms) };
}

test('which rule: the account’s own while it runs, then every account’s, then the built-in; without its own, a verified email first (one kind of account, Jay 12-09)', () => {
  const now = T0;
  const mailed = { sec: {}, mail: { addr: 'a@b.co' } };
  assert.equal(ruleOf(mailed, {}, now).auto, true, 'the built-in: the free AI a day, by the money left');
  assert.equal(ruleOf({ sec: { level: 'full' }, mail: { addr: 'a@b.co' } }, {}, now).auto, true, 'a former 完整 account: the built-in too');
  assert.equal(ruleOf(mailed, { all: { n: 5, per: 'day' } }, now).n, 5);
  assert.equal(ruleOf(mailed, { full: { n: 5, per: 'day' }, free: { n: 6, per: 'day' } }, now).auto, true, 'the old tiers’ rules are read no more');
  assert.equal(ruleOf({ sec: {} }, { all: { n: 5, per: 'day' } }, now).from, 'mail', 'no verified email: none');
  assert.equal(ruleOf(mailed, { all: { n: 5, per: 'day', until: now - 1 } }, now).auto, true, 'an ended rule: the built-in again');
  assert.equal(ruleOf({ sec: {} }, {}, now).auto, undefined, 'no verified email: none, not the free AI');
  assert.equal(cleanRule({ auto: true, n: 4 }).auto, true, 'the panel may set it back to by-the-money');
  assert.deepEqual(ruleOf({ sec: { ai: { n: 3, per: 'total', until: now + DAY } } }, { all: { n: 9 } }, now).n, 3, 'its own, even with no email');
  assert.equal(ruleOf({ ...mailed, sec: { ai: { n: 3, per: 'total', until: now - 1 } } }, { all: { n: 9, per: 'day' } }, now).n, 9);
  assert.equal(cleanRule({ n: -1 }), null);
  assert.equal(cleanRule({ n: '' }).n, null, 'blank: no limit');
  assert.equal(cleanRule({ n: 4, per: 'weird' }).per, 'day');
});

test('counted as each call starts, never past the rule; a new day starts again; a month, in all, no limit', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  const c = await t.ses(made.token);
  await t.admin('ai-allow-set', { rule: { n: 2, per: 'day' } });
  assert.equal(await aiMay(t.env, t.deps, c), true);
  assert.equal(await aiSpend(t.env, t.deps, c), true);
  assert.equal(await aiSpend(t.env, t.deps, c), true);
  assert.equal(await aiSpend(t.env, t.deps, c), 'used');
  assert.equal(await aiMay(t.env, t.deps, c), 'used');
  t.advance(DAY);
  assert.equal(await aiSpend(t.env, t.deps, c), true, 'the next Taiwan day');
  await t.admin('ai-allow-set', { rule: { n: 1, per: 'month' } });
  assert.equal(await aiSpend(t.env, t.deps, c), true);
  assert.equal(await aiSpend(t.env, t.deps, c), 'used');
  await t.admin('ai-allow-set', { rule: { n: null, per: 'day' } });
  for (let i = 0; i < 5; i++) assert.equal(await aiSpend(t.env, t.deps, c), true, 'no limit');
  const a = await allowanceOf(t.env, t.deps, c.d, JSON.parse((await t.deps.fsGet(t.env, WALLET_COLLECTION, c.d)).payload));
  assert.equal(a.left, null);
  assert.ok(a.used >= 5);
  // Signed out (another generation): nothing.
  assert.equal(await aiSpend(t.env, t.deps, { ...c, g: 9 }), 'level');
  assert.equal(await aiSpend(t.env, t.deps, null), 'level');
});

test('an account with a verified email gets what the panel opens to every account, and the phone hears what’s left', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  assert.deepEqual(made.ai, { n: 0, per: 'day', left: 0, until: 0, auto: true }, 'by the money left, none typed');
  const c = await t.ses(made.token);
  assert.equal(await aiSpend(t.env, t.deps, c), 'used', 'nothing today: used up, not “no AI”');
  await t.admin('ai-allow-set', { rule: { n: 3, per: 'day', until: T0 + 7 * DAY } });
  assert.equal(await aiSpend(t.env, t.deps, c), true);
  const again = await t.call({ op: 'login', passcode: made.passcode, app: 'stock' });
  assert.deepEqual(again.data.ai, { n: 3, per: 'day', left: 2, until: T0 + 7 * DAY });
  // Its email taken off: none again (one account a person, never twice).
  await t.call({ op: 'mail-remove', qt: again.data.token });
  assert.equal(await aiSpend(t.env, t.deps, await t.ses(again.data.token)), 'level');
  // The week over: back to the free AI a day (none, no money typed).
  t.advance(8 * DAY);
  forgetAllow();
  const later = (await newPass(t.call, t.deps, 'stock')).data;
  assert.equal(await aiSpend(t.env, t.deps, await t.ses(later.token)), 'used');
});

test('one account’s own, and every account there is now; taken off again', async () => {
  const t = setup();
  const a = (await newPass(t.call, t.deps, 'stock')).data;
  const b = (await newPass(t.call, t.deps, 'stock')).data;
  const ca = await t.ses(a.token);
  const cb = await t.ses(b.token);
  const one = await t.own(a, { n: 1, per: 'total' });
  assert.equal(one.ai.n, 1);
  assert.equal(await aiSpend(t.env, t.deps, ca), true, 'an account given its own');
  assert.equal(await aiSpend(t.env, t.deps, ca), 'used');
  assert.equal(await aiSpend(t.env, t.deps, cb), 'used', 'the other: the built-in, none with no money typed');
  const all = await t.admin('ai-grant-all', { rule: { n: 1, per: 'day' } });
  assert.equal(all.changed, 2);
  assert.equal(await aiSpend(t.env, t.deps, cb), true);
  assert.equal(await aiSpend(t.env, t.deps, cb), 'used');
  const view = await t.admin('wallet', { wallet: cb.d.slice(0, 8) });
  assert.equal(view.ai.own.n, 1);
  assert.equal(view.ai.left, 0);
  assert.equal((await t.admin('ai-allow')).own, 2);
  assert.equal((await t.admin('ai-grant-all', { rule: null })).changed, 2);
  assert.equal(await aiSpend(t.env, t.deps, ca), 'used', 'the built-in again: the free AI a day, none with no money typed');
  // A later account follows every account's, not what was given to those there then.
  await t.admin('ai-grant-all', { rule: { n: 7, per: 'day' } });
  const c = (await newPass(t.call, t.deps, 'stock')).data;
  assert.equal(await aiSpend(t.env, t.deps, await t.ses(c.token)), 'used');
  assert.equal((await t.admin('ai-grant', { wallet: 'nobody00', rule: { n: 1 } })).error?.code, 'ECO_PAIR_NOT_FOUND');
  assert.equal((await t.call({ op: 'admin', token: 'o'.repeat(40), action: 'ai-allow-set', rule: { n: -4 } })).status, 400);
});

// Jay 12-08: "a dynamic quota for both showcase and self-created passes, and full account get more
// quota or no limit". The free AI a day follows the money left: a fourteenth a day, US$0.50 at
// most, all of it spendable (Jay 12-09: "allow AI credit to drain to 0"); in points by what an ask
// costs; each account a share, all of them a pool.
test('the free AI a day follows the money left, counted by what each ask costs, and says which limit', async () => {
  assert.deepEqual([publicDay(0).free, publicDay(-1).show], [0, 0], 'nothing left: none');
  assert.ok(publicDay(1.99).free > 0 && Math.abs(publicDay(1.99).usd - 1.99 / 14) < 1e-12, 'the last dollars are spent too, a fourteenth a day');
  assert.ok(publicDay(3).free < publicDay(5).free && publicDay(7).free === publicDay(500).free, 'more money, more a day, up to US$0.50');
  assert.equal(publicDay(500).usd, 0.5);
  assert.ok(publicDay(9).mine >= costOf('apply-ask') && publicDay(9).place >= costOf('law-chat'), 'a deep answer always fits once');
  assert.equal(costOf('words-check'), 1);
  assert.equal(costOf('law-chat'), costOf('apply-ask'), '問法律 counted as the Sonnet answer it is');
  const t = setup();
  await t.admin('ai-set', { provider: 'anthropic', usd: 9 });
  forgetMoney();
  const day = publicDay(9);
  const made = (await newPass(t.call, t.deps, 'stock')).data;
  const login = await t.call({ op: 'login', passcode: made.passcode, app: 'stock' });
  assert.deepEqual(login.data.ai, { n: 100, per: 'day', left: 100, until: 0, auto: true }, 'the phone hears its points: 100, whatever the money');
  const c = await t.ses(login.data.token);
  // Deep answers while they fit, then quick ones, to the point: its own share used up.
  const deep = Math.floor(day.mine / costOf('apply-ask'));
  for (let i = 0; i < deep; i++) assert.equal(await aiSpend(t.env, t.deps, c, costOf('apply-ask')), true);
  assert.equal(await aiSpend(t.env, t.deps, c, costOf('apply-ask')), 'used', 'one more deep one doesn’t fit');
  let quick = 0;
  assert.deepEqual(day.price, { quick: 1, photo: 3, deep: 25 }, 'money enough: the asks’ own costs');
  while ((await aiSpend(t.env, t.deps, c, 1)) === true) quick++;
  assert.equal(quick, 100 - deep * day.price.deep);
  assert.equal(await aiMay(t.env, t.deps, c), 'used');
  // Every account together: once the pool is spent, the next is told it's everyone's ('site'),
  // and nothing of its own is taken.
  let pooled = day.mine;
  let capped = null;
  while (!capped) {
    const other = await t.ses((await newPass(t.call, t.deps, 'stock')).data.token);
    const why = await aiSpend(t.env, t.deps, other, costOf('apply-ask'));
    if (why === true) pooled += costOf('apply-ask');
    else capped = { why, other };
  }
  assert.ok(pooled <= day.free && pooled + costOf('apply-ask') > day.free, 'the pool, never past it');
  assert.equal(capped.why, 'site');
  const left = await allowanceOf(t.env, t.deps, capped.other.d, JSON.parse((await t.deps.fsGet(t.env, WALLET_COLLECTION, capped.other.d)).payload));
  assert.equal(left.left, 100, 'turned away by everyone’s: its own share untouched');
  // A new Taiwan day: all of it again.
  t.advance(DAY);
  assert.equal(await aiSpend(t.env, t.deps, c, costOf('apply-ask')), true);
  // The money all spent: none, said as used up for today.
  await t.admin('ai-set', { provider: 'anthropic', usd: 0 });
  forgetMoney();
  assert.equal(await aiMay(t.env, t.deps, c), 'used');
  // An account Jay gave its own quota, no limit: whatever the money.
  const f = (await newPass(t.call, t.deps, 'stock')).data;
  await t.own(f, { n: null, per: 'day' });
  const cf = await t.ses(f.token);
  for (let i = 0; i < 12; i++) assert.equal(await aiSpend(t.env, t.deps, cf, costOf('apply-ask')), true);
  // An account's own number is points too, as the built-in one (Jay 12-28, one unit): 30 a day is one
  // deep answer and five quick ones.
  const g = (await newPass(t.call, t.deps, 'stock')).data;
  await t.own(g, { n: 30, per: 'day' });
  const cg = await t.ses(g.token);
  assert.equal(await aiSpend(t.env, t.deps, cg, costOf('apply-ask')), true);
  for (let i = 0; i < 5; i++) assert.equal(await aiSpend(t.env, t.deps, cg, 1), true);
  assert.equal(await aiSpend(t.env, t.deps, cg, 1), 'used');
});

// Jay 12-30: "can we lock it in for 100 points? But the value of that point fluctuates".
test('100 points a day whatever the money; an ask takes more of them as it runs low, and gives back what it took', async () => {
  for (const usd of [0.5, 1, 2, 3.5, 5, 7, 50]) {
    const d = publicDay(usd);
    assert.equal(d.points, 100, `US$${usd}`);
    // (What 100 points buy is never more than the account's share, give or take a point's rounding.)
    assert.ok(Math.abs(priceOf(costOf('law-chat'), d.mine) * d.mine - costOf('law-chat') * 100) <= d.mine / 2 + 1e-9);
    if (usd >= 1) assert.ok(d.price.deep <= 100, 'a deep answer fits once');
  }
  assert.equal(publicDay(0).points, 0);
  assert.ok(publicDay(2).price.deep > publicDay(5).price.deep && publicDay(5).price.deep >= publicDay(9).price.deep, 'less money, dearer');
  const t = setup();
  await t.admin('ai-set', { provider: 'anthropic', usd: 2 });
  forgetMoney();
  const day = publicDay(2);
  const c = await t.ses((await newPass(t.call, t.deps, 'stock')).data.token);
  const left = async () => (await allowanceOf(t.env, t.deps, c.d, JSON.parse((await t.deps.fsGet(t.env, WALLET_COLLECTION, c.d)).payload))).left;
  assert.equal(await left(), 100);
  assert.equal(await aiSpend(t.env, t.deps, c, 25), true);
  assert.equal(await left(), 100 - day.price.deep);
  assert.ok(day.price.deep > 25);
  await aiBack(t.env, t.deps, c, 25);
  assert.equal(await left(), 100, 'it came to nothing: all of it back');
  // Cents left: no one's points buy a deep answer, so it's everyone's limit, not theirs.
  await t.admin('ai-set', { provider: 'anthropic', usd: 0.2 });
  forgetMoney();
  assert.equal(await aiSpend(t.env, t.deps, c, 25), 'site');
  assert.equal(await left(), 100);
  // Its own quota: points at their own fixed cost, whatever the money.
  const own = (await newPass(t.call, t.deps, 'stock')).data;
  await t.own(own, { n: 25, per: 'day' });
  assert.equal(await aiSpend(t.env, t.deps, await t.ses(own.token), 25), true);
});
