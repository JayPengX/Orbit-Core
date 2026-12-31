// Orbit Money for the AI apps (mcp/money.js): the books counted by the app's own rules (kit/money-*.mjs),
// whatever the person can change there changed the same way, and undone the same way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';
import * as Bk from '../kit/money-books.mjs';

const T0 = Date.parse('2026-12-18T04:00:00Z');
async function rig(books = {}) {
  const docs = new Map([['money', await pack({ kind: 'gzip', mark: 'm1:' }, { ...Bk.emptyBooks(), v: 1, accts: { cash: { id: 'cash', name: '現金', kind: 'cash', open: 5000, inTotal: true, order: 0, u: 1 }, bank: { id: 'bank', name: '示範銀行', kind: 'bank', open: 50000, inTotal: true, order: 1, u: 1 }, card: { id: 'card', name: '示範信用卡', kind: 'credit', open: 0, inTotal: true, close: 5, due: 20, order: 2, u: 1 }, easy: { id: 'easy', name: '悠遊卡', kind: 'ticket', open: 100, inTotal: true, order: 3, u: 1, reload: { on: true, from: 'bank', amt: 500, below: 100 } } }, cards: { lp: { id: 'lp', acct: 'card', name: 'LINE Pay', last4: '', u: 1 } }, ...books })]]);
  let now = T0;
  const { tools } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => ({ doc: { exists: docs.has(app), updateTime: 'u' }, text: docs.get(app) ?? '', value: docs.has(app) ? await unpack(docs.get(app)) : null }),
    writeApp: async (ctx, app, doc, t) => (docs.set(app, t), 'u2')
  });
  const ctx = { env: {}, deps: { now: () => (now += 1000) } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, books: async () => unpack(docs.get('money')) };
}
const ok = r => (assert.equal(r.error, undefined), r);

test('a spend on a card under an account, a stored-value card topping itself up, both as the app keeps them', async () => {
  const r = await rig();
  const pay = ok(await r.call('money_add', { kind: 'out', amount: 300, account: 'line pay', category: 'Food', sub: 'Dinner' }));
  assert.deepEqual([pay.logged.account, pay.logged.paidWith, pay.logged.sub], ['示範信用卡', 'LINE Pay', 'food:dinner']);
  const ride = ok(await r.call('money_add', { kind: 'out', amount: 130, account: '悠遊卡', category: '捷運公車' }));
  assert.equal(ride.autoTopUp, 500, 'short of the fare: topped up');
  assert.deepEqual([ride.logged.category, ride.logged.sub, ride.balance['悠遊卡']], ['transport', 'transport:ride', 470]);
  const acc = ok(await r.call('money_accounts'));
  assert.deepEqual(acc.accounts.map(a => a.balance), [5000, 49500, -300, 470]);
  assert.equal(acc.total.net, 5000 + 49500 - 300 + 470);
  ok(await r.call('money_delete', { id: ride.logged.id }));
  assert.equal(ok(await r.call('money_accounts')).accounts[3].balance, 100, 'its top-up goes with it');
  assert.match((await r.call('money_add', { kind: 'out', amount: 60, account: '現金', category: '咖啡' })).error, /Maybe: .*飲料/);
});

test('friends’ shares and refunds come off the spend, never more than it', async () => {
  const r = await rig();
  const d = ok(await r.call('money_add', { kind: 'out', amount: 1200, account: '示範信用卡', category: '餐飲', friends: [{ name: '小明', amount: 400 }, { name: '小華', amount: 400, paid: true }] }));
  assert.equal(d.logged.cameBack.length, 2);
  let s = ok(await r.call('money_summary'));
  assert.equal(s.spending, 400);
  assert.deepEqual(s.coming.friendsOwe.map(x => [x.who, x.amount]), [['小明', 400]]);
  assert.match((await r.call('money_add', { kind: 'refund', amount: 500, account: '示範信用卡', of: d.logged.id })).error, /At most NT\$400/);
  assert.match((await r.call('money_edit', { id: d.logged.id, amount: 700 })).error, /already come back/);
  ok(await r.call('money_edit', { id: s.coming.friendsOwe[0].id, received: true }));
  s = ok(await r.call('money_summary'));
  assert.deepEqual(s.coming.friendsOwe, []);
  assert.equal(ok(await r.call('money_accounts')).accounts[0].balance, 5800);
  assert.match((await r.call('money_add', { kind: 'out', amount: 100, account: '現金', category: '餐飲', friends: [{ name: 'A', amount: 200 }] })).error, /more than/);
});

test('figures for any period, against the one before and what’s usual', async () => {
  const entries = {};
  const add = (d, amt, cat, note) => (entries[`e${Object.keys(entries).length}`] = { id: `e${Object.keys(entries).length}`, d, k: 'out', amt, cat, sub: '', note, a: 'cash', t: 1, u: 1 });
  for (const m of ['2026-09', '2026-10', '2026-11']) (add(`${m}-01`, 1000, 'food', '早市'), add(`${m}-20`, 3000, 'food', '示範超市'));
  add('2026-12-02', 2500, 'food', '示範超市');
  add('2026-12-10', 500, 'fun', '');
  const r = await rig({ entries });
  const s = ok(await r.call('money_summary', { more: ['places', 'largest', 'trend', 'review'] }));
  assert.equal(s.spending, 3000);
  assert.deepEqual([s.before.spending, s.before.to], [1000, '2026-11-18'], 'the same days of November');
  assert.deepEqual([s.usualMonth.spending, s.usualMonth.byToday], [4000, 1000]);
  assert.equal(s.spendingByCategory[0].usual.is, 'less than usual', 'bought twice a month: against the whole month');
  assert.equal(s.trend.length, 4);
  assert.equal(ok(await r.call('money_summary', { from: '2026-09-01', to: '2026-11-30', more: ['places'] })).places[0].name, '示範超市');
  assert.equal(ok(await r.call('money_summary', { period: 'year' })).spending, 15000);
  assert.equal(ok(await r.call('money_summary', { category: 'fun' })).spendingByCategory[0].amount, 500);
  assert.match((await r.call('money_summary', { month: '2026-13' })).error, /YYYY-MM/);
});

test('set up: balance, accounts, categories, repeats and reminders, each changed and taken back', async () => {
  const r = await rig();
  ok(await r.call('money_manage', { what: 'balance', account: '現金', amount: 4200 }));
  const acc = ok(await r.call('money_manage', { what: 'account', name: '示範郵局', kind: 'bank', amount: 800 })).account;
  assert.equal(ok(await r.call('money_accounts')).accounts.at(-1).balance, 800);
  assert.match((await r.call('money_manage', { what: 'account', name: '現金', kind: 'cash' })).error, /already/);
  const own = ok(await r.call('money_manage', { what: 'category', name: '桌遊', parent: '娛樂' })).category;
  assert.equal(ok(await r.call('money_add', { kind: 'out', amount: 500, account: '現金', category: '桌遊' })).logged.sub, own.id);
  assert.match((await r.call('money_manage', { what: 'category_delete', id: own.id })).error, /1 entries/);
  const rent = ok(await r.call('money_manage', { what: 'repeat', name: '房租', amount: 9000, account: '示範銀行', category: '房租房貸', day: '1', starts: '2026-11-01' }));
  assert.deepEqual([rent.repeat.next, rent.loggedNow], ['2027-01-01', 2]);
  assert.match((await r.call('money_manage', { what: 'repeat', amount: 1, account: '現金', category: '餐飲', day: '40' })).error, /1 to 31/);
  const sub = ok(await r.call('money_manage', { what: 'reminder', name: '示範影音', starts: '2026-12-01', lasts: 1, unit: 'month', renewsItself: true })).reminder;
  assert.deepEqual([sub.renews, sub.daysLeft], ['2027-01-01', 14]);
  const s = ok(await r.call('money_summary'));
  assert.deepEqual([s.coming.repeats[0].name, s.coming.reminders[0].name], ['房租', '示範影音']);
  const list = ok(await r.call('money_manage', { what: 'list' }));
  assert.deepEqual([list.repeats.length, list.reminders.length], [1, 1]);
  ok(await r.call('money_manage', { what: 'repeat_delete', id: rent.repeat.id }));
  ok(await r.call('money_manage', { what: 'reminder_delete', id: sub.id }));
  assert.equal(ok(await r.call('money_manage', { what: 'account_close', id: acc.id })).closed, true);
  ok(await r.call('money_manage', { what: 'account_open', id: acc.id }));
  const b = await r.books();
  assert.equal(Bk.live(b.recur).length + Bk.live(b.renew).length, 0);
  assert.equal(b.renew[sub.id].del, 1, 'a removal another phone sees');
});

test('one person’s own categories never show for the next', async () => {
  const mine = await rig({ cats: { 'c-1': { id: 'c-1', k: 'out', parent: '', zh: '示範自訂', icon: 'grid', color: '#8e8e93', order: 0, u: 1 } } });
  const theirs = await rig();
  assert.match(JSON.stringify(await mine.call('money_categories')), /示範自訂/);
  assert.doesNotMatch(JSON.stringify(await theirs.call('money_categories')), /示範自訂/);
});
