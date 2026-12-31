// Orbit Sports' games for the AI apps (Jay 12-20: a day's 推薦 came back as bare ESPN ids, mcp/sports-read.js):
// each pick resolved to its teams in Chinese, the Taiwan time and the score, marked as the app marks it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sportsDay, leagueDay, parseStandings, recordOf } from '../mcp/sports-read.js';
import { LEAGUES } from '../kit/sports-espn.mjs';

const boards = JSON.parse(readFileSync(new URL('./fixtures/sports-today/boards.json', import.meta.url)));
// ESPN's pages by league (any date asked: the fixture holds the day), TPBL's month by hand.
const tpblMonth = {
  league: 'tpbl',
  month: '2026-10',
  games: [
    { id: 'tpbl-1', start: '2026-10-19T11:00:00.000Z', home: { en: 'Taipei Taishin Mars', zh: '臺北台新戰神' }, away: { en: 'New Taipei Kings', zh: '新北國王' }, homeScore: 90, awayScore: 85, state: 'post', venue: '臺北和平籃球館' },
    { id: 'tpbl-2', start: '2026-10-20T11:00:00.000Z', home: { zh: '新竹御嵿攻城獅' }, away: { zh: '福爾摩沙夢想家' }, homeScore: null, awayScore: null, state: 'pre' }
  ]
};
const read = url => {
  const u = new URL(url);
  if (u.hostname === 'asia-baseball.orbit') return u.pathname === '/tpbl/2026-10.json' ? tpblMonth : { games: [] };
  const key = Object.keys(LEAGUES).find(k => LEAGUES[k].espn && u.pathname.includes(`/${LEAGUES[k].espn}/scoreboard`));
  return boards[key] || null;
};
const nbaDay = '2026-10-19';
const nbaIds = boards.nba.events.map(e => String(e.id));

test('a day’s picks are resolved: teams in Chinese, Taiwan time, how it stands', async () => {
  const data = { leagues: ['nba', 'tpbl'], follows: [], games: [], picks: { [nbaDay]: { nba: [`*${nbaIds[0]}`, nbaIds[1]], tpbl: ['*tpbl-1'] } } };
  const out = await sportsDay({ day: nbaDay, data, read });
  assert.equal(out.weekday, '星期一');
  const pick = out.picks.find(g => g.id === nbaIds[0]);
  assert.ok(pick, 'the starred NBA game is a pick');
  assert.equal(pick.pick, true);
  assert.match(pick.time, /^\d\d:\d\d$/);
  assert.match(pick.start, /\+08:00$/);
  assert.ok(/[\u4e00-\u9fff]/.test(pick.home.name), `home side in Chinese: ${pick.home.name}`);
  assert.ok(pick.matchup.includes(' vs '));
  assert.ok(['未開始', '終場'].some(w => pick.status.startsWith(w)) || pick.status.startsWith('進行中'));
  // On TV here but not chosen: not a pick, marked onTv.
  const tv = out.leagues.find(l => l.key === 'nba').games.find(g => g.id === nbaIds[1]);
  assert.equal(tv.onTv, true);
  assert.equal(tv.pick, undefined);
  // The TPBL's chosen game, its score and winner.
  const t = out.picks.find(g => g.id === 'tpbl-1');
  assert.equal(t.score, '新北國王 85 – 90 臺北台新戰神');
  assert.equal(t.winner, '臺北台新戰神');
  assert.equal(t.time, '19:00');
  assert.equal(out.picksNote, undefined);
});

test('a league followed through a team: its starred games are not picks, the team’s games are', async () => {
  const e = boards.nba.events[2];
  const home = e.competitions[0].competitors.find(c => c.homeAway === 'home').team;
  const data = { leagues: ['nba'], follows: [{ league: 'nba', id: String(home.id), name: '拓荒者' }], games: [], picks: { [nbaDay]: { nba: [`*${nbaIds[1]}`] } } };
  const out = await sportsDay({ day: nbaDay, data, read });
  assert.deepEqual(out.picks.map(g => g.id), [String(e.id)]);
  assert.equal(out.picks[0].why, '你追蹤的 拓荒者');
});

test('a day the app saved nothing for says so; a league not read is named, never empty', async () => {
  const out = await sportsDay({ day: nbaDay, data: { leagues: ['nba', 'mlb'] }, read: url => (url.includes('/baseball/') ? null : read(url)) });
  assert.ok(out.picksNote);
  assert.deepEqual(out.couldNotRead.map(x => x.key), ['mlb']);
  assert.ok(out.leagues.find(l => l.key === 'nba').games.length > 0);
});

test('a league’s day, a later day of the TPBL, and a race weekend', async () => {
  const t = await leagueDay('tpbl', '2026-10-20', read);
  assert.equal(t.length, 1);
  assert.equal(t[0].status, '未開始');
  assert.equal(t[0].score, undefined);
  const f1 = await leagueDay('f1', boards.f1.events[0].competitions.map(c => c.date).map(d => new Date(Date.parse(d) + 8 * 3_600_000).toISOString().slice(0, 10))[0], read);
  assert.ok(f1.length === 1 && f1[0].sessions.length > 0);
});

test('the record: chosen and on TV', () => {
  const r = recordOf({ '2026-12-20': { epl: ['1', '*2'] } }, '2026-12-20', 'epl');
  assert.deepEqual([...r.chosen], ['2']);
  assert.deepEqual([...r.tv], ['1', '2']);
  assert.equal(recordOf({}, '2026-12-20', 'epl'), null);
  // A list's stamp (when Orbit Sports wrote it) is no game.
  const s = recordOf({ '2026-12-30': { nba: ['@1798600000000', '*7', '8'] } }, '2026-12-30', 'nba');
  assert.deepEqual([...s.chosen], ['7']);
  assert.deepEqual([...s.tv], ['7', '8']);
});

test('standings: each group ranked, the sport’s numbers', () => {
  const data = {
    name: 'NBA',
    children: [
      {
        name: 'Western Conference',
        standings: {
          entries: [
            { team: { id: '13', displayName: 'Los Angeles Lakers' }, stats: [{ name: 'wins', displayValue: '20' }, { name: 'losses', displayValue: '8' }, { name: 'winPercent', displayValue: '.714' }, { name: 'playoffSeed', displayValue: '2' }] },
            { team: { id: '25', displayName: 'Oklahoma City Thunder' }, stats: [{ name: 'wins', displayValue: '24' }, { name: 'losses', displayValue: '3' }, { name: 'playoffSeed', displayValue: '1' }] }
          ]
        }
      }
    ]
  };
  const [g] = parseStandings('nba', data);
  assert.equal(g.group, 'Western Conference');
  assert.equal(g.table[0].rank, 1);
  assert.equal(g.table[0]['勝'], '24');
  assert.ok(/[\u4e00-\u9fff]/.test(g.table[1].team), g.table[1].team);
});
