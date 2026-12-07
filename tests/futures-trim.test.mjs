import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trimPolymarketFutures } from '../sports.js';

// Orbit Sports' 奪冠機率 and 獎項機率 (Jay 2026-12-07): Polymarket's search,
// ~170 KB, down to each event's title and each market's name and price.
test('a futures search keeps titles, names, prices, open and traded; nothing else', () => {
  const got = trimPolymarketFutures({
    events: [{ id: '1', title: 'EPL: 2027 Champion', endDate: '2027-06-01', closed: false, description: 'long', markets: [{ groupItemTitle: 'Arsenal', outcomePrices: '["0.69","0.31"]', active: true, closed: false, volumeNum: 1200, description: 'long', clobTokenIds: '[]' }] }],
    tags: [{ id: 'x' }]
  });
  assert.deepEqual(got, { events: [{ title: 'EPL: 2027 Champion', endDate: '2027-06-01', closed: false, markets: [{ groupItemTitle: 'Arsenal', outcomePrices: '["0.69","0.31"]', active: true, closed: false, volumeNum: 1200 }] }] });
  assert.equal(trimPolymarketFutures(null), null);
});
