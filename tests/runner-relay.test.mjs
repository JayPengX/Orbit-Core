import test from 'node:test';
import assert from 'node:assert/strict';

// The platform's own count of an invocation's outside calls has those made
// other ways too (a binding's, the AI's): refused there "Too many
// subrequests", a call goes through a relay, and the rest of the run's with
// it (2026-11-13: 重大訊息's lists failed every AI builder run for 3 hours).
test('a call the platform refuses for too many subrequests is relayed, and the ones after it', async () => {
  const direct = [];
  globalThis.fetch = async input => {
    direct.push(String(input?.url || input));
    if (direct.length >= 3) throw new Error('Too many subrequests by single Worker invocation.');
    return new Response('direct');
  };
  const { makeRunner } = await import('../runner.js');
  const relayed = [];
  const ns = {
    idFromName: name => name,
    get: name => ({ fetch: async req => (relayed.push([name, req.url, req.headers.get('x-orbit-relay')]), new Response('relayed')) })
  };
  const got = [];
  const Runner = makeRunner(async () => {
    for (const u of ['https://a.example/1', 'https://a.example/2', 'https://a.example/3', 'https://a.example/4']) got.push(await (await fetch(u)).text());
    return new Response('done');
  }, async () => {});
  const r = new Runner({ storage: {} }, { RUNNER: ns });
  assert.equal(await (await r.fetch(new Request('https://proxy/route'))).text(), 'done');
  assert.deepEqual(got, ['direct', 'direct', 'relayed', 'relayed']);
  assert.deepEqual(direct.length, 3);
  assert.deepEqual(relayed.map(x => [x[1], x[2]]), [['https://a.example/3', '1'], ['https://a.example/4', '1']]);
});

// A bound Worker's calls (Orbit Law's site, the relay) are each one of the platform's 50 too
// (開發版's server measured it, 2026-12-23: the 51st refused). 問法律 read 50-odd of Law's files
// through its site, then every model's call for the answer was refused (feedback, 12-01 and 12-07).
test('a bound Worker refused for too many subrequests is called through a relay, which makes the call with that same binding', async () => {
  const { makeRunner } = await import('../runner.js');
  const mine = [];
  const theirs = [];
  const site = (log, refuseFrom) => ({
    fetch: async (input, init) => {
      const req = new Request(input, init);
      log.push([new URL(req.url).pathname, req.headers.get('x-orbit-relay'), req.headers.get('x-orbit-relay-via')]);
      if (log.length >= refuseFrom) throw new Error('Too many subrequests by single Worker invocation.');
      return new Response(log === mine ? 'mine' : 'relayed');
    }
  });
  const Runner = makeRunner(async (req, env) => {
    const got = [];
    for (const p of ['1', '2', '3', '4']) got.push(await (await env.LAW_SITE.fetch(`https://orbit.example/law/data/${p}.json`)).text());
    return new Response(got.join(','));
  }, async () => {});
  // (A relay object: an invocation of its own, with its own 50.)
  const relayEnv = { LAW_SITE: site(theirs, Infinity) };
  const ns = { idFromName: n => n, get: () => ({ fetch: req => new Runner({ storage: {} }, relayEnv).fetch(req) }) };
  const r = new Runner({ storage: {} }, { LAW_SITE: site(mine, 3), RUNNER: ns });
  assert.equal(await (await r.fetch(new Request('https://proxy/law-chat'))).text(), 'mine,mine,relayed,relayed');
  assert.deepEqual(mine.map(x => x[0]), ['/law/data/1.json', '/law/data/2.json', '/law/data/3.json']);
  // (The relay's own call carries none of our marks.)
  assert.deepEqual(theirs, [['/law/data/3.json', null, null], ['/law/data/4.json', null, null]]);
});

test('a relay makes a binding call only with a binding counted, and a request from outside never reaches the Runner as a relay', async () => {
  const { makeRunner, toRunner, COUNTED_BINDINGS } = await import('../runner.js');
  assert.ok(COUNTED_BINDINGS.has('LAW_SITE') && COUNTED_BINDINGS.has('RELAY'));
  const store = { fetch: async () => new Response('should not be called') };
  const Runner = makeRunner(async () => new Response('route'), async () => {});
  const r = new Runner({ storage: {} }, { STORE: store, LAW_SITE: store });
  const asks = via => r.fetch(new Request('https://orbit.example/x', { headers: { 'x-orbit-relay': '1', 'x-orbit-relay-via': via } }));
  assert.equal((await asks('STORE')).status, 400);
  assert.equal((await asks('RUNNER')).status, 400);
  // (A request that came with our marks loses them on its way to the Runner.)
  let seen = null;
  const env = { RUNNER: { idFromName: n => n, get: () => ({ fetch: async req => ((seen = req), new Response('ok')) }) } };
  await toRunner(new Request('https://api.example/law-chat', { headers: { 'x-orbit-relay': '1', 'x-orbit-relay-via': 'RELAY', 'x-orbit-source-call': '{}' } }), env, () => new Response('fallback'));
  assert.equal(seen.headers.get('x-orbit-runner'), '1');
  for (const h of ['x-orbit-relay', 'x-orbit-relay-via', 'x-orbit-source-call']) assert.equal(seen.headers.get(h), null, h);
});

test('outside the Runner a binding is called as it was, and env keeps one counted copy of each binding', async () => {
  const { countedEnv } = await import('../runner.js');
  const calls = [];
  const env = { LAW_SITE: { fetch: async u => (calls.push(String(u)), new Response('site')), connect: () => 'socket' }, DATA: { get: () => 'r2' } };
  const c = countedEnv(env);
  assert.equal(countedEnv(env), c);
  assert.equal(countedEnv(c), c);
  assert.equal(c.LAW_SITE, c.LAW_SITE);
  assert.equal(c.DATA, env.DATA);
  assert.equal(c.LAW_SITE.connect(), 'socket');
  assert.equal(await (await c.LAW_SITE.fetch('https://orbit.example/law/data/a.json')).text(), 'site');
  assert.deepEqual(calls, ['https://orbit.example/law/data/a.json']);
});
