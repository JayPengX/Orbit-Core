// A live redraw never moves the page (Jay 2026-11-01, the second time a
// live game's refresh threw him to the top): the kit holds every scroller's
// place (hold-place.mjs), loaded with ui.mjs by every app, and beats wait
// while a finger is down or a fling runs. The behaviour itself is checked in
// a browser by tools/live-scroll.mjs (Safari's way, every app).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signature, scrollBusy, loose, countFingers } from '../kit/hold-place.mjs';

const kit = f => readFileSync(new URL(`../kit/${f}`, import.meta.url), 'utf8');

test('a row redrawn with a new score or clock is the same row', () => {
  assert.equal(signature('DIV', 'event-row live', '21:30 利物浦 2 - 1 兵工廠 78\''), signature('div', 'event-row', '21:30 利物浦 3 - 1 兵工廠 81\''));
  // (Read since, its picture come: the same row.)
  assert.equal(signature('button', 'nw-row', '元旦連假 低溫'), signature('button', 'nw-row is-read has-pic', '元旦連假 低溫'));
  assert.notEqual(signature('div', 'event-row', '利物浦 兵工廠'), signature('div', 'event-row', '切爾西 熱刺'));
});

test('every app loads the keeper, and beats wait for a scroll to end', () => {
  assert.equal(scrollBusy(), false);
});

// Jay 2026-11-03: "this kind of jumping … fixed across all apps" (a segment
// tapped, a day swiped, a map's cars moving, an orange 展開 link).
test('a drawing or a box laid over the page is never what the page holds to', () => {
  // (A car on a track map moves every update: the page followed it before.)
  assert.equal(loose(true, 'static'), true);
  assert.equal(loose(false, 'absolute'), true);
  assert.equal(loose(false, 'sticky'), true);
  assert.equal(loose(false, 'fixed'), true);
  assert.equal(loose(false, 'relative'), false);
  assert.equal(loose(false, 'static'), false);
});

// The same in a browser, where there is one (Playwright's Chromium: on Jay's
// machine and in the cloud; skipped where it isn't installed).
test('in a browser: a search sheet on the foot keeps its field after the results clear', async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    body { margin: 0; height: 100vh; }
    dialog { width: 600px; max-height: calc(100vh - 8px); height: fit-content; margin: auto auto 0; padding: 0 16px 400px; overflow-y: auto; border: 0; box-sizing: border-box; }
    .head { position: sticky; top: 0; height: 60px; background: #fff; z-index: 2; }
    .q-hold-room::after { content: ''; display: block; height: var(--q-hold-room, 0); }
    .row { height: 56px; }
    input { width: 100%; height: 40px; }
  </style></head><body>
  <dialog id="d"><div class="head">搜尋</div><label><input id="i" type="search"></label><div id="out"></div></dialog>
  <script type="module">
    import '/hold-place.mjs';
    const d = document.getElementById('d'), i = document.getElementById('i'), out = document.getElementById('out');
    d.showModal(); i.focus();
    let timer = 0;
    i.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => out.replaceChildren(...(i.value ? Array.from({ length: 20 }, (_, k) => Object.assign(document.createElement('div'), { className: 'row', textContent: 'Row ' + k + ' ' + i.value })) : [])), 300); });
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForTimeout(200);
    const at = () => p.evaluate(() => ({ top: document.getElementById('d').scrollTop, field: document.getElementById('i').getBoundingClientRect().top - document.getElementById('d').getBoundingClientRect().top }));
    const before = await at();
    await p.keyboard.type('a');
    await p.waitForTimeout(500);
    await p.keyboard.press('Backspace');
    await p.waitForTimeout(500);
    const after = await at();
    assert.equal(after.top, 0, 'the sheet is at its top');
    assert.equal(Math.round(after.field), Math.round(before.field), 'the field shows where it was in the sheet');
  } finally {
    await browser?.close();
    server.close();
  }
});

// Jay 2026-11-09: a live game's page stuck near its end, over by the time he
// reopened it. The fingers were a sum of starts and ends: two down one by one
// and up together sent one end for two starts, and every beat in the app
// waited on a finger that had gone.
test('fingers are counted from each touch event, never summed; one unheard of for a while is gone', () => {
  assert.equal(countFingers(2), 2);
  assert.equal(scrollBusy(), true);
  // (Both up in one event: its touches are none, whatever the starts were.)
  assert.equal(countFingers(0), 0);
  assert.equal(scrollBusy(), false);
  // (A finger whose end never came: taken for gone after a few seconds.)
  assert.equal(countFingers(1, Date.now() - 10_000), 0);
  assert.equal(scrollBusy(), false);
  // And a beat put off for a gesture runs anyway past a few seconds.
});

// Jay 2026-11-20: hovering 勝率走勢 on a live game's page often threw him
// back up. Each hover's redraw (the chart read under the pointer) was taken
// for a redraw the page moved after: a scroll the page doesn't hear start
// (an iPad's trackpad, the scroll bar) was put back, and Safari's own throw
// to the top after a live redraw, inside that scroll, kept.
test('in a browser: a hover redrawing a chart holds no scroll back; Safari\'s throw to the top inside one is put back', async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    body { margin: 0; height: 100vh; }
    dialog { width: 600px; height: 700px; max-height: none; margin: auto; padding: 0 16px; overflow-y: auto; border: 0; box-sizing: border-box; }
    .row { height: 80px; border-bottom: 1px solid #ddd; }
    #chart { height: 90px; background: #eef; }
  </style></head><body>
  <dialog id="d"></dialog>
  <script type="module">
    const raw = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    globalThis.rawTop = (s, v) => raw.set.call(s, v);
    await import('/hold-place.mjs');
    const d = document.getElementById('d');
    const rows = n => Array.from({ length: n }, (_, k) => Object.assign(document.createElement('div'), { className: 'row', textContent: 'Row ' + k }));
    const at = Object.assign(document.createElement('small'), { textContent: '目前' });
    const chart = Object.assign(document.createElement('div'), { id: 'chart' });
    chart.addEventListener('pointermove', ev => at.replaceChildren(document.createTextNode('第' + Math.round(ev.offsetX) + '點'), Object.assign(document.createElement('span'), { textContent: '2–1' })));
    d.append(...rows(10), at, chart, ...rows(30));
    d.show();
    globalThis.ready = true;
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForFunction(() => globalThis.ready);
    // (Scrolled by the wheel, the chart in the middle of the view, settled.)
    await p.mouse.move(590, 400);
    const chart = await p.evaluate(() => {
      const d = document.getElementById('d');
      return document.getElementById('chart').getBoundingClientRect().top - d.getBoundingClientRect().top - 300;
    });
    await p.mouse.wheel(0, chart);
    await p.waitForTimeout(1200);
    const box = await p.evaluate(() => {
      const r = document.getElementById('chart').getBoundingClientRect();
      return { x: r.left, y: r.top + 45, w: r.width };
    });
    // (The wheel's scroll long over, then the pointer along the chart.)
    await p.waitForTimeout(1500);
    for (let i = 0; i < 20; i++) await p.mouse.move(box.x + (box.w * i) / 20, box.y);
    // A scroll the page doesn't hear start (no finger, no wheel), a frame at a time, right after.
    const after = await p.evaluate(async () => {
      const d = document.getElementById('d');
      const a = d.scrollTop;
      const seen = [];
      for (let k = 1; k <= 8; k++) {
        rawTop(d, a + k * 15);
        await new Promise(r => requestAnimationFrame(r));
        seen.push(d.scrollTop - a);
      }
      return seen;
    });
    assert.deepEqual(after, after.map((_, k) => (k + 1) * 15), 'the scroll after a hover goes where it was taken, never put back');
    // Inside that scroll, a live redraw and Safari's throw to the top in the same moment: put back.
    const thrown = await p.evaluate(async () => {
      const d = document.getElementById('d');
      const a = d.scrollTop;
      d.querySelector('.row').textContent = 'Row 0 again';
      rawTop(d, 0);
      await new Promise(r => setTimeout(r, 50));
      return { was: a, now: d.scrollTop };
    });
    assert.ok(thrown.was > 300, 'scrolled down first');
    assert.equal(thrown.now, thrown.was, 'Safari\'s throw to the top is put back');
  } finally {
    await browser?.close();
    server.close();
  }
});

// Jay 2026-11-20 (iPhone, an MLS game over): a swipe that starts on
// 勝率走勢 is a touch on the chart first (it shows the point under the
// finger) and the page's pan a moment later, when Safari cancels the touch
// and the chart lets go. The chart was held under the finger like a tapped
// button, and Safari's page had already begun to move: it snapped back, or
// to the top.
test('in a browser: a swipe that starts on a chart scrolls; the chart is never held under the finger', async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    body { margin: 0; height: 100vh; }
    dialog { width: 390px; height: 800px; max-height: none; margin: auto; padding: 0 16px; overflow-y: auto; border: 0; box-sizing: border-box; }
    .row { height: 80px; }
    #chart { height: 90px; touch-action: pan-y; }
  </style></head><body>
  <dialog id="d"></dialog>
  <script type="module">
    const raw = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    globalThis.rawTop = (s, v) => raw.set.call(s, v);
    await import('/hold-place.mjs');
    const d = document.getElementById('d');
    const rows = n => Array.from({ length: n }, (_, k) => Object.assign(document.createElement('div'), { className: 'row', textContent: 'Row ' + k }));
    const at = Object.assign(document.createElement('small'), { textContent: '目前' });
    const chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chart.id = 'chart';
    const say = w => at.replaceChildren(document.createTextNode(w));
    chart.addEventListener('pointerdown', () => say('第 3 節'));
    chart.addEventListener('pointercancel', () => say('目前'));
    d.append(...rows(10), at, chart, ...rows(30));
    d.show();
    globalThis.ready = true;
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForFunction(() => globalThis.ready);
    // Safari's order: the touch on the chart, the page already moving when the touch is cancelled.
    const r = await p.evaluate(async () => {
      const d = document.getElementById('d');
      const chart = document.getElementById('chart');
      rawTop(d, 500);
      await new Promise(r => setTimeout(r, 400));
      const fire = (type, Kind = Event, o = {}) => chart.dispatchEvent(new Kind(type, { bubbles: true, ...o }));
      fire('touchstart');
      fire('pointerdown', PointerEvent, { pointerType: 'touch', pointerId: 1 });
      await new Promise(r => requestAnimationFrame(r));
      rawTop(d, 512);
      fire('pointercancel', PointerEvent, { pointerType: 'touch', pointerId: 1 });
      await new Promise(r => requestAnimationFrame(r));
      const atCancel = d.scrollTop;
      rawTop(d, 530);
      await new Promise(r => requestAnimationFrame(r));
      fire('touchmove');
      document.querySelector('small').textContent = '目前 ';
      await new Promise(r => requestAnimationFrame(r));
      const after = d.scrollTop;
      fire('touchend');
      return { atCancel, after };
    });
    assert.equal(r.atCancel, 512, 'the page goes on where the swipe had it as the touch is cancelled');
    assert.equal(r.after, 530, 'and while the finger scrolls on');
  } finally {
    await browser?.close();
    server.close();
  }
});

// Jay 2026-11-21, iPhone: a sheet opened from far down 賽事 and closed again,
// and the page was its last card at the top and a screen of nothing under it.
// The page behind the sheet got shorter while it was open, and the room held
// at its end (kept so a redraw can't pull the reader up) outlived the sheet.
// Shut, nothing is under a finger on the page: the room it doesn't need goes.
test('in a browser: a page made shorter behind a sheet shows no empty room once the sheet shuts', async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    body { margin: 0; }
    .q-hold-room::after { content: ''; display: block; height: var(--q-hold-room, 0); }
    .row { height: 80px; border-bottom: 1px solid #ccc; }
    html:has(dialog[open]:modal), html:has(dialog[open]:modal) body { overflow: hidden; }
  </style></head><body><div id="list"></div>
  <script type="module">
    import '/hold-place.mjs';
    const list = document.getElementById('list');
    window.rows = (n, tag) => list.replaceChildren(...Array.from({ length: n }, (_, k) => Object.assign(document.createElement('div'), { className: 'row', textContent: tag + ' ' + k })));
    rows(40, 'Game');
    window.openSheet = () => { const d = document.createElement('dialog'); d.className = 'q-sheet'; d.textContent = 'sheet'; document.body.append(d); d.showModal(); return d; };
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForTimeout(200);
    await p.mouse.move(195, 400);
    await p.mouse.wheel(0, 2400);
    // (Well after the wheel: a redraw now is no one's.)
    await p.waitForTimeout(1500);
    await p.evaluate(() => (window.d = openSheet()));
    await p.waitForTimeout(100);
    // (Behind the sheet: the day drawn anew, fourteen games where forty were.)
    await p.evaluate(() => rows(14, 'Other'));
    await p.waitForTimeout(300);
    await p.evaluate(() => { d.addEventListener('close', () => d.remove()); d.close(); });
    await p.waitForTimeout(300);
    const blank = await p.evaluate(() => {
      const last = document.querySelector('#list > .row:last-child').getBoundingClientRect().bottom;
      return Math.round(innerHeight - Math.max(0, last));
    });
    assert.ok(blank < 2, `the screen under the page's last row is empty for ${blank}px`);
  } finally {
    await browser?.close();
    server.close();
  }
});

// Jay 2026-11-24 (iPhone, Sports): "every time I open a sport sheet and I scroll it
// still reset me back up … it only happen once". A first open's reads landed as the
// first fling ran, before the sheet was held (held once a scroll settles): Safari's
// throw to the top was let be. Caught from the first scroll now.
test("in a browser: a sheet's first scroll, a redraw landing in it and Safari's throw to the top: put back", async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    body { margin: 0; height: 100vh; }
    dialog { width: 390px; height: 700px; max-height: none; margin: auto; padding: 0 16px; overflow-y: auto; border: 0; box-sizing: border-box; }
    .row { height: 80px; border-bottom: 1px solid #ddd; }
  </style></head><body>
  <dialog id="d"></dialog>
  <script type="module">
    const raw = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    globalThis.rawTop = (s, v) => raw.set.call(s, v);
    await import('/hold-place.mjs');
    const d = document.getElementById('d');
    d.append(...Array.from({ length: 40 }, (_, k) => Object.assign(document.createElement('div'), { className: 'row', textContent: 'Row ' + k })));
    d.show();
    globalThis.ready = true;
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForFunction(() => globalThis.ready);
    const got = await p.evaluate(async () => {
      const d = document.getElementById('d');
      const frame = () => new Promise(r => requestAnimationFrame(r));
      // The first fling, a frame at a time, never settled.
      for (let k = 1; k <= 12; k++) (rawTop(d, k * 50), await frame());
      const was = d.scrollTop;
      // The game's read lands: a card drawn anew, and Safari throws the sheet to the top.
      d.children[2].replaceWith(Object.assign(document.createElement('div'), { className: 'row', textContent: 'Row 2, read' }));
      rawTop(d, 0);
      await new Promise(r => setTimeout(r, 50));
      return { was, now: d.scrollTop };
    });
    assert.equal(got.was, 600);
    assert.equal(got.now, got.was, 'put back where the fling had it');
  } finally {
    await browser?.close();
    server.close();
  }
});

// Jay 2026-12-31, a live game: "still jump the scroll after a few seconds in", "find the root cause".
// The keeper took a scroll for a tap: for 0.9 s after the finger lifted any change was the person's own
// and moved the page, and a live redraw waits for the scroll to end, so it came right then. Here the
// finger scrolls, lifts, and the redraw lands as scrollBusy says the page is still: what's read stays,
// drawn anew under the same title (a shape, then its numbers) or not, a sheet over it or not; so does a
// change that puts no node in (a line gone to two, a part opened by a class).
test('in a browser: a redraw right after a scroll, or a part grown in place, moves nothing being read', async t => {
  let chromium;
  try {
    ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'));
  } catch {
    return t.skip('no Playwright here');
  }
  const { createServer } = await import('node:http');
  const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
    * { overflow-anchor: none; }
    body { margin: 0; height: 100vh; }
    dialog { width: 390px; height: 800px; max-height: none; margin: auto; padding: 0; overflow-y: auto; border: 0; box-sizing: border-box; }
    .q-hold-room { padding-bottom: var(--q-hold-room, 0px); }
    .line { height: 40px; }
    .team { margin: 0; height: 40px; }
    .open { padding-top: 90px; }
  </style></head><body><dialog id="d"><div id="box"></div></dialog><dialog id="over"><div class="line">over</div></dialog>
  <script type="module">
    const raw = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    const kit = await import('/hold-place.mjs');
    const card = (title, lines, sub = '') => {
      const c = Object.assign(document.createElement('div'), { className: 'q-card' });
      c.innerHTML = '<div class="card-h"><span>' + title + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div><p class="team">示範隊</p>' + lines.map(x => '<div class="line">' + x + '</div>').join('');
      return c;
    };
    const fill = (w, n) => Array.from({ length: n }, () => w);
    const half = () => box.replaceChildren(card('比分', fill('分', 6)), card('比較', fill('口口', 12)), card('領先', fill('口口口', 14)), card('傷兵', fill('口', 10)), card('轉播', fill('台', 12)));
    // (Its cards still being read, as the kit's waiting() leaves them: inert, so nothing in them can be hit.)
    const wait_ = () => (half(), [...box.children].slice(1, 4).forEach(c => (c.inert = true)));
    const draws = {
      whole: () => box.replaceChildren(card('比分', fill('分', 7)), card('場上', fill('人', 12)), card('比較', fill('戰績', 10)), card('走勢', fill('線', 8)), card('領先', fill('得分王', 14), '例行賽'), card('傷兵', fill('名字', 4)), card('轉播', fill('台', 12))),
      text: () => (box.querySelector('.line').firstChild.nodeValue = '分', (box.querySelector('.line').style.height = '95px')),
      css: () => box.firstElementChild.classList.add('open')
    };
    const at = w => [...box.children].find(c => c.querySelector('span').textContent === w).getBoundingClientRect().top;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    globalThis.read = async (top, how, over, waits) => {
      waits ? wait_() : half();
      raw.set.call(d, 0);
      await wait(1200);
      const fire = (type, Kind = Event, o = {}) => box.dispatchEvent(new Kind(type, { bubbles: true, ...o }));
      fire('pointerdown', PointerEvent, { pointerType: 'touch', pointerId: 1 });
      fire('touchstart');
      raw.set.call(d, top / 2);
      fire('pointercancel', PointerEvent, { pointerType: 'touch', pointerId: 1 });
      await wait(30);
      raw.set.call(d, top);
      await wait(30);
      document.dispatchEvent(new Event('touchcancel'));
      if (over) document.getElementById('over').showModal();
      const lifted = Date.now();
      while (kit.scrollBusy()) await wait(20);
      // (The card under the view's upper third.)
      const word = [...box.children].find(c => c.getBoundingClientRect().bottom > d.getBoundingClientRect().top + 240).querySelector('span').textContent;
      const was = at(word);
      draws[how]();
      await wait(100);
      const now = at(word);
      if (over) document.getElementById('over').close();
      return { word, moved: Math.round(now - was), soon: Date.now() - lifted < 800, top: d.scrollTop };
    };
    d.showModal();
    globalThis.ready = true;
  </script></body></html>`;
  const server = createServer((req, res) => {
    if (req.url === '/hold-place.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(kit('hold-place.mjs'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise(r => server.listen(0, r));
  let browser;
  try {
    browser = await chromium.launch();
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.waitForFunction(() => globalThis.ready);
    for (const [top, how, over, waits] of [[300, 'whole'], [700, 'whole'], [860, 'whole'], [100_000, 'whole'], [300, 'text'], [700, 'css'], [700, 'whole', true], [700, 'whole', false, true]]) {
      const r = await p.evaluate(a => read(...a), [top, how, over, waits]);
      assert.equal(r.soon, true, 'drawn while the scroll had just ended');
      assert.equal(r.moved, 0, `${r.word} from ${top}, ${how}${over ? ', a sheet over it' : ''}${waits ? ', its card still being read' : ''}`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
});
