import test from 'node:test';
import assert from 'node:assert/strict';
import { startFreeWatch } from '../ops.js';

test("the free plans' watch is started on GitHub with the Actions token (GitHub's own timer ran none of 2026-11-13's first 6)", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => (calls.push([url, init.method, init.headers.Authorization, init.body]), new Response(null, { status: 204 }));
  assert.deepEqual(await startFreeWatch({ GH_ACTIONS_TOKEN: 't' }, fetchImpl), { started: true });
  assert.deepEqual(calls, [['https://api.github.com/repos/JayPengX/Orbit-Core/actions/workflows/free-watch.yml/dispatches', 'POST', 'Bearer t', '{"ref":"main"}']]);
  assert.deepEqual(await startFreeWatch({ GH_ACTIONS_TOKEN: 't' }, async () => new Response('', { status: 403 })), { failed: 'start: HTTP 403' });
  assert.deepEqual(await startFreeWatch({}), { off: 'no token' });
});

test("大學選系 is put live when its main has moved on, once for each main", async () => {
  const { startApplySite } = await import('../ops.js');
  const sha = 'a'.repeat(40), kept = {}, calls = [];
  const store = { read: async (env, k) => kept[k] ?? null, put: async (env, k, v) => { kept[k] = v; } };
  let started = 204;
  const fetchImpl = async (url, init = {}) => (calls.push([init.method || 'GET', url]), init.method ? new Response(null, { status: started }) : new Response(sha));
  const env = { GH_ACTIONS_TOKEN: 't' };
  started = 403;
  assert.deepEqual(await startApplySite(env, fetchImpl, store), { failed: 'start: HTTP 403' });
  started = 204;
  assert.deepEqual(await startApplySite(env, fetchImpl, store), { started: 'aaaaaaa' }, 'one that failed to start is started the next time');
  assert.deepEqual(calls.at(-1), ['POST', 'https://api.github.com/repos/JayPengX/Orbit-Core/actions/workflows/apply-site.yml/dispatches']);
  const n = calls.length;
  assert.deepEqual(await startApplySite(env, fetchImpl, store), { same: true });
  assert.equal(calls.length, n + 1, 'the same main: one read, nothing started');
  assert.deepEqual(await startApplySite({}, fetchImpl, store), { off: 'no token' });
});

test("the showcase's demos are looked at every hour of Taiwan's day, started on GitHub with look=true (its own hourly timer ran 2 or 3 of 14 a day)", async () => {
  const { startShowcaseLook } = await import('../ops.js');
  const calls = [];
  const fetchImpl = async (url, init) => (calls.push([url, init.method, init.body]), new Response(null, { status: 204 }));
  assert.deepEqual(await startShowcaseLook({ GH_ACTIONS_TOKEN: 't' }, fetchImpl), { started: true });
  assert.deepEqual(calls, [['https://api.github.com/repos/JayPengX/Orbit-Showcase/actions/workflows/deploy.yml/dispatches', 'POST', '{"ref":"main","inputs":{"look":"true"}}']]);
  assert.deepEqual(await startShowcaseLook({}), { off: 'no token' });
});
