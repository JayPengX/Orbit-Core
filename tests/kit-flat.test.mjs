// Adaptive's flat look (Jay 12-17: "glassy is a bit out of fashion"; then the
// Sports 下一場 card "lost its background" in dark). Every card is one opaque
// fill, light and dark, set by the system or by the person; nothing floating
// blurs what is behind it; the days sit in a flat track, the chosen one a solid tile; only a primary button keeps a raised edge.
// Drawn in a real page (Chromium) with the kit's stylesheet and Sports' look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

const kit = readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8');
const look = new URL('../../Orbit-Sports/public/look.css', import.meta.url);

test('Adaptive cards are opaque and flat, toasts never blur, primary buttons keep an edge', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [scheme, theme] of [['dark', 'dark'], ['dark', null], ['light', 'light'], ['light', null]]) {
      const page = await browser.newPage({ colorScheme: scheme });
      await page.setContent(`<!doctype html><html lang="zh-Hant" data-app="match" data-look="native"${theme ? ` data-theme="${theme}"` : ''}><body>
        <button class="q-hero-card hero-game"><div class="hc-side" style="--tc:#c8102e">湖人</div></button>
        <div class="q-card">卡</div><div class="q-band" style="--band:#1d428a">線</div>
        <dialog class="q-sheet" open><div class="q-card">卡</div></dialog>
        <div class="q-toast">好</div><nav class="q-tabbar"></nav><div class="q-day-bar"><div class="q-day-strip-wrap"><div class="q-chips q-day-strip"><button class="q-chip day" aria-pressed="true"><span>明天</span><small>12/18</small></button></div></div></div><button class="q-btn primary">記一筆</button><button class="q-btn">取消</button></body></html>`);
      await page.addStyleTag({ content: kit });
      if (existsSync(look)) await page.addStyleTag({ content: readFileSync(look, 'utf8') });
      const got = await page.evaluate(() => {
        const st = s => getComputedStyle(document.querySelector(s));
        const card = s => ({ color: st(s).backgroundColor, image: st(s).backgroundImage });
        return {
          hero: card('.hero-game'), card: card('body > .q-card'), onSheet: card('.q-sheet .q-card'),
          side: card('.hc-side'), track: card('.q-day-strip-wrap'), day: card('.q-chip.day'), band: card('.q-band'),
          toast: st('.q-toast').backdropFilter, cardEdge: st('body > .q-card').boxShadow, heroEdge: st('.hero-game').boxShadow, tabbar: st('.q-tabbar').backdropFilter, primary: st('.q-btn.primary').boxShadow, plain: st('.q-btn:not(.primary)').boxShadow
        };
      });
      const where = `${scheme}, theme ${theme || 'from the system'}`;
      for (const k of ['hero', 'card', 'onSheet', 'side', 'band', 'track', 'day']) {
        assert.equal(got[k].image, 'none', `${k} is one flat colour (${where})`);
        assert.match(got[k].color, /^(rgb\([^/]*\)|color\(srgb [\d. ]+\))$/, `${k} has an opaque fill, not ${got[k].color} (${where})`);
      }
      if (scheme === 'dark') assert.notEqual(got.onSheet.color, got.card.color, `in dark a card on a sheet is a shade lighter (${where})`);
      assert.equal(got.cardEdge, 'none', `a card has no rim or glow (${where})`);
      assert.equal(got.heroEdge, 'none', `the lead card has no rim or glow (${where})`);
      assert.equal(got.tabbar, 'none', `the tab bar does not blur (${where})`);
      assert.equal(got.toast, 'none', `a toast does not blur (${where})`);
      assert.notEqual(got.primary, 'none', `a primary button keeps its edge (${where})`);
      assert.equal(got.plain, 'none', `a plain button is flat (${where})`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
