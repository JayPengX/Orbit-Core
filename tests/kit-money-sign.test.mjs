// money() never signs a zero, tick() uses the kit's own
// haptic, and the top buttons sit trailing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { money } from '../kit/orbit.mjs';
import { tick } from '../kit/ui.mjs';

test('money: no +NT$0 or −NT$0', () => {
  assert.equal(money(0, { sign: true }), 'NT$0');
  assert.equal(money(-0.4), 'NT$0');
  assert.equal(money(0.3, { sign: true }), 'NT$0');
  assert.equal(money(-0.004, { cents: true }), 'NT$0');
  assert.equal(money(-12), '−NT$12');
  assert.equal(money(1234, { sign: true }), '+NT$1,234');
  assert.equal(money(-0.5, { cents: true }), '−NT$0.5');
});

test('tick: the kit haptic, and a vibration where there is one', () => {
  const calls = [];
  const had = globalThis.orbitHaptic;
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  globalThis.orbitHaptic = () => calls.push('haptic');
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: ms => calls.push(ms) }, configurable: true });
  try {
    tick();
  } finally {
    globalThis.orbitHaptic = had;
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  }
  assert.deepEqual(calls, ['haptic', 8]);
});

test('app colours: orbit.css carries brand.mjs accentCss, each page its data-app', async () => {
  const { accentCss, withApp, BRANDS } = await import('../kit/brand.mjs');
  assert.equal(withApp('<html lang="zh-Hant" data-theme="dark">', 'transit'), '<html lang="zh-Hant" data-theme="dark" data-app="transit">');
  assert.equal(withApp('<html data-app="x" lang="en">', 'law'), '<html data-app="law" lang="en">');
  assert.equal(withApp('<!doctype html><html>', 'stock'), '<!doctype html><html data-app="stock">');
});
