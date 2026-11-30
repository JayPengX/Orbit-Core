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

test('LaLiga and the NFL are shown with no TV; TPBL on YouTube; the rest unchanged', () => {
  for (const k of ['tpbl', 'laliga', 'nfl']) assert.ok(LEAGUES[k], k);
  assert.deepEqual([BROADCAST.laliga, BROADCAST.nfl], [[], []]);
  assert.equal(BROADCAST.tpbl[0].svc, 'youtube');
  assert.equal(twSource(BROADCAST.tpbl, false), '聯盟的 YouTube 直播');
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
