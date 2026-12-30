// Orbit Securities traded with the app closed (stock-auto.js, the kit's stock-round.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stockRound, stockIncome, dueNow, marketOn, forgetSeen, roundOf } from '../stock-auto.js';
import { FILLS_COLLECTION } from '../stock-fill.js';
import { WALLET_COLLECTION, ECO_APPS } from '../eco.js';
import { stamp } from '../doc-store.js';
import { pack, unpack } from '../kit/stock-codec.mjs';
import { newAccount, placeOrder, setPlan, replay } from '../kit/stock-account.mjs';
import { noteWords, brokerRound } from '../kit/stock-round.mjs';

const COLL = ECO_APPS.stock.collection;
const tw = s => Date.parse(`${s}:00+08:00`);
const MIN = 60_000;
// Tuesday 2026-12-15 (示範 prices): 0050 opens at 100 and rises 1 every half hour.
const open = tw('2026-12-15T09:00');
const priceAt = t => 100 + Math.max(0, Math.floor((Math.min(t, tw('2026-12-15T13:30')) - open) / (30 * MIN)));
const meta = (symbol, t, price) => ({ symbol, regularMarketPrice: price, chartPreviousClose: 99, currency: symbol.endsWith('=X') ? 'TWD' : 'TWD', instrumentType: symbol.endsWith('=X') ? 'CURRENCY' : 'ETF', exchangeTimezoneName: 'Asia/Taipei', regularMarketTime: t / 1000 - 30, longName: 'Example 50 ETF', currentTradingPeriod: { regular: { start: open / 1000, end: tw('2026-12-15T13:30') / 1000 } } });
function world({ dividends = {} } = {}) {
  const docs = new Map();
  const told = [];
  const w = { now: open, docs, told, reads: 0 };
  const key = (c, id) => `${c}/${id}`;
  w.put = (c, id, payload, at) => docs.set(key(c, id), { payload, updateTime: stamp(at) });
  w.deps = {
    now: () => w.now,
    fsGet: async (env, c, id) => (docs.has(key(c, id)) ? { exists: true, ...docs.get(key(c, id)) } : { exists: false, updateTime: '', payload: '' }),
    fsWrite: async (env, c, id, payload, pre) => {
      const had = docs.get(key(c, id));
      if (pre?.updateTime && had?.updateTime !== pre.updateTime) throw Object.assign(new Error('changed'), { precondition: true });
      w.put(c, id, payload, w.now);
      return { updateTime: docs.get(key(c, id)).updateTime };
    },
    fsList: async (env, c) => [...docs].filter(([k]) => k.startsWith(`${c}/`)).map(([k, d]) => ({ id: k.slice(c.length + 1), payload: '', updateTime: d.updateTime })),
    checkStock: async () => null,
    notifyNow: async (env, id, app, kind, make) => void told.push({ id, app, kind, ...make('zh') }),
    read: async url => {
      w.reads++;
      const u = new URL(url);
      if (u.pathname.includes('/spark')) return { spark: { result: u.searchParams.get('symbols').split(',').map(symbol => ({ symbol, response: [{ meta: meta(symbol, w.now, symbol.endsWith('=X') ? 32 : priceAt(w.now)), timestamp: [], indicators: { quote: [{ close: [] }] } }] })) } };
      if (u.pathname.includes('/chart/')) {
        const symbol = decodeURIComponent(u.pathname.split('/').pop());
        const ts = [];
        for (let t = open; t <= Math.min(w.now, tw('2026-12-15T13:25')); t += 5 * MIN) ts.push(t);
        const at = ts.map(priceAt);
        return { chart: { result: [{ meta: meta(symbol, w.now, priceAt(w.now)), timestamp: ts.map(t => t / 1000), indicators: { quote: [{ open: at, high: at, low: at, close: at, volume: at }] }, events: { dividends } }] } };
      }
      throw new Error(`not read here: ${url}`);
    }
  };
  w.account = async id => unpack(docs.get(key(COLL, id)).payload);
  w.wallet = (id = 'acc') => w.put(WALLET_COLLECTION, id, JSON.stringify({ v: 1, created: tw('2026-12-01T09:00'), entries: [], snap: {}, settings: {}, apps: {} }), open - 3_600_000);
  return w;
}
const quote = (t, price) => ({ symbol: '0050.TW', name: 'Example 50 ETF', kind: 'etf', market: 'TW', currency: 'TWD', price, prev: 99, marketTime: t, session: { start: open, end: tw('2026-12-15T13:30') }, tz: 'Asia/Taipei', got: t });
const start = () => newAccount(500_000, tw('2026-12-01T09:00'), 'demo-account');

test('an order placed before the open fills by itself, goes on the account and is told once', async () => {
  forgetSeen();
  const w = world();
  w.wallet();
  const t0 = tw('2026-12-15T08:00');
  const placed = placeOrder(start(), { symbol: '0050.TW', side: 'sell', type: 'market', qty: 1, fresh: true }, { quote: quote(t0, 99), rates: { TWD: 1 }, now: t0, id: 'x' });
  assert.ok(placed.error, 'nothing held yet: no sale');
  const buy = placeOrder(start(), { symbol: '0050.TW', side: 'buy', type: 'limit', limit: 102, qty: 1000, fresh: true }, { quote: quote(t0, 99), rates: { TWD: 1 }, now: t0, id: 'order-a1' });
  assert.ifError(buy.error);
  w.put(COLL, 'acc', await pack(buy.account), t0);
  // Before the open: seen, nothing filled.
  w.now = tw('2026-12-15T08:10');
  await stockRound({}, w.deps, w.now);
  assert.equal((await w.account('acc')).orders[0].status, 'open');
  const reads = w.reads;
  w.now = tw('2026-12-15T08:40');
  await stockRound({}, w.deps, w.now);
  assert.equal(w.reads, reads, 'a shut market is not asked again');
  w.now = tw('2026-12-15T09:06');
  assert.equal((await stockRound({}, w.deps, w.now)).traded, 1);
  const account = await w.account('acc');
  assert.equal(account.orders[0].status, 'filled');
  assert.equal(replay(account, w.now).positions['0050.TW'].qty, 1000);
  assert.equal(w.told.length, 1);
  assert.equal(w.told[0].kind, 'fill');
  assert.match(w.told[0].title, /^買進 .+ 成交$/);
  assert.match(w.told[0].body, /^1 張，成交價 100\.00，共 NT\$/);
  assert.ok(JSON.parse(w.docs.get(`${FILLS_COLLECTION}/acc`).payload).fills['order-a1']);
  w.now += 2 * MIN;
  await stockRound({}, w.deps, w.now);
  assert.equal(w.told.length, 1);
});

test('a limit never reached lapses after the close, and its money is free again', async () => {
  forgetSeen();
  const w = world();
  w.wallet();
  const t0 = tw('2026-12-15T09:01');
  const buy = placeOrder(start(), { symbol: '0050.TW', side: 'buy', type: 'limit', limit: 95, qty: 1000, fresh: true }, { quote: quote(t0, 100), rates: { TWD: 1 }, now: t0, id: 'order-b1' });
  assert.ifError(buy.error);
  w.put(COLL, 'acc', await pack(buy.account), t0);
  for (const at of ['09:10', '11:00', '13:32', '15:10']) {
    w.now = tw(`2026-12-15T${at}`);
    await stockRound({}, w.deps, w.now);
  }
  assert.equal((await w.account('acc')).orders[0].status, 'expired');
  assert.deepEqual(w.told.map(x => x.kind), ['order']);
  assert.match(w.told[0].body, /限價 95\.00 買進 1 張/);
});

test('a monthly plan buys on its day with nobody opening the app', async () => {
  forgetSeen();
  const w = world();
  w.wallet();
  const made = setPlan(start(), { symbol: '0050.TW', amount: 3000, day: 15, name: '示範 50', kind: 'etf', market: 'TW', currency: 'TWD' }, tw('2026-12-10T12:00'));
  w.put(COLL, 'acc', await pack(made.account), tw('2026-12-10T12:00'));
  // (Its terms kept the day it was made.)
  w.now = tw('2026-12-10T12:10');
  await stockRound({}, w.deps, w.now);
  w.now = tw('2026-12-15T09:20');
  await stockRound({}, w.deps, w.now);
  const account = await w.account('acc');
  assert.equal(account.orders.length, 1);
  assert.equal(account.orders[0].status, 'filled');
  assert.equal(w.told[0].title, '定期定額買進 示範 50');
  w.now += 30 * MIN;
  await stockRound({}, w.deps, w.now);
  assert.equal(w.told.length, 1);
});

test('a phone that saved meanwhile wins, and one in use is left alone', async () => {
  forgetSeen();
  const w = world();
  w.wallet();
  const t0 = tw('2026-12-15T09:01');
  const buy = placeOrder(start(), { symbol: '0050.TW', side: 'buy', type: 'limit', limit: 102, qty: 1000, fresh: true }, { quote: quote(t0, 100), rates: { TWD: 1 }, now: t0, id: 'order-c1' });
  w.now = tw('2026-12-15T09:10');
  w.put(COLL, 'acc', await pack(buy.account), w.now - 20_000);
  assert.equal((await stockRound({}, w.deps, w.now)).looked, 0);
  w.put(COLL, 'acc', await pack(buy.account), w.now - 5 * MIN);
  const write = w.deps.fsWrite;
  w.deps.fsWrite = async (env, c, ...rest) => {
    if (c === COLL) throw Object.assign(new Error('changed'), { precondition: true });
    return write(env, c, ...rest);
  };
  assert.equal((await roundOf({}, w.deps, 'acc', w.now)).busy, true);
  assert.equal(w.told.length, 0);
});

test('a dividend is found and told with the app closed', async () => {
  forgetSeen();
  const ex = tw('2026-12-15T09:00');
  const w = world({ dividends: { [ex / 1000]: { amount: 1, date: ex / 1000 } } });
  w.wallet();
  const held = { ...start() };
  held.events = [...held.events, { id: 'fill:h1', type: 'fill', t: tw('2026-12-02T10:00'), orderId: 'h1', symbol: '0050.TW', name: 'Example 50 ETF', kind: 'etf', market: 'TW', currency: 'TWD', side: 'buy', qty: 1000, price: 98, quote: 98, gross: 98_000, commission: 20, tax: 0, fee: 0, total: 98_020, twd: 1 }];
  w.put(COLL, 'acc', await pack(held), tw('2026-12-02T10:00'));
  // (Every slot of the 14:20 look: the account is in one of them.)
  for (let m = 20; m < 60; m += 2) {
    w.now = Date.parse(`2026-12-15T06:${m}:00Z`);
    await stockIncome({}, w.deps, w.now);
  }
  const div = (await w.account('acc')).events.find(e => e.type === 'div');
  assert.equal(div.gross, 1000);
  assert.equal(w.told.length, 1);
  assert.match(w.told[0].title, /除息$/);
});

test('when an account is looked at: only what can trade now, and what ran past its end', () => {
  const us = { market: 'US', symbol: 'AAPL', kind: 'stock' };
  assert.equal(marketOn(us, Date.parse('2026-12-15T15:00:00Z')), true);
  assert.equal(marketOn(us, Date.parse('2026-12-15T13:00:00Z')), false);
  assert.equal(marketOn({ ...us, ext: true }, Date.parse('2026-12-15T13:00:00Z')), true);
  assert.equal(marketOn({ market: 'TW', symbol: '0050.TW', kind: 'etf' }, tw('2026-12-19T10:00')), false, 'a Saturday');
  const a = { ...start(), orders: [{ id: 'o1', status: 'open', ...us, expires: Date.parse('2026-12-15T21:00:00Z') }] };
  assert.equal(dueNow(a, 1, Date.parse('2026-12-15T13:00:00Z')), false);
  assert.equal(dueNow(a, 1, Date.parse('2026-12-15T21:02:00Z')), true);
});

test('an order the broker places has one id wherever the round is run', () => {
  const now = tw('2026-12-15T10:00');
  // Bought on margin with no credit account: the broker closes it.
  const a = { ...start(), events: [...start().events, { id: 'loan:m1', type: 'borrow', t: now - 86_400_000, currency: 'TWD', amount: 60_000, rate: 0.06, symbol: '0050.TW' }, { id: 'fill:m1', type: 'fill', t: now - 86_400_000, orderId: 'm1', symbol: '0050.TW', name: 'Example 50 ETF', kind: 'etf', market: 'TW', currency: 'TWD', side: 'buy', qty: 1000, price: 100, quote: 100, gross: 100_000, commission: 20, tax: 0, fee: 0, total: 100_020, twd: 1, financed: 60_000 }] };
  const go = () => brokerRound(a, { quotes: new Map([['0050.TW', quote(now, 100)]]), rates: { TWD: 1 }, now });
  const [x, y] = [go(), go()];
  assert.ok(x.account.orders.length >= 1);
  assert.deepEqual(x.account.orders.map(o => o.id), y.account.orders.map(o => o.id));
  assert.equal(x.notes[0].kind, 'margin');
});

test('every notice has a title and a body in both languages', () => {
  const n = { symbol: 'X', side: 'sell', qty: 1500, price: 10, total: 15_000, gain: 200, currency: 'TWD', market: 'TW', instrument: 'stock', type: 'limit', limit: 10, amount: 100, by: open, ratio: 1.2, reason: 'funds' };
  for (const what of ['fill', 'plan', 'planSkipped', 'planEnded', 'expired', 'rejected', 'td', 'forced', 'termDue', 'noCredit', 'dayCover', 'od', 'odDefault', 'odSale', 'call', 'callOn', 'callMet', 'callPaid', 'called', 'divEx', 'divPaid', 'coupon', 'matured', 'interest', 'split'])
    for (const lang of ['zh', 'en']) {
      const w = noteWords({ ...n, what, ratio: 1.2 }, lang, '示範');
      assert.ok(w.title && w.body, what);
      assert.doesNotMatch(w.title + w.body, /undefined|NaN|—/, `${what} ${lang}`);
    }
  assert.match(noteWords({ ...n, what: 'fill' }).body, /賺 NT\$200$/);
});
