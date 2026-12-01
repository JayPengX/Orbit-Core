// /law-audio (law-audio.js): a 代表會's Drive recording passed through with its right type and the range asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLawAudio, audioType } from '../law-audio.js';

const ID = '1uKxYndgIxI9bTZJni3xDaROLjgMwodvd';
const drive = (status, h, body = 'abc') => async (url, init) => {
  drive.last = { url, init };
  return new Response(body, { status, headers: h });
};
const ask = (q, h = {}) => new Request(`https://api.example/law-audio?${q}`, { headers: h });
const PASS = { session: { s: 'law-session' } };

// The security audit (2026-12-01): open to anyone, it played any public Drive audio for anyone, kept a
// week at the edge under Orbit's name. Only a Pass's session now; Drive is never asked without one.
test('no Pass session: turned away before Drive is asked; through the Worker, a session run out a day ago still plays', async () => {
  drive.last = null;
  const f = drive(200, { 'Content-Type': 'audio/mpeg' });
  const r = await handleLawAudio(ask(`drive=${ID}`, { Referer: 'https://orbit.jaypengx.com/law/' }), {}, f);
  assert.equal(r.status, 401);
  assert.equal(drive.last, null);
  const { default: worker } = await import('../worker.js');
  const { signToken } = await import('../orbit-token.js');
  const env = { ECO_TOKEN_SECRET: 'audio-secret' };
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };
  const none = await worker.fetch(new Request(`https://orbit.jaypengx.com/api/law-audio?drive=${ID}`), env, ctx);
  assert.equal(none.status, 401);
  const gone = await signToken('audio-secret', { k: 'ses', d: 'a', a: 'law', s: 's', g: 0, e: Date.now() - 25 * 3_600_000 });
  assert.equal((await worker.fetch(new Request(`https://orbit.jaypengx.com/api/law-audio?drive=${ID}&qt=${encodeURIComponent(gone)}`), env, ctx)).status, 401, 'a day and more past: no');
  const playing = await signToken('audio-secret', { k: 'ses', d: 'a', a: 'law', s: 's', g: 0, e: Date.now() - 3 * 3_600_000 });
  assert.notEqual((await worker.fetch(new Request(`https://orbit.jaypengx.com/api/law-audio?drive=${ID}&qt=${encodeURIComponent(playing)}`), env, ctx)).status, 401, 'run out 3 hours ago: plays on');
});

test('an .m4a Drive calls audio/mpeg goes out as audio/mp4, its range passed on', async () => {
  const f = drive(206, { 'Content-Type': 'audio/mpeg', 'Content-Disposition': `attachment; filename="${Buffer.from('115年9月23日.m4a').toString('latin1')}"`, 'Content-Range': 'bytes 0-1/36476941', 'Content-Length': '2' });
  const r = await handleLawAudio(ask(`drive=${ID}`, { Range: 'bytes=0-1', Referer: 'https://orbit.jaypengx.com/law/' }), {}, f, PASS);
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Type'), 'audio/mp4');
  assert.equal(r.headers.get('Content-Range'), 'bytes 0-1/36476941');
  assert.equal(r.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(drive.last.init.headers.Range, 'bytes=0-1');
  assert.match(drive.last.url, /id=1uKx.*confirm=t/);
});

test('not audio, a bad id, or a page not ours: turned away', async () => {
  const page = drive(200, { 'Content-Type': 'text/html' }, '<html>');
  assert.equal((await handleLawAudio(ask(`drive=${ID}`), {}, page, PASS)).status, 415);
  assert.equal((await handleLawAudio(ask('drive=../x'), {}, page, PASS)).status, 400);
  assert.equal((await handleLawAudio(ask(`drive=${ID}`, { Referer: 'https://evil.example/' }), {}, page, PASS)).status, 403);
});

test('audioType: by the file name first, else what was said when audio', () => {
  assert.equal(audioType("attachment; filename*=UTF-8''a.MP3", 'application/octet-stream'), 'audio/mpeg');
  assert.equal(audioType('', 'audio/x-m4a; x=1'), 'audio/x-m4a');
  assert.equal(audioType('attachment; filename="a.pdf"', 'application/pdf'), null);
});
