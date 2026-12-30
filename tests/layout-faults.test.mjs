// The layout check (tools/layout-faults.mjs) on made-up pages: a computer's
// page in a narrow band, or with one half empty, fails; two full columns, a
// row of cards cut by its scroller and any phone pass; in a wide sheet, a
// lone card shrunk to its content fails. And a dashboard's own faults (Jay
// 2026-12-29): thin columns, one ending far above the next, a row of cards cut
// by its column, words over an icon, a wide card with one short line, the
// first line against the top. Chromium, where one is here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { layoutFaults } from '../tools/layout-faults.mjs';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

const lines = n => Array.from({ length: n }, (_, i) => `<p>第 ${i + 1} 行，一些字</p>`).join('');
const frame = body => `<!doctype html><html class="q-tabrail q-desk"><body style="margin:0;font:16px/24px sans-serif">
<nav id="tabs" style="position:fixed;left:0;top:0;bottom:0;width:224px"><button>今天</button></nav>
<main style="margin-left:240px;padding:20px 16px 0">${body}</main></body></html>`;
const two = (l, r) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px"><div>${l}</div><div>${r}</div></div>`;
const col = n => `<div style="background:#333;min-width:0">${lines(n)}</div>`;
const board = (n, cols) => `<div class="q-board-cols" style="display:grid;align-items:start;grid-template-columns:repeat(${n},minmax(0,1fr));gap:16px">${cols.join('')}</div>`;
const PAGES = {
  boardGood: [frame(board(2, [col(20), col(19)])), []],
  thin: [frame(board(4, [col(20), col(20), col(20), col(20)])), ['narrow column']],
  uneven: [frame(board(2, [col(24), col(12)])), ['uneven']],
  cutRow: [frame(board(2, [`<div style="background:#333;min-width:0"><p>這幾小時</p><div style="display:flex;gap:8px;overflow-x:auto">${'<div style="flex:0 0 150px;height:90px;background:#555">卡片</div>'.repeat(6)}</div>${lines(17)}</div>`, col(20)])), ['cut row']],
  overIcon: [frame(`<p style="display:flex;width:60px;white-space:nowrap"><span style="flex:0 0 40px;min-width:0">日出 06:38</span><svg width="20" height="20" style="flex:none;background:#555"></svg></p>${two(lines(20), lines(20))}`), ['over an icon']],
  emptyCard: [frame(`<p></p><div style="background:#333;padding:16px"><b>總資產</b><p>100</p></div>${two(lines(20), lines(20))}`), ['empty card']],
  atTop: [frame(`<h2 style="margin:-20px 0 0">今天</h2>${two(lines(30), lines(30))}`), ['against the top']],
  good: [frame(two(lines(30), lines(30))), []],
  narrow: [frame(`<div style="max-width:480px;margin:0 auto">${lines(40)}</div>`), ['narrow']],
  halfEmpty: [frame(two(lines(40), '<p>一行</p>')), ['half empty']],
  // (A row of cards sliding sideways: the ones past its edge aren't drawn.)
  scroller: [frame(`<div style="max-width:480px;margin:0 auto;overflow-x:auto;white-space:nowrap">${'<span style="display:inline-block;width:300px">卡片</span>'.repeat(10)}</div>${'<div style="max-width:480px;margin:0 auto">' + lines(30) + '</div>'}`), ['narrow']],
  // (A wide sheet: a lone card shrunk to what it holds fails; two full columns pass.)
  sheetLone: [frame(lines(30)) + `<dialog class="q-sheet q-sheet-wide" open style="position:fixed;inset:40px 0 0;width:1000px;margin:0 auto;padding:16px"><div class="q-sheet-head"><h2>球隊</h2><button>✕</button></div><div style="display:grid;justify-items:start"><div style="background:#333;padding:16px">${lines(8)}</div></div></dialog>`, ['narrow']],
  sheetFull: [frame(lines(30)) + `<dialog class="q-sheet q-sheet-wide" open style="position:fixed;inset:40px 0 0;width:1000px;margin:0 auto;padding:16px"><div class="q-sheet-head"><h2>球隊</h2><button>✕</button></div>${two(`<div style="background:#333">${lines(12)}</div>`, `<div style="background:#333">${lines(12)}</div>`)}</dialog>`, []],
};

test('the layout check fails a narrow band and an empty half, passes full columns and phones', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    for (const [name, [html, want]] of Object.entries(PAGES)) {
      await page.setContent(html);
      const got = (await page.evaluate(layoutFaults)).map(f => f.split(':')[0]);
      assert.deepEqual(got, want, name);
    }
    // A phone on its side: what's read starts high, nothing over anything.
    await page.setViewportSize({ width: 852, height: 393 });
    const side = body => `<!doctype html><html class="q-tabrail"><body style="margin:0;font:16px/24px sans-serif"><nav id="tabs" style="position:fixed;left:0;top:0;width:80px"><button>今天</button></nav><main style="margin-left:90px">${body}</main></body></html>`;
    for (const [name, [html, want]] of Object.entries({
      sideGood: [side(`<h1 style="margin:0">立法</h1><p>第一行</p>${lines(20)}`), []],
      late: [side(`<h1 style="margin:0;height:60px">立法</h1><div class="q-seg" style="height:70px">立法院 地方</div>${lines(20)}`), ['late start']],
      over: [side(`<div style="position:relative;height:60px"><b style="font:700 60px/60px sans-serif">19°</b><small style="position:absolute;left:20px;top:20px">最高 23°</small></div>${lines(20)}`), ['words over words']],
      tall: [side(`<div class="q-hero-card" style="height:420px">今天的字</div>`), ['taller than the screen']],
      covered: [side(`${lines(4)}<button style="display:block">看全文</button><div style="position:fixed;left:90px;top:160px;width:300px;height:80px">上一則</div>`), ['covered']]
    })) {
      await page.setContent(html);
      assert.deepEqual((await page.evaluate(layoutFaults)).map(f => f.split(':')[0]), want, name);
    }
    // A phone: never.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setContent(frame(`<div style="max-width:120px">${lines(30)}</div>`));
    assert.deepEqual(await page.evaluate(layoutFaults), []);
  } finally {
    await browser.close();
  }
});
