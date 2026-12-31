// Orbit Securities for the AI apps (mcp/securities.js): the market is Securities' own code's answer
// (its ask.mjs, tested there); here, what's asked of it, and the changes made by the app's own rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';
import { newAccount, replay } from '../kit/stock-account.mjs';
import { pack as stockPack } from '../kit/stock-codec.mjs';

const T0 = Date.parse('2026-12-18T02:00:00Z');
const PRICE = { '2330.TW': [50, 'TWD', 'EQUITY'], 'USDTWD=X': [32, 'TWD', 'CURRENCY'], AAPL: [200, 'USD', 'EQUITY'] };
const roc = t => {
  const d = new Date(t + 8 * 3_600_000);
  return `${d.getUTCFullYear() - 1911}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
};
const DAY = 86_400_000;
const IPO = { fields: ['抽籤日期', '證券名稱', '證券代號', '發行市場', '申購開始日', '申購結束日', '承銷價(元)', '撥券日期(上市、上櫃日期)', '申購股數', '中籤率(%)'], data: [[roc(T0 + 4 * DAY), '示範新股', '9998', '初上市', roc(T0 - 2 * DAY), roc(T0 + 2 * DAY), '20', roc(T0 + 9 * DAY), '1,000', '']] };
async function rig(start = 100_000) {
  const docs = new Map([['stock', await stockPack(newAccount(start, Date.parse('2026-01-01T00:00:00Z'), 'demo'))]]);
  const asked = [];
  const { tools, finders } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => ({ doc: { exists: docs.has(app), updateTime: 'u' }, text: docs.get(app) ?? '', value: docs.has(app) ? await unpack(docs.get(app)) : null }),
    writeApp: async (ctx, app, doc, t) => (docs.set(app, t), 'u2')
  });
  let clock = T0;
  const stockRead = async (env, url) => {
    const u = decodeURIComponent(url);
    if (u.includes('publicForm')) return IPO;
    if (!u.includes('spark')) return { msgArray: [] };
    const list = /symbols=([^&]+)/.exec(u)[1].split(',').filter(x => PRICE[x]);
    return { spark: { result: list.map(x => ({ symbol: x, response: [{ meta: { symbol: x, longName: x, currency: PRICE[x][1], regularMarketPrice: PRICE[x][0], chartPreviousClose: PRICE[x][0], instrumentType: PRICE[x][2], regularMarketTime: clock / 1000 }, timestamp: [clock / 1000], indicators: { quote: [{ close: [PRICE[x][0]] }] } }] })) } };
  };
  const answers = { find: ({ q }) => ({ found: q === '台積電' ? [{ symbol: '2330.TW', name: '台積電' }, { symbol: 'TSM', name: '台積電 ADR' }] : q === '台積' ? [{ symbol: '2330.TW', name: '台積電' }, { symbol: 'TSM', name: '台積電 ADR' }] : [] }) };
  const ctx = { env: {}, docId: 'someone', deps: { now: () => (clock += 10), sha256Hex: async s => Buffer.from(s).toString('hex').padEnd(64, '0'), stockRead, stockIpo: async (env, id, key) => (asked.push(['ipo', id, key]), clock), ask: async (env, slug, app, q, args) => (asked.push([`${slug}.${q}`, args]), answers[q] ? answers[q](args) : { q }) } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, asked, finders, ctx, account: async () => unpack(docs.get('stock')), put: async a => docs.set('stock', await stockPack(a)) };
}

test('the market and one stock in full are asked of Securities’ own code, with nothing of the account', async () => {
  const r = await rig();
  await r.call('securities_quote', { symbol: '台積電', range: '1y' });
  await r.call('securities_market', { what: 'ipos' });
  assert.deepEqual(r.asked, [['securities.stock', { q: '台積電', show: ['chart'], range: '1y' }], ['securities.market', { what: 'ipos' }]]);
  assert.deepEqual((await r.finders.get('securities')('台積電', r.ctx))[0].open, { tool: 'securities_quote', args: { symbol: '2330.TW' } });
});

test('a plan, an alert: made by name, changed, listed, stopped', async () => {
  const r = await rig();
  const p = await r.call('securities_manage', { what: 'plan', symbol: '台積電', amount: 3000, day: 6 });
  assert.equal(p.error, undefined);
  assert.deepEqual([p.plan.symbol, p.plan.everyMonthNTD, p.plan.next], ['2330.TW', 3000, '2027-01-06']);
  await r.call('securities_manage', { what: 'plan', symbol: '2330', amount: 5000, day: 6 });
  const al = await r.call('securities_manage', { what: 'alert', symbol: '2330', when: 'below', price: 40 });
  assert.equal(al.error, undefined);
  assert.match((await r.call('securities_manage', { what: 'alert', symbol: '2330', when: 'below', price: 60 })).error, /already there/);
  const a = await r.call('securities_account');
  assert.deepEqual(a.plans.map(x => x.everyMonthNTD), [5000], 'one plan a symbol');
  assert.equal(a.alerts[0].price, 40);
  assert.equal((await r.call('securities_manage', { what: 'plan_stop', symbol: '2330' })).stopped.symbol, '2330.TW');
  await r.call('securities_manage', { what: 'alert_remove', id: al.alert.id });
  const b = await r.call('securities_account');
  assert.deepEqual([b.plans, b.alerts], [[], []]);
  assert.match((await r.call('securities_manage', { what: 'plan', symbol: '台積', amount: 3000, day: 6 })).error, /could be 台積電 \(2330.TW\)/, 'never a guess');
});

test('換匯, 定存 and 新股申購 move the account’s own money', async () => {
  const r = await rig();
  const x = await r.call('securities_manage', { what: 'exchange', from: 'twd', to: 'usd', amount: 32_000 });
  assert.equal(x.error, undefined);
  const usd = replay(await r.account(), T0 + 1e6).cash.USD;
  assert.ok(usd > 950 && usd < 1000, `${usd}`);
  assert.match((await r.call('securities_manage', { what: 'exchange', from: 'TWD', to: 'USD', amount: 1e6 })).error, /現金不足/);
  const d = await r.call('securities_manage', { what: 'deposit', amount: 10_000, months: 3 });
  assert.equal(d.opened.months, 3);
  assert.equal((await r.call('securities_account')).timeDeposits.length, 1);
  assert.equal((await r.call('securities_manage', { what: 'deposit_break', id: d.opened.id })).closed.amount, 10_000);
  const i = await r.call('securities_manage', { what: 'ipo', symbol: '9998' });
  assert.equal(i.error, undefined);
  assert.equal(i.applied.heldNTD, 20_020);
  assert.deepEqual(r.asked.at(-1).slice(0, 2), ['ipo', 'someone']);
  assert.match((await r.call('securities_manage', { what: 'ipo', symbol: '9998' })).error, /already applied/);
  assert.match((await r.call('securities_manage', { what: 'ipo', symbol: '1234' })).error, /No open subscription/);
  const poor = await rig(10_000);
  assert.match((await poor.call('securities_manage', { what: 'ipo', symbol: '9998' })).error, /現金不足/);
  assert.equal(poor.asked.length, 0, 'nothing sent without the money');
});

test('an order: by name, and short or on margin only when said and opened', async () => {
  const r = await rig();
  assert.equal((await r.call('securities_order', { symbol: '台積電', side: 'buy', qty: 100, type: 'limit', limit: 50 })).placed.symbol, '2330.TW');
  assert.match((await r.call('securities_order', { symbol: '2330', side: 'sell', qty: 1000 })).error, /Only 0 of 2330.TW/);
  assert.match((await r.call('securities_order', { symbol: '2330', side: 'sell', qty: 1000, short: true })).error, /信用帳戶/);
  assert.match((await r.call('securities_order', { symbol: '2330', side: 'buy', qty: 1000, margin: true })).error, /信用帳戶/);
  assert.match((await r.call('securities_order', { symbol: 'AAPL', side: 'buy', qty: 1 })).error, /複委託帳戶|現金不足/);
});
