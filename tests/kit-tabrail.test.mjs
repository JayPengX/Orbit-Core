// The tab bar and the rail are the kit's alone, so all nine apps draw them
// alike (Jay 2026-11-06, an iPad: Law's side bar beside Sports' "shouldn't
// happen"; the Pass button smaller than the tabs). Four apps set no
// box-sizing and drew the bar 8 wider: the kit now sets its own, and no app's
// CSS may size, place or set the type of a tab bar part (its colours only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { frameFaults, appFrameFaults } from '../kit/frame-guard.mjs';
import { join } from 'node:path';

const css = readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = text => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));

// Jay 2026-11-06 (iPad: Law's 問法律 and Money's add as pills "ugly and fat"):
// the app's action is a circle everywhere, on the phone's bar and on the rail.
test('the app’s action is a true circle, on the bar and on the rail', () => {
  // (Nothing else gives it a width or height of its own; a computer's side bar,
  // q-desk, alone draws it as a labelled row, as its tabs.)
  const later = rules(css).filter(r => /\.q-tab-action(?![\w-])/.test(r.sel) && !/svg|::|:active|\[aria-pressed|q-desk/.test(r.sel) && r.sel !== '.q-tab-action' && r.sel !== 'html.q-tabrail .q-tab-action');
  for (const r of later) assert.doesNotMatch(r.body, /(?:^|[;\s])(?:width|height|border-radius):/, `${r.sel} reshapes the action`);
});

test("no app's CSS reshapes the tab bar or the rail (the apps checked out beside this one)", t => {
  const root = new URL('../../', import.meta.url).pathname;
  const apps = ['Orbit-Sports', 'Orbit-Transit', 'Orbit-Weather', 'Orbit-Class', 'Orbit-Money', 'Orbit-News', 'Orbit-Words', 'Orbit-Beats', 'Orbit-Law', 'Orbit-Securities'].filter(a => existsSync(join(root, a)));
  if (!apps.length) return t.skip('no app checked out beside this repo');
  const faults = apps.flatMap(a => appFrameFaults(join(root, a)).map(x => `${a}/${x}`));
  assert.deepEqual(faults, []);
});

test('the check itself: a size on a tab is caught, a colour is not', () => {
  assert.deepEqual(frameFaults('.q-tab-action { background: red; color: #000 } .q-tab-label { font-size: 13px }'), ['.q-tab-label { font-size }']);
  assert.deepEqual(frameFaults('html.q-tabrail .ot-map-panel { left: 0 }'), []);
});
