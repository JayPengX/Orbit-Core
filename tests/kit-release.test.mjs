import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHORT } from '../kit/brand.mjs';
import { available } from '../deploy/release-worker.mjs';
import { adoptBuild, releasePath, releaseReady, releaseBusy, changeRelease, takeReopen, RELEASE_KEY } from '../kit/orbit-mine.mjs';
import { siteFor } from '../deploy/cf-site.mjs';

const design = 'design/orbit-ui';
const adaptive = 'demo/orbit-adaptive';
const commits = Object.fromEntries(['Orbit-Core', ...Object.values(SHORT)].map(repo => [repo, 'a'.repeat(40)]));
const save = async () => Date.now();

test('development publication cannot replace a regular app, homepage, API or the stable kit', () => {
  const target = siteFor('Orbit-Development', 'example.org');
  assert.equal(target.name, 'orbit-development');
  assert.deepEqual(target.routes, ['orbit.example.org/__dev/*']);
  assert.deepEqual(target.put, [['', '/__dev']]);
});

test('changing releases is reversible and never sends an open link to another origin', () => {
  const p = '/weather/?unit=c#hour=9';
  assert.equal(releasePath(p, design), '/__dev' + p);
  assert.equal(releasePath('/__dev' + p, design), '/__dev' + p);
  assert.equal(releasePath('/__dev' + p, ''), p);
  assert.equal(releasePath('/__dev' + p, adaptive), '/__dev/b/adaptive' + p);
  assert.equal(releasePath('/__dev/b/adaptive' + p, ''), p);
  assert.equal(releasePath(p, 'https://example.org'), p);
  for (const target of ['//other.example', '/__dev//other.example', '/app/../../api/', '/app/%2e%2e/admin/', 'https://other.example', '/api/pass', '/showcase/']) {
    assert.equal(releasePath(target, design), '/app/');
  }
});

const reply = (path, next) => {
  const channel = next ? 'development' : 'stable';
  if (path.endsWith('/release.json')) return Response.json({ branch: next, channel, active: true, commits });
  return new Response(path.endsWith('version.json') ? JSON.stringify({ channel, version: 'aaaaaaa', commit: commits['Orbit-Core'] }) : 'ORBIT_KIT orbit-release-' + channel);
};
test('each side must have the matching door, kit and all ten builds', async () => {
  for (const next of [design, adaptive, '']) {
    const urls = new Set();
    assert.equal(await releaseReady(next, async path => { urls.add(path); return reply(path, next); }), true);
    assert.equal(urls.size, next ? 13 : 12);
    assert.ok([...urls].every(p => p.startsWith('/__dev/') === !!next));
    assert.equal(await releaseReady(next, async p => reply(p, !next)), false);
    assert.equal(await releaseReady(next, async p => p.includes('aw/') ? new Response('offline', { status: 503 }) : reply(p, next)), false);
    assert.equal(await releaseReady(next, async () => new Response('<html>login</html>')), false);
    assert.equal(await releaseReady(next, async () => { throw Error('offline'); }), false);
  }
});

test('an unfinished save, signed-out, blocked storage or closed Pass never opts a user in', async ctx => {
  const values = new Map();
  const store = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  let dest = '', busy = false;
  const win = {
    document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    location: { origin: 'https://orbit.example', pathname: '/weather/', href: 'https://orbit.example/weather/', replace: u => { dest = u; } },
    Event, dispatchEvent: () => !busy, sessionStorage: store, ORBIT_HOST: { held: () => ['weather', 'money'], shown: () => 'weather' }
  };
  let next = design;
  for (const [k,v] of Object.entries({ top: win, location: win.location, sessionStorage: store, localStorage: store, fetch: async p => reply(p, next) })) {
    const was = Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{ value:v, configurable:true });
    ctx.after(() => was ? Object.defineProperty(globalThis,k,was) : delete globalThis[k]);
  }
  assert.equal(await changeRelease(design, () => true, save), 'account');
  values.set('orbit.account', '1234567812345678');
  values.set('orbit.refresh', 'local');
  busy = true;
  assert.equal(releaseBusy(win), true);
  assert.equal(await changeRelease(design, () => true, save), 'busy');
  busy = false;
  assert.equal(await changeRelease(design, () => false, save), 'account');
  const write = store.setItem;
  store.setItem = () => { throw Error('storage'); };
  assert.equal(await changeRelease(design, () => true, save), 'storage');
  assert.equal(values.has(RELEASE_KEY), false);
  assert.equal(dest, '');
  store.setItem = write;
  assert.equal(await changeRelease(design, () => true, async () => { throw Error('Pass offline'); }), 'storage');
  assert.equal(dest, '');
  assert.equal(values.has(RELEASE_KEY), false);
  assert.equal(await changeRelease(design, () => true, save), 'ok');
  assert.match(dest, /^\/__dev\/app\//);
  assert.equal(values.get(RELEASE_KEY), '1234567812345678');
  next = '';
  assert.equal(await changeRelease('', () => true, save), 'ok');
  assert.match(dest, /^\/app\//);
  assert.equal(values.has(RELEASE_KEY), false);
  assert.deepEqual(takeReopen().sort(), ['money','weather']);
  assert.deepEqual(takeReopen(), []);
  const t = Date.now() + 100;
  adoptBuild({ value: adaptive, t });
  assert.equal(values.get('orbit.release.branch'), adaptive);
  adoptBuild({ value: '', t: t - 1 });
  assert.equal(values.get('orbit.release.branch'), adaptive);
  adoptBuild({ value: 'untrusted', t: t + 1 });
  assert.equal(values.has(RELEASE_KEY), false);
});

test('a deleted or merged member retires the whole published branch', async () => {
  const manifest = { branch: design, commits };
  const active = () => Response.json({ ahead_by: 1 });
  assert.equal(await available(manifest, active), true);
  for (const retired of [Response.json({ ahead_by: 0 }), new Response('', { status: 404 })]) {
    assert.equal(await available(manifest, url => url.includes('Orbit-Transit') ? retired : active()), false);
  }
  assert.equal(await available({ ...manifest, branch: '../other' }, active), false);
  for (const override of [{ branch: adaptive }, { active: false }, { commits: { ...commits, 'Orbit-Transit': 'b'.repeat(40) } }]) {
    assert.equal(await releaseReady(design, path => path.endsWith('/release.json')
      ? Response.json({ ...manifest, channel: 'development', active: true, ...override }) : reply(path, design)), false);
  }
});
