// The showcase's 問 Orbit ('showcase-ask', showcase-know.js): it reads everything the
// showcase knows, every ask, as one prefix the maker keeps; its answer's numbers are that
// knowledge's and the cards it names to open the structure tree's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES } from '../ai-features.js';
import { costOf } from '../ai.js';
import { requestOf, geminiShapeOf } from '../ai-other.js';
import { knowCards, corpusOf, treeOf, resetKnow, KNOW_URL } from '../showcase-know.js';

const CARDS = [
  { id: 'start:zh', kind: 'start', lang: 'zh', title: '怎麼開始用 Orbit', text: '用手機打開 orbit.jaypengx.com/app/，加入主畫面。' },
  { id: 'start:en', kind: 'start', lang: 'en', title: 'How to start', text: 'Open orbit.jaypengx.com/app/ on your phone.' },
  { id: 'p:made:zh', kind: 'page', lang: 'zh', title: '誰做的（Jay 自己說）', text: '我是 Jay，台灣的高中生。2026 年 8 月我想要一個好用的課表。' },
  { id: 'p:oops0:zh', kind: 'page', lang: 'zh', title: 'Jay 做錯過的事, 2026-10-21: 一次上傳，蓋掉了法院判決', text: '把 21,927 筆最高法院裁判蓋掉了。當天就救了回來。' },
  { id: 'cheap', kind: 'tree', lang: 'zh', title: '不超過額度、不花錢', text: '免費額度內 10 萬次。' },
  { id: 'cheap', kind: 'tree', lang: 'en', title: 'Staying under limits', text: '100,000 a day within the free tier.' },
  { id: 'h:money:what:zh', kind: 'help', lang: 'zh', app: 'Money', title: 'Money: Orbit Money 是什麼', text: '記帳。' },
  { id: 'f:Orbit-Money:0', kind: 'feature', app: 'Money', title: 'Money feature', text: 'Say what you spent.' },
  { id: 'r:Orbit-Core:3', kind: 'rule', app: 'Orbit (shared)', title: 'Orbit (shared) rule, 2026-11-06', text: '11-06 Only the domain is paid.' },
  ...Array.from({ length: 60 }, (_, i) => ({ id: `f:Orbit-Sports:${i}`, kind: 'feature', app: 'Sports', title: 'Sports feature', text: `feature ${i}` }))
];
const withFile = async (cards, fn) => {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async url => (asked.push(String(url)), cards ? new Response(JSON.stringify({ cards })) : new Response('', { status: 503 }));
  resetKnow();
  try {
    return await fn(asked);
  } finally {
    globalThis.fetch = real;
    resetKnow();
  }
};

// (12-09, Jay: "showcase's ai is super stupid". Code's pick of cards by shared words gave
// "這是誰做的？" Weather's pins and no card about Jay; now nothing is picked: all of it is read.)
test('showcase-ask reads all it knows in the reader\'s language, the same bytes every ask, kept as one prefix', async () => {
  await withFile(CARDS, async asked => {
    const f = FEATURES['showcase-ask'];
    assert.equal(f.cache, 1);
    const i = f.input({ q: '這是誰做的？', at: ['cheap', 'nope'], lang: 'zh' });
    const [known, ask] = await f.parts(i);
    assert.ok(asked[0] === KNOW_URL);
    // (Who made it: the page's own words, never left out for sharing no words with the question.)
    assert.match(known.text, /- 誰做的（Jay 自己說）: 我是 Jay/);
    assert.match(known.text, /21,927 筆/);
    assert.match(known.text, /### Sports\n- feature 0\n[^]*- feature 59/);
    // (Only a tree card's id is ever named: the others' ids and titles stay out, 12-09, to fit the price step.)
    assert.doesNotMatch(known.text, /f:Orbit-Sports|r:Orbit-Core|p:made|Sports feature|rule, 2026/);
    assert.match(known.text, /11-06 Only the domain is paid/);
    assert.doesNotMatch(known.text, /How to start|100,000 a day/, 'the other language stays out');
    assert.doesNotMatch(known.text, /這是誰做的/, 'the question is never in the kept prefix');
    // (The start card first, the rules after the features: one fixed order.)
    assert.ok(known.text.indexOf('怎麼開始用 Orbit') < known.text.indexOf('誰做的（Jay') && known.text.indexOf('誰做的（Jay') < known.text.indexOf('cheap |') && known.text.indexOf('Say what you spent') < known.text.indexOf('11-06 Only'));
    assert.equal((await f.parts(f.input({ q: '要錢嗎', lang: 'zh' })))[0].text, known.text, 'another question, the same prefix');
    assert.match(ask.text, /On the visitor’s screen now: cheap \(不超過額度、不花錢\)\nQuestion: 這是誰做的？/);
    assert.equal(asked.length, 1, 'the file read once an hour, not every ask');
    assert.equal(corpusOf(CARDS, false), known.text.slice(known.text.indexOf('## WHAT ORBIT IS')));
  });
});

test('showcase-ask: numbers only from what it knows, ids only the tree\'s cards', async () => {
  await withFile(CARDS, async () => {
    const f = FEATURES['showcase-ask'];
    const i = f.input({ q: 'Jay 做錯過什麼', lang: 'zh' });
    assert.deepEqual(await f.clean({ line: '有一次上傳把 21,927 筆裁判蓋掉，當天救回。', points: ['免費額度內 10 萬次。', '一年省下 900 元。'], ids: ['cheap', 'p:oops0:zh', 'r:Orbit-Core:3'] }, i), {
      line: '有一次上傳把 21,927 筆裁判蓋掉，當天救回。',
      points: ['免費額度內 10 萬次。'],
      ids: ['cheap']
    });
    assert.deepEqual(await f.clean({ line: '一個月 777 萬次。', ids: ['cheap'] }, i), { line: '', points: [], ids: ['cheap'] });
    assert.equal(await f.clean({ line: '', ids: [] }, i), null);
    assert.deepEqual([...treeOf(CARDS, true)], [['cheap', 'Staying under limits']]);
  });
});

test('showcase-ask: a page from before sends its cards, read only when the file can\'t be', async () => {
  const f = FEATURES['showcase-ask'];
  const old = f.input({ q: '怎麼做到不花錢', cards: [{ id: 'cheap', title: '不花錢', text: '免費額度內 10 萬次' }], lang: 'zh' });
  await withFile(CARDS, async () => assert.match((await f.parts(old))[0].text, /我是 Jay/, 'the file wins'));
  await withFile(null, async () => {
    const [known] = await f.parts(old);
    assert.match(known.text, /cheap \| 不花錢 \| 免費額度內 10 萬次/);
    assert.deepEqual(await f.clean({ line: '都在免費額度內（10 萬次）。', ids: ['cheap', 'x'] }, old), { line: '都在免費額度內（10 萬次）。', points: [], ids: ['cheap'] });
    await assert.rejects(f.parts(f.input({ q: '要錢嗎', lang: 'zh' })), /nothing known/);
  });
});

test('the file read: an hour kept, a failed read keeps the last', async () => {
  let n = 0;
  const ok = async () => (n++, new Response(JSON.stringify({ cards: CARDS })));
  resetKnow();
  assert.equal((await knowCards(1000, ok)).length, CARDS.length);
  await knowCards(1000 + 30 * 60_000, ok);
  assert.equal(n, 1);
  assert.equal((await knowCards(1000 + 61 * 60_000, async () => new Response('', { status: 500 }))).length, CARDS.length);
  resetKnow();
  assert.equal(await knowCards(0, async () => new Response(JSON.stringify({ cards: [] }))), null, 'an empty file is no knowledge');
  resetKnow();
});

test('a kept prefix: Claude marks the last shared part an hour, and its write is counted at its price', () => {
  const parts = [{ text: 'rules and all it knows' }, { text: 'Question: 要錢嗎' }];
  const body = JSON.parse(requestOf('claude-haiku-5-5', parts, null, {}, null, 1).init.body);
  assert.deepEqual(body.messages[0].content[0].cache_control, { type: 'ephemeral', ttl: '1h' });
  assert.equal(body.messages[0].content[1].cache_control, undefined);
  assert.equal(JSON.parse(requestOf('claude-haiku-5-5', parts, null, {}).init.body).messages[0].content[0].cache_control, undefined, 'no cache unless asked');
  assert.equal(JSON.parse(requestOf('gpt-6-luna', parts, null, {}, null, 1).init.body).messages[0].content.some(b => b.cache_control), false, 'OpenAI caches a shared prefix by itself');
  // (A write is billed twice the input price for the hour; a read a tenth.)
  const u = geminiShapeOf('claude-haiku-5-5', { content: [], usage: { input_tokens: 50, cache_creation_input_tokens: 80_000, cache_read_input_tokens: 0, output_tokens: 300 } }).usageMetadata;
  assert.deepEqual([u.promptTokenCount, u.cachedContentTokenCount], [160_050, 0]);
  const r = geminiShapeOf('claude-haiku-5-5', { content: [], usage: { input_tokens: 50, cache_read_input_tokens: 80_000, output_tokens: 300 } }).usageMetadata;
  assert.deepEqual([r.promptTokenCount, r.cachedContentTokenCount], [80_050, 80_000]);
  assert.equal(costOf('showcase-ask'), FEATURES['showcase-ask'].cost);
});

test('showcase-ask: all it knows fits its maxIn (the showcase\'s know.json at 12-09: 221k characters in Chinese, 282k in English)', async () => {
  const big = [...CARDS, ...Array.from({ length: 1000 }, (_, i) => ({ id: `r:Orbit-Core:${i}`, kind: 'rule', title: `rule ${i}`, text: 'x'.repeat(320) }))];
  await withFile(big, async () => {
    const f = FEATURES['showcase-ask'];
    const parts = await f.parts(f.input({ q: 'q'.repeat(200), at: ['cheap'], lang: 'en' }));
    const size = parts.reduce((n, p) => n + p.text.length, 0);
    assert.ok(size > 300_000 && size <= f.maxIn, `${size} chars`);
  });
});
