// The Orbit Pass sheet's first card on an iPhone (Jay 2026-12-10, a screenshot): once a pass has a
// name, the line under it (Orbit Pass · 帳號 … · 里程碑 …) was wider than the card, it never wrapped,
// and the list widened every row to it: the chevron and 今天還有 80 點 sat on the card's right edge,
// their padding cut off. Checked in a real page (Chromium) with the kit's own styles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const css = readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8');
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

test("the Pass sheet's first card: a long line under the name wraps, every row keeps its right padding", { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 600 } });
    // (The head's line as accountCard writes it: its parts joined by " · ", each kept whole.)
    await page.setContent(`<style>${css} body { margin: 0; padding: 0 24px; font-size: 17px; }</style>
      <div class="q-rows q-pass-group q-pass-me">
        <button class="q-cell chevron q-pass-head" type="button"><span class="q-pc-face" style="width:56px;height:56px;flex:none"></span>
          <span class="q-cell-text"><span class="q-ph-name"><strong>Jay</strong></span><small class="num">Orbit Pass · 帳號 C77DE5 · 里程碑 13/33</small></span></button>
        <button class="q-cell chevron" type="button"><span class="q-cell-icon"></span><span class="q-cell-text">名字<small>Jay</small></span></button>
        <div class="q-cell"><span class="q-cell-icon"></span><span class="q-cell-text">Orbit AI</span><span class="q-cell-value">今天還有 80 點</span></div>
      </div>`);
    const got = await page.evaluate(() => {
      const card = document.querySelector('.q-rows').getBoundingClientRect();
      const value = document.querySelector('.q-cell-value').getBoundingClientRect();
      const line = document.querySelector('.q-pass-head small').getBoundingClientRect();
      const rows = [...document.querySelectorAll('.q-cell')].map(r => Math.round(r.getBoundingClientRect().width));
      return { card: Math.round(card.width), right: card.right, value: value.right, line: line.right, rows };
    });
    assert.deepEqual(got.rows, [got.card, got.card, got.card], 'every row is the card wide');
    assert.ok(got.right - got.value >= 15.5, `今天還有 80 點 keeps its 16 px from the card's edge (${(got.right - got.value).toFixed(1)})`);
    assert.ok(got.line <= got.right - 16, 'the line under the name stays inside the row');
  } finally {
    await browser.close();
  }
});
