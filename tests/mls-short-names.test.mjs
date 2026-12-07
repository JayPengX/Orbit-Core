import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamNameZh } from '../kit/names.mjs';

// Jay 12-07: MLS writes its clubs by their short names (New England, never New England
// Revolution); Orbit's Chinese said 新英格蘭革命, 溫哥華白帽. The league's own short names.
test("MLS clubs' Chinese names are the league's short ones", () => {
  const zh = n => teamNameZh('mls', n, 'soccer')?.full;
  assert.equal(zh('New England Revolution'), '新英格蘭');
  assert.equal(zh('Vancouver Whitecaps'), '溫哥華');
  assert.equal(zh('Inter Miami CF'), '邁阿密');
  assert.equal(zh('St. Louis CITY SC'), '聖路易');
  assert.equal(zh('Sporting Kansas City'), '堪薩斯城');
  // (Where MLS's own short name keeps more, so does Orbit's: LA Galaxy, LAFC, Red Bull NY, NYCFC.)
  assert.equal(zh('LA Galaxy'), '洛杉磯銀河');
  assert.equal(zh('New York City FC'), '紐約城');
});
