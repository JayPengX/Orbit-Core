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
