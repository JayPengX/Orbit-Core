// Every rule that sizes its words with a type token (--q-t-body …) gets that size (Jay 2026-12-11:
// 學校公告's AI line was body-sized, "low quality and legacy"). A token is a whole font (weight,
// size/line, face), so `font: 600 var(--q-t-body) / 1.3 …` or `font-size: var(--q-t-x)` is thrown
// away by the browser and the words take their parent's size. Each rule is applied in a real page
// (Chromium) inside a parent 99 px tall: none may come out 99 px. The kit's always; each app's
// stylesheets when its repo is checked out beside this one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const core = new URL('../', import.meta.url);
const cssIn = dir => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(n => {
    const p = new URL(n, dir);
    if (/^(node_modules|dist|demo|data)$/.test(n)) return [];
    if (statSync(p).isDirectory()) return cssIn(new URL(`${n}/`, dir));
    return n.endsWith('.css') ? [p] : [];
  });
};
const sheets = [new URL('kit/orbit.css', core), ...['Class', 'Law', 'Money', 'News', 'Securities', 'Sports', 'Transit', 'Weather', 'Words', 'Beats'].flatMap(a => ['public/', 'css/', 'src/'].flatMap(d => cssIn(new URL(`../Orbit-${a}/${d}`, core))))];

test('every type token in a rule gives its size, never the parent’s', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body><div id="box" style="font-size:99px"></div></body></html>');
    // (The tokens themselves, as every app has them: the kit's stylesheet under all.)
    await page.addStyleTag({ content: readFileSync(new URL('kit/orbit.css', core), 'utf8') });
    const lost = [];
    for (const url of sheets) {
      const where = url.pathname.split('/').slice(-3).join('/');
      const bad = await page.evaluate(css => {
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        const box = document.getElementById('box');
        const out = [];
        const walk = rules => {
          for (const r of rules) {
            if (r.cssRules && !r.style) walk(r.cssRules);
            if (!r.style || !/font[^;]*var\(--q-t-/.test(r.style.cssText)) continue;
            const d = document.createElement('div');
            d.style.cssText = r.style.cssText;
            box.append(d);
            if (getComputedStyle(d).fontSize === '99px') out.push(r.selectorText);
            d.remove();
          }
        };
        walk(style.sheet.cssRules);
        style.remove();
        return out;
      }, readFileSync(url, 'utf8'));
      lost.push(...bad.map(s => `${where}: ${s}`));
    }
    assert.deepEqual(lost, []);
  } finally {
    await browser.close();
  }
});
