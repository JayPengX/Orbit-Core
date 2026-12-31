// Orbit Words for the AI apps (mcp/words.js): a round asked and marked by the app's own rules
// (kit/words-*.mjs), kept in the same saved form, and counted for the day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';
import { unpackProgress, dayNum, dayOf } from '../kit/words-learn.mjs';

// (17:30 UTC: already the next day in Taiwan.)
const T0 = Date.parse('2026-12-18T17:30:00Z');
const ROWS = [
  ['adapt', 'v.', 4, 'v. 使適應、改編', 'əˋdæpt'], ['adopt', 'v.', 3, 'v. 採用、收養', 'əˋdɑpt'], ['adept', 'adj.', 5, 'adj. 熟練的', ''],
  ['abandon', 'v.', 4, 'v. 放棄、遺棄', 'əˋbændən'], ['ability', 'n.', 2, 'n. 能力', ''], ['talent', 'n.', 2, 'n. 才能', ''], ['window', 'n.', 1, 'n. 窗戶', ''],
  ['wonder', 'v.', 2, 'v. 想知道', ''], ['wander', 'v.', 3, 'v. 閒逛', ''], ['border', 'n.', 3, 'n. 邊界', '']
];
const FILES = { 'words/data/words.json': ROWS, 'words/data/more.json': { adapt: [['adapts', 'adapted'], 'We must adapt to the new school.', '我們必須適應新學校。'] }, 'words/data/hints.json': { adapt: ['adopt', 'adept'] } };
async function rig(value) {
  const docs = new Map(value ? [['vocab', await pack({ kind: 'gzip', mark: 'z3:' }, value)]] : []);
  let now = T0;
  const { tools } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => ({ doc: { exists: docs.has(app), updateTime: 'u' }, text: docs.get(app) ?? '', value: docs.has(app) ? await unpack(docs.get(app)) : null }),
    writeApp: async (ctx, app, doc, t) => (docs.set(app, t), 'u2')
  });
  const files = { ...FILES };
  const ctx = { env: {}, deps: { now: () => (now += 1000), siteJson: async (env, path) => files[path] } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, files, saved: async () => unpack(docs.get('vocab')) };
}
const s0 = T0 / 1000;
const today = dayNum(T0);
const START = { v: 3, w: { adapt: [2, today, 4, 2, s0 - 5 * 86400, 0, 1, ['adopt'], 3, 7, 2], ability: [4, today + 9, 6, 6, s0 - 86400, 1, 0, [], 14, 4, 1] }, levels: [1, 2, 3, 4], mode: 'smart', days: { '2026-12-17': 25, '2026-12-18': 30 }, study: [], cal: [], log: {}, marks: { wonder: [1, s0 - 100] }, opt: { rate: 0.9 }, later: 'kept' };

test('a day is Taiwan’s, not the server’s', () => {
  assert.equal(dayOf(T0), '2026-12-19');
});

test('a round: the words the app would pick, answers never given away, marked and kept as the app does', async () => {
  const t = await rig(START);
  const q = await t.call('words_quiz', { count: 6 });
  assert.ok(q.questions.length >= 5, JSON.stringify(q));
  assert.ok(q.questions.every(x => !('answer' in x) && x.ask && x.id));
  const one = await t.call('words_quiz', { words: ['adapt'], mode: 'meaning' });
  const [x] = one.questions;
  assert.match(x.ask, /adapt/);
  assert.equal(x.choices.length, 4);
  const right = x.choices.find(c => c.includes('使適應'));
  const wrong = x.choices.find(c => c.includes('採用'));
  assert.ok(right && wrong, 'its likeliest mix-up is offered');

  const bad = await t.call('words_answer', { answers: [{ id: x.id, answer: wrong[0] }] });
  assert.equal(bad.right, 0);
  assert.equal(bad.results[0].mixedUpWith.word, 'adopt');
  assert.equal(bad.results[0].nextReview, 'today');
  let v = await t.saved();
  let s = unpackProgress(v);
  assert.equal(s.progress.adapt.o, 2);
  assert.equal(s.progress.adapt.l, 2, 'a lapse');
  assert.equal(s.progress.adopt.c[0], 'adapt', 'the mix-up kept on both words');
  assert.equal(s.days['2026-12-19'], 1, 'counted on Taiwan’s day');
  assert.equal(v.later, 'kept');
  assert.deepEqual([v.opt, v.marks, v.levels, v.mode], [START.opt, START.marks, START.levels, START.mode]);

  const good = await t.call('words_answer', { answers: [{ id: x.id, answer: right.slice(3), seconds: 3 }] });
  assert.equal(good.right, 1);
  assert.equal(good.answersToday, 2);
  assert.equal(good.streakDays, 2);
  s = unpackProgress(await t.saved());
  assert.equal(s.log['2026-12-19'][0], 1);
  assert.equal(s.dd['ai-app']['2026-12-19'], 2);
});

test('typed and own-words answers; a new word known at once; 不認識', async () => {
  const t = await rig(START);
  const at = async (word, mode) => (await t.call('words_quiz', { words: [word], mode })).questions[0];
  const cloze = await at('window', 'cloze');
  assert.match(cloze.ask, /_/);
  const letters = await at('talent', 'letters');
  const zh = await at('border', 'word');
  const own = await at('wander', 'meaning');
  const sentence = await at('adapt', 'sentence');
  assert.equal(sentence.ask, 'We must ____ to the new school.');
  const r = await t.call('words_answer', { answers: [{ id: cloze.id, answer: 'Window ' }, { id: letters.id, answer: 'tallent' }, { id: zh.id, unknown: true }, { id: own.id, answer: '到處走走', correct: true }, { id: sentence.id, answer: 'adapt' }] });
  assert.deepEqual(r.results.map(x => x.right), [true, false, false, true, true]);
  const s = unpackProgress(await t.saved());
  assert.ok(s.progress.window.b >= 4, 'known already: out of the way');
  assert.deepEqual(s.progress.talent.x, ['tallent']);
  assert.equal(s.progress.border.h, 'u');
});

test('what isn’t an answer is refused, and nothing is recorded', async () => {
  const t = await rig(START);
  const [x] = (await t.call('words_quiz', { words: ['adapt'], mode: 'meaning' })).questions;
  for (const answers of [[], [{ id: 'nope', answer: 'A' }], [{ id: x.id }], [{ id: x.id, answer: '跑步' }], [{ id: x.id, answer: 'A' }, { id: x.id, answer: 'B' }]]) assert.ok((await t.call('words_answer', { answers })).error);
  assert.deepEqual((await t.saved()).days, START.days);
});

test('progress, lists and a word, as 今天, 單字 and 進度 show them', async () => {
  const t = await rig(START);
  const p = await t.call('words_progress');
  assert.deepEqual([p.learnt, p.mastered, p.dueToday, p.missedLastTime, p.bookmarked, p.streakDays, p.leftToday], [2, 1, 1, 1, 1, 2, 20]);
  assert.equal(p.slipMost[0].word, 'adapt');
  assert.ok(p.wordOfTheDay.word && p.rank);
  assert.deepEqual((await t.call('words_list', { group: 'due' })).words.map(w => w.word), ['adapt']);
  assert.deepEqual((await t.call('words_list', { group: 'marked' })).words.map(w => w.word), ['wonder']);
  assert.deepEqual((await t.call('words_list', { group: 'new', levels: [5] })).words.map(w => w.word), ['adept']);
  assert.deepEqual((await t.call('words_list', { group: 'all', find: '邊界' })).words.map(w => w.word), ['border']);
  const w = await t.call('words_word', { word: 'Adapt' });
  assert.equal(w.example.zh, '我們必須適應新學校。');
  assert.deepEqual(w.easilyConfusedWith.map(x => x.word), ['adopt', 'adept']);
  assert.equal(w.forgotten, 1);
  assert.equal((await t.call('words_word', { word: 'zzz' })).inList, false);
});

test('levels and the round’s size set; the list unread says so', async () => {
  const t = await rig(START);
  assert.deepEqual((await t.call('words_bookmark', { levels: [5, 4, 9], round: 20 })).levels, [4, 5]);
  const v = await t.saved();
  assert.equal(v.opt.size, 20);
  assert.equal(v.opt.rate, 0.9);
  assert.ok(v.st > s0 && v.st < s0 + 60);
  assert.ok((await t.call('words_bookmark', {})).error);
  const u = await rig(START);
  delete u.files['words/data/words.json'];
  assert.deepEqual((await u.call('words_progress')).unread, ['word list']);
  assert.match((await u.call('words_quiz')).error, /can’t be read/);
  assert.match((await (await rig(null)).call('words_answer', { answers: [{ id: 'm-0-0-1-2-3', answer: 'A' }] })).error, /nothing saved/);
});
