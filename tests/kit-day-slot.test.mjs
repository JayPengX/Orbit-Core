// The chosen day always in one place on the strip (Jay 12-17: "sometimes the
// highlight is in the middle, sometimes the side"): the second chip, the day
// before beside it, whether it came by a tap, a swipe or 📅; the first chip
// only at the start of the days. Drawn in Chromium at an iPhone's width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const root = new URL('../', import.meta.url);

test('the chosen day sits in the same place however it was chosen', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 600 } });
    await page.route('http://kit.test/**', r => {
      const path = new URL(r.request().url()).pathname.slice(1) || 'index.html';
      if (path === 'index.html') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><html data-app="transit" data-look="native" lang="zh-Hant"><body style="margin:0;padding:0 16px"></body></html>' });
      try {
        return r.fulfill({ contentType: path.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(new URL(path, root)) });
      } catch {
        return r.fulfill({ status: 404, body: '' });
      }
    });
    await page.goto('http://kit.test/');
    await page.addStyleTag({ url: 'http://kit.test/kit/orbit.css' });
    const places = await page.evaluate(async () => {
      const ui = await import('/kit/ui.mjs');
      const days = ui.dayList('2026-12-17', '2027-01-10');
      const s = {};
      const settle = () => new Promise(r => setTimeout(r, 700));
      const draw = current => document.body.replaceChildren(ui.dayBar(s, { days, current, today: days[0], onPick: d => draw(d) }));
      const at = () => {
        const chip = s.row.querySelector('[aria-pressed="true"]');
        return Math.round(chip.getBoundingClientRect().left - s.row.getBoundingClientRect().left);
      };
      const out = {};
      draw(days[0]); await settle(); out.first = at();
      draw(days[3]); await settle(); out.swipe3 = at();
      draw(days[4]); await settle(); out.swipe4 = at();
      [...s.row.children][6].click(); await settle(); out.tap6 = at();
      [...s.row.children][7].click(); await settle(); out.tap7 = at();
      draw(days[12]); await settle(); out.picked12 = at();
      draw(days[1]); await settle(); out.back1 = at();
      out.step = Math.round(s.row.children[1].getBoundingClientRect().left - s.row.children[0].getBoundingClientRect().left);
      return out;
    });
    assert.equal(places.first, 0, 'the first day sits first');
    for (const k of ['swipe3', 'swipe4', 'tap6', 'tap7', 'picked12', 'back1']) assert.equal(places[k], places.step, `${k}: the chosen day is the second chip (${JSON.stringify(places)})`);
  } finally {
    await browser.close();
  }
});
