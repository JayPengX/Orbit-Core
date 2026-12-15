// A notice banner on a narrow iPhone (Jay 12-14: the Arsenal final's notice
// "just text wrap"): a team's name is never split over two lines; a long
// title wraps only at its spaces (兵工廠 擊敗 / 布倫特福德), its lines even.
// Drawn in a real page (Chromium) with the kit's stylesheet at 320 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

test('a notice banner never splits a name over two lines', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 600 } });
    await page.setContent('<!doctype html><html lang="zh-Hant"><body></body></html>');
    await page.addStyleTag({ content: readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8') });
    const split = await page.evaluate(() => {
      const cases = [
        ['Sports・布萊頓與霍夫阿爾比恩 擊敗 兵工廠', '2–1，PK 4–3 · 英足總盃 · 今日推薦'],
        ['Sports・兵工廠 擊敗 拜耳勒沃庫森', '3–2 · 歐冠 · 今日推薦'],
        ['兵工廠 與 托特納姆熱刺 平手', '1–1 · 英超']
      ];
      const bad = [];
      for (const [title, body] of cases) {
        const b = document.createElement('div');
        b.className = 'q-banner';
        b.innerHTML = '<img alt=""><div><strong></strong><span></span></div>';
        b.querySelector('strong').textContent = title;
        b.querySelector('span').textContent = body;
        document.body.replaceChildren(b);
        for (const el of b.querySelectorAll('strong, span')) {
          const text = el.firstChild;
          // Each word (between spaces): all its characters on one line.
          let at = 0;
          for (const word of el.textContent.split(' ')) {
            const tops = new Set();
            for (let i = 0; i < word.length; i++) {
              const r = document.createRange();
              r.setStart(text, at + i);
              r.setEnd(text, at + i + 1);
              tops.add(Math.round(r.getBoundingClientRect().top));
            }
            if (tops.size > 1) bad.push(word);
            at += word.length + 1;
          }
        }
      }
      return bad;
    });
    assert.deepEqual(split, []);
  } finally {
    await browser.close();
  }
});
