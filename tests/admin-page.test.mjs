// The admin page's frame: its tabs and the 證券的錢 sheet (Jay 2026-11-06:
// 金流 is no tab of its own, it shows only Securities; no trace of a gone app).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../site/admin/index.html', import.meta.url), 'utf8');

test('使用: sign-in steps in words with their share of the screen shown; one error line a message, its apps under it', () => {
  const from = page.indexOf('const STEP_WORDS');
  const code = page.slice(from, page.indexOf('async function loadSources()'));
  const escHtml = x => String(x);
  const useName = a => ({ match: 'Sports', money: 'Money' })[a] || a;
  const { stepLines, errLines } = new Function('escHtml', 'useName', `${code}; return { stepLines, errLines };`)(escHtml, useName);
  const rows = [
    ['2026-11-20', 'match', 'step', 'pass:signin-shown', 10],
    ['2026-11-20', 'money', 'step', 'pass:signin-shown', 10],
    ['2026-11-21', 'match', 'step', 'pass:signin-ok', 15],
    ['2026-11-21', 'match', 'err', 'boom @app.js:#', 2],
    ['2026-11-21', 'money', 'err', 'boom @app.js:#', 3]
  ];
  const steps = stepLines(rows, '2026-11-01');
  assert.match(steps, /看到登入畫面<\/span><b>20/);
  assert.match(steps, /登入成功<\/span><b>15<small class="muted"> 75%/);
  const errs = errLines(rows, '2026-11-01');
  assert.equal(errs.match(/use-err/g).length, 1);
  assert.match(errs, /Money 3・Sports 2/);
  // (And the kit counts the steps it's named by.)
});

// The security audit (2026-12-01): the panel's sign-in rests only in its own tab (sessionStorage).
// Every app runs on this address; in localStorage it was there for any of their scripts to read.
test('admin: the sign-in is kept in the tab, never in localStorage; one kept there before moves once', () => {
  const code = page.match(/const store = \{[\s\S]*?\n\};/)?.[0];
  const box = () => {
    const m = new Map();
    return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k) };
  };
  const local = box();
  const tab = box();
  const store = new Function('localStorage', 'sessionStorage', 'KEY', `${code}\nreturn store;`)(local, tab, 'orbit.admin');
  local.setItem('orbit.admin', 'old.sign-in');
  assert.equal(store.get(), 'old.sign-in');
  assert.equal(local.getItem('orbit.admin'), null);
  store.set('new.sign-in');
  assert.equal(tab.getItem('orbit.admin'), 'new.sign-in');
  assert.equal(local.m.size, 0);
  store.set('');
  assert.equal(store.get(), '');
});

test('admin: every app the Pass keeps data for has its name and icon, side tools too (Jay 12-09: "admin panel doesn\'t support Apply"); only Orbit\'s apps get notices', async () => {
  const { ECO_APPS } = await import('../eco.js');
  const { BRANDS, SIDE_APPS } = await import('../kit/brand.mjs');
  const from = page.indexOf('const APPS = ');
  const { APPS, SIDE_ICONS, NOTICE_APPS } = new Function('SIDE_APPS', `${page.slice(from, page.indexOf('\n', page.indexOf('const NOTICE_APPS')))}; return { APPS, SIDE_ICONS, NOTICE_APPS };`)(SIDE_APPS);
  for (const app of Object.keys(ECO_APPS)) {
    assert.ok(APPS[app], `${app} named`);
    assert.ok(BRANDS[app] || SIDE_ICONS[app], `${app} has an icon`);
  }
  assert.ok(!NOTICE_APPS.includes('apply'));
  assert.ok(NOTICE_APPS.includes('news'));
});
