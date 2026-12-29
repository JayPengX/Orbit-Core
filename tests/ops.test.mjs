// The proxy watching itself (ops.js): heartbeats, the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keptPut } from '../kept-store.js';
import { GH_KEEP } from '../github-keep.js';
import { beat, beats, systemReport, dataFolders } from '../ops.js';
import { fakeD1 } from './fake-d1.mjs';
import { memoryBucket } from './fixtures/bucket.mjs';

const fakeKv = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: async (k, o) => (m.has(k) ? (o?.type === 'json' || o === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => void m.set(k, v), delete: async k => void m.delete(k) };
};

test('heartbeats: one row a job; a failure counted in a row until it works again; the error passed on', async () => {
  const env = { STORE: fakeD1() };
  let t = 1000;
  const now = () => (t += 5);
  assert.deepEqual(await beat(env, 'settle', async () => ({ looked: 3 }), now), { looked: 3 });
  await assert.rejects(beat(env, 'kambi', async () => { throw new Error('kambi down'); }, now), /kambi down/);
  await beat(env, 'kambi', async () => ({ watch: { failed: 'x' } }), now);
  let rows = await beats(env);
  const k = rows.find(r => r.job === 'kambi');
  assert.equal(k.ok, false);
  assert.equal(k.fails, 2);
  assert.equal(k.okAt, null);
  assert.ok(rows.find(r => r.job === 'settle').ok);
  // A count of failures that is 0 is a clean run.
  await beat(env, 'kambi', async () => ({ watch: { checked: 1, failed: 0 } }), now);
  rows = await beats(env);
  assert.equal(rows.find(r => r.job === 'kambi').fails, 0);
  assert.ok(rows.find(r => r.job === 'kambi').okAt);
  // No store: the job still runs.
  assert.equal(await beat({}, 'x', async () => 7), 7);
});

test('the report: secrets and bindings set or not (never a value), R2 by folder, the store\'s counts', async () => {
  const DATA = memoryBucket();
  const enc = t => new TextEncoder().encode(t);
  await DATA.put('sports/mlb/2026.json', enc('x'.repeat(10)));
  await DATA.put('sports/nba/2026.json', enc('y'.repeat(5)));
  await DATA.put('where.json', enc('z'));
  const f = await dataFolders(DATA);
  assert.deepEqual([f.folders.sports.files, f.folders.sports.bytes, f.folders['(top)'].files], [2, 15, 1]);
  const env = { DATA, STORE: fakeD1(), GEMINI_API_KEY: 'secret-value', RATE_LIMIT_KV: fakeKv() };
  const r = await systemReport(env, { now: () => 5, fsGet: async () => ({ exists: false }), count: async () => ({ 'eco-wallets': 1 }) });
  assert.equal(r.secrets.GEMINI_API_KEY, true);
  assert.equal(r.secrets.CWA_KEY, false);
  assert.equal(r.bindings.STORE, true);
  assert.ok(!JSON.stringify(r).includes('secret-value'));
  assert.deepEqual(r.store, { 'eco-wallets': 1 });
  assert.equal(r.pace.pace, 0);
  // GitHub's token's end, as github-keep.js kept it (the free plans' watch prints it, for the dates Jay checks in on).
  assert.equal(r.github, null);
  await keptPut(env, GH_KEEP, { at: 4, tokenEnds: Date.parse('2027-03-01T12:00:00Z') }, 3600);
  const r2 = await systemReport(env, { now: () => 5, fsGet: async () => ({ exists: false }), count: async () => ({}) });
  assert.deepEqual(r2.github, { tokenEnds: Date.parse('2027-03-01T12:00:00Z'), at: 4, bad: null });
});

// Jay 11-26: 公車與鐵路時刻（每週）壞了, 16 days: the weekly build ran, but where.json, unchanged, isn't written
// again (only changed files are). Its age is read off index.json, the one file each run writes.
test("the weekly bus build's age is read off a file every run writes", async () => {
  const { SOURCES } = await import('../kit/sources.mjs');
  assert.equal(SOURCES.find(s => s.id === 'bus-build').fresh.r2, 'index.json');
});
