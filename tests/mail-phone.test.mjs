// The mailbox on a phone (Jay 12-28: "laggy and weird and bad in mobile"): a newsletter laid out wider
// than the screen fits it (it was cut off, scrolling sideways inside its card), a mail opened again shows
// at once without asking, the answer is one line until it's touched (it took a quarter of the screen),
// and the minute's check draws nothing again when nothing changed.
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
const wide = '<html><head></head><body><table width="640" style="width:640px"><tr><td style="background:#0f766e;color:#fff;padding:24px">示範電子報</td></tr><tr><td><div style="width:600px;height:40px;background:#ccc"></div>本週重點：示範公園步道整修完成。</td></tr></table></body></html>';
const threads = [
  { id: 'tnews1', ch: 'mail', box: 'hello', who: { name: '示範電子報', addr: 'news@example.com' }, subject: '示範電子報', last: now - 3600e3, seen: true, done: false, n: 1, msgs: [{ id: 'x', by: 'them', at: now - 3600e3, text: '示範電子報', html: wide }] },
  { id: 'tchat1', ch: 'mail', box: 'hello', who: { name: '王小明', addr: 'a@example.com' }, subject: '資料來源', last: now - 7200e3, seen: true, done: false, n: 1, msgs: [{ id: 'y', by: 'them', at: now - 7200e3, text: '想問資料從哪裡來？' }] }
];
const summary = ({ msgs, ...t }) => ({ ...t, snippet: msgs.at(-1).text });

async function phone(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const asked = [];
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('orbit.mail', 'a.signed-in');
    } catch {}
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'mail.test') {
      const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData() || '{}') : null;
      if (b) asked.push(b.action);
      const body = !b ? null : b.action === 'box' ? { threads: threads.map(summary), me: 'hello@orbit.test', name: 'Orbit', boxes: [], reply: {} } : b.action === 'box-thread' ? { thread: { ...threads.find(t => t.id === b.id), seen: true } } : {};
      return body ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }) : route.fulfill({ status: 404, body: '' });
    }
    const p = url.pathname;
    const path = p === '/' ? 'site/mail/index.html' : p === '/mail-look.mjs' ? 'site/admin/mail-look.mjs' : /^\/Orbit-Core\/(kit|brand)\//.test(p) ? p.slice('/Orbit-Core/'.length) : `site${p.replace(/^\/Orbit-Core/, '')}`;
    const file = new URL(path, root);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] || 'text/plain', body: readFileSync(file) });
  });
  await page.goto('http://mail.test/');
  await page.waitForSelector('#list .item[data-id], #list .item .item-sub');
  return { page, asked };
}

test('mailbox on a phone: wide mail fits, opened again at once, answer folded, no redraw for nothing', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, asked } = await phone(browser);
    // (The answer, as a mail is opened, is a single line.)
    await page.click('#list .item:nth-child(1)');
    await page.waitForSelector('#thread .mailcard iframe');
    await page.waitForFunction(() => !!document.querySelector('#thread .mailcard iframe').style.height);
    // (The newsletter ends inside its card: nothing past its right edge.)
    const fit = await page.evaluate(() => {
      const f = document.querySelector('#thread .mailcard iframe');
      return { right: Math.round(Math.max(...[...f.contentDocument.body.querySelectorAll('*')].map(n => n.getBoundingClientRect().right))), view: f.contentWindow.innerWidth };
    });
    assert.ok(fit.right <= fit.view + 1, `the newsletter is cut off at the right of its card (${JSON.stringify(fit)})`);
    const folded = await page.evaluate(() => document.getElementById('reply').getBoundingClientRect().height);
    assert.ok(folded < 90, `the answer folded to one line (${folded}px)`);
    await page.tap('#r-text');
    assert.ok(await page.isVisible('.r-opts'), 'touched: its choices shown');
    assert.ok(await page.isVisible('#quick'), 'touched: the ready lines shown');

    await page.click('#back');
    await page.waitForFunction(() => !document.getElementById('box').classList.contains('open'));
    const before = asked.length;
    await page.click('#list .item:nth-child(1)');
    await page.waitForSelector('#thread .mailcard');
    assert.deepEqual(asked.slice(before), [], 'a mail read, unchanged since, opens without asking again');

    // The minute's check with nothing new: the list's rows stay the same nodes.
    await page.click('#back');
    const rows = await page.evaluate(() => ((window.__first = document.querySelector('#list .item')), 1));
    await page.evaluate(() => document.getElementById('refresh').click());
    await page.waitForFunction(n => true, rows);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.querySelector('#list .item') === window.__first), true, 'nothing new: the list not drawn again');
  } finally {
    await browser.close();
  }
});
