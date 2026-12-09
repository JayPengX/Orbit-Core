// The Pass's key (ECO_TOKEN_SECRET) never changes (HANDOFF.md §3.2). Jay 12-09: "I don't think I
// saved eco_token_secret anywhere else". A different value saved in GitHub by mistake used to go
// to the proxy on the next deploy and lock every account out: the deploy's own step, run here with
// a stand-in for Cloudflare's KV, keeps a fingerprint and never sends another value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const yml = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const stepOf = name => {
  const at = yml.indexOf(`- name: ${name}`);
  assert.ok(at > 0, name);
  const run = yml.slice(yml.indexOf('run: |\n', at) + 7);
  return run.split('\n').filter((l, i, a) => a.slice(0, i + 1).every(x => /^ {10}|^$/.test(x))).map(l => l.slice(10)).join('\n');
};

function run(secret, { kept = '', same = 'yes' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'eco-'));
  const kv = join(dir, 'kv');
  writeFileSync(kv, kept);
  // (curl: a GET prints what is kept, a PUT keeps its --data.)
  writeFileSync(join(dir, 'curl'), `#!/bin/sh\nput=0; data=''\nwhile [ $# -gt 0 ]; do case "$1" in -X) shift; [ "$1" = PUT ] && put=1;; --data) shift; data="$1";; esac; shift; done\nif [ $put = 1 ]; then printf '%s' "$data" > ${kv}; else cat ${kv}; fi\n`);
  chmodSync(join(dir, 'curl'), 0o755);
  const env = join(dir, 'env');
  writeFileSync(env, '');
  const out = execFileSync('bash', ['-e', '-c', stepOf("The Pass's key never changes")], { env: { PATH: `${dir}:${process.env.PATH}`, ECO_TOKEN_SECRET: secret, SAME_SECRETS: same, GITHUB_ENV: env, CLOUDFLARE_ACCOUNT_ID: 'a' }, encoding: 'utf8' });
  return { out, kept: readFileSync(kv, 'utf8'), env: readFileSync(env, 'utf8') };
}

test('the deploy keeps a fingerprint of the Pass key and never sends a different one', () => {
  const first = run('the-real-key');
  assert.match(first.kept, /^[0-9a-f]{32}$/, 'kept on the first deploy whose secrets are the deployed ones');
  assert.ok(!first.kept.includes('the-real-key'), 'a fingerprint, never the key');
  assert.equal(run('the-real-key', { kept: first.kept }).env, '', 'the same key: nothing to stop');
  assert.match(run('a-new-key', { kept: first.kept }).env, /ECO_MISMATCH=yes/, 'another key is stopped');
  assert.equal(run('a-new-key', { same: 'no' }).kept, '', 'not taken while GitHub differs from what was deployed');
  assert.equal(run('').env, '', 'none in GitHub: the proxy keeps its own');
  // (Stopped: the secrets step leaves it out, and the run ends failed so Jay is told.)
  assert.match(stepOf("The proxy's secrets"), /k==="ECO_TOKEN_SECRET"&&process\.env\.ECO_MISMATCH==="yes"/);
  assert.ok(yml.indexOf("- name: The Pass's key never changes") < yml.indexOf("- name: The proxy's secrets"));
  assert.match(yml, /if: \$\{\{ env\.ECO_MISMATCH == 'yes' \}\}\n\s+run: \|\n[^]*exit 1/);
});
