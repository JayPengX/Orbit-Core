// Orbit News' editor (Jay 12-15: "some are junk … give it real quality, better headlines and
// short clear content … keep it cost efficient"): which stories it sends, what may come back
// (never a figure the headlines don't give), and what the desk puts on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toEdit, briefOf, runNewsEdit, EDIT_EACH, EDIT_CALLS } from '../builders/news-edit.js';
import { withEdits, NEWS_PATH, NEWS_EDIT } from '../builders/news.js';
import { FEATURES } from '../ai-features.js';

const story = (id, n, imp, title = `標題${id}`) => ({ id, title, imp, sum: '摘要', items: Array.from({ length: n }, (_, i) => [`o${i % 5}`, `${title} ${i}`, `https://x/${id}/${i}`, 0]) });
const memStore = data => ({ data, async json(p) { return this.data[p] ?? null; }, async put(p, v) { this.data[p] = v; } });

test('the editor sends the new and the grown stories, the most important first, a few calls a run', async () => {
  const index = { tw: [story('a', 6, 10), story('b', 20, 50), story('c', 9, 5)], intl: [story('w', 6, 40)] };
  const edits = { b: { k: 18, at: 0, t: 'x', p: ['y'] }, c: { k: 4, at: 0, t: 'x', p: ['y'] } };
  assert.deepEqual(toEdit(index, edits).map(x => x.s.id), ['w', 'a', 'c'], 'b barely grew; c more than half again');
  // (快訊 first, as the page leads with it, however light.)
  assert.deepEqual(toEdit({ tw: [story('a', 6, 10), { ...story('l', 6, 2), live: 5 }] }).map(x => x.s.id), ['l', 'a']);
  const brief = briefOf(story('z', 14, 1));
  assert.ok(brief.h.length <= 10 && new Set(brief.h.slice(0, 5).map(h => h[0])).size === 5, 'each outlet once first');
  // A run: batches by language, the cap passed on, what came back kept by id.
  // (The world's weigh more than any of Taiwan's, as on the real front: the two still take turns.)
  const many = { tw: Array.from({ length: 60 }, (_, i) => story(`t${i}`, 6, 100 - i)), intl: Array.from({ length: 40 }, (_, i) => story(`w${i}`, 6, 1000 - i)) };
  const store = memStore({ [NEWS_PATH]: many });
  const asked = [];
  const ask = async (env, ctx, name, input, cap) => {
    asked.push({ name, lang: input.lang, n: input.stories.length, cap });
    return { model: 'm', out: Object.fromEntries(input.stories.map((s, i) => [s.id, i === 0 && input.lang === 'zh' ? { x: 1 } : { t: `好標題${s.id}`, p: ['一點'] }])) };
  };
  const r = await runNewsEdit({ store, env: {}, now: 5, cap: 9, ask });
  assert.equal(asked.length, EDIT_CALLS);
  assert.ok(asked.every(a => a.name === 'news-edit' && a.cap === 9 && a.n <= EDIT_EACH));
  assert.deepEqual(asked.map(a => a.lang), ['zh', 'en', 'zh'], 'Taiwan’s and the world’s take turns, Taiwan’s first');
  assert.equal(r.waiting, 100 - asked.reduce((a, b) => a + b.n, 0));
  const kept = store.data[NEWS_EDIT].edits;
  assert.deepEqual(kept.w0, { k: 6, at: 5, t: '好標題w0', p: ['一點'], m: 'm' });
  assert.equal(kept.t0.x, 1);
  // Paused (the cap 0) asks nothing.
  assert.equal((await runNewsEdit({ store, env: {}, cap: 0, ask })).off, 'paused');
});

test('the page: the editor’s headline and points on each story, junk left off unless it has grown since', () => {
  const list = [story('a', 6, 1), story('j', 6, 1), story('g', 12, 1)];
  const out = withEdits(list, { a: { k: 6, t: '新標題', p: ['重點'] }, j: { k: 6, x: 1 }, g: { k: 6, x: 1 } });
  assert.deepEqual(out.map(s => s.id), ['a', 'g']);
  assert.deepEqual(out[0].ai, { t: '新標題', p: ['重點'] });
  assert.equal(out[0].title, '標題a', 'the outlets’ own title kept beside it');
});

test('what the model answers is cleaned: no figure the headlines don’t give, short, the junk call kept', () => {
  const f = FEATURES['news-edit'];
  assert.ok(!f.tap && !f.app, 'built once, never a tap');
  const input = { lang: 'zh', stories: [
    { id: 'a', h: [['cna', '馬德改70萬交保 須戴電子腳鐶']], sum: '前主播涉共諜案，遭求刑12年' },
    { id: 'b', h: [['udn', '余茂春建議輝達換CEO']], sum: '' },
    { id: 'c', h: [['ltn', '台股開盤大跌逾700點']], sum: '' }
  ] };
  const prompt = f.parts(input)[0].text;
  assert.ok(prompt.includes('- cna: 馬德改70萬交保') && prompt.includes('#3'));
  const out = f.clean({ s: [
    { i: 1, t: '「馬德」林宸佑改70萬交保。', p: ['涉共諜案遭求刑12年', '須戴電子腳鐶', '羈押11個月'], q: 'news' },
    { i: 2, t: '', p: [], q: 'junk' },
    { i: 3, t: '台股開盤大跌900點', p: ['重挫'], q: 'news' }
  ] }, input);
  assert.deepEqual(out.a, { t: '「馬德」林宸佑改70萬交保', p: ['涉共諜案遭求刑12年', '須戴電子腳鐶'] }, '11 個月 is no figure given');
  assert.deepEqual(out.b, { x: 1 });
  assert.equal(out.c, undefined, 'a headline with an invented figure is dropped');
});
