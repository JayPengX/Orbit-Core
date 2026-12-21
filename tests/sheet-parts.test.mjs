// A sheet with a foot keeps each of its parts whole and scrolls (Jay 2026-12-11: 聯絡 Orbit over
// the Pass sheet showed 附上除錯資料 as a sliver under the next line: the sheet's column shrank a
// card that clips its corners to nothing). Checked in a real page (Chromium) on a short screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const root = new URL('../', import.meta.url);
const TYPES = { mjs: 'text/javascript', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const PAGE = '<!doctype html><html lang="zh-Hant" data-app="sports" data-look="native"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/Orbit-Core/kit/orbit.css"><script type="importmap">{"imports":{"#kit/":"/Orbit-Core/kit/"}}</script></head><body></body></html>';

test('a sheet with a foot: no part squeezed on a short screen, the sheet scrolls instead', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 600 }, isMobile: true, hasTouch: true });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    // 聯絡 Orbit with one closed conversation, 建議 picked: taller than the screen.
    await page.evaluate(async () => {
      const { openContact } = await import('/Orbit-Core/kit/contact.mjs');
      const at = Date.now() - 86_400_000;
      const threads = [{ id: 't1', kind: 'idea', subject: 'Sports：建議', state: 'closed', last: at, msgs: [{ by: 'them', at, text: 'Ok' }] }];
      openContact({ lang: 'zh', app: 'sports', op: async (op, b) => (b.do === 'list' ? { threads } : {}) });
    });
    await page.waitForSelector('.q-contact-case');
    await page.click('.q-contact-kind:nth-child(2)');
    const parts = await page.evaluate(() => {
      const sheet = document.querySelector('dialog.q-sheet[open]');
      return {
        scrolls: sheet.scrollHeight > sheet.clientHeight,
        squeezed: [...sheet.children].filter(n => n.getBoundingClientRect().height + 1 < n.scrollHeight).map(n => n.className)
      };
    });
    assert.deepEqual(parts, { scrolls: true, squeezed: [] });
  } finally {
    await browser.close();
  }
});

// A list's own label (.q-list-head) stays quiet in every app's native look: the look's section head
// rule outweighed it and drew it 21 px, a page's head inside a sheet (Money's 智慧帶入, Jay 12-11).
test('a list’s label stays quiet in the native look', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html data-app="match"><body><div class="q-section-head q-list-head"><h2>用你記過的 77 筆重猜</h2></div><div class="q-section-head"><h2>今天</h2></div></body></html>');
    await page.addStyleTag({ content: readFileSync(new URL('kit/orbit.css', root), 'utf8') });
    const sizes = await page.$$eval('.q-section-head h2', hs => hs.map(h => getComputedStyle(h).fontSize));
    assert.ok(parseFloat(sizes[0]) < parseFloat(sizes[1]), `the list's label (${sizes[0]}) is smaller than a section's head (${sizes[1]})`);
  } finally {
    await browser.close();
  }
});

// A sheet that opens with a small label sits it just under the head, not a section's gap below
// (Jay 12-11: 學校公告's picker had a hole between its subtitle and 學校). Later labels keep theirs.
test('a sheet’s first label sits close under the head', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    const gaps = await page.evaluate(async () => {
      const { sheet } = await import('/Orbit-Core/kit/ui.mjs');
      const label = t => Object.assign(document.createElement('h3'), { className: 'q-sheet-h', textContent: t });
      const box = () => Object.assign(document.createElement('div'), { style: 'height:40px' });
      sheet({ title: '學校公告', subtitle: '只列跟你年級有關的公告', body: [label('學校'), box(), label('年級'), box()] });
      await new Promise(r => setTimeout(r, 400));
      const s = document.querySelector('dialog.q-sheet[open]');
      const [head, first, , second] = [s.querySelector('.q-sheet-head'), ...s.querySelectorAll('.q-sheet-head ~ *')];
      const top = n => n.getBoundingClientRect().top;
      return { first: Math.round(top(first) - head.getBoundingClientRect().bottom), second: Math.round(top(second) - top(second.previousElementSibling) - 40) };
    });
    assert.ok(gaps.first <= 16, `first label ${gaps.first}px under the head`);
    assert.equal(gaps.second, 24);
  } finally {
    await browser.close();
  }
});

// A sheet let go of slides down from where it is, at the size it was: never up first (Jay 12-11:
// Transit's 公車站牌, sized to its rows while open, grew to its own 70vh as it left, so it jumped
// up, slid a little and vanished, the slide seen twice).
test('a closing sheet keeps its size and only goes down', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE.replace('</head>', '<style>.tall{min-height:70vh}</style></head>') });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    const tops = await page.evaluate(async () => {
      const { closeSheet } = await import('/Orbit-Core/kit/orbit.mjs');
      const { sheet } = await import('/Orbit-Core/kit/ui.mjs');
      const body = Object.assign(document.createElement('div'), { style: 'height:160px' });
      const { el } = sheet({ title: '公車站牌', body: [body], cls: 'tall' });
      await new Promise(r => setTimeout(r, 900));
      const rest = el.getBoundingClientRect();
      const seen = [];
      closeSheet(el, 1);
      while (el.open) {
        const r = el.getBoundingClientRect();
        seen.push([Math.round(r.top), Math.round(r.height)]);
        await new Promise(r => requestAnimationFrame(r));
      }
      return { rest: [Math.round(rest.top), Math.round(rest.height)], seen };
    });
    assert.ok(tops.seen.length > 5, 'it slid');
    assert.deepEqual(tops.seen.filter(([top, height]) => top < tops.rest[0] || height !== tops.rest[1]), [], `rest ${tops.rest}`);
    assert.ok(tops.seen.at(-1)[0] > 700, `ends near the foot: ${tops.seen.at(-1)}`);
  } finally {
    await browser.close();
  }
});

// A finger on a chart in a sheet (data-noswipe: a plot read by a finger sideways) is the chart's,
// never the sheet's swipe down (Jay 12-15, a game's 勝率走勢: a scrub that began a little downward,
// the sheet at its top, pulled the whole sheet with the finger and it sprang back on letting go).
test('a finger on a chart in a sheet never drags the sheet down', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = new URL(url.pathname.replace(/^\/Orbit-Core\//, ''), root);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ contentType: TYPES[url.pathname.split('.').pop()] || 'text/plain', body: readFileSync(file) });
    });
    await page.goto('http://kit.test/');
    await page.evaluate(async () => {
      await import('/Orbit-Core/kit/orbit.mjs');
      const { sheet, h } = await import('/Orbit-Core/kit/ui.mjs');
      sheet({ title: '比賽', body: [h('div', { id: 'chart', 'data-noswipe': '', style: 'height:140px;background:#ddd' }), h('div', { id: 'text', style: 'height:140px' })] });
    });
    await page.waitForSelector('#chart');
    await page.waitForTimeout(600);
    const cdp = await page.context().newCDPSession(page);
    // Down first, then along: a scrub as a thumb starts it (past Chromium's touch slop, which drops smaller moves).
    const drag = async sel => {
      const b = await page.$eval(sel, n => { const r = n.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 40 }; });
      const at = (dx, dy) => [{ x: b.x + dx, y: b.y + dy, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0, 0) });
      for (const [dx, dy] of [[0, 20], [2, 24], [40, 26], [120, 28], [180, 30]]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(dx, dy) });
        await page.waitForTimeout(40);
      }
      const held = await page.evaluate(() => { const s = document.querySelector('dialog.q-sheet[open]'); return { dragging: s.classList.contains('q-dragging'), moved: s.style.transform || '' }; });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(550);
      return held;
    };
    assert.deepEqual(await drag('#chart'), { dragging: false, moved: '' });
    // (The same finger on the sheet's other parts still pulls it down: the swipe is there.)
    assert.equal((await drag('#text')).dragging, true);
  } finally {
    await browser.close();
  }
});
