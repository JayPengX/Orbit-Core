import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trimF1Live } from '../f1-live.js';

test("F1's live timing, trimmed: the part, the clock as of now, the flag and each car in order", () => {
  // Bahrain (at Sepang) 2026, qualifying, the start of Q2.
  const raw = JSON.parse(readFileSync(new URL('./fixtures/f1-live-quali.json', import.meta.url), 'utf8'));
  const r = trimF1Live(raw, Date.parse(raw.ExtrapolatedClock.Utc) + 5_000);
  assert.equal(r.session.type, 'Qualifying');
  assert.equal(r.part, 2);
  assert.deepEqual(r.entries, [22, 16, 10]);
  assert.equal(r.clock.left, 729 - 5);
  assert.equal(r.track.status, '1');
  assert.equal(r.cars.length, 22);
  assert.deepEqual(r.cars.map(c => c.pos), [...Array(22)].map((_, i) => i + 1));
  const ver = r.cars.find(c => c.tla === 'VER');
  assert.equal(ver.name, 'Max Verstappen');
  assert.equal(ver.colour, '#4781D7');
  assert.equal(ver.tyre, 'SOFT');
  // Six out after Q1.
  assert.equal(r.cars.filter(c => c.out).length, 6);
});

test("F1 live: the safety car and flags so far, for the race chart's bands", async () => {
  const { trimF1Live } = await import('../f1-live.js');
  const r = trimF1Live({
    RaceControlMessages: {
      Messages: [
        { Utc: '2026-10-04T08:52:16', Lap: 9, Category: 'SafetyCar', Message: 'SAFETY CAR DEPLOYED' },
        { Utc: '2026-10-04T08:53:00', Lap: 9, Category: 'Other', Message: 'CAR 44 TIME DELETED' },
        { Utc: '2026-10-04T08:53:10', Lap: 9, Category: 'Other', Message: 'CAR 77 (BOT) STOPPED AT TURN 14' },
        { Utc: '2026-10-04T08:58:50', Lap: 12, Category: 'SafetyCar', Message: 'SAFETY CAR IN THIS LAP' }
      ]
    }
  });
  assert.deepEqual(r.control.map(m => [m.lap, m.message]), [[9, 'SAFETY CAR DEPLOYED'], [9, 'CAR 77 (BOT) STOPPED AT TURN 14'], [12, 'SAFETY CAR IN THIS LAP']]);
});

test("each car's stints, grid, best sectors and speed trap, for Orbit Sports' 數據", async () => {
  const { trimF1Live } = await import('../f1-live.js');
  const r = trimF1Live({
    TimingData: { Lines: { 1: { Position: '1', NumberOfLaps: 30, BestLapTimes: [{ Value: '1:32.775' }, { Value: '1:31.895' }, {}] } } },
    TimingAppData: { Lines: { 1: { GridPos: '3', Stints: [{ Compound: 'MEDIUM', TotalLaps: 18, StartLaps: 0, New: 'true' }, { Compound: 'HARD', TotalLaps: 12, StartLaps: 0, New: 'true' }] } } },
    TimingStats: { Lines: { 1: { BestSectors: [{ Value: '25.216', Position: 5 }], BestSpeeds: { ST: { Value: '345', Position: 3 }, I1: { Value: '307', Position: 10 } }, PersonalBestLapTime: { Value: '1:39.970', Lap: 22, Position: 7 } } } },
    DriverList: { 1: { FirstName: 'Max', LastName: 'Verstappen' } }
  });
  const [c] = r.cars;
  assert.deepEqual(c.stints, [{ c: 'MEDIUM', laps: 18, new: true }, { c: 'HARD', laps: 12, new: true }]);
  assert.equal(c.grid, 3);
  assert.deepEqual(c.sectors, [{ v: '25.216', p: 5 }]);
  assert.deepEqual(c.speed, { v: 345, p: 3 });
  assert.deepEqual(c.pb, { v: '1:39.970', lap: 22, p: 7 });
  assert.deepEqual(c.speeds.i1, { v: 307, p: 10 });
  assert.deepEqual(c.speeds.fl, { v: 0, p: 0 });
  assert.deepEqual(c.parts, ['1:32.775', '1:31.895', '']);
});

test("a stint split without a change of tyres is one stint; its laps are the set's laps here", async () => {
  const { stintsOf } = await import('../f1-live.js');
  // Singapore's sprint: four stints on the feed, one set of intermediates (TyresNotChanged), 20 laps.
  const raw = [{ Compound: 'INTERMEDIATE', New: 'true', TyresNotChanged: '0', TotalLaps: 2, StartLaps: 0 }, { Compound: 'INTERMEDIATE', New: 'false', TyresNotChanged: '1', TotalLaps: 3, StartLaps: 2 }, { Compound: 'INTERMEDIATE', New: 'false', TyresNotChanged: '1', TotalLaps: 20, StartLaps: 4 }];
  assert.deepEqual(stintsOf(raw), [{ c: 'INTERMEDIATE', laps: 20, new: true }]);
  // A used set fitted at 3 laps old and run 12: 12 here.
  assert.deepEqual(stintsOf([{ Compound: 'SOFT', New: 'false', TotalLaps: 15, StartLaps: 3 }]), [{ c: 'SOFT', laps: 12, new: false }]);
  // Austin 2026: Stroll from the pit lane, 1 lap on the feed at his 4th: the 4 he's run.
  assert.deepEqual(stintsOf([{ Compound: 'MEDIUM', New: 'true', TotalLaps: 1, StartLaps: 0 }], 4), [{ c: 'MEDIUM', laps: 4, new: true }]);
  assert.deepEqual(stintsOf([{ Compound: 'SOFT', New: 'true', TotalLaps: 10, StartLaps: 0 }, { Compound: 'HARD', New: 'true', TotalLaps: 1, StartLaps: 0 }], 14), [{ c: 'SOFT', laps: 10, new: true }, { c: 'HARD', laps: 4, new: true }]);
});

test('lapsOf: each car\'s laps from the timing stream, gap, place and pit laps', async () => {
  const { lapsOf } = await import('../f1-live.js');
  const line = (t, o) => `${t}${JSON.stringify({ Lines: o })}`;
  const text = [
    line('00:00:01.000', { 1: { Position: '1' }, 4: { Position: '2' } }),
    line('00:01:40.000', { 1: { NumberOfLaps: 2, LastLapTime: { Value: '1:40.500' }, GapToLeader: 'LAP 2' } }),
    line('00:01:41.000', { 4: { GapToLeader: '+1.200', NumberOfLaps: 2 } }),
    line('00:01:41.100', { 4: { LastLapTime: { Value: '1:41.000' } } }),
    line('00:02:50.000', { 4: { InPit: true } }),
    line('00:03:21.000', { 4: { NumberOfLaps: 3, LastLapTime: { Value: '1:59.900' }, GapToLeader: '1L' } })
  ].join('\n');
  const laps = lapsOf(text);
  assert.deepEqual(laps['1'], [[2, 100500, 0, 1, 0]]);
  assert.deepEqual(laps['4'], [[2, 101000, 1.2, 2, 0], [3, 119900, null, 2, 1]]);
});

test('a session that runs: started, not archived yet, at most 4 hours in; its start in UTC', async () => {
  const { liveSession, sessionStartUtc, indexedSession } = await import('../f1-live.js');
  const index = { Meetings: [{ Sessions: [
    { Name: 'Qualifying', StartDate: '2026-10-10T21:00:00', GmtOffset: '08:00:00', Path: '2026/x/q/' },
    { Name: 'Race', StartDate: '2026-10-11T20:00:00', GmtOffset: '08:00:00' }
  ] }] };
  assert.equal(sessionStartUtc(index.Meetings[0].Sessions[1]), '2026-10-11T12:00:00.000Z');
  assert.equal(sessionStartUtc({ StartDate: '2026-10-25T13:00:00', GmtOffset: '-05:00:00' }), '2026-10-25T18:00:00.000Z');
  assert.equal(liveSession(index, Date.parse('2026-10-11T12:40:00Z'))?.Name, 'Race');
  assert.equal(liveSession(index, Date.parse('2026-10-11T11:00:00Z')), null);
  assert.equal(liveSession(index, Date.parse('2026-10-11T16:30:00Z')), null);
  // The qualifying's archived: not live, though its index entry is found.
  assert.equal(liveSession(index, Date.parse('2026-10-10T13:30:00Z')), null);
  assert.equal(indexedSession(index, '2026-10-11T12:05:00Z')?.Name, 'Race');
});

test('each minute\'s look keeps every car\'s last lap once, the places and stops as the feed has them', async () => {
  const { lapSample, addSample, memoryLog, f1LiveResponse } = await import('../f1-live.js');
  const look = laps => ({
    TimingData: { Lines: { 1: { NumberOfLaps: laps, LastLapTime: { Value: '1:37.500' }, Position: '1', GapToLeader: 'LAP 20' }, 16: { NumberOfLaps: laps, LastLapTime: { Value: '1:38.000' }, Position: '2', GapToLeader: '+6.035', InPit: laps === 21 } } },
    LapSeries: { 1: { LapPosition: ['1', '1', '1'] }, 16: { LapPosition: ['2', '2', '2'] } },
    PitStopSeries: { PitTimes: { 16: [{ PitStop: { Lap: '21', PitStopTime: '2.4', PitLaneTime: '24.1' } }] } }
  });
  let log = addSample(null, lapSample(look(20)));
  log = addSample(log, lapSample(look(20)));
  log = addSample(log, lapSample(look(21)));
  assert.deepEqual(log.cars['16'], [[20, 98000, 6.035, 2, 0], [21, 98000, 6.035, 2, 1]]);
  assert.deepEqual(log.cars['1'].map(x => x[2]), [0, 0]);
  assert.deepEqual(log.places['16'], [2, 2, 2]);
  assert.deepEqual(log.stops['16'], [[21, 2.4, 24.1]]);
  // A look without the places (a short answer) keeps the last ones.
  assert.deepEqual(addSample(log, { cars: {}, places: {}, stops: {} }).places['16'], [2, 2, 2]);
  const mem = memoryLog();
  await mem.add('k', lapSample(look(20)));
  assert.equal((await mem.get('k')).cars['1'].length, 1);
  assert.equal((await f1LiveResponse(new URL('https://f1-live.orbit/laps.json?start=nope'))).status, 502);
});

test('the Durable Object keeps a session\'s log under its start and a fortnight of them', async () => {
  const { F1Log } = await import('../f1-live.js');
  const m = new Map([['2020-01-01T00:00:00.000Z', {}]]);
  let lists = 0;
  const storage = { get: async k => m.get(k), put: async (k, v) => void m.set(k, v), list: async ({ end } = {}) => (lists++, new Map([...m].filter(([k]) => !end || k < end))), delete: async k => m.delete(k) };
  const o = new F1Log({ storage });
  const key = encodeURIComponent(new Date().toISOString());
  assert.equal(await (await o.fetch(new Request(`https://f1-log/?key=${key}`, { method: 'POST', body: JSON.stringify({ cars: { 1: [3, 90000, 0, 1, 0] } }) }))).text(), 'ok');
  assert.deepEqual((await (await o.fetch(new Request(`https://f1-log/?key=${key}`))).json()).cars['1'], [[3, 90000, 0, 1, 0]]);
  assert.equal(m.has('2020-01-01T00:00:00.000Z'), false);
  // The next minute's sample: no listing (once an hour).
  await o.fetch(new Request(`https://f1-log/?key=${key}`, { method: 'POST', body: JSON.stringify({ cars: { 1: [4, 90000, 0, 1, 0] } }) }));
  assert.equal(lists, 1);
});

test("stewardsOf: penalties to serve and incidents under investigation, by car", async () => {
  const { stewardsOf } = await import('../f1-live.js');
  const M = Message => ({ Message });
  // Austin 2026, lap 13: Russell's 5 seconds; Bortoleto investigated; Bearman and Gasly only noted.
  const msgs = [
    M('FIA STEWARDS: TURN 13 INCIDENT INVOLVING CAR 63 (RUS) UNDER INVESTIGATION - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:04:59)'),
    M('TURN 13 INCIDENT INVOLVING CARS 87 (BEA) AND 10 (GAS) NOTED - CAUSING A COLLISION (15:06:57)'),
    M('FIA STEWARDS: TURN 11 INCIDENT INVOLVING CAR 5 (BOR) UNDER INVESTIGATION - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:06:39)'),
    M('FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:04:59)')
  ];
  assert.deepEqual(stewardsOf(msgs), { 63: { pen: ['5s'], probe: false }, 5: { pen: [], probe: true } });
  // Served: gone. Closed with no further action: gone. Two cars investigated: both.
  assert.deepEqual(stewardsOf([...msgs, M('FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:04:59)'), M('FIA STEWARDS: TURN 11 INCIDENT INVOLVING CAR 5 (BOR) REVIEWED NO FURTHER INVESTIGATION (15:06:39)')]), {});
  assert.deepEqual(stewardsOf([M('FIA STEWARDS: TURN 1 INCIDENT INVOLVING CARS 41 (LIN) AND 55 (SAI) UNDER INVESTIGATION - CAUSING A COLLISION (15:03:49)')]), { 41: { pen: [], probe: true }, 55: { pen: [], probe: true } });
  assert.deepEqual(stewardsOf(null), {});
});

test("the session to log: the index's running one; F1's archive turned away (401, mid-race), the feed's own while it runs", async () => {
  const { sessionToLog } = await import('../f1-live.js');
  const now = Date.UTC(2026, 9, 25, 21, 0);
  const race = { Name: 'Race', StartDate: '2026-10-25T15:00:00', GmtOffset: '-05:00:00', SessionStatus: 'Started' };
  const index = { Meetings: [{ Sessions: [race] }] };
  assert.equal(sessionToLog(index, null, now), race);
  assert.equal(sessionToLog({ Meetings: [] }, null, now), false);
  // No index: asked again once the feed is read.
  assert.equal(sessionToLog(null, null, now), null);
  assert.equal(sessionToLog(null, race, now), race);
  assert.equal(sessionToLog(null, { ...race, SessionStatus: 'Finalised' }, now), false);
  assert.equal(sessionToLog(null, race, Date.UTC(2026, 9, 26, 1, 0)), false);
  assert.equal(sessionToLog(null, {}, now), false);
});

test('a race read from OpenF1 when F1’s archive is shut: from its laps alone, each lap with its gap and place at the line, the grid, the stops', async () => {
  const { openF1Laps } = await import('../f1-live.js');
  const t0 = Date.parse('2026-10-25T20:03:00Z');
  const iso = s => new Date(t0 + s * 1000).toISOString();
  const lap = (no, n, start, dur, extra = {}) => ({ driver_number: no, lap_number: n, date_start: start == null ? null : iso(start), lap_duration: dur, ...extra });
  const got = openF1Laps({
    laps: [
      // (Lap 1's start unknown, as OpenF1's often is: its end is lap 2's start.)
      lap(12, 1, null, 100), lap(12, 2, 100, 100), lap(12, 3, 200, 100),
      lap(1, 1, 0, 102), lap(1, 2, 102, 101), lap(1, 3, 203, 125, { is_pit_out_lap: false }),
      // Slow: a lap down by its second.
      lap(4, 1, 0, 160), lap(4, 2, 160, 160)
    ],
    pit: [{ driver_number: 1, lap_number: 3, stop_duration: 2.3, lane_duration: 21.1 }],
    starting_grid: [{ driver_number: 1, position: 1 }, { driver_number: 12, position: 2 }, { driver_number: 4, position: 3 }]
  });
  assert.deepEqual(got.cars['12'], [[1, 100000, 0, 1, 0], [2, 100000, 0, 1, 0], [3, 100000, 0, 1, 0]]);
  assert.deepEqual(got.cars['1'], [[1, 102000, 2, 2, 0], [2, 101000, 3, 2, 0], [3, 125000, 28, 2, 1]]);
  assert.deepEqual(got.cars['4'], [[1, 160000, 60, 3, 0], [2, 160000, null, 3, 0]]);
  assert.deepEqual([got.places['12'], got.places['1'], got.places['4']], [[2, 1, 1, 1], [1, 2, 2, 2], [3, 3, 3]]);
  assert.deepEqual(got.stops['1'], [[3, 2.3, 21.1]]);
});

test('a finished session from OpenF1 when F1’s archive is shut: the board’s shape, each car’s order, gap, best lap, sectors, speeds, tyres, grid', async () => {
  const { openF1Raw, trimF1Live } = await import('../f1-live.js');
  const t0 = Date.parse('2026-10-25T20:03:00Z');
  const iso = ms => new Date(t0 + ms).toISOString();
  const lap = (no, n, d, s1, s2, s3, st) => ({ driver_number: no, lap_number: n, lap_duration: d, duration_sector_1: s1, duration_sector_2: s2, duration_sector_3: s3, i1_speed: 300, i2_speed: 280, st_speed: st, date_start: iso(n * 100_000) });
  const raw = openF1Raw({
    session: { session_key: 9999, session_type: 'Race', session_name: 'Race', date_start: '2026-10-25T20:00:00+00:00', gmt_offset: '-05:00:00', circuit_key: 9 },
    meeting: { meeting_name: 'United States Grand Prix' },
    rows: {
      drivers: [{ driver_number: 12, name_acronym: 'ANT', first_name: 'Kimi', last_name: 'Antonelli', team_name: 'Mercedes', team_colour: '27F4D2' }, { driver_number: 16, name_acronym: 'LEC', first_name: 'Charles', last_name: 'Leclerc', team_name: 'Ferrari', team_colour: 'E80020' }],
      session_result: [{ driver_number: 12, position: 1, number_of_laps: 2, gap_to_leader: 0, duration: 200 }, { driver_number: 16, position: 2, number_of_laps: 2, gap_to_leader: 1.5, duration: 201.5 }],
      laps: [lap(12, 1, null, null, 40, 33, 330), lap(12, 2, 99.5, 26.3, 39.9, 33.3, 335), lap(16, 1, null, null, 40.2, 33.1, 331), lap(16, 2, 98.9, 26.1, 39.5, 33.3, 340)],
      stints: [{ driver_number: 12, stint_number: 1, compound: 'MEDIUM', lap_start: 1, lap_end: 2, tyre_age_at_start: 0 }],
      starting_grid: [{ driver_number: 12, position: 1 }, { driver_number: 16, position: 2 }],
      race_control: [{ date: iso(0), lap_number: 1, category: 'Flag', flag: 'GREEN', message: 'GREEN LIGHT - PIT EXIT OPEN' }],
      weather: [{ air_temperature: 27.2, track_temperature: 35.5, rainfall: 0, wind_speed: 2, humidity: 40 }]
    }
  });
  const b = trimF1Live(raw);
  assert.equal(b.session.type, 'Race');
  assert.equal(b.session.start, '2026-10-25T15:00:00');
  assert.equal(b.meeting, 'United States Grand Prix');
  assert.deepEqual(b.cars.map(c => [c.no, c.tla, c.pos, c.gap, c.grid]), [['12', 'ANT', 1, '', 1], ['16', 'LEC', 2, '+1.500', 2]]);
  const lec = b.cars[1];
  assert.equal(lec.best, '1:38.900');
  assert.deepEqual(lec.sectors.map(x => [x.v, x.p]), [['26.100', 1], ['39.500', 1], ['33.100', 2]]);
  assert.deepEqual([lec.speed.v, lec.speed.p], [340, 1]);
  assert.deepEqual(b.cars[0].stints, [{ c: 'MEDIUM', laps: 2, new: true }]);
  assert.deepEqual(b.lap, { now: 2, of: 2 });
  assert.equal(b.weather.air, 27.2);
  // A qualifying: each part's lap, the best of them.
  const q = trimF1Live(openF1Raw({ session: { session_type: 'Qualifying', session_name: 'Qualifying', date_start: '2026-10-24T21:00:00+00:00' }, rows: { drivers: [{ driver_number: 12, name_acronym: 'ANT' }], session_result: [{ driver_number: 12, position: 1, duration: [95.1, 94.6, 94.035], gap_to_leader: [0, 0, 0] }] } }));
  assert.deepEqual(q.cars[0].parts, ['1:35.100', '1:34.600', '1:34.035']);
  assert.equal(q.cars[0].best, '1:34.035');
});

test('a race’s grid is the one its qualifying set (OpenF1 files it there), a sprint’s its sprint qualifying’s', async () => {
  const { gridOf } = await import('../f1-live.js');
  const rows = [{ session_key: 11379, driver_number: 3, position: 2 }, { session_key: 11384, driver_number: 3, position: 1 }];
  assert.deepEqual(gridOf(rows, 11388).map(r => r.position), [1]);
  assert.deepEqual(gridOf(rows, 11383).map(r => r.position), [2]);
  assert.deepEqual(gridOf(rows, 11379), []);
});

test('nearestSession: the nearest within 90 minutes', async () => {
  const { nearestSession } = await import('../f1-live.js');
  const s = [
    { session_key: 1, date_start: '2026-10-10T09:30:00+00:00' },
    { session_key: 2, date_start: '2026-10-10T13:00:00+00:00' }
  ];
  assert.equal(nearestSession(s, Date.parse('2026-10-10T13:30Z')).session_key, 2);
  assert.equal(nearestSession(s, Date.parse('2026-10-10T09:30Z')).session_key, 1);
  assert.equal(nearestSession(s, Date.parse('2026-10-10T17:00Z')), undefined);
  assert.equal(nearestSession(null, 0), undefined);
});

test('deletedOf: each car\'s lap times taken away, one given back not', async () => {
  const { deletedOf } = await import('../f1-live.js');
  const msgs = [
    { Message: 'CAR 3 (VER) TIME 1:35.860 DELETED - TRACK LIMITS AT TURN 9 LAP 14 13:10:34' },
    { Message: 'CAR 44 (HAM) TIME 1:39.009 DELETED - TRACK LIMITS AT TURN 9 LAP 3 12:34:40' },
    { Message: 'CAR 44 (HAM) TIME 1:39.009 REINSTATED' },
    { Message: 'TRACK LIMITS - CAR 16 (LEC) LAP 5' }
  ];
  assert.deepEqual(deletedOf(msgs), { 3: [95860], 44: [] });
  assert.deepEqual(deletedOf(null), {});
});

test("F1 live: every word that turned the race kept whole, the noise left out (Mexico 2026: lap 7's VSC was gone by the red flag on lap 45, thirty kept)", async () => {
  const { trimF1Live } = await import('../f1-live.js');
  const msg = (Utc, Lap, Message, extra = {}) => ({ Utc, Lap, Category: 'Other', Message, ...extra });
  const noise = Array.from({ length: 60 }, (_, i) => msg(`2026-11-01T20:${String(20 + (i % 30)).padStart(2, '0')}:00`, 20 + (i % 20), i % 3 ? `WAVED BLUE FLAG FOR CAR ${i} (ABC) TIMED AT 14:00:00` : `CAR ${i} (ABC) TIME 1:23.${100 + i} DELETED - TRACK LIMITS AT TURN 12 LAP 5 14:10:09`));
  const r = trimF1Live({
    RaceControlMessages: {
      Messages: [
        msg('2026-11-01T20:12:05', 7, 'VSC DEPLOYED', { Category: 'SafetyCar' }),
        msg('2026-11-01T20:12:18', 7, 'MARSHALS ON TRACK AT TURN 6'),
        msg('2026-11-01T20:14:42', 8, 'VSC ENDING', { Category: 'SafetyCar' }),
        ...noise,
        msg('2026-11-01T21:04:06', 44, 'OVERTAKE DISABLED'),
        msg('2026-11-01T21:04:07', 44, 'CAR 44 TIME DELETED'),
        msg('2026-11-01T21:06:02', 45, 'RED FLAG - RACE SUSPENDED'),
        msg('2026-11-01T21:14:01', 46, 'RESUMPTION ORDER: 3, 16, 12')
      ]
    }
  });
  assert.deepEqual(r.control.map(m => m.message), ['VSC DEPLOYED', 'MARSHALS ON TRACK AT TURN 6', 'VSC ENDING', 'RED FLAG - RACE SUSPENDED', 'RESUMPTION ORDER: 3, 16, 12']);
});

test("yellowSectors: each marshal sector's last word since the track was clear, a double yellow said so (the red flag's two sectors under it, not the board's 'yellow')", async () => {
  const { yellowSectors } = await import('../f1-live.js');
  const m = (Message, Flag = '') => ({ Message, Flag, Category: 'Flag' });
  assert.deepEqual(
    yellowSectors([m('YELLOW IN TRACK SECTOR 7'), m('TRACK CLEAR', 'CLEAR'), m('DOUBLE YELLOW IN TRACK SECTOR 3'), m('YELLOW IN TRACK SECTOR 2'), m('DOUBLE YELLOW IN TRACK SECTOR 16'), m('CLEAR IN TRACK SECTOR 16')]),
    [{ s: 2, double: false }, { s: 3, double: true }]
  );
  assert.deepEqual(yellowSectors([m('YELLOW IN TRACK SECTOR 4'), m('CHEQUERED FLAG', 'CHEQUERED')]), []);
});

test('a circuit MultiViewer has not drawn (Madring, Sepang in 2026) is an outline with no points, never a 502', async () => {
  const { f1LiveResponse } = await import('../f1-live.js');
  const was = globalThis.fetch;
  globalThis.fetch = async () => new Response('Not found', { status: 404 });
  try {
    const res = await f1LiveResponse(new URL('https://f1-live.orbit/circuit.json?key=153&year=2026'));
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).x, []);
  } finally {
    globalThis.fetch = was;
  }
});

// Jay 2026-11-21: grid drops known before the race (and before qualifying),
// shown live on the board and in the grid to come.
test("the grid drops race control said: places back, the back of the grid, the pit lane; one revoked left out", async () => {
  const { gridDropsOf } = await import('../f1-live.js');
  const msgs = [
    { Utc: '2026-11-20T04:10:00', Message: 'FIA STEWARDS: 5 PLACE GRID PENALTY FOR CAR 12 (ANT) - CAUSING A COLLISION' },
    { Utc: '2026-11-20T05:00:00', Message: 'CAR 63 (RUS) WILL START FROM THE BACK OF THE GRID' },
    { Utc: '2026-11-20T05:01:00', Message: 'PIT LANE START FOR CAR 18 (STR)' },
    { Utc: '2026-11-20T05:02:00', Message: 'FIA STEWARDS: 3 PLACE GRID PENALTY FOR CAR 44 (HAM) REVOKED' },
    { Utc: '2026-11-20T05:03:00', Message: 'START ORDER: ORIGINAL GRID' },
    { Utc: '2026-11-20T05:04:00', Message: 'CAR 1 (VER) TIME 1:35.123 DELETED - TRACK LIMITS' }
  ];
  assert.deepEqual(gridDropsOf(msgs), [
    { no: '12', kind: 'places', n: 5, at: '2026-11-20T04:10:00' },
    { no: '63', kind: 'back', n: 0, at: '2026-11-20T05:00:00' },
    { no: '18', kind: 'pitlane', n: 0, at: '2026-11-20T05:01:00' }
  ]);
});

// Jay 11-25, the alert mails: F1's archive answers 401 to everyone, and a race weekend's
// every minute asked it again ('F1 即時計時 壞了' mailed). Once refused, not asked for 12 hours.
test("F1's archive, once it refuses, isn't asked again for 12 hours; OpenF1 still answers", async () => {
  const { f1LiveResponse, SHUT_MS } = await import('../f1-live.js');
  const was = { fetch: globalThis.fetch, caches: globalThis.caches };
  const kept = new Map();
  globalThis.caches = { default: { match: async k => kept.get(String(k))?.clone() || undefined, put: async (k, r) => void kept.set(String(k), r) } };
  const asked = [];
  globalThis.fetch = async url => (asked.push(String(url)), String(url).includes('livetiming') ? new Response('', { status: 401 }) : new Response('[]', { status: 200 }));
  try {
    const url = new URL('https://f1-live.orbit/session.json?start=2026-11-20T00%3A30%3A00.000Z');
    await f1LiveResponse(url);
    assert.equal(asked.filter(u => u.includes('livetiming')).length, 1);
    assert.ok(asked.some(u => u.includes('openf1')), 'OpenF1 asked instead');
    asked.length = 0;
    await f1LiveResponse(url);
    assert.equal(asked.filter(u => u.includes('livetiming')).length, 0, 'not asked again');
    assert.match(kept.get('https://f1-live.orbit/archive-shut').headers.get('Cache-Control'), new RegExp(`max-age=${SHUT_MS / 1000}`));
    // (Where the colo cache keeps nothing, a Durable Object's: still not asked again.)
    globalThis.caches = undefined;
    asked.length = 0;
    await f1LiveResponse(url);
    assert.equal(asked.filter(u => u.includes('livetiming')).length, 0, 'not asked again without the cache');
  } finally {
    Object.assign(globalThis, was);
    (await import('../f1-live.js')).archiveShut.forget();
  }
});

// The cron's look each even minute of a Thursday to Monday: F1's calendar first, so off a race
// weekend's sessions nothing is asked of F1 (12-23: its index refused, the feed opened anyway,
// 5 calls a minute all year, ~18,000 a week in the off-season).
const SEASON = {
  MRData: {
    RaceTable: {
      Races: [
        { raceName: '示範 Grand Prix', date: '2026-03-08', time: '04:00:00Z', FirstPractice: { date: '2026-03-06', time: '01:30:00Z' }, Qualifying: { date: '2026-03-07', time: '05:00:00Z' } },
        { raceName: '星河 Grand Prix', date: '2026-03-22', time: '07:00:00Z', Sprint: { date: '2026-03-21' } }
      ]
    }
  }
};
test("F1's calendar: a session near (15 minutes before it to 4 hours after, a session with no time its whole day), none near, or unread", async () => {
  const { sessionTimes, sessionNear, forgetCalendar } = await import('../f1-live.js');
  assert.equal(sessionTimes(SEASON).length, 5);
  const asked = [];
  let answer = () => new Response(JSON.stringify(SEASON));
  const f = async url => (asked.push(String(url)), answer());
  forgetCalendar();
  try {
    assert.equal(await sessionNear(Date.parse('2026-12-20T12:00:00Z'), f), false, 'December: none');
    assert.equal(await sessionNear(Date.parse('2026-03-06T01:20:00Z'), f), true, '10 minutes before FP1');
    assert.equal(await sessionNear(Date.parse('2026-03-08T07:30:00Z'), f), true, 'the race, 3.5 hours on');
    assert.equal(await sessionNear(Date.parse('2026-03-08T08:30:00Z'), f), false, 'the race, 4.5 hours on');
    assert.equal(await sessionNear(Date.parse('2026-03-21T18:00:00Z'), f), true, 'a sprint with no time yet: its day');
    assert.equal(asked.length, 1, 'the schedule read once, kept');
    assert.match(asked[0], /api\.jolpi\.ca\/ergast\/f1\/2026\.json/);
    // (Unread: null, the old way; not asked again for ten minutes.)
    forgetCalendar();
    answer = () => new Response('', { status: 429 });
    const t = Date.parse('2026-12-20T12:00:00Z');
    assert.equal(await sessionNear(t, f), null);
    assert.equal(await sessionNear(t + 60_000, f), null);
    assert.equal(asked.length, 2);
    // (A season not yet published: no session.)
    answer = () => new Response(JSON.stringify({ MRData: { RaceTable: { Races: [] } } }));
    assert.equal(await sessionNear(t + 11 * 60_000, f), false);
    // (Read once, then refused six hours on: the older copy stands.)
    forgetCalendar();
    answer = () => new Response(JSON.stringify(SEASON));
    const fp1 = Date.parse('2026-03-06T01:30:00Z');
    assert.equal(await sessionNear(fp1 - 7 * 3_600_000, f), false);
    answer = () => new Response('', { status: 530 });
    assert.equal(await sessionNear(fp1, f), true, 'the older copy');
    assert.equal(await sessionNear(fp1 + 60_000, f), true);
  } finally {
    forgetCalendar();
  }
});

test('no session near by the calendar: the cron asks F1 nothing; near, or the calendar unread, it looks as before', async () => {
  const { sampleLive } = await import('../f1-live.js');
  const was = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async url => (asked.push(String(url)), new Response('', { status: 401 }));
  const log = { add: async () => {} };
  try {
    assert.equal(await sampleLive(log, Date.parse('2026-12-20T12:00:00Z'), { near: async () => false }), 'idle');
    assert.equal(asked.length, 0);
    await sampleLive(log, Date.parse('2026-12-20T12:00:00Z'), { near: async () => null }).catch(() => {});
    assert.ok(asked.some(u => u.includes('livetiming')), 'unread calendar: F1 looked at as before');
  } finally {
    globalThis.fetch = was;
    (await import('../f1-live.js')).archiveShut.forget();
  }
});
