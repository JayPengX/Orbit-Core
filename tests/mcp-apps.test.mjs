// Each Orbit app's own tools for the AI apps (Jay 12-18: "支援所有10個app的眾多功能", mcp-apps.js):
// each change made the way the app itself makes it, so a phone merging the Pass's copy keeps it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';
import { newAccount } from '../kit/stock-account.mjs';
import { pack as stockPack } from '../kit/stock-codec.mjs';

// The apps' data as plain packed text (mcp.js seals and versions it; its own tests cover that).
function rig(seed = {}) {
  const docs = new Map(Object.entries(seed));
  let clock = Date.parse('2026-12-18T02:00:00Z');
  let v = 0;
  const h = {
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => {
      const text = docs.get(app);
      if (text == null) return { doc: { exists: false }, text: '', value: null };
      return { doc: { exists: true, updateTime: `u${v}` }, text, value: await unpack(text) };
    },
    writeApp: async (ctx, app, doc, text) => {
      docs.set(app, text);
      return `u${++v}`;
    }
  };
  const { tools } = makeAppTools(h);
  const ctx = { env: {}, deps: { now: () => (clock += 1000), siteJson: async (env, path) => (path === 'words/data/words.json' ? [['brave', 'adj.', 2, 'adj. 勇敢的', 'brev']] : null) } };
  const call = async (name, args = {}) => {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, name);
    try {
      return { out: await tool.run(args, ctx) };
    } catch (error) {
      return { error: error.message };
    }
  };
  const value = async app => unpack(docs.get(app));
  return { tools, call, value, docs, ctx };
}

test('every tool says what it does, in a schema an app can check', () => {
  const { tools } = rig();
  const names = new Set();
  for (const t of tools) {
    assert.match(t.name, /^(money|class|transit|weather|news|words|sports|beats|law|securities|apply)_[a-z_]+$/);
    assert.ok(!names.has(t.name), t.name);
    names.add(t.name);
    assert.ok(t.description.length > 40, t.name);
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(typeof t.annotations.readOnlyHint, 'boolean');
  }
  for (const app of ['money', 'class', 'transit', 'weather', 'news', 'words', 'sports', 'beats', 'law', 'securities']) assert.ok([...names].filter(n => n.startsWith(`${app}_`)).length >= 2, app);
  assert.ok(tools.filter(t => t.name.startsWith('securities_')).every(t => /simulated|play money|模擬/.test(t.description)));
});

test('Money: an entry logged, changed and removed as the app keeps records (newest u, a tombstone)', async () => {
  const books = { v: 1, accts: { a1: { id: 'a1', name: '現金', kind: 'cash', open: 1000, u: 1 }, a2: { id: 'a2', name: '悠遊卡', kind: 'ticket', open: 0, u: 1 } }, cards: {}, entries: {}, budgets: {}, recur: {}, cats: {} };
  const r = rig({ money: await pack({ kind: 'gzip', mark: 'm1:' }, books) });
  const add = await r.call('money_add', { kind: 'out', amount: 85, account: '現金', category: '餐飲', sub: '午餐', note: '便當' });
  assert.ok(!add.error, add.error);
  assert.equal(add.out.logged.categoryName, '餐飲');
  assert.equal(add.out.logged.sub, 'food:lunch');
  assert.match(r.docs.get('money'), /^m1:H4sI/);
  const move = await r.call('money_add', { kind: 'move', amount: 200, account: '現金', to: '悠遊卡' });
  assert.ok(!move.error, move.error);
  const acc = await r.call('money_accounts');
  assert.deepEqual(acc.out.accounts.map(a => a.balance), [715, 200]);
  assert.equal(acc.out.total.net, 915);
  const id = add.out.logged.id;
  assert.ok(!(await r.call('money_edit', { id, amount: 90 })).error);
  const sum = await r.call('money_summary', { month: '2026-12' });
  assert.equal(sum.out.spending, 90);
  assert.ok((await r.call('money_add', { kind: 'out', amount: 10, account: '不存在' })).error);
  assert.ok((await r.call('money_add', { kind: 'in', amount: 10, account: '現金', category: '餐飲' })).error);
  await r.call('money_budget_set', { category: 'food', amount: 3000 });
  assert.equal((await r.call('money_summary')).out.budgets[0].left, 2910);
  await r.call('money_delete', { id });
  const after = await r.value('money');
  assert.equal(after.entries[id].del, 1);
  assert.ok(after.entries[id].u > 0);
  assert.equal((await r.call('money_entries')).out.count, 1);
});

test('Class: today’s lessons with a swap, and to-dos added, finished and removed in its own rows', async () => {
  const tt = [[], [['M', '數學', '王老師', '201'], ['E', '英文']], [[], ['M', 'E'], ['E', 'M']], [['08:10', '09:00'], ['09:10', '10:00']], [], [], 0, '', '', [], 0, [['2026-12-21', 0, '2026-12-22', 0]], [], [], [], '示範高中'];
  const r = rig({ orbit: await pack({ kind: 'orbit' }, tt) });
  const mon = await r.call('class_timetable', { date: '2026-12-21' });
  assert.equal(mon.out.weekday, '星期一');
  assert.deepEqual(mon.out.lessons.map(l => l.subject), ['英文', '英文']);
  assert.equal(mon.out.lessons[0].time, '08:10–09:00');
  const add = await r.call('class_todo_add', { text: '習作 p.30', kind: 'hw', subject: '數學', due: '2026-12-21' });
  assert.ok(!add.error, add.error);
  assert.match(r.docs.get('orbit'), /^\[ORBIT\]/);
  const id = add.out.added.id;
  assert.ok(id.length <= 16);
  await r.call('class_todo_update', { id, done: true });
  const v = await r.value('orbit');
  assert.equal(v[14][0][5], 1);
  assert.equal(v[14][0][2], '數學');
  assert.equal((await r.call('class_todos')).out.todos.length, 0);
  assert.ok((await r.call('class_todo_add', { text: 'x', subject: '體育' })).error);
  await r.call('class_lesson_set', { weekday: 1, period: 2, subject: 'M' });
  assert.deepEqual((await r.value('orbit'))[2][1], ['M', 'M']);
  await r.call('class_todo_delete', { id });
  assert.equal((await r.value('orbit'))[14].length, 0);
});

test('Transit and Weather: places and pins in Taiwan, the copy’s time moved on so the app takes it', async () => {
  const r = rig({ transit: `t1:${JSON.stringify({ v: 1, groups: [], places: [], saved: [], prefs: {}, t: 5 })}`, weather: `w1:${JSON.stringify({ pins: [{ id: 'pold01', name: '家', lat: 25.0, lon: 121.5, t: 5 }], t: 5 })}` });
  assert.ok((await r.call('transit_place_add', { name: '學校', lat: 0, lon: 0 })).error);
  const p = await r.call('transit_place_add', { name: '學校', lat: 25.04, lon: 121.56, icon: 'school' });
  assert.ok(!p.error, p.error);
  const trip = await r.call('transit_trip_add', { to: '學校', time: '09:30', by: 'arrive', days: [1, 2, 3, 4, 5] });
  assert.ok(!trip.error, trip.error);
  const t = await r.value('transit');
  assert.ok(t.t > 5);
  assert.equal(t.saved[0].to.name, '學校');
  assert.equal(t.saved[0].from, null);
  const pin = await r.call('weather_pin_add', { name: '學校', lat: 25.04, lon: 121.56, county: '臺北市', town: '信義區', days: [1, 2, 3, 4, 5] });
  assert.ok(!pin.error, pin.error);
  await r.call('weather_pin_remove', { pin: '家' });
  const w = await r.value('weather');
  assert.ok(w.gone.pold01 >= 5);
  assert.deepEqual((await r.call('weather_pins')).out.pins.map(x => x.name), ['學校']);
});

test('News, Words, Sports, Beats and Law: follows and bookmarks the way each merges', async () => {
  const r = rig({
    news: JSON.stringify({ v: 1, days: {}, read: {}, follow: {} }),
    vocab: await pack({ kind: 'gzip', mark: 'z3:' }, { v: 3, w: { apple: [5, 0, 6, 6, 100], brave: [2, 99999, 3, 1, 100, 0, 0, [], null, null, 2] }, marks: {} }),
    match: JSON.stringify({ v: 4, leagues: ['mlb'], follows: [{ league: 'mlb', id: '1', name: 'Dodgers' }], games: [], t: 5 }),
    beats: JSON.stringify({ v: 1, songs: { s1: { n: 'A', t: 1, u: 1, r: {}, i: {} } }, lists: {} }),
    law: JSON.stringify({ v: 1, t: 5, laws: {}, items: {}, people: {}, cc: {} })
  });
  await r.call('news_follow', { kind: 'words', id: '學測', on: true });
  assert.ok((await r.call('news_follow', { kind: 'topic', id: 'nope', on: true })).error);
  assert.deepEqual((await r.call('news_follows')).out.following, [{ kind: 'words', id: '學測', name: '學測' }]);
  await r.call('news_follow', { kind: 'words', id: '學測', on: false });
  assert.ok((await r.value('news')).follow['w:學測'] < 0);
  const prog = await r.call('words_progress');
  assert.equal(prog.out.mastered, 1);
  assert.equal(prog.out.missedLastTime, 1);
  await r.call('words_bookmark', { word: 'Brave', on: true });
  assert.equal((await r.value('vocab')).marks.brave[0], 1);
  assert.deepEqual((await r.call('words_list', { group: 'marked' })).out.words.map(w => w.word), ['brave']);
  await r.call('sports_leagues', { add: ['cpbl'], remove: ['mlb'] });
  assert.deepEqual((await r.value('match')).leagues, ['cpbl']);
  assert.ok((await r.call('sports_leagues', { add: ['nope'] })).error);
  await r.call('sports_unfollow', { league: 'mlb', id: '1' });
  assert.equal((await r.value('match')).follows.length, 0);
  const list = await r.call('beats_list_save', { name: '讀書', songs: ['s1'] });
  assert.ok(!list.error, list.error);
  assert.ok((await r.call('beats_list_save', { name: 'x', songs: ['zz'] })).error);
  await r.call('beats_song_delete', { id: 's1' });
  const b = await r.value('beats');
  assert.ok(b.songs.s1.g > 0);
  assert.deepEqual(b.lists[list.out.playlist.id].s, []);
  assert.ok((await r.call('law_follow', { kind: 'law', id: 'civil', on: true })).error);
  await r.call('law_follow', { kind: 'law', id: 'B0000001', on: true });
  const l = await r.value('law');
  assert.equal(l.laws.B0000001, '2026-12-18');
  assert.ok(l.t > 5);
});

test('Securities (play money): the watchlist and a cancel go through the app’s own account rules', async () => {
  const acct = newAccount(100_000, Date.parse('2026-01-01T00:00:00Z'), 'acc1');
  acct.orders = [{ id: 'o1', symbol: '2330.TW', name: '台積電', kind: 'stock', market: 'TW', currency: 'TWD', side: 'buy', type: 'limit', limit: 500, qty: 1000, t: 1, status: 'open', rev: 1 }];
  const r = rig({ stock: await stockPack(acct) });
  const w = await r.call('securities_watch', { symbol: '2330', on: true });
  assert.ok(!w.error, w.error);
  assert.deepEqual(w.out.watchlist, ['2330.TW']);
  const open = await r.call('securities_orders');
  assert.equal(open.out.open[0].id, 'o1');
  const c = await r.call('securities_cancel', { id: 'o1' });
  assert.ok(!c.error, c.error);
  assert.equal((await r.value('stock')).orders[0].status, 'cancelled');
  assert.ok((await r.call('securities_cancel', { id: 'o1' })).error);
  assert.match(r.docs.get('stock'), /^gz1:/);
  const a = await r.call('securities_account');
  assert.equal(a.out.simulated, true);
  // No price reader here: an order is refused, nothing saved.
  const before = r.docs.get('stock');
  assert.ok((await r.call('securities_order', { symbol: '2330', side: 'buy', qty: 1 })).error);
  assert.equal(r.docs.get('stock'), before);
});

test('Securities: a buy is the app’s own placeOrder, held for a fresh price, filled later by the Worker', async () => {
  const acct = newAccount(100_000, Date.parse('2026-01-01T00:00:00Z'), 'acc2');
  const r = rig({ stock: await stockPack(acct) });
  const t = Date.parse('2026-12-18T02:00:00Z');
  const spark = { spark: { result: [{ symbol: '2330.TW', response: [{ meta: { symbol: '2330.TW', currency: 'TWD', regularMarketPrice: 50, chartPreviousClose: 49, exchangeName: 'TAI', instrumentType: 'EQUITY', regularMarketTime: t / 1000 }, timestamp: [t / 1000], indicators: { quote: [{ close: [50] }] } }] }] } };
  r.ctx.deps.stockRead = async (env, url) => (url.includes('spark') ? spark : { msgArray: [] });
  const out = await r.call('securities_order', { symbol: '2330', side: 'buy', qty: 100, type: 'limit', limit: 50 });
  if (out.error) assert.fail(out.error);
  const a = await r.value('stock');
  assert.equal(a.orders.length, 1);
  assert.equal(a.orders[0].status, 'open');
  assert.ok(a.orders[0].waitFresh);
  assert.equal(a.events.filter(e => e.type === 'fill').length, 0);
});

// Jay 12-20 ("make it actually useful"): what a tool gave as an id or a code it gives by name,
// from the same public data the app reads (each read a dep: the proxy's own, in the Worker).
test('words, law, beats, news and weather answer by name, not by id', async () => {
  const r = rig({
    vocab: await pack({ kind: 'gzip', mark: 'z3:' }, { v: 3, w: { bizarre: [1, 0, 4, 0, 100, 0, 0, [], null, null, 2] }, marks: {} }),
    beats: JSON.stringify({ v: 1, songs: { 'radio:158887401:all:punk': { n: '最後一班車', t: 1, u: 1, i: {} } }, lists: {}, game: { level: 'hard', plays: 2, bests: { '158887401:all:punk:hard': { score: 767324, grade: 'C', combo: 217 }, '1000000007:all:house:1x2y3z:easy': { score: 900000, grade: 'A', combo: 88, title: '不想長大（混音）' } } } }),
    law: JSON.stringify({ laws: { A0030055: '2026-11-01' }, items: { '11:abc': '2026-11-02' }, people: { 1130: '2026-11-17' }, cc: { 'tpc:王小明': '2026-11-03' }, marks: ['A0030055:184'], t: 1 }),
    news: JSON.stringify({ follow: { 'o:pts': 1 } }),
    weather: `w1:${JSON.stringify({ pins: [{ id: 'p1', name: '家', lat: 25.0, lon: 121.5, home: true, t: 5 }], t: 5 })}`
  });
  const now = Date.parse('2026-12-20T04:00:00Z');
  Object.assign(r.ctx.deps, {
    siteJson: async (env, path) => (path === 'words/data/words.json' ? [['bizarre', 'adj.', 5, 'adj. 古怪的\nadj. 奇異的', 'bɪˋzɑr']] : null),
    lawData: async (env, path) => ({ 'ly/people.json': { people: [{ id: 1130, n: '林某某', party: '民進黨', area: '新竹縣', counts: { bills: 12 } }] }, 'bills/items.json': { items: [{ k: '11:abc', n: '民法部分條文修正草案', stage: 2 }] }, 'law/A0030055.json': { n: '民法', m: '20250101', a: [] } })[path] || null,
    dataJson: async (env, path) => (path === 'news/index.json' ? { built: now, tw: [{ id: 's1', title: '颱風來襲', sum: '強颱接近', n: 12, at: now, topics: ['life'], items: [['cna', '颱風逼近', 'https://cna/1', now], ['pts', '颱風今晚登陸', 'https://pts/1', now]] }, { id: 's2', title: '股市大漲', n: 5, at: now, topics: ['biz'], items: [['cna', '台股漲', 'https://cna/2', now]] }], intl: [] } : null),
    weatherTowns: () => [['新竹縣', '竹北市', 24.83, 121.01]]
  });
  const w = (await r.call('words_list', { group: 'missed' })).out;
  assert.equal(w.words[0].meaning, 'adj. 古怪的；adj. 奇異的');
  assert.equal(w.words[0].kk, '[bɪˋzɑr]');
  const b = (await r.call('beats_library')).out;
  assert.equal(b.game.bests[0].song, '最後一班車');
  assert.equal(b.game.bests[0].level, '困難');
  assert.equal(b.game.bests[1].song, '不想長大（混音）');
  const l = (await r.call('law_mine')).out;
  assert.equal(l.legislators[0].name, '林某某');
  assert.equal(l.legislators[0].party, '民進黨');
  assert.equal(l.laws[0].name, '民法');
  assert.equal(l.bills[0].stage, '委員會審查');
  assert.equal(l.councillors[0].name, '王小明');
  assert.deepEqual([l.bookmarks[0].law, l.bookmarks[0].article], ['民法', '第 184 條']);
  const n = (await r.call('news_headlines')).out;
  assert.equal(n.stories[0].title, '颱風來襲');
  assert.equal(n.stories[0].followed, true);
  assert.equal(n.stories[0].yourOutlet.outlet, '公視');
  // Read here is read (Jay 12-28): the listed stories with no editor's note written now, the junk left off.
  const asked = [];
  r.ctx.deps.newsEdit = async (env, ids) => (asked.push(ids), { edits: { s1: { t: '強颱今晚登陸', p: ['12 家報導'] }, s2: { x: 1 } } });
  const e = (await r.call('news_headlines')).out;
  assert.deepEqual(asked, [['s1', 's2']]);
  assert.deepEqual(e.stories.map(x => x.title), ['強颱今晚登陸']);
  assert.deepEqual(e.stories[0].points, ['12 家報導']);
  assert.equal(e.stories[0].outletsTitle, '颱風來襲');
  delete r.ctx.deps.newsEdit;
});

test('a read that fails says so and still answers', async () => {
  const r = rig({ law: JSON.stringify({ people: { 1130: '2026-11-17' }, t: 1 }) });
  r.ctx.deps.lawData = async () => null;
  const l = (await r.call('law_mine')).out;
  assert.equal(l.legislators[0].id, '1130');
  assert.ok(l.note);
  assert.ok((await r.call('news_headlines')).error, 'no news read: a failure, never "no news"');
});

// (2026-12-28 Monday is a 單 week, 2027-01-04 a 雙 one: kit/class-days.mjs.)
const TT = () => [['M', 'S', 'E'], [['M', '數學', '王老師', '201'], ['S', '國文/公民', '林老師/陳老師', ''], ['E', '英文', '', '']], [[], ['M', 'S'], ['E', ''], ['S', 'E'], ['M', 'M'], ['E', 'S'], []], [['08:10', '09:00'], ['09:10', '10:00']], [['午休', '12:00', '13:00']], [['段考', '2027-01-13', '2027-01-14']], 0, '', '', [], 0, [], { 數學: 'star' }, {}, [['t1', 'hw', '數學', '習作', '', 0, 0, '', '']], ['示範高中', 'https://www.example-school.edu.tw/', '2']];

test('Class: a date as it is really held: 單雙週, 調課 across weeks, holidays, 停課 at the school', async () => {
  const r = rig({ orbit: await pack({ kind: 'orbit' }, TT()), weather: `w1:${JSON.stringify({ pins: [{ id: 'p1', name: '示範高中', lat: 25, lon: 121.5, t: 5 }], t: 5 })}` });
  const day = async date => (await r.call('class_timetable', { date })).out;
  const even = await day('2027-01-04');
  const odd = await day('2026-12-28');
  assert.deepEqual([even.week, even.lessons[1].subject, even.lessons[1].teacher], ['雙週', '公民', '陳老師']);
  assert.deepEqual([odd.week, odd.lessons[1].subject, odd.lessons[1].teacher], ['單週', '國文', '林老師']);
  assert.deepEqual([(await day('2027-01-01')).dayOff, (await day('2027-01-01')).lessons], ['元旦', []]);
  assert.equal((await day('2027-01-25')).dayOff, '寒假');
  // The other side's class, its half its own week's; a free period swapped in is free.
  const s = await r.call('class_manage', { what: 'swap', date: '2026-12-28', period: 2, with_date: '2027-01-05', with_period: 2 });
  assert.ok(!s.error, s.error);
  assert.deepEqual((await day('2026-12-28')).lessons.map(l => l.subject), ['數學']);
  const to = (await day('2027-01-05')).lessons[1];
  assert.equal(to.subject, '國文');
  assert.match(to.swappedFrom, /12\/28 星期一第 2 節/);
  assert.match((await r.call('class_manage', { what: 'swap', date: '2027-01-05', period: 2, with_period: 1 })).error, /already/);
  assert.match((await r.call('class_manage', { what: 'swap', date: '2027-01-01', period: 1, with_date: '2027-01-04', with_period: 1 })).error, /元旦/);
  const week = (await r.call('class_timetable', { week: true, date: '2027-01-05' })).out;
  assert.equal(week.days.length, 5);
  assert.equal(week.swaps.length, 1);
  assert.equal(week.grade, '高二');
  assert.ok(!(await r.call('class_manage', { what: 'swap_undo', date: '2027-01-05', period: 2 })).error);
  assert.equal((await r.value('orbit'))[11].length, 0);
});

test('Class: subjects, bells, 特殊時段, countdowns, 單雙週 and the school changed as the editor does', async () => {
  const r = rig({ orbit: await pack({ kind: 'orbit' }, TT()) });
  const m = args => r.call('class_manage', args);
  await m({ what: 'subject', name: '數學', new_name: '數學A', teacher: '李老師' });
  let v = await r.value('orbit');
  assert.deepEqual(v[1][0], ['M', '數學A', '李老師', '201']);
  assert.deepEqual(v[12], { 數學A: 'star' });
  assert.equal(v[14][0][2], '數學A');
  const add = await m({ what: 'subject', name: '物理' });
  assert.ok(add.out.added.code);
  assert.ok(!(await r.call('class_lesson_set', { weekday: 2, period: 2, subject: '物理' })).error);
  assert.equal((await m({ what: 'subject_delete', name: '物理' })).out.periodsNowFree, 1);
  assert.match((await m({ what: 'bells', bells: ['08:10-09:00'] })).error, /classes after period 1/);
  assert.match((await m({ what: 'bells', bells: ['08:10-09:00', '08:50-10:00'] })).error, /overlap/);
  assert.match((await m({ what: 'special', name: '早自習', start: '08:00', end: '08:30' })).error, /overlap/);
  assert.ok(!(await m({ what: 'bells', bells: ['08:00-08:50', '09:00-09:50', '10:00-10:50'] })).error);
  assert.ok(!(await m({ what: 'special', name: '午休', start: '12:10' })).error);
  assert.ok(!(await m({ what: 'countdown', name: '段考', start: '2027-01-12' })).error);
  await m({ what: 'week_flip' });
  await m({ what: 'school', grade: '高三' });
  v = await r.value('orbit');
  assert.equal(v[3].length, 3);
  assert.deepEqual(v[4], [['午休', '12:10', '13:00']]);
  assert.deepEqual(v[5], [['段考', '2027-01-12', '2027-01-14']]);
  assert.equal(v[6], 1);
  assert.equal(v[15][2], '3');
  assert.match((await m({ what: 'subject_delete', name: '體育' })).error, /No subject/);
});

test('Class: a school’s announcements by its name or site, only a few reads a minute, never a guess at the school', async () => {
  const r = rig({ orbit: JSON.stringify([]) });
  const asked = [];
  r.ctx.session = { id: 's-class-news' };
  r.ctx.deps.siteJson = async () => [['示範高中', 'https://www.demo.edu.tw/', '示範市'], ['示範高工', 'https://www.demo2.edu.tw/', '示範市']];
  r.ctx.deps.classNews = async (env, url) => (asked.push(url), { items: [{ title: '高二選課說明會', url: `${url}a`, at: '2026-12-17' }] });
  const one = await r.call('class_news', { school: '示範高中' });
  assert.ok(!one.error, one.error);
  assert.match(JSON.stringify(one.out), /高二選課說明會/);
  assert.deepEqual(asked, ['https://www.demo.edu.tw/']);
  assert.match((await r.call('class_news', { school: '示範高' })).error, /示範高中.*示範高工/);
  assert.match((await r.call('class_news', { school: '沒有這間' })).error, /No 高中職/);
  assert.equal(asked.length, 1, 'an unclear school reads nothing');
});
