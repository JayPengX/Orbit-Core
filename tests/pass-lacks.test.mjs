// Every Orbit Pass has a name and an email (Jay 12-30): an older one is asked for what it is missing
// before an app opens, and a new one is made with both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passLacks } from '../kit/orbit.mjs';

test('what a pass is missing: its name always, its email only where mail can be sent', () => {
  assert.deepEqual(passLacks({ name: '小明', mail: { shown: 'd•••@example.com' } }, true), []);
  assert.deepEqual(passLacks({}, true), ['name', 'mail']);
  assert.deepEqual(passLacks({ name: '小明' }, true), ['mail']);
  assert.deepEqual(passLacks({ name: '小明' }, false), [], 'no mail to be sent today: never stuck at the door');
  assert.deepEqual(passLacks(null, true), [], 'offline, nothing known: the app opens');
});
