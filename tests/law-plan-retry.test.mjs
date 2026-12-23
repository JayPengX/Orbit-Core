// 問法律's plan: a reply that isn't JSON is asked once more of another model,
// not the question failed (Jay 12-07: the first ask failed, the second worked).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, codePlan, ANSWER_LAST } from '../law-chat.js';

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

// (Flash-Lite had 25 s, asked again, then two other makers and Flash: past PLAN_MS the code's own plan.)
test('a plan not in by its time, or failing on every model: the code\'s own, and no model waited on past it', async () => {
  const fallback = () => ({ laws: ['民法'], terms: ['押金'], arts: [], mine: false });
  const t0 = Date.now();
  const slow = await planFor(() => new Promise(() => {}), 'q', null, { ms: 30, fallback });
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(slow, { laws: ['民法'], terms: ['押金'], arts: [], mine: false, code: true });
  const asked = [];
  const failing = await planFor((parts, schema, model) => (asked.push(model), new Response('{}', { status: 503 })), 'q', null, { fallback });
  assert.deepEqual(asked, [undefined, ANSWER_LAST]);
  assert.equal(failing.code, true);
  // (The models' plan, late, is still there for a code plan that finds nothing: law-chat.js answerChat.)
  const late = await planFor(() => new Promise(r => setTimeout(() => r(reply('{"laws":["民法"],"terms":["押金"],"arts":[],"mine":false}')), 60)), 'q', null, { ms: 20, fallback: () => ({ laws: [], terms: [], arts: [], mine: false }) });
  assert.equal(late.code, true);
  assert.deepEqual((await late.late).laws, ['民法']);
  // (In time, the model's: no fallback asked for.)
  let called = false;
  const fine = await planFor(() => reply('{"laws":["刑法"],"terms":["恐嚇"],"arts":[],"mine":false}'), 'q', null, { fallback: () => ((called = true), fallback()) });
  assert.deepEqual([fine.laws, fine.code, called], [['刑法'], undefined, false]);
});

test("the code's own plan: the laws named (short names too, the longest first), an article asked for by number, and the question's words", () => {
  const laws = { rows: [['N0030001', '勞動基準法'], ['B0000001', '民法'], ['A0030320', '國民法官法'], ['X0000001', '舊法', '', '', '', 1]] };
  assert.deepEqual(codePlan('房東不還押金怎麼辦？', laws), { laws: [], terms: ['房東', '押金'], arts: [], mine: false });
  assert.deepEqual(codePlan('勞基法的加班費怎麼算？', laws), { laws: ['勞動基準法'], terms: ['加班費'], arts: [], mine: false });
  assert.deepEqual(codePlan('依勞動基準法第 24 條之1，加班費？', laws).arts, [{ law: '勞動基準法', key: '24-1' }]);
  assert.deepEqual(codePlan('民法第184條是什麼意思', laws), { laws: ['民法'], terms: [], arts: [{ law: '民法', key: '184' }], mine: false });
  assert.deepEqual(codePlan('國民法官法要做什麼', laws).laws, ['國民法官法']);
  assert.deepEqual(codePlan('舊法還有效嗎', laws).laws, []);
  assert.deepEqual(codePlan('Can my landlord keep my deposit?', laws), { laws: [], terms: [], arts: [], mine: false });
});
