// The guide (kit coach.mjs): every app's steps say something in both
// languages, each points at one selector at most, the apps are ones with a
// guide in Help, and no step taps something that saves, buys or deletes
// (Jay 2026-11-19: a guide never changes anything; such a step is `show`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDES, hasGuide } from '../kit/coach.mjs';
import { HELP } from '../kit/help.mjs';

test('each guide: both languages, a selector or a line, an app with Help, nothing that writes tapped', () => {
  assert.ok(Object.keys(GUIDES).length > 0);
  for (const [app, steps] of Object.entries(GUIDES)) {
    assert.ok(HELP[app], `${app}: an app with a guide in Help`);
    assert.ok(hasGuide(app));
    assert.ok(steps.length >= 3 && steps.length <= 12, `${app}: ${steps.length} steps`);
    for (const s of steps) {
      assert.ok(Array.isArray(s.say) && s.say.length === 2 && s.say.every(w => typeof w === 'string' && w.trim()), `${app}: say in zh and en`);
      assert.ok(!(s.tap && s.show), `${app}: tap or show, not both`);
      if (s.tap) assert.doesNotMatch(s.tap, /(^|[^a-z-])(place|save|submit|delete|remove|buy|sell|confirm)([^a-z]|$)|\.primary/i, `${app}: ${s.tap} would change something; make it a show`);
    }
    assert.ok(!steps[0].tap, `${app}: opens on a line, before any tap`);
  }
});

// Jay 11-26: shown once a Pass. Jay 12-07: "make tour the first time someone use a app mandatory
// but the skip option still exist": no banner to answer, the guide itself starts, never over a sheet.
test('the guide runs by itself on an app’s first open, once a Pass, never over an open sheet', async () => {
  const { guideOffer } = await import('../kit/coach.mjs');
  const had = { document: globalThis.document, setTimeout: globalThis.setTimeout };
  let sheet = true;
  const later = [];
  globalThis.setTimeout = (f, ms) => (later.push(ms), 0);
  globalThis.document = { querySelector: sel => (sel === 'dialog[open]' && sheet ? {} : null), querySelectorAll: () => [], visibilityState: 'visible', createElement: () => ({ setAttribute() {}, append() {}, classList: { add() {} }, style: {} }) };
  try {
    const writes = [];
    const app = Object.keys(GUIDES)[0];
    const s = { app, wallet: { settings: {} }, lang: 'zh', write: async x => (writes.push(x), true) };
    assert.equal(guideOffer(s), false, 'a sheet open: waits');
    assert.equal(writes.length, 0);
    assert.equal(later.length, 1, 'and tries again');
    sheet = false;
    assert.equal(guideOffer(s), true, 'started, with no banner to answer first');
    const kept = writes.map(w => Object.values(w.wallet.settings)[0]?.value);
    assert.deepEqual(kept, ['offered']);
    // (Kept: never by itself again.)
    s.wallet.settings = writes[0].wallet.settings;
    assert.equal(guideOffer(s), false);
  } finally {
    globalThis.setTimeout = had.setTimeout;
    globalThis.document = had.document;
  }
});
