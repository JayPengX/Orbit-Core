// Jay 11-30: the Nations League's two-legged quarterfinal read "1st Leg", "2nd Leg - Tied on aggregate" in English.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundName } from '../kit/sports-espn.mjs';

test("a two-legged tie's game in Chinese: its leg, then how the tie stands", () => {
  assert.equal(roundName('1st Leg'), '第 1 回合');
  assert.equal(roundName('2nd Leg - Tied on aggregate'), '第 2 回合 · 總比分平手');
  assert.equal(roundName('Quarterfinals - 2nd Leg'), '八強 第 2 回合');
  assert.equal(roundName('1st Leg', 'en'), '1st Leg');
});

// Jay 11-30: CPBL's own box refuses every server; a game's sheet said "暫時讀不到". TheSportsDB's result has the line.
test("a CPBL game's line score from TheSportsDB's result", async () => {
  const { tsdbLine, parseTsdbDay } = await import('../kit/catalog.mjs');
  const e = { idEvent: '1', strTimestamp: '2026-10-26T07:05:00', strHomeTeam: 'Wei Chuan Dragons', strAwayTeam: 'CTBC Brothers', intHomeScore: '6', intAwayScore: '0', strStatus: 'FT', strResult: ' Wei Chuan Dragons Innings:<br>0 0 1 0 0 0 0 5  <br>Hits: 12 - Errors: 0<br><br>CTBC Brothers Innings:<br>0 0 0 0 0 0 0 0 0 <br>Hits: 2 - Errors: 1' };
  assert.deepEqual(tsdbLine(e), { home: { runs: [0, 0, 1, 0, 0, 0, 0, 5], hits: 12, errors: 0 }, away: { runs: [0, 0, 0, 0, 0, 0, 0, 0, 0], hits: 2, errors: 1 } });
  assert.equal(parseTsdbDay({ events: [e] })[0].line.home.hits, 12);
  assert.equal(tsdbLine({ strResult: '' }), null);
});
