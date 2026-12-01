// The security audit (2026-12-01): a request's body is read only as far as its route takes, and a
// build's only after its key. /ai and /ai/build read the whole body to find its feature
// (request.clone().json()), /news-tr read it whole too: anyone's 100 MB POST (Cloudflare's most)
// went into an isolate of 128 MB, which fell over with every request in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { AI_BODY_MAX, BUILD_BODY_MAX } from '../ai.js';

const env = { ECO_TOKEN_SECRET: 'body-limits-secret', LAW_BUILD_KEY: 'b'.repeat(32), DATA: {} };
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };
const CHUNK = 1 << 20;

// A body of `mb` MB that counts what was pulled from it.
function big(mb) {
  const seen = { bytes: 0 };
  let left = mb;
  const body = new ReadableStream({
    pull(c) {
      if (!left--) return c.close();
      seen.bytes += CHUNK;
      c.enqueue(new Uint8Array(CHUNK).fill(32));
    }
  });
  return { body, seen };
}
const post = (path, body, headers = {}) =>
  worker.fetch(new Request(`https://api.jaypengx.com${path}`, { method: 'POST', body, duplex: 'half', headers: { Origin: 'https://orbit.jaypengx.com', 'Content-Type': 'text/plain', ...headers } }), env, ctx);

test('/ai reads a body no further than its limit', async () => {
  const { body, seen } = big(40);
  const r = await post('/ai', body);
  assert.ok(r.status >= 400, String(r.status));
  assert.ok(seen.bytes <= AI_BODY_MAX + 2 * CHUNK, `read ${seen.bytes}`);
});

test('/ai/build reads nothing without its key, and no further than its limit with it', async () => {
  const none = big(40);
  const r = await post('/ai/build', none.body);
  assert.equal(r.status, 401);
  assert.ok(none.seen.bytes <= 2 * CHUNK, `read ${none.seen.bytes} without a key`);
  const keyed = big(40);
  const k = await post('/ai/build', keyed.body, { 'X-Build-Key': env.LAW_BUILD_KEY });
  assert.ok(k.status >= 400, String(k.status));
  assert.ok(keyed.seen.bytes <= BUILD_BODY_MAX + 2 * CHUNK, `read ${keyed.seen.bytes}`);
});

test('/news-tr reads at most a megabyte', async () => {
  const { body, seen } = big(40);
  await post('/news-tr', body).catch(() => null);
  assert.ok(seen.bytes <= 3 * CHUNK, `read ${seen.bytes}`);
});
