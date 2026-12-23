// Orbit's own page over an app (coming back to it on an iPad): the head, the
// app to pick up, the apps and 選擇這個 Orbit 裡的 App in one centred column
// (Jay 2026-12-10, iPad: the button sat off to the left, the apps' card wider
// than the rest). Checked in a real page (Chromium) where one is here, with
// the page's own styles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const html = readFileSync(new URL('../site/app/index.html', import.meta.url), 'utf8');
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

test('Orbit over an app on an iPad: one centred column, the button too', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    await page.setContent(`<style>${css}</style><div class="door over">
      <div class="door-head"><h1>Orbit</h1></div>
      <button class="q-hero-card door-hero" type="button">Sports</button>
      <section class="door-apps"><h2>App</h2><div class="door-grid"></div></section>
      <button class="door-edit" type="button">選擇這個 Orbit 裡的 App</button></div>`);
    const boxes = await page.$$eval('.door.over > *', els => els.map(e => [e.className, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right)]));
    const [, left, right] = boxes[0];
    assert.ok(Math.abs(left + right - 1180) <= 2, `the column is centred (${left}–${right})`);
    for (const [name, l, r] of boxes) assert.deepEqual([l, r], [left, right], `${name} lines up with the rest`);
  } finally {
    await browser.close();
  }
});
