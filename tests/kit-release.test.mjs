import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releasePath, releaseReady, releaseBusy, changeRelease, takeReopen, RELEASE_KEY } from '../kit/orbit-mine.mjs';
import { siteFor } from '../deploy/cf-site.mjs';

test('development publication cannot replace a regular app, homepage, API or the stable kit', () => {
  const target = siteFor('Orbit-Development', 'example.org');
  assert.equal(target.name, 'orbit-development');
  assert.deepEqual(target.routes, ['orbit.example.org/__dev/*']);
  assert.deepEqual(target.put, [['', '/__dev']]);
});

test('changing releases is reversible and never sends an open link to another origin', () => {
  const p = '/weather/?unit=c#hour=9';
  assert.equal(releasePath(p, true), '/__dev' + p);
  assert.equal(releasePath('/__dev' + p, true), '/__dev' + p);
  assert.equal(releasePath('/__dev' + p, false), p);
  for (const target of ['//other.example', '/__dev//other.example', '/app/../../api/', '/app/%2e%2e/admin/', 'https://other.example', '/api/pass', '/showcase/']) {
    assert.equal(releasePath(target, true), '/app/');
  }
});

const reply = (path, next) => {
  const channel = next ? 'development' : 'stable';
  return new Response(path.endsWith('version.json') ? JSON.stringify({ channel, version: 'abcd' }) : 'ORBIT_KIT orbit-release-' + channel);
};
test('each side must have the matching door, kit and all ten builds', async () => {
  for (const next of [true, false]) {
    const urls = new Set();
    assert.equal(await releaseReady(next, async path => { urls.add(path); return reply(path, next); }), true);
    assert.equal(urls.size, 12);
    assert.ok([...urls].every(p => p.startsWith('/__dev/') === next));
    assert.equal(await releaseReady(next, async p => reply(p, !next)), false);
    assert.equal(await releaseReady(next, async p => p.includes('Orbit-Law') ? new Response('offline', { status: 503 }) : reply(p, next)), false);
    assert.equal(await releaseReady(next, async () => new Response('<html>login</html>')), false);
    assert.equal(await releaseReady(next, async () => { throw Error('offline'); }), false);
  }
});

test('an unfinished save, signed-out, blocked storage or closed Pass never opts a user in', async t => {
  const values = new Map();
  const store = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  let dest = '', busy = false;
  const win = {
    document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    location: { origin: 'https://orbit.example', pathname: '/weather/', href: 'https://orbit.example/weather/', replace: u => { dest = u; } },
    Event, dispatchEvent: () => !busy, sessionStorage: store, ORBIT_HOST: { held: () => ['weather', 'money'], shown: () => 'weather' }
  };
  let next = true;
  for (const [k,v] of Object.entries({ top: win, location: win.location, sessionStorage: store, localStorage: store, fetch: async p => reply(p, next) })) {
    const was = Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{ value:v, configurable:true });
    t.after(() => was ? Object.defineProperty(globalThis,k,was) : delete globalThis[k]);
  }
  assert.equal(await changeRelease(true, () => true), 'account');
  values.set('orbit.account', '1234567812345678');
  values.set('orbit.refresh', 'local');
  busy = true;
  assert.equal(releaseBusy(win), true);
  assert.equal(await changeRelease(true, () => true), 'busy');
  busy = false;
  assert.equal(await changeRelease(true, () => false), 'account');
  const write = store.setItem;
  store.setItem = () => { throw Error('storage'); };
  assert.equal(await changeRelease(true, () => true), 'storage');
  assert.equal(values.has(RELEASE_KEY), false);
  assert.equal(dest, '');
  store.setItem = write;
  assert.equal(await changeRelease(true, () => true), 'ok');
  assert.match(dest, /^\/__dev\/app\//);
  assert.equal(values.get(RELEASE_KEY), '1234567812345678');
  next = false;
  assert.equal(await changeRelease(false, () => true), 'ok');
  assert.match(dest, /^\/app\//);
  assert.equal(values.has(RELEASE_KEY), false);
  assert.deepEqual(takeReopen().sort(), ['money','weather']);
  assert.deepEqual(takeReopen(), []);
});
