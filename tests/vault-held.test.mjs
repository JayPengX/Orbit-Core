// The security audit (2026-12-01): the admin panel's 找回帳戶 device code signed a person in and
// handed the device the account's data key with it (vault-key), so anyone who talked the owner of
// Orbit into a code (I lost my pass, my account is …) read that person's data. Now the account's key is
// held: the code's session (and a pass it makes) gets the account, never the key, until its owner
// proves it theirs: a device still holding the key, or the recovery email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wholeWorker } from './whole-worker.mjs';
import { sealText, releaseHold, publicWallet } from '../eco.js';

const VAULT = { v: 1, id: 'vaultAAAAAAA', rounds: 600000, salt: 'c2FsdHNhbHRzYWx0c2FsdA', iv: 'aXZpdml2aXZpdml2', pass: 'd3JhcHBlZGtleXdyYXBwZWRrZXl3cmFwcGVka2V5d3JhcHBlZGtleQ' };
const b64u = bytes => Buffer.from(bytes).toString('base64url');

async function lockedAccount(t) {
  const a = await t.account('vocab');
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const back = await t.eco({ op: 'refresh', refresh: a.refresh, app: 'vocab', claim: true });
  // The vault, made on the phone, with the Worker's recovery copy of its key.
  assert.equal((await t.eco({ op: 'vault', qt: back.data.token, passcode: a.passcode, vault: VAULT, key: b64u(raw) })).status, 200);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  assert.equal((await t.eco({ op: 'write', qt: back.data.token, payload: await sealText(key, VAULT.id, '{"words":["秘密"]}') }, 'vocab')).status, 200);
  return { a, raw: b64u(raw), token: back.data.token };
}

test("an admin panel's device code signs in to the account, never to its data; a device holding the key lifts it", async () => {
  const t = wholeWorker();
  const { a, raw, token } = await lockedAccount(t);
  // Before: a signed-in device of the account takes the key, nothing typed.
  assert.equal((await t.eco({ op: 'vault-key', qt: token })).data.key, raw);

  const { code } = (await t.admin('device-code', { wallet: a.id.slice(0, 8) })).data;
  const in1 = await t.eco({ op: 'pair-redeem', code, app: 'vocab' });
  assert.equal(in1.status, 200);
  assert.equal(in1.data.fresh, true, 'its pass replaced first, as a recovery email sign-in');
  assert.equal(in1.data.wallet.vault.held, true, 'the phones are told');
  const k1 = await t.eco({ op: 'vault-key', qt: in1.data.token });
  assert.equal(k1.status, 403);
  assert.equal(k1.data.error?.code ?? k1.data.code, 'ECO_VAULT_HELD');
  // The new pass it makes is no way around it.
  const rot = await t.eco({ op: 'rotate', qt: in1.data.token });
  assert.equal(rot.status, 200);
  assert.equal((await t.eco({ op: 'vault-key', qt: rot.data.token })).status, 403);
  // A key that opens nothing it locked: still held.
  assert.equal((await t.eco({ op: 'vault-escrow', qt: rot.data.token, key: b64u(crypto.getRandomValues(new Uint8Array(32))) })).status, 403);
  assert.equal((await t.eco({ op: 'vault-key', qt: rot.data.token })).status, 403);
  // Its owner's device, holding the key, proves it: every device opens again.
  const proof = await t.eco({ op: 'vault-escrow', qt: rot.data.token, key: raw });
  assert.equal(proof.status, 200);
  assert.equal(proof.data.vault.held, undefined);
  assert.equal((await t.eco({ op: 'vault-key', qt: rot.data.token })).data.key, raw);
});

test('the recovery email lifts a hold; a device code a person makes on their own phone holds nothing', async () => {
  const t = wholeWorker();
  const { a, raw, token } = await lockedAccount(t);
  const own = await t.eco({ op: 'pair-create', qt: token });
  const in2 = await t.eco({ op: 'pair-redeem', code: own.data.code, app: 'vocab' });
  assert.equal(in2.status, 200);
  assert.equal(in2.data.fresh, undefined);
  assert.equal((await t.eco({ op: 'vault-key', qt: in2.data.token })).data.key, raw);
  // (Held, then the recovery email's proof.)
  const w = JSON.parse(await t.doc('eco-wallets', a.id));
  await t.put('eco-wallets', a.id, JSON.stringify({ ...w, sec: { ...w.sec, held: 1 } }));
  assert.equal(publicWallet(JSON.parse(await t.doc('eco-wallets', a.id))).vault.held, true);
  assert.equal((await t.eco({ op: 'vault-key', qt: in2.data.token })).status, 403);
  await releaseHold(t.env, { fsGet: async (env, c, id) => ({ exists: true, payload: await t.doc(c, id), updateTime: (await t.sql('SELECT updated FROM docs WHERE coll = ? AND id = ?', c, id).first()).updated }), fsWrite: async (env, c, id, payload) => (await t.put(c, id, payload), { updateTime: 'x' }), now: () => Date.now() }, a.id);
  assert.equal((await t.eco({ op: 'vault-key', qt: in2.data.token })).data.key, raw);
});
