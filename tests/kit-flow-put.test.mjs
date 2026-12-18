// A flow drawn again (a live game's sheet every few seconds): the parts that
// are the same stay where they are, never taken out and put back (each time,
// their fade played again and Safari's sheet jumped, Jay 12-18); a new part
// takes its old one's place, in its column. A phone's one column and an
// iPad's two. Chromium, where one is here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

const KIT = new URL('../kit/', import.meta.url).pathname;
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css' };
const PAGE = `<!doctype html><html lang="zh-Hant" data-look="native"><head><meta charset="utf-8"><link rel="stylesheet" href="/kit/orbit.css"></head>
<body style="margin:0"><div id="phone" style="width:390px"><div class="q-flow"></div></div><div id="ipad" style="width:900px"><div class="q-flow"></div></div>
<script type="module">
import { flowPut } from '/kit/ui.mjs';
const part = (id, h) => Object.assign(document.createElement('div'), { className: 'card', id, style: \`height:\${h}px\` });
globalThis.run = box => {
  const f = document.querySelector(box + ' .q-flow');
  const first = [part('a', 200), part('b', 120), part('c', 160), part('d', 140)];
  flowPut(f, first);
  const cols = () => [...f.children].map(c => [...c.children].map(n => n.id).join('') || c.id);
  const dealt = cols();
  const moved = [];
  const mo = new MutationObserver(ms => ms.forEach(m => m.removedNodes.forEach(n => moved.push(n.id || n.className))));
  mo.observe(f, { childList: true, subtree: true });
  flowPut(f, [...first]);
  const sameAgain = mo.takeRecords().flatMap(m => [...m.removedNodes]).map(n => n.id || n.className).concat(moved.splice(0));
  const b2 = part('b', 120);
  b2.dataset.v = '2';
  flowPut(f, [first[0], b2, first[2], first[3]]);
  const swapped = mo.takeRecords().flatMap(m => [...m.removedNodes]).map(n => n.id || n.className).concat(moved.splice(0));
  mo.disconnect();
  return { dealt, sameAgain, swapped, after: cols(), newIn: f.querySelector('#b')?.dataset.v || '' };
};
globalThis.ready = true;
</script></body></html>`;

test('a flow drawn again moves only what changed', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    const file = join(KIT, path.replace(/^\/kit\//, ''));
    if (!path.startsWith('/kit/') || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise(ok => server.listen(0, ok));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => globalThis.ready);
    for (const box of ['#phone', '#ipad']) {
      const got = await page.evaluate(b => globalThis.run(b), box);
      assert.deepEqual(got.sameAgain, [], `${box}: the same parts again moved ${got.sameAgain}`);
      assert.deepEqual(got.swapped, ['b'], `${box}: only the changed part goes`);
      assert.deepEqual(got.after, got.dealt, `${box}: every part where it was`);
      assert.equal(got.newIn, '2', `${box}: the new part in its place`);
    }
    const ipad = await page.evaluate(() => document.querySelectorAll('#ipad .q-flow-col').length);
    assert.equal(ipad, 2, 'the iPad box in two columns');
  } finally {
    await browser.close();
    server.close();
  }
});
