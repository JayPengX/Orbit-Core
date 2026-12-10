// The mailbox's frame (Jay 2026-12-10, redone like Mail): a computer shows the mailboxes, the list and
// the open mail side by side; a tablet the list and the mail, the mailboxes behind ‹ 信箱; a phone one
// at a time with a way back. A mailbox shows only its mail; 聯絡 Orbit is tagged in the list.
// Checked in a real page (Chromium) served as mail.<domain> serves it, the proxy answering made-up mail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const root = new URL('../', import.meta.url);
const TYPES = { html: 'text/html', mjs: 'text/javascript', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
const now = Date.now();
const threads = [
  { id: 'a1', ch: 'app', who: { app: 'transit', ref: 'K7Q2', lang: 'zh' }, kind: 'bug', subject: '轉乘時間算錯了', snippet: '高鐵班次晚了一班。', last: now - 3600e3, seen: false, done: false, n: 1 },
  { id: 'm1', ch: 'mail', box: 'hello', who: { name: '王小明', addr: 'a@example.com' }, subject: '資料來源', snippet: '想問資料從哪裡來？', last: now - 5 * 3600e3, seen: true, done: false, n: 1 },
  { id: 'm2', ch: 'mail', box: 'hello', who: { name: '', addr: 'b@example.net' }, subject: '電子報', snippet: '本月新功能', last: now - 9 * 86400e3, seen: true, done: true, n: 1 }
];
const answer = b =>
  b.action === 'box'
    ? { threads, me: 'hello@orbit.test', name: 'Orbit', boxes: [], reply: {} }
    : b.action === 'box-thread'
      ? { thread: { ...threads.find(t => t.id === b.id), msgs: [{ id: 'x', by: 'them', at: now, text: '你好' }] } }
      : {};

async function mailbox(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('orbit.mail', 'a.signed-in');
    } catch {}
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'mail.test') {
      const body = route.request().method() === 'POST' ? answer(JSON.parse(route.request().postData() || '{}')) : null;
      return body ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }) : route.fulfill({ status: 404, body: '' });
    }
    // (As deploy/cf-site.mjs puts it: the page at /, the panel's mail-look.mjs beside it, the kit under /Orbit-Core.)
    const p = url.pathname;
    const path = p === '/' ? 'site/mail/index.html' : p === '/mail-look.mjs' ? 'site/admin/mail-look.mjs' : /^\/Orbit-Core\/(kit|brand)\//.test(p) ? p.slice('/Orbit-Core/'.length) : `site${p.replace(/^\/Orbit-Core/, '')}`;
    const file = new URL(path, root);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] || 'text/plain', body: readFileSync(file) });
  });
  await page.goto('http://mail.test/');
  await page.waitForSelector('#list .item');
  return page;
}
// What's in sight: the mailboxes, the list, the open mail; the list's title and rows.
const seen = page =>
  page.evaluate(() => {
    const shows = s => !!document.querySelector(s)?.offsetParent;
    return {
      boxes: shows('#boxes'),
      list: shows('#list'),
      mail: shows('#thread'),
      title: document.getElementById('box-title').textContent,
      rows: [...document.querySelectorAll('#list .item .item-sub')].map(n => n.textContent)
    };
  });

test('mailbox: three columns on a computer, mailboxes behind 信箱 on a tablet, one screen at a time on a phone', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const desk = await mailbox(browser, 1366);
    assert.deepEqual(await seen(desk), { boxes: true, list: true, mail: false, title: '收件匣', rows: ['轉乘時間算錯了聯絡 Orbit', '資料來源'] });
    // A mailbox shows only its own: 聯絡 Orbit the apps' messages, 已處理 what's done.
    await desk.click('#boxes .box-row:nth-child(3)');
    assert.deepEqual((await seen(desk)).rows, ['轉乘時間算錯了聯絡 Orbit']);
    await desk.click('#boxes .box-row:nth-child(5)');
    assert.deepEqual(await seen(desk).then(s => [s.title, s.rows]), ['已處理', ['電子報']]);
    await desk.click('#list .item');
    await desk.waitForSelector('#thread .msg');
    assert.deepEqual(await seen(desk).then(s => [s.boxes, s.list, s.mail]), [true, true, true]);
    assert.equal(await desk.isVisible('#to-boxes'), false);

    const tablet = await mailbox(browser, 1024);
    assert.deepEqual(await seen(tablet).then(s => [s.boxes, s.list]), [false, true]);
    await tablet.click('#to-boxes');
    assert.deepEqual(await seen(tablet).then(s => [s.boxes, s.list]), [true, false]);
    await tablet.click('#boxes .box-row:nth-child(2)');
    assert.deepEqual(await seen(tablet).then(s => [s.boxes, s.list, s.title, s.rows]), [false, true, '未讀', ['轉乘時間算錯了聯絡 Orbit']]);

    const phone = await mailbox(browser, 390);
    await phone.click('#list .item:nth-child(2)');
    await phone.waitForSelector('#thread .msg');
    assert.deepEqual(await seen(phone).then(s => [s.boxes, s.list, s.mail]), [false, false, true]);
    await phone.click('#back');
    await phone.waitForFunction(() => !document.getElementById('box').classList.contains('open'));
    assert.deepEqual(await seen(phone).then(s => [s.boxes, s.list, s.mail]), [false, true, false]);
  } finally {
    await browser.close();
  }
});
