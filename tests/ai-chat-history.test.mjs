// Every AI chat reads a follow-up with its earlier turns, one backbone (Jay
// 12-07: "make sure they all like law ai has history, context"): a `chat`
// feature's input.history goes first in the prompt, cut to CHAT_HISTORY.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAi, readHistory, CHAT_HISTORY } from '../ai.js';
import { FEATURES } from '../ai-features.js';

const ev = o => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
const sse = obj => new Response([{ type: 'message_start', message: { usage: { input_tokens: 100 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(obj) } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } }].map(ev).join(''));
const sent = [];
const env = { ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o', GEMINI_RELAY: { fetch: async (u, init) => (sent.push(JSON.parse(init.body)), sse({ line: '這個月餐飲 1200 元', show: ['cat0'], mark: [], calc: [] })) } };
const facts = '[cat0] 這個月的分類: 餐飲 1200; 交通 300\nBook starts 2026-09-01';
const ask = input => handleAi(new Request('https://w/ai', { method: 'POST', headers: { Origin: 'https://orbit.jaypengx.com' }, body: JSON.stringify({ feature: 'money-ask', input }) }), env, {}, {}, { a: 'money', d: 'p-chat' }, { cap: 50, full: true });

test('問我的帳, 問比賽 and 問我的課表 are chats', () => {
  for (const f of ['money-ask', 'sports-ask', 'class-ask']) assert.equal(FEATURES[f].chat, true, f);
});

test('a follow-up is asked with the chat’s earlier turns first', async () => {
  sent.length = 0;
  const r = await ask({ question: '那交通呢？', facts, lang: 'zh', history: [{ role: 'user', text: '這個月花最多在哪？' }, { role: 'model', text: '餐飲 1200 元最多。' }] });
  assert.equal(r.status, 200);
  const prompt = JSON.stringify(sent[0]);
  assert.match(prompt, /Earlier in this chat/);
  assert.match(prompt, /Q: 這個月花最多在哪？\\nA: 餐飲 1200 元最多。/);
  assert.ok(prompt.indexOf('Earlier in this chat') < prompt.indexOf('Question: 那交通呢？'));
  sent.length = 0;
  await ask({ question: '這個月花最多在哪？', facts, lang: 'zh' });
  assert.doesNotMatch(JSON.stringify(sent[0]), /Earlier in this chat/, 'a first question has none');
});

test('the turns kept: the newest, each and all cut short, nothing else', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: `${i}`.padEnd(900, '字') }));
  const h = readHistory([...many, { role: 'system', text: 'x' }, { role: 'user', text: '' }, null]);
  assert.ok(h.length <= CHAT_HISTORY.turns);
  assert.ok(h.every(t => t.text.length <= CHAT_HISTORY.each));
  assert.ok(h.reduce((n, t) => n + t.text.length, 0) <= CHAT_HISTORY.chars);
  assert.equal(h.at(-1).text.slice(0, 2), '19');
  assert.deepEqual(readHistory('no'), []);
});
