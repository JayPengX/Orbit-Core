// Orbit News' editor (Jay 12-15: "some are junk … give it real quality, better headlines and
// short clear content … keep it cost efficient"): which stories it sends, what may come back
// (never a figure the headlines don't give), and what the desk puts on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toEdit, briefOf, runNewsEdit, editOnOpen, EDIT_EACH, EDIT_CALLS, OPEN_MOST, editTryExamples } from '../builders/news-edit.js';
import { runBuilders, SLOTS } from '../builders/run.js';
import { withEdits, NEWS_PATH, NEWS_EDIT } from '../builders/news.js';
import { FEATURES } from '../ai-features.js';

const story = (id, n, imp, title = `標題${id}`) => ({ id, title, imp, sum: '摘要', items: Array.from({ length: n }, (_, i) => [`o${i % 5}`, `${title} ${i}`, `https://x/${id}/${i}`, 0]) });
// (What the editor read of a story, as kept with its note.)
const readOf = s => briefOf(s).u;
const memStore = data => ({ data, async json(p) { return this.data[p] ?? null; }, async put(p, v) { this.data[p] = v; } });

test('the editor sends the new and the grown stories, the most important first, a few calls a run', async () => {
  const index = { tw: [story('a', 6, 10), story('b', 20, 50), story('c', 9, 5)], intl: [story('w', 6, 40)] };
  const edits = { b: { k: 18, at: 0, t: 'x', p: ['y'], h: readOf(index.tw[1]) }, c: { k: 4, at: 0, t: 'x', p: ['y'], h: readOf(index.tw[2]) } };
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
    assert.ok(input.stories.every(x => Object.keys(x).join() === 'id,h,sum'), 'the model reads headlines and a summary only');
    return { model: 'm', out: Object.fromEntries(input.stories.map((s, i) => [s.id, i === 0 && input.lang === 'zh' ? { x: 1 } : { t: `好標題${s.id}`, p: ['一點'] }])) };
  };
  const r = await runNewsEdit({ store, env: {}, now: 5, cap: 9, ask });
  assert.equal(asked.length, EDIT_CALLS);
  assert.ok(asked.every(a => a.name === 'news-edit' && a.cap === 9 && a.n <= EDIT_EACH));
  assert.deepEqual(asked.map(a => a.lang), ['zh', 'en', 'zh'], 'Taiwan’s and the world’s take turns, Taiwan’s first');
  assert.equal(r.waiting, 100 - asked.reduce((a, b) => a + b.n, 0));
  const kept = store.data[NEWS_EDIT].edits;
  assert.deepEqual(kept.w0, { k: 6, at: 5, h: readOf(many.intl[0]), t: '好標題w0', p: ['一點'], z: 1, m: 'm' });
  assert.equal(kept.t0.x, 1);
  // Paused (the cap 0) asks nothing.
  assert.equal((await runNewsEdit({ store, env: {}, cap: 0, ask })).off, 'paused');
});

test('the page: the editor’s headline and points on each story, junk left off unless it has grown since', () => {
  const list = [story('a', 6, 1), story('j', 6, 1), story('g', 12, 1)];
  const read = { h: readOf(list[0]) };
  const out = withEdits(list, { a: { k: 6, t: '新標題', p: ['重點'], ...read }, j: { k: 6, x: 1, h: readOf(list[1]) }, g: { k: 6, x: 1, h: readOf(list[2]) } });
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

test('a note whose story turned to other headlines is neither shown nor kept: the editor writes it again (Jay 12-18: Lutnick under "Putin tells G20…")', () => {
  const was = story('p', 8, 30, 'Putin tells G20 the war was no invasion');
  const note = { k: 8, at: 0, t: 'Putin tells G20 Ukraine war was not an invasion', p: ['x'], h: readOf(was), z: 1 };
  // (Two of its headlines left, six of Lutnick's hearing joined: the id is the same.)
  const turned = { ...was, items: [...was.items.slice(0, 2), ...story('q', 6, 0, 'Lutnick faces Senate over Nvidia chips').items] };
  assert.equal(withEdits([was], { p: note })[0].ai.t, note.t, 'its own story: shown');
  assert.equal(withEdits([turned], { p: note })[0].ai, undefined, 'turned: the outlets’ own title instead');
  assert.deepEqual(toEdit({ intl: [turned] }, { p: note }).map(x => x.s.id), ['p'], 'and sent to the editor again');
  assert.deepEqual(toEdit({ intl: [was] }, { p: note }), [], 'its own: not sent again');
  // (A story that only grew keeps its note.)
  const grew = { ...was, items: [...was.items, ...story('p2', 2, 0, 'Putin tells G20 the war was no invasion').items] };
  assert.equal(withEdits([grew], { p: note })[0].ai.t, note.t);
  // (Junk that turned is looked at again, not hidden.)
  assert.equal(withEdits([turned], { p: { ...note, x: 1 } }).length, 1);
});

// 12-28, Jay: "一個月125有點貴 … 我其實不常上去": written only as someone reads.
const fakeAsk = (asked, { junk = [] } = {}) => async (env, ctx, name, input, cap) => {
  asked.push({ name, lang: input.lang, ids: input.stories.map(x => x.id), cap });
  return { model: 'm', out: Object.fromEntries(input.stories.map(s => [s.id, junk.includes(s.id) ? { x: 1 } : { t: `好標題${s.id}`, p: ['一點'] }])) };
};

test('on opening: the stories asked with no note, each its own call, answered at once and kept', async () => {
  const index = { tw: Array.from({ length: 12 }, (_, i) => story(`t${i}`, 6, 100 - i)), intl: [story('w0', 6, 500), story('w1', 6, 400)] };
  const store = memStore({ [NEWS_PATH]: index, [NEWS_EDIT]: { at: 0, edits: { t1: { k: 6, at: 0, t: '已寫好', p: ['舊'], h: readOf(index.tw[1]) } } } });
  const asked = [];
  const ids = ['t0', 't1', 't2', 't3', 't4', 't5', 'w0', 'junk-id', 't6', 't7', 't8'];
  const r = await editOnOpen({ store, env: {}, now: 7, cap: 9, ids, ask: fakeAsk(asked, { junk: ['t3'] }) });
  // (At most OPEN_MOST named a time: t6 on is the next ask's.)
  const sent = asked.flatMap(a => a.ids);
  assert.deepEqual(sent.sort(), ['t0', 't2', 't3', 't4', 't5', 'w0'], 't1 already has its note; an unknown id is no story');
  assert.ok(asked.every(a => a.ids.length === 1 && a.cap === 9 && a.name === 'news-edit'));
  assert.deepEqual([...new Set(asked.map(a => a.lang))], ['zh', 'en'], 'Taiwan’s in Chinese, the world’s in English');
  assert.deepEqual(r.missing, ['junk-id'], 'one no longer on the front said so: the phone never asks again');
  assert.deepEqual(r.edits.t0, { t: '好標題t0', p: ['一點'] });
  assert.deepEqual(r.edits.t1, { t: '已寫好', p: ['舊'] }, 'the kept one answered too, nothing paid for it');
  assert.deepEqual(r.edits.t3, { x: 1 });
  assert.equal(r.edits.t6, undefined);
  assert.equal(store.data[NEWS_EDIT].edits.w0.t, '好標題w0');
  assert.equal(store.data[NEWS_EDIT].edits.t1.t, '已寫好');
  // The same screen again: nothing new to write, nothing asked.
  const again = [];
  const r2 = await editOnOpen({ store, env: {}, now: 8, cap: 9, ids, ask: fakeAsk(again) });
  assert.equal(again.length, 0);
  assert.equal(r2.edits.t0.t, '好標題t0');
});

test('on opening: no Pass or no cap writes nothing, the kept notes still answered; the day’s cap reached says so', async () => {
  const index = { tw: [story('a', 6, 9), story('b', 6, 8)] };
  const store = memStore({ [NEWS_PATH]: index, [NEWS_EDIT]: { edits: { a: { k: 6, at: 0, t: 'A', p: ['p'], h: readOf(index.tw[0]) } } } });
  const asked = [];
  const r = await editOnOpen({ store, env: {}, cap: 0, ids: ['a', 'b'], ask: fakeAsk(asked) });
  assert.equal(asked.length, 0);
  assert.deepEqual(Object.keys(r.edits), ['a']);
  assert.equal(r.off, true, 'the phone shows nothing being written');
  const capped = await editOnOpen({ store, env: {}, cap: 5, ids: ['b'], ask: async () => null });
  assert.equal(capped.capped, true);
  assert.deepEqual(capped.edits, {});
});

// Jay 12-31: "it's drawing too much unrelated ones": nothing written that no one is looking at.
test('on opening: no story named, nothing written (Orbit’s home no longer asks ahead)', async () => {
  const store = memStore({ [NEWS_PATH]: { tw: [story('a', 6, 9)] } });
  for (const ids of [null, [], undefined]) assert.deepEqual((await editOnOpen({ store, env: {}, cap: 9, ids, ask: () => assert.fail('asked') })).edits, {});
  assert.equal(store.data[NEWS_EDIT], undefined);
});

test('on opening: two stories written side by side are both kept, and each is back without the other', async () => {
  const store = memStore({ [NEWS_PATH]: { tw: [story('a', 6, 9), story('b', 6, 8)] } });
  // (R2 takes a moment each way.)
  for (const k of ['json', 'put']) { const f = store[k]; store[k] = async function (...x) { await new Promise(r => setTimeout(r, 2)); return f.apply(this, x); }; }
  let slow;
  const gate = new Promise(r => (slow = r));
  const ask = async (env, ctx, name, input) => (input.stories[0].id === 'b' && (await gate), { model: 'm', out: { [input.stories[0].id]: { t: `T${input.stories[0].id}`, p: ['p'] } } });
  const b = editOnOpen({ store, env: {}, cap: 9, ids: ['b'], ask });
  assert.equal((await editOnOpen({ store, env: {}, cap: 9, ids: ['a'], ask })).edits.a.t, 'Ta', 'not held by b');
  slow();
  await b;
  const more = ['a', 'b'].map(id => editOnOpen({ store, env: {}, cap: 9, ids: [id], ask: () => assert.fail('kept already') }));
  assert.deepEqual((await Promise.all(more)).map(r => Object.keys(r.edits)[0]), ['a', 'b']);
});

test('ops ai-try reads the front’s own stories, as the model is given them', async () => {
  const ex = await editTryExamples(memStore({ [NEWS_PATH]: { tw: [story('a', 6, 9)], intl: [story('w', 6, 90)] } }), 0, 5);
  assert.deepEqual(ex.map(x => [x.input.lang, x.input.stories.length, x.input.stories[0].id]), [['en', 1, 'w'], ['zh', 1, 'a']]);
  assert.equal(ex[0].input.stories[0].u, undefined);
});

test('on opening: two phones asking for the same stories at once pay for them once', async () => {
  const index = { tw: [story('a', 6, 9), story('b', 6, 8)] };
  const store = memStore({ [NEWS_PATH]: index });
  let calls = 0;
  let release;
  const gate = new Promise(r => (release = r));
  const ask = async (env, ctx, name, input) => {
    calls++;
    await gate;
    return { model: 'm', out: Object.fromEntries(input.stories.map(s => [s.id, { t: `T${s.id}`, p: ['p'] }])) };
  };
  const one = editOnOpen({ store, env: {}, cap: 9, ids: ['a', 'b'], ask });
  const two = editOnOpen({ store, env: {}, cap: 9, ids: ['a', 'b'], ask });
  await new Promise(r => setTimeout(r, 5));
  release();
  const [r1, r2] = await Promise.all([one, two]);
  assert.equal(calls, 2, 'one call a story, never two');
  assert.equal(r1.edits.a.t, 'Ta');
  assert.equal(r2.edits.b.t, 'Tb', 'the second waits for the first and answers its notes');
});

test('the half-hourly run is gone: no slot runs the editor by itself, a run by hand still does', async () => {
  const asked = [];
  for (const minute of Object.keys(SLOTS)) {
    const now = Date.UTC(2026, 0, 1, 3, Number(minute));
    const r = await runBuilders({ DATA: {} }, { now, pace: 0, log: () => {}, aiCap: async f => (asked.push(f), 50) });
    assert.ok(r.ms, `minute ${minute} ran`);
    assert.equal(r.newsEdit, undefined, `minute ${minute}`);
  }
  assert.ok(!asked.includes('news-edit'), 'its cap never even read on a slot');
  const byHand = await runBuilders({ DATA: {} }, { only: 'news-edit', log: () => {}, aiCap: async () => 0 });
  assert.ok(byHand.newsEdit, 'build.yml’s news-edit still runs it');
});

// 12-28, Jay "改成中文": a world story's title and points in Chinese too, in the same answer.
test('a world story gets its Chinese in the same answer, kept only whole and true; one edited before asked once more', async () => {
  const f = FEATURES['news-edit'];
  const input = { lang: 'en', stories: [{ id: 'w', h: [['reuters', 'Fire in Hokkaido town kills 2, 3 missing']], sum: '' }, { id: 'v', h: [['ap', 'Nvidia shares rise 4%']], sum: '' }] };
  const prompt = f.parts(input)[0].text;
  assert.match(prompt, /tz and pz: the same headline and points again in 繁體中文/);
  assert.match(f.parts({ lang: 'zh', stories: [] })[0].text, /tz and pz: leave them empty/);
  const out = f.clean({ s: [
    { i: 1, t: 'Fire in Hokkaido town kills 2, leaves 3 missing', p: ['Two dead and three missing'], q: 'news', tz: '北海道小鎮火災2死3失蹤。', pz: ['2人死亡、3人下落不明'] },
    { i: 2, t: 'Nvidia shares rise 4%', p: ['Shares rose 4%'], q: 'news', tz: '輝達股價大漲9%', pz: ['股價上漲9%'] }
  ] }, input);
  assert.deepEqual(out.w, { t: 'Fire in Hokkaido town kills 2, leaves 3 missing', p: ['Two dead and three missing'], tz: '北海道小鎮火災2死3失蹤', pz: ['2人死亡、3人下落不明'] });
  assert.deepEqual(out.v, { t: 'Nvidia shares rise 4%', p: ['Shares rose 4%'] }, 'a Chinese with a figure not given: the English alone');
  // On the page and to a phone, beside the English.
  const s = story('w', 6, 1);
  assert.deepEqual(withEdits([s], { w: { k: 6, h: readOf(s), ...out.w, z: 1 } })[0].ai, out.w);
  // One edited before 12-28 (no z): sent again, once; Taiwan's never for it.
  const old = { k: 6, at: 0, t: 'Old', p: ['x'], h: readOf(s) };
  assert.deepEqual(toEdit({ intl: [s] }, { w: old }).map(x => x.s.id), ['w']);
  assert.deepEqual(toEdit({ intl: [s] }, { w: { ...old, z: 1 } }), [], 'asked once: not again, written or not');
  assert.deepEqual(toEdit({ tw: [s] }, { w: old }), []);
  const store = memStore({ [NEWS_PATH]: { intl: [s] }, [NEWS_EDIT]: { edits: { w: old } } });
  const r = await editOnOpen({ store, env: {}, cap: 9, ids: ['w'], ask: async () => ({ model: 'm', out: { w: out.w } }) });
  assert.deepEqual(r.edits.w, out.w);
  assert.equal(store.data[NEWS_EDIT].edits.w.z, 1);
});
