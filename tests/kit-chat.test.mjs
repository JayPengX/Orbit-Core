// Where an AI chat scrolls to (kit/ui.mjs chatTop, Jay 12-29: "too many weird empty scroll").
import test from 'node:test';
import assert from 'node:assert/strict';
import { chatTop } from '../kit/ui.mjs';

test('the question sent goes to the top of its box', () => {
  assert.equal(chatTop({ nodeTop: 500, boxTop: 100, scrollTop: 300, pad: 8, max: 2000 }), 692);
});

test('never past the end: a short answer has no empty room scrolled in under it', () => {
  assert.equal(chatTop({ nodeTop: 500, boxTop: 100, scrollTop: 0, pad: 8, max: 120 }), 120);
  assert.equal(chatTop({ nodeTop: 300, boxTop: 100, scrollTop: 0, pad: 8, max: 0 }), 0);
  assert.equal(chatTop({ nodeTop: 90, boxTop: 100, scrollTop: 0, pad: 8, max: -40 }), 0);
});
