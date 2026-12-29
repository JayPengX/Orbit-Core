// session-limits.js: a person using Orbit hard is never turned away, a runaway
// loop is, and no limit counts under another's name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LIMITS, MEASURED, overLimit } from '../session-limits.js';
import { minuteLeft, sessionLimited } from '../orbit-token.js';

const T = 1_800_000_000_000;

test('every limit is at least three times the busiest minute measured', () => {
  for (const [name, n] of Object.entries(MEASURED)) assert.ok(LIMITS[name] >= 3 * n, `${name}: ${LIMITS[name]} for ${n} asks`);
});

test('a busy minute of Sports leaves its own saves alone, and every app has its own refreshes', () => {
  for (let i = 0; i < MEASURED.data; i++) assert.equal(overLimit('data', 'one', { app: 'match', now: T }), false);
  assert.equal(overLimit('eco', 'one', { app: 'match', now: T }), false);
  for (const app of ['match', 'transit', 'weather', 'orbit', 'money', 'news', 'vocab', 'beats', 'law', 'stock']) for (let i = 0; i < 8; i++) assert.equal(overLimit('refresh', 'one', { app, now: T }), false);
});

test('a runaway loop is stopped, till the next minute', () => {
  for (const name of Object.keys(LIMITS)) {
    let hit = false;
    for (let i = 0; i <= LIMITS[name]; i++) hit = overLimit(name, 'loop', { now: T });
    assert.equal(hit, true, name);
    assert.equal(overLimit(name, 'loop', { now: T + 60_000 }), false, name);
  }
});

test('a refusal says how long till the minute turns', () => {
  const minute = Math.floor(T / 60_000) * 60_000;
  assert.equal(minuteLeft(minute), 60);
  assert.equal(minuteLeft(minute + 45_500), 15);
  assert.equal(minuteLeft(minute + 59_999), 1);
});

// (Two routes under one name share one count: Sports' reads used up its own saves' 90, 2026-12-29.)
test('no two limits count under one name', () => {
  const seen = new Map(Object.keys(LIMITS).map(name => [name, 'session-limits.js']));
  const root = new URL('../', import.meta.url);
  for (const file of readdirSync(root).filter(f => f.endsWith('.js')))
    for (const [, name] of readFileSync(new URL(file, root), 'utf8').matchAll(/sessionLimited\(`([\w-]+):/g)) {
      // (passkey.js's two halves of one sign-in are one count, on purpose.)
      assert.ok(!seen.has(name) || (name === 'pk' && seen.get(name) === file), `${name}: in ${seen.get(name)} and ${file}`);
      seen.set(name, file);
    }
  assert.equal(typeof sessionLimited, 'function');
});
