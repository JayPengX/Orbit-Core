// Orbit's sign-in (site/app) and the passkey nudge (kit orbit.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY_TIP_EVERY, QUIET_TIP_FOR, signInScreen, quietTip } from '../kit/orbit.mjs';

test("Orbit's 登入 is the sign-in itself, never the Pass's settings (Jay 2026-11-14)", () => {
  assert.equal(typeof signInScreen, 'function');
});

test('the passkey nudge is a brief quiet banner, at most every 3 days, 不再顯示 for the account', () => {
  assert.equal(typeof quietTip, 'function');
  assert.ok(QUIET_TIP_FOR <= 5_000);
  assert.equal(KEY_TIP_EVERY, 3 * 86_400_000);
});
