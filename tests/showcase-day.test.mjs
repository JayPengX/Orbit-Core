// The showcase's day for everyone (showcase.js): its passes read all day, however many (Jay 12-14:
// "No need to limit it cause we already allow account creation"); the demos' AI boxes and 問法律 answer to a showcase pass, the quick
// features only, each address a share of points a day and everyone together a day's worth, both
// by the AI money left (Jay 12-08, ai-allow.js publicDay); turned away, told whose limit it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { showcaseOf, placeOf } from '../showcase.js';
import { publicDay, forgetMoney } from '../ai-allow.js';
import { addOne, forgetLawCounts, twDay } from '../law.js';
import { signToken } from '../orbit-token.js';
import { wholeWorker } from './whole-worker.mjs';

const SHOW = 'https://jaypengx.com';

test('a showcase pass reads all day, however many read', async () => {
  forgetLawCounts();
  const env = { ECO_TOKEN_SECRET: 's' };
  const ip = '203.0.113.9';
  const qt = await signToken('s', { k: 'show', s: `show:${placeOf(ip)}`, ip: placeOf(ip), e: Date.now() + 600_000 });
  const ask = () => showcaseOf(new Request(`https://w/weather/x?qt=${encodeURIComponent(qt)}`), env, { ip, origin: SHOW });
  await addOne(env, 'show:reads', twDay(), 1_000_000);
  for (let i = 0; i < 50; i++) assert.equal((await ask())?.place, placeOf(ip), `read ${i + 1}`);
  forgetLawCounts();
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
  assert.equal((await ask('words-check')).data.error, 'input', 'a demo’s AI box: past the door');
  assert.equal((await ask('law-doc-read')).data.error, 'signin', 'a paper read: a real Pass only');
  assert.equal((await send('/ai', { feature: 'words-check', input: {} })).data.error, 'signin', 'no pass: nothing');
  assert.equal((await ask('law-chat', '/law-chat')).data.error, 'q', '問法律: past the door, its ask read');
  // An address's points: past them, refused before anything is asked, as its own share used up.
  // (The four above came to nothing: none of its points are gone.)
  const day = twDay();
  await new Promise(r => setTimeout(r, 20));
  const mine = `${day}|show:ai:${placeOf('198.18.4.20')}`;
  assert.equal((await w.env.STORE.prepare('SELECT n FROM law_day WHERE k = ?1').bind(mine).first()).n, 0);
  await w.env.STORE.prepare('UPDATE law_day SET n = ?1 WHERE k = ?2').bind(today.place, mine).run();
  const over = await ask('words-check');
  assert.equal(over.status, 429);
  assert.equal(over.data.error, 'used');
  // Everyone's day: a fresh address is refused once it's spent, as everyone's.
  await w.env.STORE.prepare('UPDATE law_day SET n = ?1 WHERE k = ?2').bind(today.show, `${day}|show:ai`).run();
  const ip2 = '198.18.9.20';
  const other = await ask('words-check', '/ai', await passFor(ip2), ip2);
  assert.equal(other.status, 429, 'everyone’s day spent');
  assert.equal(other.data.error, 'site');
});

test('the showcase’s AI follows the money left: none once it is all spent', async () => {
  const w = wholeWorker();
  forgetLawCounts();
  await w.admin('ai-set', { provider: 'anthropic', usd: 0 });
  forgetMoney();
  const send = (path, body, ip) =>
    import('../worker.js').then(({ default: worker }) =>
      worker.fetch(new Request(`https://api.jaypengx.com${path}`, { method: 'POST', headers: { Origin: SHOW, 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip }, ...(body ? { body: JSON.stringify(body) } : {}) }), w.env, { waitUntil: () => {}, passThroughOnException: () => {} })
    ).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  const ip = '198.18.30.7';
  const qt = encodeURIComponent((await send('/showcase/pass', null, ip)).data.qt);
  const r = await send(`/ai?qt=${qt}`, { feature: 'words-check', input: {} }, ip);
  assert.equal(r.status, 429);
  forgetMoney();
});
