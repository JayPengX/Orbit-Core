import { test } from 'node:test';
import assert from 'node:assert/strict';

test("CPBL's month whole: every day read, one at a time; a day refused asked again; a day never read leaves it not whole", async () => {
  const { cpblMonthWhole } = await import('../builders/asia.js');
  const parse = data => data.events;
  const asked = [];
  const ok = events => new Response(JSON.stringify({ events }), { status: 200 });
  const refusedOnce = new Set(['2026-02-03']);
  const get = async url => {
    const d = new URL(url).searchParams.get('d');
    asked.push(d);
    if (refusedOnce.delete(d)) return new Response('', { status: 429 });
    return ok(d === '2026-02-05' ? [{ id: 'b', start: '2026-02-05T10:35:00Z' }, { id: 'a', start: '2026-02-05T05:05:00Z' }] : []);
  };
  const month = await cpblMonthWhole('2026-02', { day: 'https://x/eventsday.php', league: '5111', parse, get, sleep: async () => {} });
  assert.equal(new Set(asked).size, 28);
  assert.equal(asked.filter(d => d === '2026-02-03').length, 2);
  assert.deepEqual(month, { league: 'cpbl', month: '2026-02', games: [{ id: 'a', start: '2026-02-05T05:05:00Z' }, { id: 'b', start: '2026-02-05T10:35:00Z' }], whole: 1 });
  const never = await cpblMonthWhole('2026-02', { day: 'https://x/e', league: '5111', parse, get: async url => (new URL(url).searchParams.get('d') === '2026-02-10' ? new Response('', { status: 500 }) : ok([])), sleep: async () => {} });
  assert.equal(never.whole, undefined);
  assert.equal(never.read.length, 27);
  assert.ok(!never.read.includes('2026-02-10'));
});

test("A CPBL schedule put out ahead is read ahead: the coming season's months in turn once TheSportsDB lists it, never only two weeks before", async () => {
  const { runAsia, seasonAhead } = await import('../builders/asia.js');
  const dec = Date.parse('2026-12-13T12:00:00+08:00');
  assert.deepEqual(seasonAhead(dec), ['2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11']);
  assert.deepEqual(seasonAhead(Date.parse('2027-06-10T12:00:00+08:00')), ['2027-07', '2027-08', '2027-09', '2027-10', '2027-11']);
  assert.deepEqual(seasonAhead(Date.parse('2027-11-02T12:00:00+08:00')), []);
  const days = [];
  const run = async (now, listed) => {
    const put = new Map();
    const store = { json: async () => null, put: async (key, value) => void put.set(key, value) };
    const get = async url => {
      const u = new URL(url);
      if (u.searchParams.get('d')) days.push(u.searchParams.get('d'));
      if (u.pathname.endsWith('eventsseason.php')) return new Response(JSON.stringify({ events: listed ? [{ idEvent: '1' }] : null }), { status: 200 });
      const d = u.searchParams.get('d');
      const game = { idEvent: d, strTimestamp: `${d}T10:35:00`, strHomeTeam: 'CTBC Brothers', strAwayTeam: 'Wei Chuan Dragons', strStatus: 'Not Started' };
      return new Response(JSON.stringify({ events: d.startsWith('2027') && d.endsWith('-27') ? [game] : null }), { status: 200 });
    };
    return { out: await runAsia({ store, now, get, sleep: async () => {} }), put };
  };
  const none = await run(dec, false);
  assert.deepEqual(Object.keys(none.out), []);
  // (December to February: no CPBL games, none of their days asked; each night read December's 31, 12-23.)
  assert.deepEqual(days.filter(d => d.startsWith('2026-12')), []);
  const { out, put } = await run(dec, true);
  assert.ok(out['2027-03']?.whole, JSON.stringify(out));
  assert.equal(Object.keys(out).filter(m => m > '2027-03').length, 1);
  const march = [...put].find(([k]) => k.includes('2027-03'))[1];
  assert.ok(march.until > dec && march.until < Date.parse('2027-04-01'));
  // (Night by night, every month of the season comes round.)
  const seen = new Set();
  for (let d = 0; d < 8; d++) Object.keys((await run(dec + d * 86_400_000, true)).out).forEach(m => seen.add(m));
  assert.equal(seen.size, 9);
});
