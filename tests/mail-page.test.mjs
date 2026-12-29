// The mailbox's page (site/mail/), in a real browser (Chromium) as mail.<domain> serves it, the Worker
// answering made-up mail. What Jay found wrong stays right: a new address is an inbox of its own and what
// he sends isn't in 收件匣 (12-29); on a phone a newsletter wider than the screen fits its card, a mail
// opened again shows at once without asking, and the minute's look redraws nothing when nothing is new (12-28).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const skip = !chromium && 'no browser here';
const root = new URL('../', import.meta.url);
const TYPES = { html: 'text/html', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
const now = Date.now();
const H = 3600e3;
const wide = '<html><head></head><body><table width="640" style="width:640px"><tr><td style="padding:24px">示範電子報</td></tr><tr><td><div style="width:600px;height:40px"></div>本週重點</td></tr></table></body></html>';
const line = (id, x) => ({ id, ch: 'mail', box: 'hello', who: { name: '王小明', addr: 'a@example.com' }, subject: id, snippet: '你好', last: now - H, seen: true, done: false, trash: 0, them: true, mine: 0, n: 1, files: 0, ...x });
const threads = [
  line('tapp', { ch: 'app', box: '', who: { app: 'transit', ref: 'K7Q2', lang: 'zh' }, kind: 'bug', seen: false }),
  line('tnews', { last: now - 2 * H, html: wide }),
  line('tshop', { last: now - 3 * H, box: 'shop' }),
  line('tsent', { last: now - 4 * H, them: false, mine: now - 4 * H }),
  line('tdone', { last: now - 5 * H, done: true }),
  line('tgone', { last: now - 6 * H, trash: now })
];
async function open(browser, width, height = 844) {
  const page = await browser.newPage({ viewport: { width, height }, ...(width < 800 ? { isMobile: true, hasTouch: true } : {}) });
  const asked = [];
  let boxes = [{ user: 'hello', name: 'Orbit', color: 'indigo', orbit: true }, { user: 'shop', name: '店', color: 'orange', orbit: false }];
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('orbit.mail', 'a.signed-in');
    } catch {}
  });
  const answer = b => {
    asked.push(b);
    const t = threads.find(x => x.id === b.id);
    if (b.action === 'box') return { threads, me: 'me@example.com', name: 'Orbit', boxes, reserved: ['pass'], reply: {} };
    if (b.action === 'box-thread') return { thread: { ...t, seen: true, msgs: [{ id: 'x', by: t.them ? 'them' : 'me', at: t.last, text: '你好', ...(t.html ? { html: t.html } : {}) }] } };
    if (b.action === 'box-add') return { boxes: (boxes = [...boxes, { user: b.user, name: b.name, color: b.color, orbit: b.orbit }]), user: b.user, back: false };
    return {};
  };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'mail.test') return route.request().method() === 'POST' ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(JSON.parse(route.request().postData() || '{}'))) }) : route.fulfill({ status: 404, body: '' });
    // (As deploy/cf-site.mjs puts it: the page at /, the panel's mail-look.mjs beside it, the kit under /Orbit-Core.)
    const p = url.pathname;
    const path = p === '/' ? 'site/mail/index.html' : p === '/mail-look.mjs' ? 'site/admin/mail-look.mjs' : /^\/Orbit-Core\/(kit|brand)\//.test(p) ? p.slice('/Orbit-Core/'.length) : p.startsWith('/Orbit-Core/') ? `site${p.slice('/Orbit-Core'.length)}` : `site/mail${p}`;
    const file = new URL(path, root);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] || 'text/plain', body: readFileSync(file) });
  });
  await page.goto('http://mail.test/');
  await page.waitForSelector('#list [data-id]');
  return { page, asked, rows: () => page.$$eval('#list [data-id]', n => n.map(x => x.dataset.id)) };
}
const go = (page, name) => page.locator('#side .m-place', { hasText: name }).click();

test('mailbox: 收件匣 holds what came in; each address, 聯絡 Orbit, sent, put away and deleted mail are places of their own', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, rows, asked } = await open(browser, 1366);
    assert.deepEqual(await rows(), ['tapp', 'tnews', 'tshop'], 'not what Jay sent, put away or deleted');
    for (const [name, want] of [['shop', ['tshop']], ['聯絡 Orbit', ['tapp']], ['寄件備份', ['tsent']], ['封存', ['tdone']], ['垃圾桶', ['tgone']]]) {
      await go(page, name);
      assert.deepEqual(await rows(), want, name);
    }
    // A new address: made in one sheet, and what opens is its own inbox.
    await go(page, '新增信箱');
    await page.fill('.m-addr input', 'pass');
    assert.ok(await page.isDisabled('.m-sheet [type=submit]'), 'one Orbit uses itself is refused before it is sent');
    await page.fill('.m-addr input', 'Books');
    await page.click('.m-sheet [type=submit]');
    await page.waitForFunction(() => document.getElementById('where-name').textContent === 'books');
    assert.equal(asked.find(b => b.action === 'box-add').user, 'books');
    assert.deepEqual(await rows(), []);
  } finally {
    await browser.close();
  }
});

test('mailbox on a phone: wide mail fits its card, a mail opens again without asking, nothing new draws nothing', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, asked } = await open(browser, 390);
    await page.tap('[data-id=tnews] .m-card');
    await page.waitForFunction(() => !!document.querySelector('#thread .m-html iframe')?.style.height);
    const fit = await page.evaluate(() => {
      const f = document.querySelector('#thread .m-html iframe');
      return { right: Math.round(Math.max(...[...f.contentDocument.body.querySelectorAll('*')].map(n => n.getBoundingClientRect().right))), view: f.contentWindow.innerWidth };
    });
    assert.ok(fit.right <= fit.view + 1, `the newsletter is cut off at the right of its card (${JSON.stringify(fit)})`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing scrolls sideways');

    await page.tap('.ow-ib.back');
    await page.waitForFunction(() => !document.getElementById('box').classList.contains('open'));
    const before = asked.length;
    await page.tap('[data-id=tnews] .m-card');
    await page.waitForSelector('#thread .m-html');
    await page.waitForTimeout(100);
    assert.deepEqual(asked.slice(before).map(b => b.action), [], 'a mail read, unchanged since, opens without asking again');

    await page.tap('.ow-ib.back');
    await page.waitForFunction(() => !document.getElementById('box').classList.contains('open'));
    await page.evaluate(() => ((window.__first = document.querySelector('#list [data-id]')), document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))));
    await page.waitForTimeout(200);
    assert.ok(asked.length > before, 'looked for new mail');
    assert.equal(await page.evaluate(() => document.querySelector('#list [data-id]') === window.__first), true, 'nothing new: the list not drawn again');
  } finally {
    await browser.close();
  }
});
