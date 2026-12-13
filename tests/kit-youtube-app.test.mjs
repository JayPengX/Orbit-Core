// A YouTube link tapped in a Home Screen app opens the YouTube app (Jay 2026-12-14: "it doesn't
// open the YouTube app anymore": iOS's own hand-off failed in the app, inside Orbit's frame or not),
// and the web page when the app doesn't open (none on the phone). The page as an iPhone's Home
// Screen app: navigator.standalone; the app opening is the page going hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const kit = new URL('../kit/', import.meta.url);
const VIDEO = 'https://www.youtube.com/watch?v=abc123';

async function tap({ opens }) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const asked = [];
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.hostname === 'www.youtube.com') return asked.push(u.href), route.fulfill({ contentType: 'text/html', body: '<title>YouTube</title>' });
      if (u.hostname !== 'kit.test') return route.fulfill({ status: 404, body: '' });
      if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><body><a id="v" href="${VIDEO}" target="_blank" rel="noopener">精華</a></body>` });
      const f = new URL(`.${u.pathname}`, kit);
      return existsSync(f) ? route.fulfill({ contentType: 'text/javascript', body: readFileSync(f, 'utf8') }) : route.fulfill({ status: 404, body: '' });
    });
    await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    const page = await context.newPage();
    await page.goto('http://kit.test/');
    await page.evaluate(() => import('/orbit.mjs'));
    await page.click('#v');
    // The YouTube app opening: this page goes to the background.
    if (opens)
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    await page.waitForTimeout(2500);
    return { asked };
  } finally {
    await browser.close();
  }
}

test('a YouTube link in a Home Screen app: the YouTube app; the web page only when it doesn’t open', { skip: !chromium && 'no browser here' }, async () => {
  const app = await tap({ opens: true });
  assert.deepEqual(app.asked, [], 'the app opened: no web page behind it');
  const none = await tap({ opens: false });
  assert.deepEqual(none.asked, [VIDEO], 'no app: the video’s web page');
});
