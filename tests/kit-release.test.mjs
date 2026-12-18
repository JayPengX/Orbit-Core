import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHORT } from '../kit/brand.mjs';
import { available } from '../deploy/release-worker.mjs';
import { releaseGate, releasePath, releaseReady, releaseBusy, changeRelease, adoptBuild, takeReopen, appPath, devOn, RELEASE_KEY, DEV_APPS_KEY } from '../kit/orbit-mine.mjs';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { siteFor } from '../deploy/cf-site.mjs';

const design = 'design/orbit-ui';
const preview = 'development';
const commits = Object.fromEntries(['Orbit-Core', ...Object.values(SHORT)].map(repo => [repo, 'a'.repeat(40)]));

test('development publication cannot replace a regular app, homepage, API or the stable kit', () => {
  const target = siteFor('Orbit-Development', 'example.org');
  assert.equal(target.name, 'orbit-development');
  assert.deepEqual(target.routes, ['orbit.example.org/__dev/*']);
  assert.deepEqual(target.put, [['', '/__dev']]);
});

test('changing releases is reversible and never sends an open link to another origin', () => {
  const p = '/weather/?unit=c#hour=9';
  assert.equal(releasePath(p, design), p);
  assert.equal(releasePath('/__dev' + p, design), p);
  assert.equal(releasePath('/__dev' + p, ''), p);
  assert.equal(releasePath('/__dev' + p, preview), '/__dev/b/development' + p);
  assert.equal(releasePath('/__dev/b/development' + p, ''), p);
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
  for (const next of [preview, '']) {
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

test('開發版 is one switch for every app on every device: saved to the Pass, copied here; an unfinished save, signed-out, blocked storage or closed Pass never opts a user in', async ctx => {
  const values = new Map();
  const store = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  let dest = '', busy = false;
  const win = {
    document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    location: { origin: 'https://orbit.example', pathname: '/weather/', href: 'https://orbit.example/weather/', replace: u => { dest = u; } },
    Event, dispatchEvent: () => !busy, sessionStorage: store, ORBIT_WINDOW: true, ORBIT_HOST: { held: () => ['weather', 'money'], shown: () => 'weather' }
  };
  let next = preview;
  for (const [k,v] of Object.entries({ top: win, location: win.location, sessionStorage: store, localStorage: store, fetch: async p => reply(p, next) })) {
    const was = Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{ value:v, configurable:true });
    ctx.after(() => was ? Object.defineProperty(globalThis,k,was) : delete globalThis[k]);
  }
  const saved = [];
  let stamp = 100;
  const save = async value => { saved.push(value); return ++stamp; };
  assert.equal(await changeRelease(true, () => true, save), 'account');
  values.set('orbit.account', '1234567812345678');
  values.set('orbit.refresh', 'local');
  // The Pass is read in the background: the app is never held for it.
  let finish, followed = 0;
  win.__orbitFollow = async () => { followed++; };
  const pending = new Promise(resolve => { finish = resolve; });
  let read = false;
  const frame = { document: { documentElement: { setAttribute: () => assert.fail('held'), removeAttribute: () => {} } } };
  await releaseGate(frame, async () => { await pending; read = true; });
  assert.equal(read, false);
  finish();
  await releaseGate(frame, async () => { throw Error('offline'); });
  assert.equal(await releaseReady(design), false);
  busy = true;
  assert.equal(releaseBusy(win), true);
  assert.equal(await changeRelease(true, () => true, save), 'busy');
  busy = false;
  assert.equal(await changeRelease(true, () => false, save), 'account');
  assert.deepEqual(saved, []);
  // The Pass unreachable: nothing changes here either.
  assert.equal(await changeRelease(true, () => true, async () => { throw Error('offline'); }), 'storage');
  assert.equal(values.has(RELEASE_KEY), false);
  const write = store.setItem;
  store.setItem = () => { throw Error('storage'); };
  assert.equal(await changeRelease(true, () => true, save), 'storage');
  assert.equal(values.has(RELEASE_KEY), false);
  assert.equal(dest, '');
  store.setItem = write;
  // On: saved to the Pass, every app and Orbit's home from the development build.
  saved.length = 0;
  assert.equal(await changeRelease(true, () => true, save), 'ok');
  assert.deepEqual(saved, [preview]);
  assert.equal(devOn(), true);
  assert.equal(values.get(RELEASE_KEY), '1234567812345678');
  assert.match(dest, /^\/__dev\/b\/development\/app\/\?open=%2F__dev%2Fb%2Fdevelopment%2F/);
  assert.equal(appPath('/weather/?unit=c#hour=9'), '/__dev/b/development/weather/?unit=c#hour=9');
  assert.equal(appPath('/money/'), '/__dev/b/development/money/');
  assert.equal(appPath('/app/'), '/__dev/b/development/app/');
  // Another device's older choice is not taken; a newer one is, and moves the window once.
  followed = 0;
  adoptBuild({ value: '', t: 50 });
  assert.equal(devOn(), true);
  adoptBuild({ value: preview, t: 200 });
  assert.equal(followed, 0);
  adoptBuild({ value: '', t: 300 });
  assert.equal(devOn(), false);
  assert.equal(followed, 1);
  adoptBuild({ value: preview, t: 300, locked: true });
  assert.equal(devOn(), false);
  adoptBuild({ value: preview, t: 400 });
  assert.equal(devOn(), true);
  // Back to Stable: nothing kept.
  next = '';
  saved.length = 0;
  assert.equal(await changeRelease(false, () => true, save), 'ok');
  assert.deepEqual(saved, ['']);
  assert.match(dest, /^\/app\/\?open=%2F(?!__dev)/);
  assert.equal(values.has(RELEASE_KEY), false);
  assert.equal(values.has(DEV_APPS_KEY), false);
  assert.deepEqual(takeReopen().sort(), ['money','weather']);
  assert.deepEqual(takeReopen(), []);
  // Another account signed in here: the copy is not theirs.
  next = preview;
  assert.equal(await changeRelease(true, () => true, save), 'ok');
  values.set('orbit.account', '8765432187654321');
  assert.equal(devOn(), false);
  assert.equal(appPath('/money/'), '/money/');
});

// Orbit's page's first lines (site/app/index.html): the build chosen opened before anything loads.
test('Orbit opens on the chosen build in its first lines, once, and never goes back and forth', () => {
  const html = readFileSync(new URL('../site/app/index.html', import.meta.url), 'utf8');
  const code = html.match(/<script>\n\/\/ 開發版[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g, '');
  const run = (path, local, session = {}, search = '?o=abc') => {
    const ls = new Map(Object.entries(local)), ss = new Map(Object.entries(session));
    const mk = m => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) });
    let to = null;
    const ctx = { localStorage: mk(ls), sessionStorage: mk(ss), URLSearchParams, Date, Number, JSON, Array, String,
      location: { pathname: path, search, hash: '', replace: u => { to = u; } } };
    ctx.top = ctx.self = ctx;
    vm.runInNewContext(code, ctx);
    return { to, ls, ss };
  };
  const id = '1234567812345678';
  const on = { 'orbit.account': id, 'orbit.refresh': 'r', 'orbit.release.account': id, 'orbit.release.apps': '["app","sports"]' };
  assert.equal(run('/app/', on).to, '/__dev/b/development/app/?o=abc');
  assert.equal(run('/__dev/b/development/app/', on).to, null);
  assert.equal(run('/app/', {}).to, null);
  assert.equal(run('/__dev/b/development/app/', { 'orbit.account': id, 'orbit.refresh': 'r' }).to, '/app/?o=abc');
  assert.equal(run('/app/', { ...on, 'orbit.account': '8765432187654321' }).to, null);
  assert.equal(run('/app/', on, { 'orbit.release.stable': id }).to, null);
  assert.equal(run('/app/', on, { 'orbit.release.hop': String(Date.now()) }).to, null);
  const out = run('/app/', on, {}, '?stable=1');
  assert.equal(out.to, null);
  assert.equal(out.ls.has('orbit.release.account'), false);
});

test('the development build stays while any repo still has something on it, and retires once none does', async () => {
  const manifest = { branch: preview, commits };
  const ahead = () => Response.json({ ahead_by: 1 });
  assert.equal(await available(manifest, ahead), true);
  for (const merged of [() => Response.json({ ahead_by: 0 }), () => new Response('', { status: 404 })]) {
    // One app with something to try keeps it; the rest are main as it is.
    assert.equal(await available(manifest, url => url.includes('Orbit-Transit') ? ahead() : merged()), true);
    assert.equal(await available(manifest, merged), false);
  }
  assert.equal(await available({ ...manifest, branch: '../other' }, ahead), false);
  assert.equal(await available({ ...manifest, branch: 'demo/orbit-preview' }, ahead), false);
  for (const override of [{ branch: design }, { active: false }, { commits: { ...commits, 'Orbit-Transit': 'b'.repeat(40) } }]) {
    assert.equal(await releaseReady(preview, path => path.endsWith('/release.json')
      ? Response.json({ ...manifest, channel: 'development', active: true, ...override }) : reply(path, design)), false);
  }
});

test('temporary rate limits preserve the published build', async () => {
  for (const status of [503, 404]) {
    assert.equal(await available({branch: preview, commits}, url =>
      new Response('', {status: url.includes('Orbit-Transit') ? status : 429})), true);
  }
});

test('manifest, shell and versions begin together before a switch', async () => {
  const started = [];
  const ready = releaseReady(preview, async path => { started.push(path); return reply(path, preview); });
  assert.equal(started.length, 13);
  assert.equal(await ready, true);
});

test('startup joins a storage event and retries a short save without another visit', async ctx => {
  const map = new Map([['orbit.account','1234567812345678'],['orbit.refresh','yes'],[RELEASE_KEY,'1234567812345678'],[DEV_APPS_KEY,'["money"]']]);
  const storage = {getItem:k=>map.get(k) ?? null, setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k)};
  let dest, busy = false;
  const location = {origin:'https://orbit.example',pathname:'/money/',href:'https://orbit.example/money/',replace:u=>{dest=u;}};
  for (const [key,value] of Object.entries({top:globalThis, location, document:{readyState:'complete',querySelectorAll:()=>[],querySelector:()=>null},
    addEventListener:()=>{}, dispatchEvent:()=>!busy, localStorage:storage, sessionStorage:storage, fetch:async path=>reply(path,preview)})) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    ctx.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }
  ctx.after(()=>{for(const k of ['__orbitFollow','__orbitReleaseWatch','__orbitLeaving']) delete globalThis[k];});
  const {watchRelease} = await import('../kit/orbit-mine.mjs');
  watchRelease();
  const first = globalThis.__orbitFollow(false);
  busy = true;
  setTimeout(()=>{busy=false;},30);
  await Promise.all([first, globalThis.__orbitFollow(true)]);
  assert.match(dest, /__dev\/b\/development/);
});
