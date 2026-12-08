import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamNameZh } from '../kit/names.mjs';

// Jay 12-07: MLS's clubs by their short names, as Apple TV writes them in Taiwan (tv.apple.com/tw/mls:
// 新英格蘭, never 新英格蘭革命 or 溫哥華白帽), word for word.
test("MLS clubs' Chinese names are Apple TV Taiwan's short ones", () => {
  const zh = n => teamNameZh('mls', n, 'soccer')?.full;
  assert.equal(zh('New England Revolution'), '新英格蘭');
  assert.equal(zh('Vancouver Whitecaps'), '溫哥華');
  assert.equal(zh('Inter Miami CF'), '邁阿密');
  assert.equal(zh('St. Louis CITY SC'), '聖路易斯');
  assert.equal(zh('Houston Dynamo FC'), '休斯頓');
  assert.equal(zh('Nashville SC'), '納許維爾');
  assert.equal(zh('Red Bull New York'), '紐約');
  assert.equal(zh('Sporting Kansas City'), '堪薩斯城');
  // (Apple's own, letters and all: LA, LAFC; 皇家鹽湖城 and 蒙特婁足球俱樂部 whole.)
  assert.equal(zh('LA Galaxy'), 'LA');
  assert.equal(zh('Real Salt Lake'), '皇家鹽湖城');
  assert.equal(zh('New York City FC'), '紐約城');
});
