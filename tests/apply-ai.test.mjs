// 大學選系's Orbit AI (apply-ai.js): what a 非選擇題 marking and 升學顧問 may keep of a model's answer,
// and what each takes from the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPLY_FEATURES, kindOf } from '../apply-ai.js';
import { EXAMPLES } from '../ai-fixtures.js';

const grade = APPLY_FEATURES['apply-grade'];
const ask = APPLY_FEATURES['apply-ask'];
const bio = EXAMPLES['apply-grade'][0].input;
const facts = EXAMPLES['apply-ask'][0].input.facts;

test('a marking: 大考中心’s spaced-out PDF text read whole, nothing to mark without an answer and a guide', () => {
  const x = grade.input(bio);
  assert.ok(x.rubric.includes('昆蟲（或蟲子）（或獵物）（或被捕食者）對紅色不敏感'), 'spaces between CJK taken out');
  assert.ok(x.rubric.includes('第 39 題'), 'the paper’s whole guide kept (a part cut at a page break is not enough)');
  assert.equal(grade.input({ ...bio, answer: '  ' }), null);
  assert.equal(grade.input({ ...bio, rubric: '' }), null);
  assert.equal(grade.input({ ...bio, pts: 0 }), null);
  assert.equal(grade.input({ ...bio, question: '', images: [] }), null, 'a question in neither words nor pictures');
  const pic = { mime_type: 'image/webp', data: 'A'.repeat(4000) };
  assert.equal(grade.input({ ...bio, question: '', images: [pic, { mime_type: 'image/gif', data: 'A'.repeat(4000) }] }).images.length, 1);
});

test('a marking’s score is its parts’ own, each within what it is worth, in half points', () => {
  const x = grade.input(bio);
  const out = grade.clean({ points: [{ need: '主詞（昆蟲）', max: 1, got: 1.3 }, { need: '原因', max: 1, got: 4 }], score: 0, why: '主詞和原因都有。', fix: '不用改' }, x);
  assert.deepEqual(out.points.map(p => p.got), [1, 1]);
  assert.equal(out.score, 2, 'the sum of the parts, not the model’s own total');
  assert.equal(out.fix, '', 'full marks: nothing to fix');
  const lost = grade.clean({ points: [{ need: '主詞', max: 1, got: 0 }, { need: '原因', max: 1, got: 1 }], score: 2, why: '沒寫主詞。', fix: '寫出昆蟲對紅色不敏感。' }, x);
  assert.equal(lost.score, 1);
  assert.equal(lost.fix, '寫出昆蟲對紅色不敏感。');
  // Parts that don't add up to the question's worth: a misread guide, the score alone (clamped).
  const odd = grade.clean({ points: [{ need: '全部', max: 5, got: 5 }], score: 7.3, why: '都對。', fix: '' }, x);
  assert.deepEqual([odd.points, odd.score], [[], 2]);
  assert.equal(grade.clean({ points: [], score: 1, why: '', fix: '' }, x), null, 'no reason given: the next model');
  assert.equal(grade.clean({ points: [], score: -1, why: '沒作答。', fix: '' }, x).score, 0);
});

test('an answer written by hand: read from its pictures, marked on what was read, and never without it', () => {
  const pic = { mime_type: 'image/jpeg', data: 'A'.repeat(4000) }, own = { mime_type: 'image/jpeg', data: 'B'.repeat(4000) };
  const x = grade.input({ ...bio, answer: '', images: [pic], answerImages: [own, own, own, own] });
  assert.equal(x.answerImages.length, 3);
  const [ask0, ...pics] = grade.parts(x);
  assert.match(ask0.text, /as printed, with its figures: picture 1 /);
  assert.match(ask0.text, /handwritten: pictures 2–4, the student/);
  assert.deepEqual(pics.map(p => p.inlineData.data[0]), ['A', 'B', 'B', 'B'], 'the question’s figures first, then the page');
  const raw = { read: '昆蟲對紅色\n不敏感', points: [{ need: '主詞', max: 1, got: 1 }, { need: '原因', max: 1, got: 1 }], score: 2, why: '都有。', fix: '' };
  assert.deepEqual([grade.clean(raw, x).read, grade.clean(raw, x).score], ['昆蟲對紅色\n不敏感', 2]);
  assert.equal(grade.clean({ ...raw, read: '' }, x).score, 0, 'nothing read, nothing earned');
  assert.equal(grade.input({ ...bio, answer: '', answerImages: [{ mime_type: 'image/gif', data: 'B'.repeat(4000) }] }), null);
  // typed: as it was
  const typed = grade.input({ ...bio, answerImages: [own] });
  assert.equal(typed.answerImages, undefined);
  assert.equal('read' in grade.clean(raw, typed), false);
  assert.doesNotMatch(grade.parts(typed)[0].text, /handwritten/);
});

test('each kind of question is marked its own way: how hard it thinks, how long it may take, what it is told', () => {
  const kind = (exam, n, pts, rubric) => kindOf({ exam, n, pts, rubric });
  assert.equal(kind('115 學年度學測英文', '48', 2, '完全正確得2分'), 'short');
  assert.equal(kind('111 學年度分科生物', '40', 2, '紡錘絲（紡錘體）\n寫出正確專有名詞得 2 分。'), 'short');
  assert.equal(kind('115 學年度學測社會', '58', 5, '勾選正確，且能說明理由'), 'reason');
  assert.equal(kind('113 學年度分科化學', '27', 2, '能正確畫出上述結構式'), 'reason');
  assert.equal(kind('115 學年度學測數學A', '19', 4, '正確'), 'work');
  assert.equal(kind('115 學年度學測自然', '46', 2, '列式正確得 1 分'), 'work');
  assert.equal(kind('115 學年度學測英文', '中譯英', 8, ''), 'translate');
  assert.deepEqual([kind('115 學年度學測英文', '英文作文', 20, ''), kind('115 學年度學測國寫', '一', 25, '')], ['essay', 'essay']);
  const how = (exam, n, pts) => { const x = grade.input({ ...bio, exam, n, pts }); return [grade.how(x), grade.parts(x)[0].text]; };
  const [math, sums] = how('115 學年度學測數學A', '19', 4), [word] = how('115 學年度學測英文', '48', 2), [, essay] = how('115 學年度學測國寫', '一', 25);
  assert.deepEqual([math.effort, word.effort], ['high', 'low']);
  assert.ok(math.firstMs > 20_000 && math.timeoutMs > math.firstMs && math.timeoutMs < 100_000, 'time to think, inside what the page waits');
  assert.match(sums, /another valid method earns the same/);
  assert.match(essay, /第一小題 \(4\), 第二小題 \(21\)/);
  assert.match(essay, /counted: \d+ 個中文字/);
  // the guide as printed goes between the question and the answer
  const pic = c => ({ mime_type: 'image/webp', data: c.repeat(4000) });
  const x = grade.input({ ...bio, answer: '', images: [pic('A')], guideImages: [pic('G')], answerImages: [pic('B')] });
  assert.deepEqual(grade.parts(x).slice(1).map(p => p.inlineData.data[0]), ['A', 'G', 'B']);
  assert.match(grade.parts(x)[0].text, /drawings: picture 2 .*[\s\S]*handwritten: picture 3,/);
});

test('升學顧問 keeps only numbers from the facts and 校系 the facts name', () => {
  const x = ask.input({ question: '我該走申請還是分發？', facts, today: '2026-12-08', history: [] });
  const code = facts.match(/（(\d{6})）/)[1];
  const good = ask.clean({ answer: '## 建議\n**申請**穩過 29 個，分發穩過 41 個：分科值得拚。', codes: [code, '999999', code], calc: [] }, x);
  assert.equal(good.answer, '建議\n申請穩過 29 個，分發穩過 41 個：分科值得拚。', 'markdown taken off');
  assert.deepEqual(good.codes, [code], 'a code not in the facts dropped, each once');
  assert.equal(ask.clean({ answer: '台大法律錄取率約 6.83%。', codes: [], calc: [] }, x), null, 'a figure the facts don’t have');
  assert.ok(ask.clean({ answer: '接下來做 3 件事。', codes: [], calc: [] }, x), 'a small count is a sentence’s own');
  assert.equal(ask.clean({ answer: `東吳法律（${code}）是邊緣。`, codes: [code], calc: [] }, x).answer, '東吳法律是邊緣。', 'a code in the words taken out: its tap says it');
  const long = ask.clean({ answer: '先補學習歷程。'.repeat(200), codes: [], calc: [] }, x).answer;
  assert.ok(long.length <= 900 && long.endsWith('。'), 'a long answer cut at a sentence’s end');
  assert.equal(ask.input({ question: '?', facts: '太短' }), null);
});
