// Orbit Law and News for the AI apps (mcp/law.js, mcp/news.js): what's looked up is the apps' own
// code's answer (their ask.mjs, tested there); here, what the door sends them and what it changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';

const T0 = Date.parse('2026-12-20T04:00:00Z');
function rig(seed, answers = {}) {
  const docs = new Map(Object.entries(seed));
  const asked = [];
  const { tools, finders } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => ({ doc: { exists: docs.has(app), updateTime: 'u' }, text: docs.get(app) ?? '', value: docs.has(app) ? await unpack(docs.get(app)) : null }),
    writeApp: async (ctx, app, doc, t) => (docs.set(app, t), 'u2')
  });
  let clock = T0;
  const ctx = { env: {}, docId: 'someone', deps: { now: () => (clock += 10), sha256Hex: async s => Buffer.from(s).toString('hex').padEnd(64, '0'), lawData: async () => null, ask: async (env, slug, app, q, args) => (asked.push([`${slug}.${q}`, args]), answers[q] ? answers[q](args) : { q }) } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, asked, finders, ctx, saved: async app => unpack(docs.get(app)) };
}
const law = JSON.stringify({ v: 1, t: 5, laws: {}, items: {}, people: {}, cc: {}, rules: {}, marks: [{ p: 'Z0000001', k: '2-1' }], recent: ['Z0000001'] });
const lawAnswers = {
  search: ({ q }) => (/\d/.test(q) ? { article: { law: 'Z0000001', name: '示範法', article: '第 184 條', url: 'https://orbit.jaypengx.com/law/#law=Z0000001&a=184' } } : { laws: [{ law: 'Z0000001', name: '示範法' }], legislators: [{ name: '甲委員', party: '示範黨' }] }),
  law: ({ law: l }) => ({ law: l === '示範法' ? 'Z0000001' : 'local:TXG:GL1', name: l }),
  person: ({ name }) => (name === '甲委員' ? { id: '7', name } : name === '示範市' ? { found: 2, legislators: [] } : null),
  council: ({ name }) => (name === '丙議員' ? { id: 'tao:丙議員', name } : name === '示範市' ? { council: '示範市議會' } : null)
};

test('law: the search, reading and what’s on, asked in the app’s own words', async () => {
  const r = rig({ law }, lawAnswers);
  await r.call('law_search', { query: '押金', kind: 'article' });
  await r.call('law_read', { law: '示範法', articles: ['2'] });
  await r.call('law_read', { ruling: '釋字748' });
  await r.call('law_read', { bill: '示範法', part: 'votes' });
  await r.call('law_now', { what: 'agenda', date: 'tomorrow' });
  await r.call('law_now', { what: 'rulings', query: '離婚', court: '新竹地院' });
  assert.deepEqual(r.asked, [
    ['law.search', { q: '押金', kind: 'article' }],
    ['law.law', { law: '示範法', articles: ['2'] }],
    ['law.ruling', { id: '釋字748' }],
    ['law.bill', { id: '示範法', part: 'votes' }],
    ['law.now', { what: 'agenda', date: '2026-12-21' }],
    ['law.rulings', { q: '離婚', court: '新竹地院' }]
  ]);
  assert.match((await r.call('law_read', {})).error, /law, ruling or bill/);
  assert.equal((await r.call('law_now', { who: '甲委員' })).id, '7');
  assert.deepEqual(Object.keys(await r.call('law_now', { who: '示範市' })), ['legislators', 'council']);
  assert.match((await r.call('law_now', { who: '沒有人' })).error, /Nobody/);
  const hits = await r.finders.get('law')('示範', r.ctx);
  assert.deepEqual(hits.map(h => [h.kind, h.open.tool]), [['law', 'law_read'], ['legislator', 'law_now']]);
});

test('law: followed and bookmarked by name, as the app keeps them, and let go again', async () => {
  const r = rig({ law }, lawAnswers);
  assert.equal((await r.call('law_follow', { kind: 'law', id: '示範法', on: true })).name, '示範法');
  await r.call('law_follow', { kind: 'legislator', id: '甲委員', on: true });
  await r.call('law_follow', { kind: 'councillor', id: '丙議員', on: true });
  await r.call('law_follow', { kind: 'article', id: '示範法184', on: true });
  const v = await r.saved('law');
  assert.deepEqual([v.laws, v.people, v.cc], [{ Z0000001: '2026-12-20' }, { 7: '2026-12-20' }, { 'tao:丙議員': '2026-12-20' }]);
  assert.deepEqual(v.marks, [{ p: 'Z0000001', k: '184' }, { p: 'Z0000001', k: '2-1' }]);
  assert.deepEqual((await r.call('law_mine')).bookmarks.map(b => [b.id, b.article]), [['Z0000001:184', '第 184 條'], ['Z0000001:2-1', '第 2 條之 1']]);
  await r.call('law_follow', { kind: 'article', id: '示範法184', on: false });
  assert.deepEqual((await r.saved('law')).marks, [{ p: 'Z0000001', k: '2-1' }]);
  assert.match((await r.call('law_follow', { kind: 'article', id: '示範法184', on: false })).error, /isn’t bookmarked/);
  assert.match((await r.call('law_follow', { kind: 'law', id: '某市規則', on: true })).error, /Only national/);
  assert.match((await r.call('law_follow', { kind: 'legislator', id: '沒有人', on: true })).error, /No legislator/);
});

const news = JSON.stringify({ v: 1, days: { '2026-12-19': { ltn: 3 } }, read: { s1: [1] }, follow: { 'w:學測': 9, 't:tech': -4 } });
test('news: a story, the search, an outlet and the app’s own picks, never whose they are', async () => {
  const r = rig({ news }, { search: () => ({ outlets: [{ id: 'ltn', name: '自由時報' }], stories: [{ id: 's1', title: '示範', updated: 'x', outlets: 3 }] }) });
  await r.call('news_story', { id: 's1' });
  await r.call('news_search', { query: '台積電', topic: 'Politics' });
  await r.call('news_search', { outlet: 'all' });
  await r.call('news_headlines', { pick: 'missed' });
  await r.call('news_headlines', { pick: 'breaking' });
  assert.deepEqual(r.asked, [
    ['news.story', { id: 's1' }],
    ['news.search', { q: '台積電', topic: 'pol' }],
    ['news.outlet', {}],
    ['news.pick', { what: 'missed', follow: ['w:學測'], taps: { '2026-12-19': { ltn: 3 } }, read: ['s1'] }],
    ['news.pick', { what: 'breaking' }]
  ]);
  assert.ok(!JSON.stringify(r.asked).includes('someone'));
  assert.match((await r.call('news_story', {})).error, /id/);
  assert.deepEqual((await r.finders.get('news')('示範', r.ctx)).map(h => h.open.tool), ['news_search', 'news_story']);
});

test('news: a topic and an outlet followed by name', async () => {
  const r = rig({ news });
  await r.call('news_follow', { kind: 'topic', id: '政治', on: true });
  await r.call('news_follow', { kind: 'outlet', id: '自由時報', on: true });
  const f = (await r.saved('news')).follow;
  assert.ok(f['t:pol'] > 0 && f['o:ltn'] > 0 && f['w:學測'] === 9);
  assert.match((await r.call('news_follow', { kind: 'outlet', id: '不存在', on: true })).error, /No outlet/);
});
