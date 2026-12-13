import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statsOf, rosterPlayers, footballPack, wholeEnough, PLAYER_COLS, TEAM_COLS } from '../builders/football.js';

// Jay 12-13: FotMob locked its API ("replace it", free sources only): football's season numbers from ESPN's core API.
const core = (cats) => ({ splits: { categories: Object.entries(cats).map(([name, stats]) => ({ name, stats: Object.entries(stats).map(([n, value]) => ({ name: n, value })) })) } });

test("ESPN's season numbers by name, each name's first", () => {
  assert.deepEqual(statsOf(core({ general: { appearances: 7, minutes: 598 }, goalKeeping: { saves: 0, appearances: 99 }, offensive: { totalGoals: 3, bad: 'x' } })), { appearances: 7, minutes: 598, saves: 0, totalGoals: 3 });
  assert.deepEqual(statsOf(null), {});
});

test("a roster's players who have played in the competition; a roster with no numbers (MLS's in its playoffs): everyone", () => {
  const p = (id, apps) => ({ id, displayName: `P${id}`, position: { abbreviation: 'M' }, ...(apps == null ? {} : { statistics: { splits: { categories: [{ stats: [{ name: 'appearances', value: apps }] }] } } }) });
  const counted = rosterPlayers({ season: { year: 2026 }, athletes: [p(1, 3), p(2, 0)] });
  assert.equal(counted.season, 2026);
  assert.deepEqual(counted.players, [{ id: '1', name: 'P1', pos: 'M' }]);
  assert.deepEqual(rosterPlayers({ season: { year: 2026 }, athletes: [{ items: [p(1), p(2)] }] }).players.map(x => x.id), ['1', '2']);
});

test("the league's file: players who played and every club with numbers, in the columns' order; a thin run never replaces a whole one", () => {
  const stats = { appearances: 14, minutes: 1250, totalGoals: 12, shotAssists: 8.33333 };
  const pack = footballPack({ league: 'epl', season: 2026, at: 1, players: [{ id: '253989', team: 382, name: 'Erling Haaland', pos: 'F', stats }, { id: '9', team: 382, name: 'Bench', pos: 'D', stats: { appearances: 0 } }], teams: [{ id: '382', stats: { appearances: 14, avgExpectedGoals: 1.678 } }, { id: '1' }], clubs: [{ id: '382', displayName: 'Manchester City', shortDisplayName: 'Man City', abbreviation: 'MNC', logos: [{ href: 'mc.png' }] }, { id: '7', displayName: 'Oxford City' }], badges: { 7: 'ox.png' } });
  assert.deepEqual(pack.cols, PLAYER_COLS);
  assert.equal(pack.players.length, 1);
  const row = pack.players[0];
  assert.deepEqual(row.slice(0, 4), ['253989', '382', 'Erling Haaland', 'F']);
  assert.equal(row[4 + PLAYER_COLS.indexOf('totalGoals')], 12);
  assert.equal(row[4 + PLAYER_COLS.indexOf('shotAssists')], 8.333);
  assert.equal(row[4 + PLAYER_COLS.indexOf('saves')], null);
  assert.deepEqual(pack.teams, [['382', ...TEAM_COLS.map(n => ({ appearances: 14, avgExpectedGoals: 1.678 })[n] ?? null)]]);
  assert.deepEqual(pack.clubs, { 382: ['Manchester City', 'Man City', 'MNC', 'mc.png'], 7: ['Oxford City', 'Oxford City', '', 'ox.png'] });
  assert.equal(wholeEnough(pack, null), true);
  assert.equal(wholeEnough(pack, { players: Array(2), teams: [1] }), false);
  assert.equal(wholeEnough(pack, { players: [1], teams: [1] }), true);
});
