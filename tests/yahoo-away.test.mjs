// Yahoo turning the proxy's own address away (Taiwan's side, 2026-12-31): asked from America, and there first for a while.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchYahoo, useYahooAway } from '../sports.js';

const answer = (where, log) => async input => {
  const url = String(input?.url || input);
  log.push(`${where} ${new URL(url).hostname}${new URL(url).pathname}`);
  if (where === 'here' && !url.includes('/v8/')) return new Response('Too Many Requests', { status: 429 });
  if (url.includes('fc.yahoo')) return new Response('', { status: 404, headers: { 'Set-Cookie': 'A3=x; Path=/' } });
  if (url.includes('getcrumb')) return new Response('crumb1');
  return new Response('{"ok":1}');
};

test('a company’s numbers refused here are read from America, first of all for the next half hour', async t => {
  const log = [];
  const real = globalThis.fetch;
  t.after(() => ((globalThis.fetch = real), useYahooAway(null)));
  globalThis.fetch = answer('here', log);
  useYahooAway(answer('away', log));
  const url = new URL('https://query1.finance.yahoo.com/v10/finance/quoteSummary/AAPL?modules=summaryDetail');
  assert.equal((await fetchYahoo(url)).status, 200);
  assert.ok(log.some(x => x.startsWith('here')) && log.at(-1).startsWith('away query1'));
  log.length = 0;
  assert.equal((await fetchYahoo(url)).status, 200);
  assert.deepEqual(log, ['away query1.finance.yahoo.com/v10/finance/quoteSummary/AAPL'], 'one ask, its session kept');
  // Prices read here as before: nothing refused, nobody else asked.
  useYahooAway(answer('away', log));
  log.length = 0;
  assert.equal((await fetchYahoo(new URL('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'))).status, 200);
  assert.deepEqual(log, ['here query1.finance.yahoo.com/v8/finance/chart/AAPL']);
});
