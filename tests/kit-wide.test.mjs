// A wide screen (kit/wide.mjs; Jay 2026-12-29, iPad and laptop: "differ quite
// from mobile and just lack quality"): how many columns fit, where the board
// puts each section and that a redraw moves none, the ends made even with real
// rows; and a tapped page docked beside the list: another row takes its place,
// one opened inside stacks over it, Escape goes back, and an iPad turned
// upright keeps it open as a sheet, scrolled and typed in as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { boardCount, besideWidth, foldCols } from '../kit/wide.mjs';

test('columns: three only where each is as wide as a phone', () => {
  assert.deepEqual([358, 640, 666, 990, 1007, 1036, 1500].map(w => boardCount(w)), [1, 1, 2, 2, 3, 3, 3]);
  // (A phone on its side: two on every iPhone from the SE's 577 up; never three.)
  assert.deepEqual([478, 577, 620, 644, 760].map(w => boardCount(w, true)), [1, 2, 2, 2, 2]);
  assert.deepEqual(foldCols([['a'], ['b'], ['c', 'd']]), [{ parts: ['a', 'c', 'd'] }, { parts: ['b'] }]);
  assert.deepEqual(foldCols([['a'], { span: 2, parts: ['b'], cols: [['c'], ['d']] }]).length, 2);
});
test('beside the list: an iPad on its side and computers, never upright, never a phone', () => {
  assert.equal(besideWidth(1068, 1180, 820), 598);
  assert.equal(besideWidth(1482, 1710, 1000), 760);
  assert.equal(besideWidth(820, 820, 1180), 0);
  assert.equal(besideWidth(1024, 1024, 1366), 0);
  assert.equal(besideWidth(950, 956, 440), 0);
});

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const KIT = new URL('../kit/', import.meta.url).pathname;
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PAGE = `<!doctype html><html lang="zh-Hant" data-app="match" data-look="native"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/kit/orbit.css"><style>:root.q-wide { --q-page-max: var(--q-wide-max) }</style></head>
<body><header class="q-appbar"><div class="q-appbar-inner"><div class="q-brand"></div><nav id="tabs" class="q-tabbar" role="tablist"></nav><div id="top-actions" class="q-actions"></div></div></header>
<main><div id="list"></div><div id="home"></div></main>
<script type="module">
import { tabBar, screenFit, onScreen } from '/kit/orbit.mjs';
import { sheet, h, board, covered } from '/kit/ui.mjs';
tabBar({ tabs: ['home', 'live'].map(id => ({ id, label: id, icon: 'home' })), onSelect: () => {} });
const list = document.getElementById('list');
globalThis.log = [];
const open = (name, more = []) => sheet({ title: name, cls: 'q-sheet-wide', detent: 'large', beside: true, onClose: () => log.push('closed ' + name), body: [h('div', { class: 'long', style: { height: '3000px' } }, [h('input', { id: 'field-' + name }), h('button', { class: 'in', text: 'deeper', onclick: () => open(name + '+') }), ...more])] });
// (Drawn anew at every change of the screen, as the apps do; one column under 700 px.)
const paint = () => {
  list.style.cssText = 'display:grid;grid-template-columns:repeat(' + (screenFit().width >= 700 ? 2 : 1) + ',1fr)';
  list.replaceChildren(...Array.from({ length: 60 }, (_, i) => h('button', { class: 'row', type: 'button', style: { height: '70px' }, text: '列' + String.fromCharCode(0x4e00 + i), onclick: e => open(e.target.textContent) })));
};
paint();
onScreen(paint);
Object.assign(globalThis, { h, board, covered, screenFit, ready: true });
</script></body></html>`;

test('in a page', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    const file = join(KIT, path.replace(/^\/kit\//, ''));
    if (!path.startsWith('/kit/') || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise(ok => server.listen(0, ok));
  const browser = await chromium.launch();
  t.after(() => (browser.close(), server.close()));
  const fresh = async (width, height, touch = false) => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage();
    page.on('pageerror', e => t.diagnostic(String(e)));
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => globalThis.ready && document.querySelector('.q-tab'));
    await page.waitForTimeout(80);
    return page;
  };
  const panes = page => page.evaluate(() => [...document.querySelectorAll('dialog[open]:not(.q-leaving)')].map(d => [d.querySelector('h2').textContent, d.classList.contains('q-docked') ? 'beside' : 'over']));

  await t.test('a row opens beside, the row where it was and lit; the next one takes its place', async () => {
    const page = await fresh(1180, 820, true);
    await page.evaluate(() => scrollTo(0, 700));
    await page.waitForTimeout(400);
    const row = page.locator('.row', { hasText: '列丞' });
    const was = await row.boundingBox();
    await row.tap();
    await page.waitForTimeout(500);
    assert.deepEqual(await panes(page), [['列丞', 'beside']]);
    const now = await row.boundingBox();
    assert.ok(Math.abs(now.y - was.y) < 2, `the row moved from ${was.y} to ${now.y}`);
    const r = await page.evaluate(() => {
      const d = document.querySelector('dialog').getBoundingClientRect();
      return { lit: [...document.querySelectorAll('.is-beside')].map(n => n.textContent), covered: covered(), right: Math.max(...[...document.querySelectorAll('.row')].map(n => n.getBoundingClientRect().right)), left: d.left, width: screenFit().width, scrolls: getComputedStyle(document.documentElement).overflowY };
    });
    assert.deepEqual(r.lit, ['列丞']);
    assert.equal(r.covered, false, 'the page is not covered');
    assert.ok(r.right <= r.left, 'the list beside it, none of it under it');
    assert.notEqual(r.scrolls, 'hidden');
    const other = page.locator('.row', { hasText: '列七' }).or(page.locator('.row', { hasText: '列丟' })).last();
    const name = await other.textContent();
    await other.tap();
    await page.waitForTimeout(400);
    assert.deepEqual(await panes(page), [[name, 'beside']]);
    assert.deepEqual(await page.evaluate(() => log), ['closed 列丞']);
    // Drawn anew under it: still lit.
    await page.evaluate(() => document.getElementById('list').replaceChildren(...[...document.querySelectorAll('.row')].map(n => { const c = n.cloneNode(true); c.classList.remove('is-beside'); return c; })));
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.is-beside')].map(n => n.textContent)), [name]);
    await page.locator('dialog .q-close').tap();
    await page.waitForTimeout(500);
    assert.deepEqual(await panes(page), []);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.classList.contains('q-beside'), screenFit().width, document.querySelectorAll('.is-beside').length]), [false, 1068, 0]);
  });

  await t.test('one opened inside stacks; Escape goes back, then closes; another tab closes it', async () => {
    const page = await fresh(1280, 800);
    await page.locator('.row').first().click();
    await page.waitForTimeout(350);
    await page.locator('dialog .in').click();
    await page.waitForTimeout(100);
    assert.deepEqual((await panes(page)).map(p => p[1]), ['beside', 'beside']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    assert.deepEqual(await panes(page), [['列一', 'beside']]);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    assert.deepEqual(await panes(page), []);
    await page.locator('.row').first().click();
    await page.waitForTimeout(350);
    await page.locator('.q-tab').nth(1).click();
    await page.waitForTimeout(400);
    assert.deepEqual(await panes(page), []);
  });

  await t.test('a phone turned on its side and back: what is open stays open, what was typed and where the page was kept', async () => {
    const page = await fresh(393, 852, true);
    await page.evaluate(() => scrollTo(0, 700));
    await page.waitForTimeout(300);
    // (A row in the middle of the screen, opened.)
    const name = await page.evaluate(() => [...document.querySelectorAll('.row')].find(n => n.getBoundingClientRect().top >= 300)?.textContent);
    const inView = () => page.evaluate(x => { const r = [...document.querySelectorAll('.row')].find(n => n.textContent === x).getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }, name);
    await page.locator('.row', { hasText: name }).first().tap();
    await page.waitForTimeout(400);
    await page.evaluate(() => (document.querySelector('dialog input').value = '打到一半'));
    const look = () => page.evaluate(() => { const d = document.querySelector('dialog'); return [d?.open, d?.querySelector('input').value, document.documentElement.classList.contains('q-side'), log.length]; });
    for (const [width, height, side] of [[852, 393, true], [393, 852, false], [667, 375, true], [393, 852, false]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      assert.deepEqual(await look(), [true, '打到一半', side, 0], `${width} by ${height}`);
    }
    await page.locator('dialog .q-close').tap();
    await page.waitForTimeout(500);
    assert.deepEqual(await panes(page), []);
    assert.equal(await inView(), true, `${name} still on the screen`);
  });

  await t.test('turned upright it goes on as a sheet, and back beside, nothing lost and nothing closed', async () => {
    const page = await fresh(1180, 820, true);
    await page.locator('.row').first().tap();
    await page.waitForTimeout(400);
    await page.evaluate(() => ((document.querySelector('#field-列一').value = '打到一半'), (document.querySelector('dialog').scrollTop = 640)));
    const look = () => page.evaluate(() => { const d = document.querySelector('dialog'); return [d.open, d.classList.contains('q-docked'), d.matches(':modal'), d.scrollTop, d.querySelector('input').value, covered(), log.length]; });
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.waitForTimeout(400);
    assert.deepEqual(await look(), [true, false, true, 640, '打到一半', true, 0]);
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForTimeout(400);
    assert.deepEqual(await look(), [true, true, false, 640, '打到一半', false, 0]);
    assert.deepEqual(await page.locator('.is-beside').allTextContents(), ['列一'], 'its row lit again');
  });

  await t.test('an iPad upright and a phone: the sheet as ever', async () => {
    for (const [w, h] of [[820, 1180], [390, 844], [844, 390]]) {
      const page = await fresh(w, h, true);
      await page.locator('.row').first().tap();
      await page.waitForTimeout(400);
      assert.deepEqual(await panes(page), [['列一', 'over']], `${w}×${h}`);
      await page.context().close();
    }
  });

  await t.test('the board: sections where the app put them, untouched by a redraw, even ends', async () => {
    const page = await fresh(1180, 820, true);
    const r = await page.evaluate(async () => {
      document.getElementById('list').remove();
      const part = (name, px, extra = 0) => { const s = h('section', { id: name }, [h('div', { style: { height: `${px}px` } }), ...Array.from({ length: extra }, () => h('div', { class: 'q-extra', style: { height: '50px' } }))]); return s; };
      const [now, hours, days, tips, today] = [part('now', 200), part('hours', 120), part('days', 500), part('tips', 90, 20), part('today', 300)];
      const spec = () => ({ phone: [now, hours, days, tips, today], cols3: [[now, tips], { span: 2, parts: [hours], cols: [[days], [today]] }] });
      const b = board(spec());
      document.getElementById('home').append(b);
      await new Promise(ok => setTimeout(ok, 250));
      const at = () => Object.fromEntries([now, hours, days, tips, today].map(n => { const x = n.getBoundingClientRect(); return [n.id, [Math.round(x.left), Math.round(x.top), Math.round(x.width)]]; }));
      const place = at();
      const seen = tips.querySelectorAll('.q-in').length;
      const ends = [tips, days].map(n => Math.round(n.getBoundingClientRect().bottom));
      let moved = 0;
      const mo = new MutationObserver(l => (moved += l.filter(m => m.type === 'childList').length));
      mo.observe(b, { childList: true, subtree: true });
      board(spec(), b);
      await new Promise(ok => setTimeout(ok, 20));
      return { place, seen, ends, moved, n: getComputedStyle(b).gridTemplateColumns.split(' ').length, tops: b.getBoundingClientRect().top };
    });
    assert.equal(r.n, 3);
    assert.equal(r.moved, 0, 'the same sections again: nothing moved');
    const { now, hours, days, tips, today } = r.place;
    assert.equal(now[1], hours[1]);
    assert.ok(hours[2] > 2 * now[2] && now[2] >= 325);
    assert.equal(days[0], hours[0]);
    assert.ok(today[0] > days[0] && today[1] === days[1] && tips[0] === now[0]);
    assert.ok(r.seen > 0 && r.seen < 20 && Math.abs(r.ends[0] - r.ends[1]) <= 50, `ends ${r.ends}, ${r.seen} rows shown`);
    // Upright: the phone's order, none of the extra rows.
    // (A phone on its side, an iPhone's and an SE's: the same two columns, each section in its set place.)
    for (const [width, height] of [[852, 393], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(w => innerWidth === w && document.querySelector('.q-board > .q-board-col:nth-child(2):last-child'), width);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.q-board > .q-board-col')].map(c => [...c.querySelectorAll('section')].map(n => n.id))), [['now', 'tips'], ['hours', 'days', 'today']], `${width}`);
    }
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForFunction(() => document.querySelector('.q-board').classList.contains('q-board-laid') && document.querySelectorAll('.q-board > .q-board-col').length === 2 && innerWidth === 1180);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.q-flow-col, .q-flow').length), 0);
    await page.setViewportSize({ width: 600, height: 1180 });
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => [[...document.querySelector('.q-board').children].map(n => n.id), [...document.querySelectorAll('.q-extra')].some(n => n.getClientRects().length)]), [['now', 'hours', 'days', 'tips', 'today'], false]);
  });
  await t.test('the board: a list under the inner columns, whose own ends are made even', async () => {
    const page = await fresh(1180, 820, true);
    const r = await page.evaluate(async () => {
      document.getElementById('list').remove();
      const part = (name, px, extra = 0) => h('section', { id: name }, [h('div', { style: { height: `${px}px` } }), ...Array.from({ length: extra }, () => h('div', { class: 'q-extra', style: { height: '50px' } }))]);
      const [lead, mine, teams, over] = [part('lead', 200), part('mine', 420), part('teams', 100, 20), part('over', 150)];
      document.getElementById('home').append(board({ phone: [lead, mine, teams, over], cols3: [{ span: 3, cols: [[lead], [mine], [teams]], foot: [over] }] }));
      await new Promise(ok => setTimeout(ok, 250));
      const box = n => n.getBoundingClientRect();
      return { under: box(over).top - box(mine).bottom, wide: box(over).width > 3 * box(lead).width, seen: teams.querySelectorAll('.q-in').length, end: box(mine).bottom - box(teams).bottom };
    });
    assert.ok(r.wide && r.under >= 0 && r.under < 40, JSON.stringify(r));
    assert.ok(r.seen > 0 && Math.abs(r.end) <= 50, JSON.stringify(r));
    // Plain columns side by side: the longer one says where the rows stop.
    const plain = await page.evaluate(async () => {
      const [a, b] = [h('section', {}, [h('div', { style: { height: '400px' } })]), h('section', {}, Array.from({ length: 30 }, (_, i) => h('div', { class: i < 3 ? '' : 'q-extra', style: { height: '50px' } })))];
      document.getElementById('home').replaceChildren(board({ phone: [a, b], cols3: [[a], [b]], cols2: [[a], [b]] }));
      await new Promise(ok => setTimeout(ok, 250));
      return b.getBoundingClientRect().height;
    });
    assert.equal(plain, 400);
  });
});
