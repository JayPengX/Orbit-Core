import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonDays } from '../builders/sports.js';

test("a season's game days: from its start across both year packs, as Taipei dates, a postponed game left out", () => {
  const events = [
    { date: '2026-04-12T23:30Z' }, // last season
    { date: '2026-10-21T23:30Z' }, // 10/22 in Taipei
    { date: '2026-10-22T02:00Z' },
    { date: '2027-04-11T19:00Z' },
    { date: '2026-11-03T00:00Z', status: { type: { name: 'STATUS_POSTPONED' } } }
  ];
  assert.deepEqual(seasonDays(events, Date.parse('2026-10-02T00:00Z')), ['2026-10-22', '2027-04-12']);
});

test('season packs on R2: the months over kept from the last pack, ESPN read only from ten days back; the index and days written', async () => {
  const { runSports } = await import('../builders/sports.js');
  const { r2Store } = await import('../builders/store.js');
  const { memoryBucket } = await import('./fixtures/bucket.mjs');
  const now = Date.parse('2026-10-13T16:17:00Z');
  const ev = (id, date, state) => ({ id, date, status: { type: { state, completed: state === 'post' } }, competitions: [{ date, competitors: [] }], links: ['dropped'] });
  const store = r2Store(memoryBucket({ 'sports/mlb/2026.json': { leagues: [], events: [ev('1', '2026-04-02T23:00Z', 'post'), ev('2', '2026-09-01T23:00Z', 'post')] } }));
  const asked = [];
  const get = async url => {
    asked.push(String(url));
    const u = new URL(String(url));
    const dates = u.searchParams.get('dates') || '';
    if (!dates) return new Response(JSON.stringify({ leagues: [{ season: { year: 2026, startDate: '2026-02-20T08:00Z', endDate: '2026-11-10T08:00Z' } }] }));
    if (dates === '2026') return new Response(JSON.stringify({ leagues: [{ id: '10', calendar: [] }] }));
    if (dates === '202610') return new Response(JSON.stringify({ events: [ev('3', '2026-10-12T23:00Z', 'post'), ev('4', '2026-10-20T23:00Z', 'pre')] }));
    return new Response(JSON.stringify({ events: [] }));
  };
  const r = await runSports({ store, get, now, only: ['mlb'], sleep: async () => {} });
  assert.deepEqual(r.failed, []);
  const months = asked.map(u => new URL(u).searchParams.get('dates')).filter(d => /^2026\d{2}$/.test(d || ''));
  assert.deepEqual(months, ['202610', '202611', '202612'], 'from the month ten days back');
  const pack = await store.json('sports/mlb/2026.json');
  assert.deepEqual(pack.events.map(e => e.id), ['1', '2', '3', '4']);
  assert.equal(pack.events[3].links, undefined, 'slimmed');
  assert.ok((await store.json('sports/index.json')).leagues.mlb.years['2026']);
  assert.ok((await store.json('sports/mlb/days.json')).days.includes('2026-10-13'));
});

test("ESPN answering an empty object (or nothing at all) for a season's months: the year stays as last night's, never a season of no games", async () => {
  const { runSports } = await import('../builders/sports.js');
  const { r2Store } = await import('../builders/store.js');
  const { memoryBucket } = await import('./fixtures/bucket.mjs');
  const now = Date.parse('2026-10-13T16:17:00Z');
  const ev = (id, date, state) => ({ id, date, status: { type: { state, completed: state === 'post' } }, competitions: [{ date, competitors: [] }] });
  const kept = { leagues: [], events: [ev('1', '2026-04-02T23:00Z', 'post'), ev('3', '2026-10-12T23:00Z', 'post'), ev('4', '2026-10-20T23:00Z', 'pre')] };
  for (const month of [{}, { events: [] }]) {
    const store = r2Store(memoryBucket({ 'sports/mlb/2026.json': kept }));
    const get = async url => {
      const dates = new URL(String(url)).searchParams.get('dates') || '';
      if (!dates) return new Response(JSON.stringify({ leagues: [{ season: { year: 2026, startDate: '2026-02-20T08:00Z', endDate: '2026-11-10T08:00Z' } }] }));
      if (dates === '2026') return new Response(JSON.stringify({ leagues: [{ id: '10', calendar: [] }] }));
      return new Response(JSON.stringify(month));
    };
    const r = await runSports({ store, get, now, only: ['mlb'], sleep: async () => {} });
    if (!month.events) assert.ok(r.failed.includes('mlb 2026'), JSON.stringify(r));
    assert.deepEqual((await store.json('sports/mlb/2026.json')).events.map(e => e.id), month.events ? ['1'] : ['1', '3', '4'], JSON.stringify(month));
  }
});

// Jay 11-26: MLB's spring opened on an empty 2/19: its games' hours not set, ESPN stamps them at US Eastern
// midnight (05:00Z), a day early in Taiwan. Filed under the day the app shows them on (kit startOf).
test("a game whose hour isn't set is a game day the app's own way", () => {
  const tbd = { date: '2027-02-19T05:00Z', competitions: [{ timeValid: false }] };
  assert.deepEqual(seasonDays([tbd]), ['2027-02-20']);
  assert.deepEqual(seasonDays([{ date: '2027-02-19T05:00Z', competitions: [{ timeValid: true }] }]), ['2027-02-19']);
});

// Jay 12-07: F1's season ended with its race on 12-06, but its next year was read only after ESPN's
// year end (12-31): a calendar listed in December went unseen. Read from the last race on.
test("a race series' next year is read once its last race is run, not at ESPN's year end", async () => {
  const { runSports } = await import('../builders/sports.js');
  const { r2Store } = await import('../builders/store.js');
  const { memoryBucket } = await import('./fixtures/bucket.mjs');
  const ev = (id, date, state) => ({ id, date, season: { year: Number(date.slice(0, 4)) }, status: { type: { state, completed: state === 'post' } }, competitions: [{ date, competitors: [] }] });
  const store = r2Store(memoryBucket({ 'sports/f1/2026.json': { leagues: [], events: [ev('1', '2026-03-06T01:30Z', 'post'), ev('2', '2026-12-04T09:30Z', 'post')] } }));
  const get = async url => {
    const dates = new URL(String(url)).searchParams.get('dates') || '';
    if (!dates) return new Response(JSON.stringify({ leagues: [{ season: { year: 2026, startDate: '2026-01-01T08:00Z', endDate: '2026-12-31T08:00Z' } }] }));
    if (/^\d{4}$/.test(dates)) return new Response(JSON.stringify({ leagues: [{ id: '2030', calendar: [] }] }));
    if (dates === '202703') return new Response(JSON.stringify({ events: [ev('9', '2027-03-05T01:30Z', 'pre')] }));
    return new Response(JSON.stringify({ events: [] }));
  };
  const r = await runSports({ store, get, now: Date.parse('2026-12-08T16:00:00Z'), only: ['f1'], sleep: async () => {} });
  assert.deepEqual(r.failed, []);
  assert.deepEqual((await store.json('sports/f1/2027.json')).events.map(e => e.id), ['9']);
  const days = await store.json('sports/f1/days.json');
  assert.equal(days.to, '2027-03-05');
  assert.ok(days.days.includes('2027-03-05'));
  // Before its last race: next year still an empty pack.
  const early = r2Store(memoryBucket({ 'sports/f1/2026.json': { leagues: [], events: [ev('1', '2026-03-06T01:30Z', 'post'), ev('2', '2026-12-04T09:30Z', 'pre')] } }));
  await runSports({ store: early, get, now: Date.parse('2026-11-20T16:00:00Z'), only: ['f1'], sleep: async () => {} });
  assert.deepEqual((await early.json('sports/f1/2027.json')).events, []);
});

test('all ESPN schedules keep US New Year’s Eve games once, in the correct UTC pack and Taipei day', async () => {
  const { runSports } = await import('../builders/sports.js');
  const { r2Store } = await import('../builders/store.js');
  const { memoryBucket } = await import('./fixtures/bucket.mjs');
  const { CATALOG } = await import('../kit/catalog.mjs');
  const { BROADCAST } = await import('../kit/sports-broadcast.mjs');
  const only = Object.keys(BROADCAST).filter(k => CATALOG[k]?.espn);
  const store = r2Store(memoryBucket());
  const season = { year: 2032, startDate: '2031-09-01', endDate: '2032-06-30' };
  const get = async url => {
    const dates = new URL(url).searchParams.get('dates');
    const events = dates === '203112' ? [{ id: 'late', date: '2032-01-01T02:00Z', season }] : [];
    return Response.json({ leagues: [{ season }], events });
  };
  const result = await runSports({ store, get, only, now: Date.parse('2032-01-02') });
  assert.equal(result.leagues, only.length);
  assert.deepEqual(result.failed, []);
  for (const key of only) {
    assert.deepEqual((await store.json(`sports/${key}/2031.json`)).events, [], key);
    assert.deepEqual((await store.json(`sports/${key}/2032.json`)).events.map(e => e.id), ['late'], key);
    assert.deepEqual((await store.json(`sports/${key}/days.json`)).days, ['2032-01-01'], key);
  }
});

test('TPBL keeps the previous finals through summer and switches at the opener', async () => {
  const { asiaBounds } = await import('../builders/sports.js');
  const days = ['2030-10-03', '2031-06-12'];
  const read = async (_, ym) => days.filter(d => d.startsWith(ym)).map(d => ({ start: d + 'T11:00Z' }));
  const bounds = day => asiaBounds('tpbl', read, Date.parse(day));
  assert.deepEqual(await bounds('2031-08-15'), { from: '2030-10-03', to: '2031-06-12' });
  days.push('2031-10-04');
  assert.deepEqual(await bounds('2031-09-01'), { from: '2030-10-03', to: '2032-05-31' });
  assert.equal((await bounds('2031-10-05')).from, '2031-10-04');
});
