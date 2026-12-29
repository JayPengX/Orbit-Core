// The admin panel's places (Jay 2026-12-29, made anew): four tabs, every page an address of its own (an
// alert mail's link opens it), ‹ back to its tab, each alert's link one the panel knows.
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
  page.errs = [];
  page.on('pageerror', e => page.errs.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('orbit.admin', 'a.signed-in'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'admin.test') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    // (As deploy/cf-site.mjs lays the site out: the panel at the root, site/owner/ and the kit under /Orbit-Core/.)
    const path = url.pathname === '/' ? 'site/admin/index.html' : url.pathname.startsWith('/Orbit-Core/owner/') ? url.pathname.replace('/Orbit-Core/', 'site/') : url.pathname.startsWith('/Orbit-Core/') ? url.pathname.replace('/Orbit-Core/', '') : `site/admin${url.pathname}`;
    const file = new URL(path, root);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop()] || 'text/plain', body: readFileSync(file) });
  });
  await page.goto(`http://admin.test/${hash ? `#${hash}` : ''}`);
  await page.waitForSelector('.a-page');
  return page;
}
// The page in sight, its title, its address, and whether it has a way back.
const seen = page =>
  page.evaluate(() => ({
    page: [...document.querySelectorAll('.a-page')].filter(p => !p.hidden).map(p => p.dataset.page).join(),
    title: document.getElementById('title').textContent,
    hash: location.hash,
    back: !!document.querySelector('#back button')?.offsetParent
  }));

test('admin: a phone has four tabs, every page opens from its address and goes back to its tab', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const phone = await panel(browser, 390, 'sources');
    assert.deepEqual(await seen(phone), { page: 'sources', title: '外部來源', hash: '#sources', back: true });
    const tabs = await phone.evaluate(() => [...document.querySelectorAll('#nav > *')].filter(n => n.offsetParent || getComputedStyle(n).display !== 'none').map(n => n.textContent.trim()));
    assert.deepEqual(tabs, ['今天', '帳戶', '系統', '設定']);
    // Opened from a link, ‹ goes to its tab; opened from the tab, back to where it was.
    await phone.click('#back button');
    assert.deepEqual(await seen(phone), { page: 'system', title: '系統', hash: '#system', back: false });
    await phone.click('#nav [data-page="settings"]');
    await phone.evaluate(() => (location.hash = '#ai'));
    await phone.waitForFunction(() => document.getElementById('title').textContent === 'AI');
    await phone.goBack();
    await phone.waitForFunction(() => document.getElementById('title').textContent === '設定');
    assert.deepEqual(await seen(phone), { page: 'settings', title: '設定', hash: '#settings', back: false });
    // The proxy answering nothing: said, never a script's error.
    assert.deepEqual(phone.errs, []);
    await phone.close();

    const lost = await panel(browser, 390, 'no-such-page');
    assert.equal((await seen(lost)).page, 'today');
    await lost.close();

    // Every page an alert mail links to is one of the panel's.
    const desk = await panel(browser, 1280, 'today');
    const pages = await desk.$$eval('#nav [data-page]', b => b.map(x => x.dataset.page));
    const gos = ['mail-alerts.js', 'github-keep.js', 'eco-admin.js'].flatMap(f => [...readFileSync(new URL(f, root), 'utf8').matchAll(/\bgo: '(\w+)'/g)].map(m => m[1]));
    assert.ok(gos.length > 10);
    assert.deepEqual([...new Set(gos)].filter(g => !pages.includes(g)), []);
    for (const id of pages) {
      await desk.click(`#nav [data-page="${id}"]`);
      assert.equal((await seen(desk)).page, id);
    }
    assert.deepEqual(desk.errs, []);
  } finally {
    await browser.close();
  }
});
