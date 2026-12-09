// The mailbox's agent (mail-ai.js, Jay 12-09: "my mail agent"): what it may change in Jay's draft.
// Nothing it makes up reaches the mail: a date, an address or a link only as Jay gave it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAIL_FEATURES, cleanMail } from '../mail-ai.js';
import { FEATURES } from '../ai-features.js';
import { EXAMPLES } from '../ai-fixtures.js';
import { DEV } from '../kit/brand.mjs';

const f = MAIL_FEATURES['mail-write'];
const boxes = [{ user: 'hello', name: 'Orbit', cat: 'orbit' }, { user: 'jay', name: 'Jay', cat: 'personal' }];
const tpls = [{ id: 'tm1', name: '每月電子報', f: { look: 'news', subject: 'Orbit 電子報' } }];
const compose = (ask, form = {}) => f.input({ ask, mode: 'compose', form, boxes, tpls, today: '2026-12-09' });

test('the agent is in the family’s AI, Jay’s alone (no tap), with its own day cap', () => {
  assert.equal(FEATURES['mail-write'], f);
  assert.ok(!f.tap, 'never served to an app’s tap');
  assert.ok(DEV.aiMail.ai.includes('mail-write'));
});

test('a date, a time and a place Jay gave are kept; one he didn’t is dropped and said', () => {
  const x = compose('寫一封見面會的邀請，12/20 下午兩點，在台北');
  const ok = cleanMail({ say: '寫好了。', use: '', set: [{ k: 'look', v: 'event' }, { k: 'when', v: '12 月 20 日（六）下午 2:00' }, { k: 'where', v: '台北' }], style: [], save: '' }, x);
  assert.deepEqual(ok.set, { look: 'event', when: '12 月 20 日（六）下午 2:00', where: '台北' });
  const y = compose('寫一封見面會的邀請');
  const made = cleanMail({ say: '寫好了。', use: '', set: [{ k: 'subject', v: '邀請你來 Orbit 見面會' }, { k: 'when', v: '12 月 20 日下午 2:00' }], style: [], save: '' }, y);
  assert.deepEqual(made.set, { subject: '邀請你來 Orbit 見面會' }, 'a date it made up never lands');
  assert.match(made.say, /時間/);
});

test('recipients only as Jay wrote them; links only his or Orbit’s own', () => {
  const x = compose('寄給 amy@example.com，按鈕連到 https://example.com/join');
  const r = cleanMail({ say: '', use: '', set: [{ k: 'to', v: 'amy@example.com, bob@example.com' }, { k: 'link', v: 'https://example.com/join' }, { k: 'pic', v: 'https://evil.example/x.png' }, { k: 'body', v: '看 [這裡](https://made.up/page) 或 https://orbit.jaypengx.com/app/' }], style: [], save: '' }, x);
  assert.equal(r.set.to, 'amy@example.com');
  assert.equal(r.set.link, 'https://example.com/join');
  assert.ok(!('pic' in r.set), 'a picture it wasn’t given');
  assert.equal(r.set.body, '看 這裡 或 https://orbit.jaypengx.com/app/', 'its words stay, the made-up address goes');
  assert.match(r.say, /收件人/);
});

test('looks, colours, knobs and 範本 only as the mailbox has them', () => {
  const x = compose('改成感謝的樣式，綠色，置中，套用每月電子報，存成「感謝信」');
  const r = cleanMail({ say: '好了', use: 'tm1', set: [{ k: 'look', v: 'thanks' }, { k: 'accent', v: '#16A34A' }, { k: 'from', v: 'jay@jaypengx.com' }, { k: 'lang', v: 'fr' }], style: [{ k: 'align', v: 'center' }, { k: 'font', v: 'comic' }], save: '感謝信' }, x);
  assert.deepEqual(r.set, { look: 'thanks', accent: '#16a34a', from: 'jay' });
  assert.deepEqual(r.style, { align: 'center' }, 'a choice the knob doesn’t have is dropped');
  assert.equal(r.use, 'tm1');
  assert.equal(r.save, '感謝信');
  assert.equal(cleanMail({ say: '', use: 'nope', set: [{ k: 'look', v: 'poster' }], style: [], save: '' }, x), null, 'nothing usable: the next model is asked');
});

test('Chinese numerals, a list’s numbers and 09 read as Jay’s own', () => {
  const x = compose('明天下午兩點開會，三件事要說');
  const r = cleanMail({ say: '', use: '', set: [{ k: 'body', v: '明天下午 2:00 開會，2026 年 12 月 11 日。\n\n1. 第一件\n2. 第二件\n3. 第三件' }], style: [], save: '' }, x);
  assert.equal(r, null, '12 月 11 日 was never said (only today, the 9th): nothing usable');
  const y = compose('明天 12/11 下午兩點開會，三件事要說');
  assert.ok(cleanMail({ say: '', use: '', set: [{ k: 'body', v: '12 月 11 日下午 2:00 開會。\n\n1. 第一件\n2. 第二件\n3. 第三件' }], style: [], save: '' }, y).set.body);
});

test('a reply: the answer’s words alone, from the thread', () => {
  const x = f.input({ mode: 'reply', ask: '', form: {}, boxes, tpls, thread: { subject: '307 到站不準', who: '小明', msgs: [{ by: 'them', text: '307 顯示 3 分鐘，等了 15 分鐘。' }] }, today: '2026-12-09' });
  const r = cleanMail({ say: '', use: 'tm1', set: [{ k: 'body', v: '謝謝你回報 307 的事，顯示 3 分鐘卻等了 15 分鐘，我來查。' }, { k: 'subject', v: '回覆' }], style: [{ k: 'align', v: 'center' }], save: 'x' }, x);
  assert.deepEqual(r, { say: '', use: '', set: { body: '謝謝你回報 307 的事，顯示 3 分鐘卻等了 15 分鐘，我來查。' }, style: {}, save: '' });
  assert.equal(cleanMail({ say: '好', set: [] }, x), null, 'a reply with no words is no answer');
  assert.equal(f.input({ mode: 'reply', ask: '', form: {}, boxes, tpls, thread: { msgs: [] } }), null);
  assert.equal(compose(''), null, 'a draft change needs words');
});

test('the prompt names every look and knob, and fits its size with 30 範本 and a long draft', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, name: `範本名稱很長很長很長${i}`, f: { look: 'news', subject: '主旨'.repeat(30) } }));
  const x = f.input({ ask: '寫'.repeat(1200), mode: 'compose', form: Object.fromEntries(['subject', 'headline', 'body', 'footer', 'pre'].map(k => [k, '字'.repeat(4000)])), boxes, tpls: many, today: '2026-12-09' });
  const t = (await f.parts(x))[0].text;
  for (const k of ['text', 'plain', 'note', 'announce', 'digest', 'news', 'event', 'alert', 'invite', 'thanks', 'font', 'ground', 'btn', 'mark']) assert.ok(t.includes(k), k);
  assert.ok(t.length <= f.maxIn, `${t.length} > ${f.maxIn}`);
  for (const e of EXAMPLES['mail-write']) assert.ok((await f.parts(e.input))[0].text.length <= f.maxIn);
});
