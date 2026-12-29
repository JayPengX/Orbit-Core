// The Orbit Pass sheet's head on an iPhone (Jay 2026-12-10, a screenshot): once a pass has a name,
// the line under it (帳號 … · 里程碑 …) was wider than the card, it never wrapped, and the list
// widened every row to it: the chevron and 今天還有 100 點 sat on the card's right edge, their padding
// cut off. Since 12-23 the head is the tab's hero over the rows (accountCard). Checked in a real
// page (Chromium) with the kit's own styles; the name and number are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const css = readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8');
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

test("the Pass sheet's head: a long name and line wrap inside it, every row keeps its right padding", { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 600 } });
    // (The head as accountCard writes it: the hero, its line's parts joined by " · ", each kept whole; then the rows.)
    await page.setContent(`<style>${css} body { margin: 0; padding: 0 24px; font-size: 17px; }</style>
      <button class="q-hero-card q-pass-head" type="button" style="--q-hc-b:#3634a3;--q-hc-a:#5e5ce6;--q-hc-on:#ffffff;--q-hc-lift:18%"><span class="q-pc-face"></span>
        <span class="q-ph-text"><span class="q-hc-eyebrow">Orbit Pass</span><strong class="q-ph-name">示範用的很長的名字</strong><small class="q-hc-sub num">帳號\u00a0012345 · 里程碑\u00a012/33</small></span><span class="q-ph-go"></span></button>
      <div class="q-rows q-pass-group q-pass-me">
        <button class="q-cell chevron" type="button"><span class="q-cell-icon"></span><span class="q-cell-text">名字<small>示範用的很長的名字</small></span></button>
        <div class="q-cell"><span class="q-cell-icon"></span><span class="q-cell-text">Orbit AI</span><span class="q-cell-value">今天還有 100 點</span></div>
      </div>`);
    const got = await page.evaluate(() => {
      const r = sel => document.querySelector(sel).getBoundingClientRect();
      const card = r('.q-rows');
      const rows = [...document.querySelectorAll('.q-cell')].map(x => Math.round(x.getBoundingClientRect().width));
      return { width: innerWidth, hero: r('.q-pass-head'), line: r('.q-pass-head small'), go: r('.q-ph-go'), card: Math.round(card.width), right: card.right, value: r('.q-cell-value').right, rows };
    });
    assert.ok(got.hero.right <= got.width - 23.5, `the head stays inside the page's margin (${got.hero.right} of ${got.width})`);
    assert.ok(got.line.right <= got.go.left, 'the line under the name wraps before the chevron');
    assert.deepEqual(got.rows, [got.card, got.card], 'every row is the card wide');
    assert.ok(got.right - got.value >= 15.5, `今天還有 100 點 keeps its 16 px from the card's edge (${(got.right - got.value).toFixed(1)})`);
  } finally {
    await browser.close();
  }
});
