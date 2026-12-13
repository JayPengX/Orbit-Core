// Names fitted together (.q-fit-same) are one size: the size the longest that fits at 72% fits at,
// and one too long for 72% wraps at that size, never all made small for it (Jay 2026-12-14, 奪冠機率 at 320: 巴塞隆納 shrunk small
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
  const got = await p.evaluate(() => [...document.querySelectorAll('.q-fit-wrap')].map(n => ({ t: n.textContent.replace(/\u200b/g, ''), size: parseFloat(getComputedStyle(n).fontSize), wrapped: n.classList.contains('q-wrapped'), cut: n.scrollWidth > n.clientWidth + 1 })));
  await p.close();
  return got;
}

test('names fitted together are one size; one too long for 72% wraps at it, one with no word to wrap at is made smaller instead', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    // Room for 5 characters at 18px: 巴黎聖日耳曼 fits at 15px, all six at that size.
    const a = await fitted(browser, box(['巴塞隆納', '皇家馬德里', '巴黎聖日耳曼', '曼城'], 92));
    assert.equal(new Set(a.map(x => x.size)).size, 1, `one size: ${JSON.stringify(a)}`);
    assert.ok(a[0].size < 18 && a[0].size >= 18 * 0.72, 'shrunk to the longest, no further');
    assert.ok(a.every(x => !x.wrapped && !x.cut), 'all on one line, whole');
    // Room for 3 at 18px: 巴塞隆納 fits at 78%, the two longer don't at 72% and wrap, every name at 78%.
    const b = await fitted(browser, box(['巴塞隆納', '皇家馬德里', '巴黎聖日耳曼', '曼城'], 56));
    assert.equal(new Set(b.map(x => x.size)).size, 1, `one size: ${JSON.stringify(b)}`);
    assert.ok(b[0].size > 18 * 0.74 && b[0].size < 18 * 0.8, `巴塞隆納's size, not 72%: ${b[0].size}`);
    assert.deepEqual(b.filter(x => x.wrapped).map(x => x.t), ['皇家馬德里', '巴黎聖日耳曼']);
    // A floor of its own (data-fit-min 0.9): the names near full size, the ones needing less wrap at it.
    const words = ['巴塞隆納', '皇家\u200b馬德里', '巴黎\u200b聖日耳曼', '曼城'];
    const c = await fitted(browser, box(words, 70).replace('class="q-fit-same"', 'class="q-fit-same" data-fit-min="0.9"'));
    assert.equal(new Set(c.map(x => x.size)).size, 1, `one size: ${JSON.stringify(c)}`);
    assert.ok(c[0].size >= 18 * 0.9 - 0.1, `no smaller than 90%: ${c[0].size}`);
    assert.deepEqual(c.filter(x => x.wrapped).map(x => x.t), ['皇家馬德里', '巴黎聖日耳曼'], JSON.stringify(c));
    assert.ok(c.every(x => !x.cut));
    // A name with no word to wrap at (巴塞隆納) needing less than the floor: all made that small, never split mid-word.
    const d = await fitted(browser, box(words, 64).replace('class="q-fit-same"', 'class="q-fit-same" data-fit-min="0.9"'));
    assert.equal(new Set(d.map(x => x.size)).size, 1, `one size: ${JSON.stringify(d)}`);
    assert.ok(d[0].size < 18 * 0.9 && d[0].size > 18 * 0.8, `巴塞隆納's own size: ${d[0].size}`);
    assert.deepEqual(d.filter(x => x.wrapped).map(x => x.t), ['皇家馬德里', '巴黎聖日耳曼']);
    assert.ok(d.every(x => !x.cut));
  } finally {
    await browser.close();
  }
});
