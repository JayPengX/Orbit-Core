// The family's AI door (ai.js, ai-features.js): a tap's caps, its backup
// model, ask-back options, what an answer may keep, and the AI tab's money.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAi, runFeature, freshRate, moneyLeft, spendOf, healthOf, withAsk, askOf, answersOf, MAX_ROUNDS, jsonOf, MODELS } from '../ai.js';
import { FEATURES, numbersFrom } from '../ai-features.js';

const ev = o => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
const sse = obj => new Response([{ type: 'message_start', message: { usage: { input_tokens: 100 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(obj) } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } }].map(ev).join(''));
const openai = obj => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) }, finish_reason: 'stop' }], usage: { prompt_tokens: 90, completion_tokens: 15 } }));

// A relay answering by maker: `answers[maker]` a function of the request body, or a status.
function envWith(answers, seen = []) {
  return {
    ANTHROPIC_API_KEY: 'a',
    OPENAI_API_KEY: 'o',
    RELAY: {
      fetch: async (u, init) => {
        const to = new URL(u).searchParams.get('to');
        const maker = to.includes('anthropic') ? 'anthropic' : 'openai';
        const body = JSON.parse(init.body);
        seen.push({ maker, model: body.model, body });
        const a = answers[maker];
        if (typeof a === 'number') return new Response(JSON.stringify({ error: { message: 'x' } }), { status: a });
        return maker === 'anthropic' ? sse(a(body)) : openai(a(body));
      }
    }
  };
}
const tap = (feature, input, session = { a: 'money', d: 'pass1' }) => new Request('https://w/ai', { method: 'POST', headers: { Origin: 'https://orbit.jaypengx.com' }, body: JSON.stringify({ feature, input }) });

test('a tap: only its own app, only its fixed prompt; its app switched on (Infinity) or off (0)', async () => {
  const env = envWith({ openai: () => ({ buys: [{ k: 'out', day: '', store: '火鍋', total: 350, items: [], cat: 'c1', pay: '', invoice: '' }], ask: { q: '', options: [] } }) });
  const input = { text: '跟同學吃火鍋花了三百五', today: '2026-11-10', cats: [{ id: 'c1', name: '餐飲 › 晚餐', k: 'out' }] };
  const call = (session, cap = Infinity, feature = 'money-say') => handleAi(tap(feature, input), env, {}, {}, session, { cap, full: true }).then(async r => ({ status: r.status, ...(await r.json()) }));
  assert.equal((await call({ a: 'vocab', d: 'p' })).error, 'signin', 'another app’s session');
  assert.equal((await call({ a: 'money', d: 'p' }, 5, 'nope')).error, 'feature');
  assert.equal((await call({ a: 'money', d: 'p' }, 5, 'words-cards')).error, 'feature', 'a built-once job is never a tap');
  const ok = await call({ a: 'money', d: 'p2' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.out.buys, [{ k: 'out', day: '2026-11-10', store: '火鍋', total: 350, items: [], cat: 'c1', pay: '', invoice: '' }]);
  assert.equal(ok.ask, null, 'nothing unclear: no question');
  assert.equal(ok.model, 'openai');
  assert.equal('left' in ok, false, 'no count a Pass a day (Jay 12-28): the person’s points are the limit');
  assert.equal((await call({ a: 'money', d: 'p3' }, 0)).error, 'off', 'switched off');
});

test('a model failing: the next one answers', async () => {
  const seen = [];
  const env = envWith({ openai: 503, anthropic: () => ({ buys: [{ k: 'out', day: '2026-11-09', store: '早餐', total: 45, items: [], cat: '', pay: '', invoice: '' }], ask: { q: '', options: [] } }) }, seen);
  const r = await runFeature(env, {}, 'money-say', { text: '昨天早餐 45', today: '2026-11-10', cats: [] });
  assert.deepEqual(seen.map(s => s.model), ['gpt-6-luna', 'claude-haiku-5-5']);
  assert.equal(r.out.buys[0].total, 45);
});

test('ask back: one short question with options, the answers sent again, three rounds at most', async () => {
  const seen = [];
  const env = envWith({ openai: () => ({ buys: [{ k: 'out', day: '2026-11-10', store: '便當', total: 120, items: [], cat: '', pay: '', invoice: '' }], ask: { q: '午餐還是晚餐？', options: ['午餐', '晚餐', '', 'x'.repeat(40)] } }) }, seen);
  const r = await runFeature(env, {}, 'money-say', { text: '便當 120', today: '2026-11-10', cats: [] }, { answers: [] });
  assert.equal(r.ask.q, '午餐還是晚餐？');
  assert.deepEqual(r.ask.options.slice(0, 2), ['午餐', '晚餐']);
  assert.equal(r.ask.options.length, 3, 'empty options dropped');
  assert.ok(seen[0].body.response_format.json_schema.schema.properties.ask, 'the schema has the question');
  const answers = answersOf([{ q: '午餐還是晚餐？', a: '晚餐' }]);
  const { parts } = withAsk([{ text: 'p' }], FEATURES['money-say'].schema, answers);
  assert.match(parts[0].text, /A: 晚餐/);
  const full = answersOf(Array(5).fill({ q: 'q', a: 'a' }));
  assert.equal(full.length, MAX_ROUNDS);
  assert.match(withAsk([{ text: 'p' }], FEATURES['money-say'].schema, full).parts[0].text, /Do not ask anything more/);
  assert.equal(askOf({ ask: { q: 'q', options: ['a', 'b'] } }, full), null, 'past the last round: no question');
  assert.equal(askOf({ ask: { q: 'q', options: ['a'] } }, []), null, 'one option is no choice');
  const lists = { pay: [{ id: 'p1', name: '台新' }, { id: 'p2', name: '現金' }] };
  assert.deepEqual(askOf({ ask: { q: '用哪個付？', field: 'pay', options: ['p2', 'zz', 'p2'] } }, [], lists), { q: '用哪個付？', field: 'pay', options: ['p2'] }, 'ids from their own list only; one left still asks (其他 opens the list)');
  assert.deepEqual(askOf({ ask: { q: 'q', field: 'subject', options: ['a', 'b'] } }, [], lists), { q: 'q', options: ['a', 'b'] }, 'a list it doesn’t have: plain chips');
  assert.deepEqual(withAsk([{ text: 'p' }], FEATURES['money-say'].schema, [], false, ['cat', 'pay']).schema.properties.ask.properties.field.enum, ['', 'cat', 'pay']);
});

test('what an answer may keep: numbers from the facts', async () => {
  assert.equal(numbersFrom('洋基 7 比 3 擊敗紅襪', '7-3 洋基'), true);
  assert.equal(numbersFrom('第 9 局逆轉', '7-3'), false);
  assert.deepEqual(jsonOf('```json\n{"a":1}\n```'), { a: 1 });
});

test('the AI tab: spend by provider, money left from the balance typed, speed and health', () => {
  const now = Date.parse('2026-11-10T12:00:00Z');
  const calls = [
    { at: now - 3_600_000, feature: 'law-chat', model: 'claude-sonnet-5-5', status: 200, tin: 1_000_000, cached: 0, tout: 100_000, ms: 9000 },
    { at: now - 2 * 86_400_000, feature: 'money-say', model: 'gpt-6-luna', status: 200, tin: 1_000_000, cached: 0, tout: 0, ms: 1200 },
    { at: now - 60_000, feature: 'money-say', model: 'claude-haiku-5-5', status: 200, tin: 0, cached: 0, tout: 0, ms: 2000 },
    { at: now - 1000, feature: 'money-say', model: 'gpt-6-luna', status: 503, tin: 0, cached: 0, tout: 0, ms: 300 }
  ];
  const s = spendOf(calls);
  assert.equal(Math.round(s.providers.anthropic * 100) / 100, 3);
  assert.equal(Math.round(s.providers.openai * 100) / 100, 0.1);
  assert.equal(s.features['money-say'].fail, 1);
  const m = moneyLeft({ anthropic: { usd: 5, at: now - 7_200_000 } }, calls, now);
  assert.equal(m.anthropic.left, 2);
  // (Jay 12-09: the free AI may spend it all, so he hears by days and dollars, not only the share.)
  assert.equal(m.anthropic.tone, 'warn', '40% left, but 4 days at this pace');
  assert.equal(moneyLeft({ anthropic: { usd: 50, at: now - 7_200_000 } }, calls, now).anthropic.tone, '', 'plenty: quiet');
  assert.equal(moneyLeft({ anthropic: { usd: 3.9, at: now - 7_200_000 } }, [], now).anthropic.tone, '', 'a few dollars, nothing spent: quiet');
  assert.equal(moneyLeft({ anthropic: { usd: 0.9, at: now - 7_200_000 } }, [], now).anthropic.tone, 'warn', 'under US$1');
  assert.equal(moneyLeft({ anthropic: { usd: 0.25, at: now - 7_200_000 } }, [], now).anthropic.tone, 'bad', 'under US$0.30');
  assert.equal(m.openai.left, null, 'never typed');
  assert.equal(m.anthropic.days, 4, 'US$3 in 7 days: 2 lasts 4 more');
  assert.equal(moneyLeft({ anthropic: { usd: 3.2, at: now - 7_200_000 } }, calls, now).anthropic.tone, 'bad');
  // Gemini's balance typed in NT$ (Google shows only NT$): in US$ at the saved rate, its share of what was typed.
  const g = moneyLeft({ rate: 30, google: { twd: 300, at: now - 7_200_000 } }, [], now).google;
  assert.deepEqual([g.base, g.left, g.share], [10, 10, 1]);
  // Google's main model at its price on the call's day: twice as much from 2027-01-01.
  const flash = at => spendOf([{ at, feature: 'x', model: MODELS.flash, status: 200, tin: 1_000_000, cached: 0, tout: 0 }]).providers.google;
  assert.deepEqual([flash(Date.parse('2026-12-31T12:00:00Z')), flash(Date.parse('2027-01-02T00:00:00Z'))], [0.75, 1.5]);
  const h = healthOf(calls, { 'money-say': 'gpt-6-luna' }, now);
  assert.equal(h['money-say'].backup, 1, 'Haiku answered for Luna once');
  assert.equal(h['money-say'].models['claude-haiku-5-5'], 1, 'which model answered, counted');
  assert.equal(h['money-say'].failToday, 1);
  assert.equal(h['money-say'].backupToday, 1, 'a backup answered today');
  assert.deepEqual(h['money-say'].why, { '503 gpt-6-luna': 1 }, 'the week’s failures by status and model');
  assert.equal(h['law-chat'].mid, 9000);
});

test('backups are the same class from another maker, never a lesser one (Jay 11-10)', async () => {
  const { FEATURES } = await import('../ai-features.js');
  const CLASS = { sonnet: 'judge', sol: 'judge', haiku: 'write', luna: 'write', flash: 'see', lite: 'see' };
  const MAKER = { sonnet: 'anthropic', sol: 'openai', haiku: 'anthropic', luna: 'openai', flash: 'google', lite: 'google' };
  for (const [name, f] of Object.entries(FEATURES)) {
    const [first, second] = f.models;
    if (!second) continue;
    assert.notEqual(MAKER[first], MAKER[second], `${name}: its backup from another maker`);
    if (CLASS[first] === 'judge') assert.equal(CLASS[second], 'judge', `${name}: a judgment's backup judges too`);
  }
});

test('effort: a word for every model, or only the models a map names', async () => {
  const { effortFor } = await import('../ai.js');
  assert.equal(effortFor({ effort: 'low' }, 'haiku'), 'low');
  assert.equal(effortFor({ effort: { luna: 'low' } }, 'luna'), 'low');
  assert.equal(effortFor({ effort: { luna: 'low' } }, 'haiku'), null);
  assert.equal(effortFor({}, 'haiku'), null);
});

test('a model\'s simplified characters are written as Taiwan\'s, and only those with one form', async () => {
  const { twChars } = await import('../ai.js');
  assert.deepEqual(twChars({ zh: '熱刺Romero遭紅牌罚下，兵工厂', list: ['进球', 3], en: 'Arsenal' }), { zh: '熱刺Romero遭紅牌罰下，兵工厂', list: ['進球', 3], en: 'Arsenal' });
  assert.equal(twChars('皇后 頭髮 公里 台北'), '皇后 頭髮 公里 台北');
});

// Every prompt fits its own maxIn at its inputs' longest (11-12: 11-11's
// longer prompts passed it, so a feature threw on every real input, each
// throw spending the day's count): a tap's input at its own caps.
test('every feature’s prompt fits its maxIn with its input at its longest', async () => {
  const { EXAMPLES } = await import('../ai-fixtures.js');
  const long = v => (typeof v === 'string' ? v.repeat(Math.ceil(4000 / Math.max(1, v.length))).slice(0, 4000) : Array.isArray(v) ? v.map(long) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, long(x)])) : v);
  for (const [name, f] of Object.entries(FEATURES)) {
    for (const x of EXAMPLES[name] || []) {
      let input = f.tap ? f.input?.(long(x.input)) : x.input;
      if (!input) continue;
      // (The showcase's ask reads its knowledge off the site: none offline, nothing to measure; its own test sizes it.)
      const parts = await Promise.resolve().then(() => f.parts(input, {})).catch(e => (/nothing known/.test(e.message) ? null : Promise.reject(e)));
      if (!parts) continue;
      const size = parts.reduce((n, p) => n + (p.text?.length || 0), 0);
      assert.ok(size <= (f.maxIn || 12_000), `${name} (${x.name}): ${size} chars, maxIn ${f.maxIn}`);
    }
  }
});

test('the US$ → NT$ rate is the day’s, fetched at most once in 20 hours, the last kept when the read fails', async () => {
  const now = Date.parse('2026-12-09T12:00:00+08:00');
  const asked = [];
  const ok = async url => (asked.push(url), Response.json({ result: 'success', rates: { TWD: 31.456 } }));
  assert.equal(await freshRate({}, now, ok), 31.46);
  assert.equal(await freshRate({ rate: 31, rateAt: now - 3_600_000 }, now, ok), null, 'fresh: not read again');
  assert.equal(asked.length, 1);
  assert.equal(await freshRate({ rate: 31, rateAt: now - 21 * 3_600_000 }, now, ok), 31.46);
  assert.equal(await freshRate({ rate: 31 }, now, async () => Response.json({ rates: { TWD: 3.2 } })), null, 'a wrong number is not taken');
  assert.equal(await freshRate({ rate: 31 }, now, async () => { throw new Error('down'); }), null);
});

// 幫我分 (Orbit Money 12-12): only the entries sent, each to one of the person's
// categories of its own kind; anything else dropped.
test('money-sort keeps only picks for sent entries, into a category of the same kind', () => {
  const f = FEATURES['money-sort'];
  const input = f.input({ items: [{ id: 'a', text: 'NBA 單場', amt: 120 }, { id: 'f', text: '舊耳機 賣掉', amt: 800, k: 'in' }], cats: [{ id: 'fun:media', name: '娛樂 › 影音', hint: '單場轉播' }, { id: 'resell', name: '二手轉賣', k: 'in' }] });
  assert.match(f.parts(input)[0].text, /娛樂 › 影音（單場轉播）/);
  const out = f.clean({ picks: [{ id: 'a', cat: 'fun:media' }, { id: 'a', cat: 'fun:media' }, { id: 'f', cat: 'fun:media' }, { id: 'zz', cat: 'resell' }, { id: 'f', cat: 'made:up' }] }, input);
  assert.deepEqual(out.picks, [{ id: 'a', cat: 'fun:media' }]);
  assert.equal(f.input({ items: [], cats: [{ id: 'x', name: 'x' }] }), null);
});
