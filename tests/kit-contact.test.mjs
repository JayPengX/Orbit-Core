// 聯絡 Orbit (kit/contact.mjs) reads as a chat with Jay, not a form (Jay 12-08:
// the sheet and a conversation "ugly as fuck, need big improvement"): what it's
// about as three choices, the words and screenshots in one card, 送給 Jay at the
// sheet's foot, the closed conversations folded away; a conversation as bubbles
// by day, one speaker's run with one name and one time, Orbit's own chat bar
// (a camera where its mark sits) to answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { join, extname, dirname } from 'node:path';
import { shortWhen } from '../kit/contact.mjs';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('a conversation list says when as a phone does: the time today, 昨天, then the date', () => {
  const now = new Date(2026, 11, 8, 21, 0).getTime();
  assert.equal(shortWhen(new Date(2026, 11, 8, 9, 5).getTime(), false, now), '09:05');
  assert.equal(shortWhen(new Date(2026, 11, 7, 23, 0).getTime(), false, now), '昨天');
  assert.equal(shortWhen(new Date(2026, 11, 3, 8, 0).getTime(), false, now), '12/3');
  assert.match(shortWhen(new Date(2025, 11, 3, 8, 0).getTime(), false, now), /2025/);
});

const PAGE = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><script type="importmap">{"imports":{"#kit/":"/kit/"}}</script><link rel="stylesheet" href="/kit/orbit.css"></head><body><script type="module">
import { openContact } from '/kit/contact.mjs';
// (Noon today: "26 hours ago" is yesterday and "2 hours ago" today at any hour the tests run.)
const now = new Date().setHours(12, 0, 0, 0), H = 3600e3, M = 60e3;
const threads = [
  { id: 'a', kind: 'idea', subject: 'Sports：建議', state: 'closed', closedBy: 'me', last: now - 30 * H, unread: 0, msgs: [{ by: 'them', text: '每節比分', at: now - 50 * H }, { by: 'me', text: 'Ok', at: now - 31 * H }] },
  { id: 'b', kind: 'bug', subject: 'Transit：問題回報', state: 'answered', last: now - 2 * H, unread: 1, msgs: [
    { by: 'them', text: '到站時間不對', at: now - 26 * H, log: true },
    { by: 'me', text: '找到了：資料晚了 5 分鐘。', at: now - 2 * H },
    { by: 'me', text: '已經修好。', at: now - 2 * H + M }
  ] }
];
window.__sent = [];
const s = { lang: 'zh', app: 'sports', op: async (k, a) => (window.__sent.push(a), a.do === 'list' ? { threads } : { thread: threads[1] }) };
openContact(s, {});
</script></body></html>`;

test('聯絡 Orbit: choices, one card to write in, 送給 Jay at the foot; a conversation as a chat', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const srv = createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/') return r.writeHead(200, { 'content-type': 'text/html' }), r.end(PAGE);
    const f = join(ROOT, p);
    if (!f.startsWith(join(ROOT, 'kit')) || !existsSync(f)) return r.writeHead(404), r.end();
    r.writeHead(200, { 'content-type': { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[extname(f)] || 'application/octet-stream' });
    r.end(readFileSync(f));
  }).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.waitForSelector('.q-contact .q-contact-case');
    const main = await page.evaluate(() => {
      const d = document.querySelector('dialog.q-contact');
      return {
        kinds: [...d.querySelectorAll('.q-contact-kind')].map(b => b.getAttribute('aria-checked')),
        inCard: !!d.querySelector('.q-contact-compose textarea') && !!d.querySelector('.q-contact-compose .q-contact-add'),
        sendInFoot: !!d.querySelector('.q-sheet-foot .q-contact-send'),
        open: d.querySelectorAll('.q-contact-cases > .q-rows .q-contact-case').length,
        folded: d.querySelectorAll('details.q-contact-done:not([open]) .q-contact-case').length,
        dot: !!d.querySelector('.q-contact-case.new .q-contact-dot')
      };
    });
    assert.deepEqual(main, { kinds: ['true', 'false', 'false'], inCard: true, sendInFoot: true, open: 1, folded: 1, dot: true });
    // An idea: diagnostics off and the screenshot hint gone.
    await page.click('.q-contact-kind:nth-child(2)');
    assert.deepEqual(await page.evaluate(() => [document.querySelector('.q-contact-kind:nth-child(2)').getAttribute('aria-checked'), document.querySelector('.q-contact-log .q-switch').getAttribute('aria-checked'), document.querySelector('.q-contact-hint').hidden]), ['true', 'false', true]);

    // The open conversation: a day line per day, Orbit's two messages one run (one avatar, one name, one time).
    await page.click('.q-contact-case.new');
    await page.waitForSelector('.q-contact-case-sheet .q-contact-line');
    const chat = await page.evaluate(() => {
      const d = document.querySelector('dialog.q-contact-case-sheet');
      const send = d.querySelector('.q-contact-bar .q-ai-send');
      return {
        days: [...d.querySelectorAll('.q-contact-day')].map(x => x.textContent),
        lines: [...d.querySelectorAll('.q-contact-line')].map(l => (l.classList.contains('mine') ? 'mine' : 'orbit') + (l.classList.contains('first') ? '<' : '') + (l.classList.contains('last') ? '>' : '')),
        avatars: d.querySelectorAll('.q-contact-av:not(.gap)').length,
        names: d.querySelectorAll('.q-contact-who').length,
        times: d.querySelectorAll('.q-contact-meta').length,
        camLead: d.querySelector('.q-contact-bar')?.firstElementChild?.classList.contains('q-contact-cam'),
        aiMark: !!d.querySelector('.q-contact-bar .q-ai-mark'),
        sendOff: send.disabled,
        end: !!d.querySelector('.q-contact-msgs .q-contact-end')
      };
    });
    assert.deepEqual(chat, { days: ['昨天', '今天'], lines: ['mine<>', 'orbit<', 'orbit>'], avatars: 1, names: 1, times: 2, camLead: true, aiMark: false, sendOff: true, end: true });
    await page.fill('.q-contact-bar textarea', '好，謝謝');
    await page.click('.q-contact-bar .q-ai-send');
    await page.waitForFunction(() => window.__sent.some(a => a.do === 'send' && a.thread === 'b' && a.text === '好，謝謝'));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.close();
  }
});
