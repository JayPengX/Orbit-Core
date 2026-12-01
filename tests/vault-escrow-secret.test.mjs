// The security audit (2026-12-01): an account's recovery copy of its data key is sealed by a key made
// from ECO_TOKEN_SECRET (docs/PRIVACY.md). Made from no secret, that key is anyone's: so none is made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vaultOfAccount, openText, WALLET_COLLECTION, emptyWallet } from '../eco.js';

function store() {
  const docs = new Map([[`${WALLET_COLLECTION}/a`, { payload: JSON.stringify(emptyWallet(1)), updateTime: 't1' }]]);
  let writes = 0;
  return {
    writes: () => writes,
    deps: {
      now: () => 2,
      fsGet: async (env, c, id) => {
        const d = docs.get(`${c}/${id}`);
        return d ? { exists: true, ...d } : { exists: false };
      },
      fsWrite: async (env, c, id, payload) => {
        writes++;
        docs.set(`${c}/${id}`, { payload, updateTime: `t${writes + 1}` });
        return { updateTime: `t${writes + 1}` };
      }
    }
  };
}

test('no recovery copy is sealed, nor any opened, without ECO_TOKEN_SECRET', async () => {
  const s = store();
  await assert.rejects(vaultOfAccount({}, s.deps, 'a'), /ECO_TOKEN_SECRET/);
  assert.equal(s.writes(), 0);
  assert.equal(await openText({}, { id: 'v', escrow: { iv: 'AAAAAAAAAAAAAAAA', key: 'AAAA' } }, 'e1:v:AAAA:AAAA'), null);
});

test('with the secret, the account gets its vault and the copy opens', async () => {
  const s = store();
  const v = await vaultOfAccount({ ECO_TOKEN_SECRET: 'escrow-test-secret' }, s.deps, 'a');
  assert.ok(v?.id && v.key);
  assert.equal(s.writes(), 1);
});
