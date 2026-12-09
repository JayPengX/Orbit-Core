// 聯絡 Orbit's own notice (Jay 2026-12-09): Jay's answers have their own switch (NOTICE_KINDS.pass), the
// Worker sends one only when that switch is on (whichever app it was written from), and after a message
// goes out the phone is asked once, only when the answer wouldn't come as a notice now. 開啟 turns on that
// kind alone: with notices off till then, no app's own notices start arriving.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wanted } from '../push.js';
import { NOTICE_KINDS } from '../kit/notice-kinds.mjs';

const storage = map => ({ getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), key: i => [...map.keys()][i] ?? null, get length() { return map.size; } });
globalThis.localStorage = storage(new Map());
globalThis.sessionStorage = storage(new Map());
const kit = await import('../kit/orbit.mjs');

test('the Worker: Jay’s answer follows 聯絡 Orbit’s switch, not the app it was written from', () => {
  assert.equal(wanted({ on: true, off: ['match:all'] }, 'pass', { kind: 'reply' }), true, 'Sports off still gets Jay’s answer');
  assert.equal(wanted({ on: true, off: ['pass:reply'] }, 'pass', { kind: 'reply' }), false);
  assert.equal(wanted({ on: true, off: ['pass:all'] }, 'pass', { kind: 'reply' }), false);
  assert.equal(wanted({ on: false, off: [] }, 'pass', { kind: 'reply' }), false, 'notices off: nothing');
});

test('the kind is listed for the settings and the admin page', () => {
  assert.deepEqual(NOTICE_KINDS.pass.map(r => r[0]), ['reply']);
});

test('asked only when the answer wouldn’t come as a notice here', () => {
  const ask = (prefs, perm) => kit.replyNoticesWanted({ off: [], ...prefs }, perm);
  assert.equal(ask({ on: true }, 'granted'), false, 'already on: not asked');
  assert.equal(ask({ on: true, off: ['pass:reply'] }, 'granted'), true, 'its own switch off');
  assert.equal(ask({ on: true, off: ['match:all'] }, 'granted'), false, 'another app off changes nothing');
  assert.equal(ask({}, 'default'), true, 'never turned on');
  assert.equal(ask({ on: true }, 'default'), true, 'on for the pass, not allowed on this device yet');
  assert.equal(ask({ on: false }, 'granted'), true);
  assert.equal(ask({}, 'denied'), false, 'blocked in the phone’s settings: no point asking');
  assert.equal(ask({}, undefined), false, 'no notices in this browser');
});

test('開啟 turns on that one kind; with notices off, every app’s own stay off', () => {
  const apps = ['match', 'weather'];
  const fromOff = kit.replyNoticesOn({ on: false, off: ['pass:reply', 'weather:rain'] }, apps);
  assert.equal(fromOff.on, true);
  assert.deepEqual([...fromOff.off].sort(), ['match:all', 'weather:all', 'weather:rain']);
  assert.equal(wanted(fromOff, 'pass', { kind: 'reply' }), true);
  assert.equal(wanted(fromOff, 'match', { kind: 'start' }), false, 'a game start doesn’t start arriving');
  const fromOn = kit.replyNoticesOn({ on: true, off: ['pass:all', 'weather:rain'] }, apps);
  assert.deepEqual(fromOn.off, ['weather:rain'], 'already on: the rest left as they were');
});
