// Orbit Law's AI (law-ai.js): a paper read into its words, what the weekly
// lines may keep, and the build door (/ai/build) that Law's nightly build calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAW_FEATURES } from '../law-ai.js';
import { handleAiBuild } from '../ai.js';
import { EXAMPLES } from '../ai-fixtures.js';

test('a paper\'s inputs: pictures or one PDF', () => {
  const read = LAW_FEATURES['law-doc-read'];
  const img = { mime_type: 'image/jpeg', data: 'A'.repeat(2000) };
  assert.ok(read.input({ files: [img, img] }));
  assert.equal(read.input({ files: [img, { mime_type: 'application/pdf', data: 'A'.repeat(2000) }] }), null, 'a PDF comes alone');
  assert.equal(read.input({ files: [{ mime_type: 'text/html', data: 'AAAA' }] }), null);
  assert.equal(read.input({}), null);
  // (拍合約幫你看 is 問法律 with the paper attached, 12-09: no checker of its own.)
  assert.deepEqual(Object.keys(LAW_FEATURES), ['law-doc-read', 'law-weekly']);
});

test('weekly lines: one an item asked, its numbers its own, never cut', () => {
  const f = LAW_FEATURES['law-weekly'];
  const input = f.input(EXAMPLES['law-weekly'][0].input);
  assert.equal(input.items.length, 3);
  const out = f.clean(
    {
      items: [
        { id: '11:02513', line: '食品業者發現問題要主動通報，查驗分工更清楚' },
        { id: '11:01191', line: '自主都更門檻降到 50%' },
        { id: 'nope', line: '不在名單' },
        { id: 'K0040075@20261030', line: '酒駕吊照者重考前要上課，不配合治療超過二個月就拿不到證明，'.repeat(2) }
      ]
    },
    input
  );
  assert.deepEqual(out, { '11:02513': '食品業者發現問題要主動通報，查驗分工更清楚' });
  // (Nothing concrete to say, said on purpose: an answer, never a reason to ask a weaker model to guess.)
  const none = f.clean({ items: [{ id: '11:01191', line: '' }, { id: 'K0040075@20261030', line: ' ' }] }, input);
  assert.deepEqual(none, { '11:01191': '', 'K0040075@20261030': '' });
  // (A line that fails its check is still dropped: with nothing else, the next model is asked.)
  assert.equal(f.clean({ items: [{ id: '11:01191', line: '本法案旨在放寬自主都更' }] }, input), null);
});

test('the build door: Law\'s key, a build feature, the day\'s cap', async () => {
  const KEY = 'k'.repeat(32);
  const counts = new Map();
  const env = {
    LAW_BUILD_KEY: KEY,
    RATE_LIMIT_KV: { get: async k => counts.get(k) ?? null, put: async (k, v) => void counts.set(k, v) },
    ANTHROPIC_API_KEY: 'a',
    OPENAI_API_KEY: 'o'
  };
  const ask = (feature, key = KEY, input = EXAMPLES['law-weekly'][0].input) => new Request('https://w/ai/build', { method: 'POST', headers: { 'X-Build-Key': key }, body: JSON.stringify({ feature, input }) });
  const call = (req, cap = 2) => handleAiBuild(req, env, {}, {}, { cap }).then(async r => ({ status: r.status, ...(await r.json()) }));
  assert.equal((await call(ask('law-doc-read'))).error, 'feature', 'a tap never goes through the build door');
  assert.equal((await call(ask('class-news'))).error, 'feature', 'another builder\'s job neither');
  assert.equal((await call(ask('law-weekly', 'x'.repeat(32)))).error, 'key');
  assert.equal((await call(ask('law-weekly', KEY, { items: [] }))).error, 'input');
  assert.equal((await call(ask('law-weekly'), 0)).error, 'cap', 'a cap of 0 pauses it');
  assert.equal((await call(new Request('https://w/ai/build'))).error, 'method');
});

test('numbers the law writes in words count as given: 百分之六, 三十日, 十萬元', async () => {
  const { numbersFrom, cnNumber } = await import('../ai-util.js');
  assert.deepEqual(['六', '三十', '二百五十', '一千零五', '十萬', '兩'].map(cnNumber), [6, 30, 250, 1005, 100000, 2]);
  assert.ok(numbersFrom('雇主要提繳 6%', '雇主應按月提繳不低於其每月工資百分之六'));
  assert.ok(numbersFrom('違約賠 100,000 元', '違者賠償新臺幣十萬元'));
  assert.ok(!numbersFrom('最重 7 年', '處五年以下有期徒刑'));
});

// Jay 12-01: 附上文件 in 問法律: any paper read into its words by the cheap model; the chat takes that text.
test("附上文件: a paper's photos or PDF read into its words; the chat takes it", async () => {
  const read = LAW_FEATURES['law-doc-read'];
  const img = { mime_type: 'image/jpeg', data: 'A'.repeat(2000) };
  assert.ok(read.input({ files: [img, img] }));
  assert.equal(read.input({ files: [img, { mime_type: 'application/pdf', data: 'A'.repeat(2000) }] }), null);
  assert.equal(read.models[0], 'flash');
  assert.deepEqual(read.clean({ kind: 'agency', title: '舉發違反道路交通管理事件通知單', text: '違規事實：闖紅燈  應到案日期 115年12月20日' }), { kind: 'agency', title: '舉發違反道路交通管理事件通知單', text: '違規事實：闖紅燈 應到案日期 115年12月20日' });
  assert.equal(read.clean({ kind: 'none', text: '' }).kind, 'none');
  const { readChat, answerPrompt, CHAT_LIMITS } = await import('../law-chat.js');
  const chat = readChat({ q: '這張罰單我可以申訴嗎？', doc: { title: '舉發通知單', text: '違規事實：闖紅燈' } });
  assert.deepEqual(chat.doc, { title: '舉發通知單', text: '違規事實：闖紅燈' });
  assert.equal(readChat({ q: 'x', doc: { text: 'x'.repeat(CHAT_LIMITS.maxDoc + 1) } }), 'doc');
  assert.match(answerPrompt(chat, [], () => ''), /The reader's own document 「舉發通知單」[\s\S]*違規事實：闖紅燈/);
});
