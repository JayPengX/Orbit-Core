// Names fitted together (.q-fit-same) are one size: the size the longest fits at, down to 72%, and
// one still too long wraps at that size (Jay 2026-12-14, 奪冠機率 at 320: 巴塞隆納 shrunk small
// beside 皇家馬德里 wrapped at full size). Checked in a real page (Chromium) with the kit itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const kit = new URL('../kit/', import.meta.url);
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const box = (names, w) => `<div class="q-fit-same" style="display:grid;grid-template-columns:repeat(2,${w}px);gap:8px">${names.map(n => `<span class="q-fit-wrap" style="font:600 18px/22px system-ui">${n}</span>`).join('')}</div>`;
const html = body => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/kit/orbit.css"></head><body>${body}
<script type="module">import { fitNames } from '/kit/orbit.mjs'; fitNames(); window.fitted = true;</script></body></html>`;

async function fitted(browser, body) {
  const p = await browser.newPage({ viewport: { width: 390, height: 600 } });
  await p.route('http://t.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html(body) });
    try {
      return route.fulfill({ contentType: path.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(new URL(path.slice(5), kit)) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  await p.goto('http://t.test/');
  await p.waitForFunction(() => window.fitted, null, { timeout: 15_000 });
  const got = await p.evaluate(() => [...document.querySelectorAll('.q-fit-wrap')].map(n => ({ t: n.textContent, size: parseFloat(getComputedStyle(n).fontSize), wrapped: n.classList.contains('q-wrapped'), cut: n.scrollWidth > n.clientWidth + 1 })));
  await p.close();
  return got;
}

test('names fitted together are one size; one too long for 72% wraps at it', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    // Room for 5 characters at 18px: 巴黎聖日耳曼 fits at 15px, all six at that size.
    const a = await fitted(browser, box(['巴塞隆納', '皇家馬德里', '巴黎聖日耳曼', '曼城'], 92));
    assert.equal(new Set(a.map(x => x.size)).size, 1, `one size: ${JSON.stringify(a)}`);
    assert.ok(a[0].size < 18 && a[0].size >= 18 * 0.72, 'shrunk to the longest, no further');
    assert.ok(a.every(x => !x.wrapped && !x.cut), 'all on one line, whole');
    // Room for 3: 72% fits 4, so the longer ones wrap, every name the same 72% size.
    const b = await fitted(browser, box(['巴塞隆納', '皇家馬德里', '巴黎聖日耳曼', '曼城'], 56));
    assert.equal(new Set(b.map(x => x.size)).size, 1, `one size: ${JSON.stringify(b)}`);
    assert.ok(Math.abs(b[0].size - 18 * 0.72) < 0.2);
    assert.deepEqual(b.filter(x => x.wrapped).map(x => x.t), ['皇家馬德里', '巴黎聖日耳曼']);
  } finally {
    await browser.close();
  }
});
