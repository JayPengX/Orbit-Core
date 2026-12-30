// The admin panel's words and sign-in (site/admin/, site/owner/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL(`../site/${f}`, import.meta.url), 'utf8');
// One function out of a page's module (its imports are the site's own addresses).
const pick = (code, from, to) => code.slice(code.indexOf(from), code.indexOf(to, code.indexOf(from)));

test('使用統計: sign-in steps in words with their share of the screen shown; one error line a message, its apps under it', () => {
  const code = pick(read('admin/use-words.mjs'), 'export const STEP_WORDS', '\n};\n').replace('export ', '') + '\n};\n' + pick(read('admin/use.mjs'), 'const ASKED', '// What of an app is used').replace(/export /g, '');
  const name = a => ({ match: 'Sports', money: 'Money' })[a] || a;
  const { stepRows, errRows } = new Function('appName', 'nf', `${code}; return { stepRows, errRows };`)(name, String);
  const rows = [
    ['2026-11-20', 'match', 'step', 'pass:signin-shown', 10],
    ['2026-11-20', 'money', 'step', 'pass:signin-shown', 10],
    ['2026-11-21', 'match', 'step', 'pass:signin-ok', 15],
    ['2026-11-21', 'match', 'err', 'boom @app.js:#', 2],
    ['2026-11-21', 'money', 'err', 'boom @app.js:#', 3],
    ['2026-11-21', 'money', 'errat', 'boom @app.js:#\nos:ios27', 3],
    ['2026-11-21', 'money', 'step', 'pass:name-asked', 4],
    ['2026-11-21', 'money', 'step', 'pass:name-ok', 3]
  ];
  const steps = stepRows(rows, '2026-11-01');
  assert.deepEqual(steps.map(s => [s.title, s.n, s.pct]), [['看到登入畫面', 20, null], ['登入成功', 15, 75], ['被問名字', 4, null], ['填了名字', 3, 75]]);
  const errs = errRows(rows, '2026-11-01', name);
  assert.equal(errs.length, 1);
  assert.match(JSON.stringify(errs[0]), /Money 3.*Sports 2/);
  assert.deepEqual(errs[0].on, [['系統', 'ios27 3']]);
});

// The security audit (2026-12-01): the panel's sign-in rests only in its own tab (sessionStorage).
// In localStorage it was there for any script of its address to read.
test('admin and mailbox: the sign-in is kept in the tab, never in localStorage', () => {
  const owner = read('owner/owner.mjs').replace(/^\s*\/\/.*$/gm, '');
  assert.match(owner, /sessionStorage\.setItem/);
  for (const [, key] of owner.matchAll(/localStorage\.setItem\(([^,]+),/g)) assert.doesNotMatch(key, /token|tok\b|\bk\b/i, `localStorage keeps ${key}`);
  for (const f of ['admin', 'core', 'today', 'accounts', 'system', 'settings', 'problems', 'use', 'export']) assert.doesNotMatch(read(`admin/${f}.mjs`), /localStorage/, f);
});

test('admin: every app the Pass keeps data for has its name and icon, side tools too (Jay 12-09: "admin panel doesn\'t support Apply")', async () => {
  const { ECO_APPS } = await import('../eco.js');
  const { BRANDS, SIDE_APPS } = await import('../kit/brand.mjs');
  const code = pick(read('admin/core.mjs'), 'const APPS =', '\n') + '\n' + pick(read('admin/core.mjs'), 'const PIC', '\n');
  const { APPS, PIC } = new Function('BRANDS', 'SIDE_APPS', 'appIcon', 'svgUrl', `${code}\nreturn { APPS, PIC };`)(BRANDS, SIDE_APPS, String, String);
  for (const app of Object.keys(ECO_APPS)) {
    assert.ok(APPS[app], `${app} named`);
    assert.ok(PIC[app], `${app} has an icon`);
  }
});
