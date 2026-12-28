// The admin panel's places (Jay 2026-12-10: "ugly, messy and bad", redone): every page is an
// address of its own and shows only its part; the addresses the panel had before still open
// the page they became; a phone has five tabs (今天, 帳戶, 系統, 設定, 信箱), 系統 and 設定 list
// their pages with a way back; a computer has every page in its sidebar.
// Checked in a real page (Chromium): the panel itself, its proxy answering nothing.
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

async function panel(browser, width, hash) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.addInitScript(() => sessionStorage.setItem('orbit.admin', 'a.signed-in'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'admin.test') return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    const path = url.pathname === '/admin/' ? 'site/admin/index.html' : url.pathname.startsWith('/admin/') ? `site${url.pathname}` : url.pathname.replace(/^\/Orbit-Core\//, '');
    const file = new URL(path, root);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] || 'text/plain', body: readFileSync(file) });
  });
  await page.goto(`http://admin.test/admin/${hash ? `#${hash}` : ''}`);
  await page.waitForFunction(() => document.querySelector('#tabs [data-view]'));
  return page;
}
// What the page shows: its title, the panes and parts in sight, and where its address is.
const seen = page =>
  page.evaluate(() => ({
    title: document.getElementById('view-title').textContent,
    panes: [...document.querySelectorAll('[data-pane]')].filter(p => !p.hidden).map(p => p.dataset.pane),
    subs: [...document.querySelectorAll('[data-pane]:not([hidden]) .sub')].filter(s => !s.hidden).map(s => s.dataset.sub),
    hash: location.hash,
    back: document.getElementById('view-back').offsetParent ? document.getElementById('view-back').textContent : ''
  }));

test('admin: every page shows its own part, old addresses land on their page, a phone has five tabs with lists and a way back', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const phone = await panel(browser, 390, 'health');
    // (The panel's 健康 before 12-10: now 系統 › 外部來源.)
    assert.deepEqual(await seen(phone), { title: '外部來源', panes: ['health'], subs: ['src'], hash: '#src', back: '系統' });
    const tabs = await phone.evaluate(() => [...document.querySelectorAll('#tabs > *')].filter(n => getComputedStyle(n).display !== 'none').map(n => n.textContent.trim().replace(/\d+$/, '')));
    assert.deepEqual(tabs, ['今天', '帳戶', '系統', '設定', '信箱']);
    // 系統's list: every page under it a row; a tap opens it, the way back returns.
    await phone.click('#tabs [data-view="sys"]');
    const rows = await phone.$$eval('#sys-hub [data-go]', b => b.map(x => x.dataset.go));
    assert.deepEqual(rows, ['src', 'jobs', 'errs', 'runs', 'data', 'cap', 'cf', 'ai', 'tdx']);
    await phone.click('#sys-hub [data-go="ai"]');
    assert.deepEqual(await seen(phone), { title: 'AI', panes: ['usage'], subs: ['ai'], hash: '#ai', back: '系統' });
    await phone.click('#view-back');
    assert.equal((await seen(phone)).title, '系統');
    // 設定's list: each tool its own page, one card in sight.
    await phone.click('#tabs [data-view="set"]');
    await phone.click('#set-hub [data-go="backup"]');
    assert.deepEqual(await seen(phone), { title: '備份與復原', panes: ['tools'], subs: ['backup'], hash: '#backup', back: '設定' });
    // A link to a part of a page opens that page (AI's 上限與開關 → 調整).
    await phone.evaluate(() => { location.hash = ''; });
    await phone.click('#tabs [data-view="sys"]');
    await phone.click('#sys-hub [data-go="ai"]');
    await phone.click('[data-to="set-aiMoney"]');
    assert.equal((await seen(phone)).title, '調整');
    await phone.close();

    // A computer: no lists, every page in the sidebar; 系統's address opens its first page.
    const desk = await panel(browser, 1280, 'sys');
    assert.deepEqual(await seen(desk), { title: '外部來源', panes: ['health'], subs: ['src'], hash: '#src', back: '' });
    const side = await desk.evaluate(() => [...document.querySelectorAll('#tabs button')].filter(n => getComputedStyle(n).display !== 'none').map(n => n.dataset.view));
    assert.deepEqual(side, ['overview', 'accounts', 'use', 'src', 'jobs', 'errs', 'runs', 'data', 'cap', 'cf', 'ai', 'tdx', 'dev', 'mail', 'invite', 'recover', 'notify', 'backup', 'clean']);
    for (const old of ['usage', 'tools', 'more']) {
      const p = await panel(browser, 1280, old);
      assert.deepEqual((await seen(p)).hash, { usage: '#cap', tools: '#mail', more: '#dev' }[old], old);
      await p.close();
    }
  } finally {
    await browser.close();
  }
});
