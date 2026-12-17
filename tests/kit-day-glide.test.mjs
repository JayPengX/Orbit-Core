// A day swiped to that is shorter or taller moves what's under it by a glide, never a jump
// (Jay 12-15, Orbit Class: swiping from seven classes to a holiday's one line, 待辦 and 倒數
// under the list leapt 500 px up in one frame), and the reader stays where they were scrolled.
// Checked in a real page (Chromium) with a finger's swipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const root = new URL('../', import.meta.url);
const TYPES = { mjs: 'text/javascript', js: 'text/javascript', css: 'text/css' };
const PAGE = '<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/Orbit-Core/kit/orbit.css"><style>html{overflow-anchor:none}</style></head><body><div id="top" style="height:200px"></div><div id="panel"><div id="flow"><div id="list"></div><div id="todo" style="height:100px;background:#eee">待辦</div><div style="height:180px">倒數</div></div></div></body></html>';

test('a shorter day swiped to: what is under it glides up, the reader stays put', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    await page.evaluate(async () => {
      const { daySwipe } = await import('/Orbit-Core/kit/ui.mjs');
      const day = n => Array.from({ length: n }, (_, i) => Object.assign(document.createElement('div'), { textContent: `第 ${i + 1} 節`, style: 'height:80px' }));
      const list = document.getElementById('list');
      list.replaceChildren(...day(7));
      let tall = true;
      daySwipe(document.getElementById('panel'), () => ((tall = !tall), list.replaceChildren(...day(tall ? 7 : 1)), true));
      document.scrollingElement.scrollTo(0, 300);
    });
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    const at = x => [{ x, y: 400, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
    const before = await page.evaluate(() => ({ todo: document.getElementById('todo').getBoundingClientRect().top, scroll: document.scrollingElement.scrollTop }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(320) });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(320 - i * 25) });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const first = await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => ok({ todo: document.getElementById('todo').getBoundingClientRect().top, scroll: document.scrollingElement.scrollTop }))));
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => ({ todo: document.getElementById('todo').getBoundingClientRect().top, scroll: document.scrollingElement.scrollTop }));
    // Six classes gone (480 px): in the first frame 待辦 is still about where it was, then it is there.
    assert.ok(Math.abs(first.todo - before.todo) < 120, `jumped ${Math.round(before.todo - first.todo)} px in one frame`);
    assert.ok(Math.abs(after.todo - (before.todo - 480)) < 2, `ended at ${after.todo}, not ${before.todo - 480}`);
    assert.deepEqual([first.scroll, after.scroll], [300, 300]);
  } finally {
    await browser.close();
  }
});

test('a known redraw that gets shorter preserves the scroll offset before paint', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      return route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    const offset = await page.evaluate(async () => {
      const { preserveScrollPosition } = await import('/Orbit-Core/kit/ui.mjs');
      const scroller = document.scrollingElement;
      const list = document.querySelector('#list');
      list.style.height = '1100px';
      scroller.scrollTop = 360;
      preserveScrollPosition(scroller, () => {
        list.style.height = '160px';
        // Simulate a browser clamping the position during synchronous layout.
        void list.offsetHeight;
      });
      return scroller.scrollTop;
    });
    assert.equal(offset, 360);
  } finally {
    await browser.close();
  }
});
