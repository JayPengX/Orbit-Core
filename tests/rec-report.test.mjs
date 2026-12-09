import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanReport } from '../rec-report.js';
import { deviceOf, deviceNow } from '../kit/format.mjs';

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const report = (app, msgs, ua = iphone) => ({ app, ua, kit: 'k1', log: [...msgs.map((m, i) => ({ at: 1000 + i, kind: 'error', data: { message: m, at: 'app.js:1:2' } })), { at: 5, kind: 'screen', data: { hash: '#secret-screen' } }] });

test('a report keeps only what went wrong', () => {
  const r = cleanReport(report('transit', ['x is undefined']), 99);
  assert.equal(r.app, 'transit');
  assert.equal(r.log.length, 1);
  assert.ok(!JSON.stringify(r).includes('secret-screen'));
  assert.equal(cleanReport({ app: '../x' }), null);
  // (Too big: the oldest dropped till it fits.)
  const big = cleanReport({ app: 'news', log: Array.from({ length: 900 }, (_, i) => ({ at: i, kind: 'error', data: { message: 'm'.repeat(1900) } })) });
  assert.ok(JSON.stringify(big).length <= 200_000 && big.log.length > 0);
});

// Jay 12-08: "I am iPhone 15 Pro iOS 27.3 … the recording is wrong" (it said iPhone, iOS 18, 393x793).
test('the device: the model by its screen, iOS as the phone can tell it, never the frozen 18.6 as if it were', () => {
  const frozen = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  const phone = (ua, css = false) => ({ navigator: { userAgent: ua, maxTouchPoints: 5 }, screen: { width: 393, height: 852 }, innerWidth: 393, innerHeight: 793, devicePixelRatio: 3, CSS: { supports: () => css } });
  // A home-screen app on iOS 26 or later: no Version/, but iOS 26's anchor positioning.
  const home = deviceNow(phone(frozen, true));
  assert.deepEqual(home, { screen: '393x852@3', view: '393x793', os: 'iOS 26+' });
  assert.equal(deviceOf(frozen, home.screen, home.os), 'iPhone 16／15 Pro／15／14 Pro（iOS 26 以上）');
  // Safari says its own version, iOS's.
  const safari = deviceNow(phone(frozen.replace('Mobile/', 'Version/27.3 Mobile/'), true));
  assert.equal(deviceOf(frozen, safari.screen, safari.os), 'iPhone 16／15 Pro／15／14 Pro（iOS 27.3）');
  // A report from an older kit (the window's size, no os): the plain kind, 18.6 as "or newer".
  assert.equal(deviceOf(frozen, '393x793@3'), 'iPhone（iOS 18.6 以上）');
  assert.equal(deviceOf(iphone), 'iPhone（iOS 26）');
  // Not a phone: no iOS.
  assert.equal(deviceNow({ navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, screen: { width: 1920, height: 1080 }, innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1 }).os, '');
});

test('a report is stored without query values, tokens, email addresses or coordinates', () => {
  const tok = `${'a'.repeat(30)}.${'b'.repeat(43)}`;
  const r = cleanReport({
    app: 'transit',
    log: [
      { at: 1, kind: 'slow', data: { route: `/transit/route?from=25.0330,121.5654&to=24.9,121.2&qt=${tok}`, ms: 4000 } },
      { at: 2, kind: 'proxy-fail', data: { url: 'www.youtube.com/results?search_query=my+home+street', status: 500 } },
      { at: 3, kind: 'error', data: { message: `mail to jay.example@gmail.com failed at 25.03301, 121.56542 with ${tok}` } }
    ]
  });
  const text = JSON.stringify(r);
  for (const leak of ['25.0330', '121.5654', '24.9', 'my+home', 'jay.example', 'gmail.com', tok, 'a'.repeat(30)]) assert.ok(!text.includes(leak), leak);
  // (What was asked stays readable: the route, its parameters' names, the kind of failure.)
  assert.match(text, /\/transit\/route\?from=…&to=…&qt=…/);
  assert.match(text, /search_query=…/);
  assert.match(text, /<at>/);
  assert.match(text, /<place>/);
  assert.equal(r.log.length, 3);
});

// Jay 12-09: the weekly AI review is gone; a report is kept beside its mailbox thread, 90 days (the privacy policy).
test('reports and a thread\'s diagnostics go after 90 days; its words and pictures stay', async () => {
  const { pruneReports } = await import('../rec-report.js');
  const now = Date.parse('2026-12-09T12:00:00Z');
  const day = n => new Date(now - n * 86_400_000);
  const files = new Map([
    ['private/bugs/2026-08-01/a-1.json', day(130)],
    ['private/bugs/2026-12-01/b-2.json', day(8)],
    ['private/mail/t1/m1-log.json', day(120)],
    ['private/mail/t1/m1-0', day(120)],
    ['private/mail/t2/m2-log.json', day(10)]
  ]);
  const env = {
    DATA: {
      async list({ prefix, delimiter }) {
        const keys = [...files.keys()].filter(k => k.startsWith(prefix));
        if (delimiter) return { delimitedPrefixes: [...new Set(keys.map(k => k.slice(0, k.indexOf('/', prefix.length) + 1)))], objects: [] };
        return { objects: keys.map(key => ({ key, uploaded: files.get(key).toISOString() })) };
      },
      async delete(keys) {
        for (const k of [keys].flat()) files.delete(k);
      }
    }
  };
  const r = await pruneReports(env, now);
  assert.equal(r.removed, 2);
  assert.deepEqual([...files.keys()], ['private/bugs/2026-12-01/b-2.json', 'private/mail/t1/m1-0', 'private/mail/t2/m2-log.json']);
});
