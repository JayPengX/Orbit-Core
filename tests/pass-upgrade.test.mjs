// The security audit (2026-12-01): accounts made before 2026-10-27 kept the pass's plain SHA-256 as
// their id. A copy of the database (or a nightly backup) was enough to try every 10-character pass
// against them, about a day on one GPU, and with the pass found, open their locked data. As the pass
// signs in, the account moves to the new kind of id (peppered, slow) with everything it holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wholeWorker as setup } from './whole-worker.mjs';
import { passKey, emptyWallet } from '../eco.js';
import { sha256Hex } from '../http.js';

const PASS = 'ABCDEFGH23';
async function oldAccount(t, extra = {}) {
  // (The store's tables, made by its first use.)
  await t.admin('issue', { count: 1 });
  const old = await sha256Hex(PASS);
  const now = Date.now();
  const wallet = { ...emptyWallet(now - 90 * 86_400_000), v2: now - 90 * 86_400_000, apps: { stock: { first: now - 1e9, last: now - 1e6 } }, sec: { gen: 2, ai: { n: 3, per: 'day' } }, ...extra };
  await t.put('eco-wallets', old, JSON.stringify(wallet));
  await t.put('orbit-law', old, 'e1:vaultid:iv:sealed-law-data');
  await t.put('stock-fills', old, JSON.stringify({ v: 2, fills: { o1: { quote: 7, t: Date.now() } }, open: {}, plans: {}, cancelled: {} }));
  await t.put('eco-now', `${old}_law`, JSON.stringify({ k: { v: 1, at: now } }));
  return old;
}

test('a pass signing in to an old kind of id moves the account to the new kind, with everything in it', async () => {
  const t = setup();
  const old = await oldAccount(t);
  const fresh = await passKey(t.env, PASS);
  assert.notEqual(fresh, old);
  const r = await t.eco({ op: 'login', passcode: PASS, app: 'law' });
  assert.equal(r.status, 200);
  assert.equal(await t.idOf(r.data.token), fresh);
  assert.equal(r.data.payload, 'e1:vaultid:iv:sealed-law-data', 'its data came along');
  assert.equal(r.data.ai.n, 3, 'its own AI quota came along');
  assert.equal(JSON.parse(await t.doc('stock-fills', fresh)).fills.o1.quote, 7);
  assert.ok(await t.doc('eco-now', `${fresh}_law`));
  // (Nothing left under the id a database copy could crack, kept versions included.)
  for (const coll of ['eco-wallets', 'orbit-law', 'stock-fills']) assert.equal(await t.doc(coll, old), null, coll);
  assert.equal((await t.sql('SELECT COUNT(*) AS n FROM docs WHERE id = ? OR id LIKE ?', old, `${old}\\_%`).first()).n, 0);
  assert.equal((await t.sql('SELECT COUNT(*) AS n FROM history WHERE id = ?', old).first()).n, 0);
  // The same pass again: the same account, nothing moved twice.
  const again = await t.eco({ op: 'login', passcode: PASS, app: 'law' });
  assert.equal(again.status, 200);
  assert.equal(await t.idOf(again.data.token), fresh);
});

test('an upgrade stopped part way is finished by the next sign-in; a pass still to be replaced stays so', async () => {
  const t = setup();
  const old = await oldAccount(t, { sec: { level: 'free', gen: 3, fresh: true, by: 'up', taken: Date.now() - 5_000 } });
  const fresh = await passKey(t.env, PASS);
  // (The copy made before it stopped: the wallet at the new id, the old one still standing.)
  await t.put('eco-wallets', fresh, JSON.stringify({ ...emptyWallet(1), sec: { level: 'free', gen: 3, fresh: true, rot: 'up' } }));
  const r = await t.eco({ op: 'login', passcode: PASS, app: 'law' });
  assert.equal(r.status, 200);
  assert.equal(await t.idOf(r.data.token), fresh);
  assert.equal(r.data.fresh, true, 'a handed-over pass is still replaced first');
  assert.equal(await t.doc('eco-wallets', old), null);
  assert.equal(await t.doc('orbit-law', fresh), 'e1:vaultid:iv:sealed-law-data');
});
