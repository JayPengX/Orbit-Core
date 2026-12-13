// A logo that won't come and has nothing to stand in for it (a club's own league's badge beside its
// name, 葡超 第 8 名): the place left empty, never the word "null" (the DOM writes a null it's handed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

test('a logo that fails with no stand-in leaves nothing, a stand-in takes its place', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('http://kit.test/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
      if (path === '/logos.mjs') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL('../kit/logos.mjs', import.meta.url), 'utf8') });
      return route.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://kit.test/');
    const out = await page.evaluate(async () => {
      const { logoPicture } = await import('/logos.mjs');
      const none = document.createElement('span');
      const some = document.createElement('span');
      document.body.append(none, some);
      none.append(logoPicture('http://kit.test/a.png', null, 'league-img', () => null, { guess: true }));
      some.append(logoPicture('http://kit.test/b.png', null, 'league-img', () => Object.assign(document.createElement('i'), { textContent: 'S' }), { guess: true }));
      await new Promise(r => setTimeout(r, 1500));
      // Known bad now: drawn again, straight to its stand-in.
      const again = document.createElement('span');
      document.body.append(again);
      const p = logoPicture('http://kit.test/a.png', null, 'league-img', () => null, { guess: true });
      if (p) again.append(p);
      return { none: none.innerHTML, some: some.innerHTML, again: again.innerHTML };
    });
    assert.deepEqual(out, { none: '', some: '<i>S</i>', again: '' });
  } finally {
    await browser.close();
  }
});
