// The showcase's day for everyone (showcase.js, Jay 2026-12-07: "give showcase daily limit of
// server request and AI request shared by all and prevent abuse"): its passes read until the
// day's reads are spent; the demos' AI boxes and 問法律 answer to a showcase pass, the quick
// features only, each address a share of points a day and everyone together a day's worth, both
// by the AI money left (Jay 12-08, ai-allow.js publicDay); turned away, told whose limit it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { showcaseOf, resetShowMeter, SHOW_DAY, placeOf } from '../showcase.js';
import { publicDay, forgetMoney } from '../ai-allow.js';
import { costOf } from '../ai.js';
import { addOne, forgetLawCounts, twDay } from '../law.js';
import { signToken } from '../orbit-token.js';
import { wholeWorker } from './whole-worker.mjs';

const SHOW = 'https://jaypengx.com';

test('a showcase pass reads until everyone’s reads for the day are spent', async () => {
  forgetLawCounts();
  resetShowMeter();
  const env = { ECO_TOKEN_SECRET: 's' };
  const ip = '203.0.113.9';
  const qt = await signToken('s', { k: 'show', s: `show:${placeOf(ip)}`, ip: placeOf(ip), e: Date.now() + 600_000 });
  const ask = () => showcaseOf(new Request(`https://w/weather/x?qt=${encodeURIComponent(qt)}`), env, { ip, origin: SHOW });
  assert.equal((await ask())?.place, placeOf(ip));
  await addOne(env, 'show:reads', twDay(), SHOW_DAY.reads);
  resetShowMeter();
  assert.equal(await ask(), null, 'the day’s reads spent: the demo plays its recording');
  forgetLawCounts();
  resetShowMeter();
});

test('a demo’s AI box: a showcase pass asks the quick features, within its address’s and everyone’s day', async () => {
  const w = wholeWorker();
  forgetLawCounts();
  await w.admin('ai-set', { provider: 'anthropic', usd: 50 });
  forgetMoney();
  const today = publicDay(50);
  const send = (path, body, ip = '198.18.4.20', origin = SHOW) =>
    import('../worker.js').then(({ default: worker }) =>
      worker.fetch(new Request(`https://api.jaypengx.com${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip }, ...(body ? { body: JSON.stringify(body) } : {}) }), w.env, { waitUntil: () => {}, passThroughOnException: () => {} })
    ).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  const passFor = async ip => encodeURIComponent((await send('/showcase/pass', null, ip)).data.qt);
  const qt = await passFor('198.18.4.20');
  // (An empty question: through the door, turned down as an ask, no model called.)
  const ask = (feature, path = '/ai', pass = qt, ip = undefined) => send(`${path}?qt=${pass}`, { feature, input: {} }, ip);
  assert.equal((await ask('sports-ask')).data.error, 'input', 'a demo’s AI box: past the door');
  assert.equal((await ask('law-contract')).data.error, 'signin', 'a paper read (Sonnet): a real Pass only');
  assert.equal((await send('/ai', { feature: 'sports-ask', input: {} })).data.error, 'signin', 'no pass: nothing');
  assert.equal((await ask('law-chat', '/law-chat')).data.error, 'q', '問法律: past the door, its ask read');
  // An address's points: past them, refused before anything is asked, as its own share used up.
  let spent = costOf('sports-ask') + costOf('law-chat');
  while (spent + costOf('weather-ask') <= today.place) (await ask('weather-ask'), (spent += costOf('weather-ask')));
  const over = await ask('weather-ask');
  assert.equal(over.status, 429);
  assert.equal(over.data.error, 'used');
  // Everyone's day: a fresh address is refused once it's spent, as everyone's.
  const day = twDay();
  await w.env.STORE.prepare('UPDATE law_day SET n = ?1 WHERE k = ?2').bind(today.show, `${day}|show:ai`).run();
  const ip2 = '198.18.9.20';
  const other = await ask('weather-ask', '/ai', await passFor(ip2), ip2);
  assert.equal(other.status, 429, 'everyone’s day spent');
  assert.equal(other.data.error, 'cap');
});

test('the showcase’s AI follows the money left: none under US$2', async () => {
  const w = wholeWorker();
  forgetLawCounts();
  await w.admin('ai-set', { provider: 'anthropic', usd: 1.5 });
  forgetMoney();
  const send = (path, body, ip) =>
    import('../worker.js').then(({ default: worker }) =>
      worker.fetch(new Request(`https://api.jaypengx.com${path}`, { method: 'POST', headers: { Origin: SHOW, 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip }, ...(body ? { body: JSON.stringify(body) } : {}) }), w.env, { waitUntil: () => {}, passThroughOnException: () => {} })
    ).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  const ip = '198.18.30.7';
  const qt = encodeURIComponent((await send('/showcase/pass', null, ip)).data.qt);
  const r = await send(`/ai?qt=${qt}`, { feature: 'weather-ask', input: {} }, ip);
  assert.equal(r.status, 429);
  forgetMoney();
});
