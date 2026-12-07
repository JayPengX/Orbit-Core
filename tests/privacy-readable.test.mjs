// The copy of a person's data (Jay 12-03, "no Chinese, low quality"): the page in the reader's own
// language whatever the mail's was, Class's timetable named, and the readable copy in labelled
// tables: Chinese names for the account's and the apps' parts, a week as a timetable, an
// entry's account by its name. Checked in a real page (Chromium) where one is here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { classNamed } from '../privacy-mail.js';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

const packed = [['A', 'B'], [['A', '國文', '王老師', '201'], ['B', '數學', '陳老師', '']], [[], ['A', 'B'], ['B', 'A'], [], [], [], []], [['08:10', '09:00'], ['09:10', '10:00']], [['午休', '12:00', '13:00']], [['段考', '2026-11-26', '2026-11-27']], 0, '#6C5DD3', '#E8497B', [], 0, [], {}, {}, [['t1', 'hw', 'A', '作文', '2026-12-08', 1, 30, '', '2026-12-07']], ['某高中', 'https://www.example.edu.tw', '2']];

test('Class’s packed timetable is named, each period by its subject', () => {
  const c = classNamed(packed);
  assert.deepEqual(c.week, { mon: ['國文', '數學'], tue: ['數學', '國文'] });
  assert.deepEqual(c.subjects[0], { code: 'A', subject: '國文', teacher: '王老師', room: '201' });
  assert.deepEqual(c.periods[1], { period: 2, start: '09:10', end: '10:00' });
  assert.equal(c.todos[0].text, '作文');
  assert.equal(c.todos[0].done, true);
  assert.deepEqual(c.school, { name: '某高中', url: 'https://www.example.edu.tw', grade: '2' });
  assert.equal(classNamed({ already: 'named' }).already, 'named');
});

test('the page reads in the phone’s Chinese though the mail was English; the copy is labelled', { skip: !chromium && 'no Chromium here' }, async () => {
  const html = readFileSync(new URL('../site/privacy/request/index.html', import.meta.url), 'utf8');
  const file = {
    about: '你的資料',
    downloadedAt: '2026-12-07T04:00:00.000Z',
    account: { id: 'a1b2c3', recoveryEmail: 'someone@example.com', settings: { usage: { value: 'on', t: '2026-11-01T02:00:00.000Z' } } },
    apps: {
      'Orbit Class': classNamed(packed),
      'Orbit Money': { v: 1, accts: { a1: { id: 'a1', name: '玉山 薪轉', kind: 'bank' } }, entries: { e0: { id: 'e0', d: '2026-12-07', k: 'out', amt: 120, a: 'a1' } } }
    },
    betweenApps: {},
    inbox: {}
  };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/eco')) return res.writeHead(200, { 'Content-Type': 'application/json' }), res.end(JSON.stringify({ file }));
    res.writeHead(req.url.startsWith('/privacy/request') ? 200 : 404, { 'Content-Type': 'text/html' });
    res.end(req.url.startsWith('/privacy/request') ? html : '');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'zh-TW', acceptDownloads: true });
    const tok = Buffer.from(JSON.stringify({ w: 'export', e: Date.now() + 3600e3, d: 'abc' })).toString('base64url') + '.sig';
    await page.goto(`http://127.0.0.1:${server.address().port}/privacy/request/#t=${tok}&l=en`);
    assert.equal(await page.textContent('#title'), '下載我的資料副本');
    await Promise.all([page.waitForEvent('download'), page.click('#go')]);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載易讀版')]);
    const copy = readFileSync(await dl.path(), 'utf8');
    assert.match(copy, /<dt>救援信箱<\/dt>/);
    assert.doesNotMatch(copy, /<dt>recoveryEmail<\/dt>/);
    assert.match(copy, /<th>使用統計<\/th>/);
    assert.match(copy, /<th>週一<\/th><th>週二<\/th>/);
    assert.match(copy, /<th>1<\/th><td>國文<\/td><td>數學<\/td>/);
    assert.match(copy, /<td>支出<\/td><td>120<\/td><td>玉山 薪轉<\/td>/);
    assert.match(copy, /<th>科目<\/th><th>老師<\/th>/);
  } finally {
    await browser.close();
    server.close();
  }
});
