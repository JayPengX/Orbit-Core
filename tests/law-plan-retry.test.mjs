// 問法律's plan: a reply that isn't JSON is asked once more of another model,
// not the question failed (Jay 12-07: the first ask failed, the second worked).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, ANSWER_LAST } from '../law-chat.js';

const reply = text => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });

test('a plan cut short is asked again of Flash', async () => {
  const asked = [];
  const gemini = (parts, schema, model) => (asked.push(model), reply(model ? '{"laws":["刑法"],"terms":["性影像"],"arts":[],"mine":false}' : '{"laws":["刑'));
  const plan = await planFor(gemini, 'q');
  assert.deepEqual(asked, [undefined, ANSWER_LAST]);
  assert.deepEqual(plan.laws, ['刑法']);
  assert.deepEqual(plan.terms, ['性影像']);
});

test('a plan that parses is asked once', async () => {
  let n = 0;
  const plan = await planFor(() => (n++, reply('{"laws":[],"terms":["押金"],"arts":[]}')), 'q');
  assert.equal(n, 1);
  assert.deepEqual(plan.terms, ['押金']);
});
