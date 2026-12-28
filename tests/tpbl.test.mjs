// New leagues (Jay 11-26): TPBL from its own site, each game's YouTube live
// kept; LaLiga and the NFL shown, no channel said (no TV here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { tpblGame, asiaTarget } from '../asia-baseball.js';
import { BROADCAST, twSource } from '../kit/sports-broadcast.mjs';
import { LEAGUES } from '../kit/sports-espn.mjs';

test('a TPBL game: Taipei time to UTC, clubs named, its YouTube live kept, scores once begun', () => {
  const g = tpblGame({ id: 9, home_team: { name: '新北中信特攻', meta: { alt_name: 'dea', logo: 'https://x/dea.webp' }, won_score: 100 }, away_team: { name: '新竹御嵿攻城獅', meta: { alt_name: 'lioneers' }, won_score: 90 }, venue: '和平籃球館', status: 'COMPLETED', is_live: false, meta: { live_stream_url: 'https://youtube.com/live/abc' }, game_date: '2026-11-22', game_time: '17:00:00' });
  assert.equal(g.start, '2026-11-22T09:00:00.000Z');
  assert.equal(g.home.en, 'New Taipei CTBC DEA');
  assert.equal(g.away.short, '攻城獅');
  assert.deepEqual([g.state, g.homeScore, g.awayScore, g.watch], ['post', 100, 90, 'https://youtube.com/live/abc']);
  const later = tpblGame({ id: 10, home_team: { meta: { alt_name: 'mars' }, won_score: 0 }, away_team: { meta: { alt_name: 'kings' }, won_score: 0 }, status: 'NOT_STARTED', meta: {}, game_date: '2026-12-01', game_time: '19:00:00' });
  assert.deepEqual([later.state, later.homeScore, later.watch], ['pre', null, undefined]);
  assert.deepEqual(asiaTarget(new URL('https://asia-baseball.orbit/tpbl/2026-11.json')), { league: 'tpbl', year: 2026, month: 11 });
});

test('LaLiga on DAZN (every game), the NFL on Netflix and Game Pass; TPBL on YouTube; the rest unchanged', () => {
  for (const k of ['tpbl', 'laliga', 'nfl']) assert.ok(LEAGUES[k], k);
  assert.deepEqual(BROADCAST.laliga.map(b => [b.svc, b.exact]), [['dazn', true]]);
  assert.equal(twSource(BROADCAST.laliga, false), 'DAZN');
  assert.deepEqual(BROADCAST.nfl.map(b => b.svc), ['netflix', 'gamepass']);
  assert.equal(BROADCAST.tpbl[0].svc, 'youtube');
  assert.equal(twSource(BROADCAST.tpbl.filter(b => b.exact), false), '聯盟的 YouTube 直播');
  assert.equal(LEAGUES.nfl.sport, 'football');
});

// Jay 11-27: TPBL's teams drew as blank shields (its site's logo addresses refuse other sites).
test("TPBL's clubs' logos are the kit's own", async () => {
  const { teamBadge } = await import('../kit/logos.mjs');
  const { existsSync } = await import('node:fs');
  for (const en of ['Kaohsiung Aquas', 'New Taipei CTBC DEA', 'Formosa Dreamers', 'New Taipei Kings', 'Taoyuan Taiwan Beer Leopards', 'Hsinchu Toplus Lioneers', 'Taipei Taishin Mars']) {
    const url = teamBadge('tpbl', en);
    assert.match(url || '', /img\/tpbl\/\w+\.webp$/, en);
    assert.ok(existsSync(new URL(url)), en);
  }
});

// Jay 11-30: "TPBL has playoff but our app doesn't have it": its divisions after the regular season,
// as 2025-26's were (the 季後挑戰賽 from G2, the 4 seed's given win; AG/BG semifinals; the finals).
test("TPBL's play-offs by their divisions: 季後挑戰賽, semifinals, finals", async () => {
  const { tpblPlayoffs } = await import('../asia-baseball.js');
  const t = slug => ({ id: slug, name: slug, meta: { alt_name: slug } });
  const g = (id, division_id, code, game_date, h, a) => ({ id, division_id, code, game_date, home_team: t(h), away_team: t(a) });
  const regular = Array.from({ length: 10 }, (_, i) => g(100 + i, 9, `G${i + 1}`, `2026-0${1 + (i % 4)}-1${i % 9}`, 'kings', 'dea'));
  const list = [...regular, g(1, 11, 'G2', '2026-05-05', 'kings', 'dea'), g(2, 11, 'G3', '2026-05-06', 'dea', 'kings'), g(3, 12, 'AG1', '2026-05-10', 'leopards', 'kings'), g(4, 12, 'BG1', '2026-05-09', 'dreamers', 'lioneers'), g(5, 35, 'G1', '2026-05-24', 'dreamers', 'kings')];
  const p = tpblPlayoffs(list);
  assert.deepEqual([1, 2, 3, 4, 5].map(id => p.get(id)?.playoff), ['playin', 'playin', 'semis', 'semis', 'final']);
  assert.equal(p.get(1).given, 'New Taipei Kings');
  assert.equal(p.get(100), undefined);
});

// Jay 11-30: a TPBL game's sheet had no box score. Its site's /games/<id>/stats: quarters, totals, players.
test("a TPBL game's box score from its site's stats", async () => {
  const { parseTpblBox, tpblBoxTarget } = await import('../asia-baseball.js');
  assert.deepEqual(tpblBoxTarget(new URL('https://asia-baseball.orbit/tpbl/box/27561.json')), { id: 27561 });
  const side = (q, p) => ({ teams: { rounds: { 1: { won_score: q[0] }, 2: { won_score: q[1] } }, total: { field_goals: '9/20', rebounds: 12 } }, players: { total: { 1: { name: '基德', number: '10', positions: 'SmallForward', is_starting: true, time_on_court: 2340, score: p, field_goals: '9/16', three_pointers: '3/7', free_throws: '1/2', rebounds: 11, assists: 4, plus_minus: 8 } } } });
  const box = parseTpblBox({ home_team: side([28, 25], 22), away_team: side([26, 28], 10) });
  assert.deepEqual(box.home.lines, [28, 25]);
  assert.equal(box.home.totals.field_goals, '9/20');
  assert.deepEqual([box.home.players[0].name, box.home.players[0].pos, box.home.players[0].min, box.home.players[0].pts], ['基德', 'SF', 39, 22]);
});

// Jay 12-06: TPBL "need better coverage … 陣容, player image": the NBA's the benchmark. Each box
// score row its player's id and face; a player's page and a club's list from the league's own site.
test("TPBL's players: the box score's ids and faces, a player's page, a club's list", async () => {
  const { parseTpblBox, slimTpblPlayer, tpblPlayerTarget, tpblRosterTarget, tpblPhoto } = await import('../asia-baseball.js');
  const row = { id: 14982, name: '徐小龍', number: '1', positions: 'PointGuard', time_on_court: 230, score: 0 };
  const box = parseTpblBox({ home_team: { players: { total: { 1: row } } }, away_team: {} }, new Map([['14982', 'https://assets.tpbl.basketball/x-sm.png']]));
  assert.deepEqual([box.home.players[0].id, box.home.players[0].photo], ['14982', 'https://assets.tpbl.basketball/x-sm.png']);
  const images = ['sm', 'md', 'lg', 'xl'].map(key => ({ key, url: `https://assets.tpbl.basketball/${key}.png` }));
  assert.equal(tpblPhoto({ images }, 'lg'), 'https://assets.tpbl.basketball/lg.png');
  const p = slimTpblPlayer({ id: 14982, name: '徐小龍', number: '1', team: { meta: { alt_name: 'lioneers' } }, meta: { position: 'PointGuard', alt_name: 'Jade Mel Tse', birthday: '2000-03-19', height: 185, weight: 86 }, images, stats: { game_count: 3, average_stats: { score: 4 / 3, rebounds: 4 / 3, assists: 1 / 3, time_on_court: 339.33, field_goals_made: 2 / 3, field_goals_attempted: 5 / 3, three_pointers_made: 0, three_pointers_attempted: 1 / 3, free_throws_made: 0, free_throws_attempted: 0 } } });
  assert.deepEqual([p.id, p.en, p.no, p.pos, p.club, p.height, p.photo, p.face, p.gp], ['14982', 'Jade Mel Tse', '1', 'PG', 'lioneers', 185, 'https://assets.tpbl.basketball/md.png', 'https://assets.tpbl.basketball/sm.png', 3]);
  assert.deepEqual([p.avg.pts, p.avg.reb, p.avg.min, p.avg.fg, p.avg.tp, p.avg.ft], [1.3, 1.3, 5.7, 40, 0, null]);
  assert.equal(slimTpblPlayer({ id: 1, meta: { position: 'PowerForwardAndCenter' }, stats: { game_count: 0 } }).pos, 'PF/C');
  assert.equal(slimTpblPlayer({ id: 1, stats: { game_count: 0 } }).avg, null);
  const u = p => new URL(`https://asia-baseball.orbit${p}`);
  assert.equal(tpblPlayerTarget(u('/tpbl/player/14982.json')), '14982');
  assert.equal(tpblRosterTarget(u('/tpbl/roster/lioneers.json')), 'lioneers');
  assert.equal(tpblRosterTarget(u('/tpbl/roster/nobody.json')), null);
});

// Jay 12-06: TPBL's live data "like NBA": each game's plays, slim, with its box score.
test("a TPBL game's plays: each one's side, player, what, the score before it", async () => {
  const { parseTpblPlays } = await import('../asia-baseball.js');
  const cp = (h, a) => ({ home_team: { id: 4, points: h }, away_team: { id: 6, points: a } });
  const big = { id: 76, name: '曾柏喻', team: { id: 4 }, meta: { height: 190 }, images: [{ key: 'sm', url: 'https://x/sm.png' }] };
  const plays = parseTpblPlays({
    rounds: [
      { round: 1, events: [
        { quarter: 1, event_quarter_time: 697981, event_type: 'TwoPointer', event_outcome: 'Made', shoot_action: 'DrivingLayup', player: big, team: { id: 4 }, current_points: cp(0, 0) },
        { quarter: 1, event_quarter_time: 564000, event_type: 'Timeout', event_outcome: 'Regular', shoot_action: null, player: null, team: { id: 6 }, current_points: cp(2, 0) }
      ] }
    ]
  });
  assert.deepEqual(plays, [
    { q: 1, left: 698, side: 'home', pid: '76', name: '曾柏喻', type: 'TwoPointer', out: 'Made', shot: 'DrivingLayup', home: 0, away: 0 },
    { q: 1, left: 564, side: 'away', pid: '', name: '', type: 'Timeout', out: 'Regular', shot: '', home: 2, away: 0 }
  ]);
  assert.deepEqual(parseTpblPlays(null), []);
});

// Jay 12-06: the NBA's coverage the benchmark: TPBL's league 數據 from each player's season.
test("TPBL's season numbers, each player's, slim for the league's 數據", async () => {
  const { slimTpblStats, tpblStatsTarget } = await import('../asia-baseball.js');
  assert.equal(tpblStatsTarget(new URL('https://asia-baseball.orbit/tpbl/stats.json')), true);
  const got = slimTpblStats([
    { player: { id: 5948, name: '克雷格', images: [{ key: 'sm', url: 'https://x/sm.png' }] }, team: { meta: { alt_name: 'kings' } }, game_count: 6, average_stats: { time_on_court: 1945, score: 19, rebounds: 5.1666, assists: 4.5, steals: 2, blocks: 0.5, three_pointers_made: 1.8333 }, accumulated_stats: { field_goals_made: 35, three_pointers_made: 11, free_throws_made: 33 }, percentage_stats: { field_goals_percentage: '42.2', three_pointers_percentage: '31.4', free_throws_percentage: '82.5' } },
    { player: { id: 7, name: '沒上場' }, game_count: 0 }
  ]);
  assert.deepEqual(got, [{ id: '5948', name: '克雷格', club: 'kings', face: 'https://x/sm.png', g: 6, min: 32.4, pts: 19, reb: 5.2, ast: 4.5, stl: 2, blk: 0.5, tpm: 1.8, fgm: 35, tpmTotal: 11, ftm: 33, fgp: 42.2, tpp: 31.4, ftp: 82.5 }]);
});

test('TPBL discovers changing season and division IDs even without an end date', async () => {
  const { tpblRegular, tpblSeasonsFor } = await import('../asia-baseball.js');
  const old = { id: 23, started_at: '2030-10-02', ended_at: '2031-06-10' };
  const next = { id: 98, started_at: '2031-10-15', ended_at: null };
  const seasons = [old, next, { id: 99, started_at: null }];
  assert.deepEqual(tpblSeasonsFor(seasons, 2032, 1), [next]);
  let ready = false;
  const read = async url => {
    if (url === '/seasons') return seasons;
    if (url === '/seasons/23/games') return [{ division_id: 41 }];
    assert.equal(url, '/seasons/98/games');
    return ready ? [{ division_id: 89 }, { division_id: 90 }, { division_id: 90 }] : [];
  };
  assert.equal((await tpblRegular(read, Date.parse('2031-10-16'))).year, 2030);
  ready = true;
  assert.equal((await tpblRegular(read, Date.parse('2031-10-10'))).division, 41);
  assert.equal((await tpblRegular(read, Date.parse('2032-01-01'))).division, 90);
});
