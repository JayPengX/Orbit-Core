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
  if (path.endsWith('/release.json')) return Response.json({ branch: next, channel, active: true, round: 7, start: 1700000000, commits });
  return new Response(path.endsWith('version.json') ? JSON.stringify({ channel, version: 'aaaaaaa', commit: commits['Orbit-Core'] }) : 'ORBIT_KIT orbit-release-' + channel);
};
test('each side must have the matching door, kit and all ten builds', async () => {
  for (const next of [preview, '']) {
    const urls = new Set();
    assert.equal(await releaseReady(next, async path => { urls.add(path); return reply(path, next); }), next ? 7 : true);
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
  assert.deepEqual(saved, [preview + '#7']);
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
  adoptBuild({ value: preview + '#7', t: 200 });
  assert.equal(followed, 0);
  adoptBuild({ value: '', t: 300 });
  assert.equal(devOn(), false);
  assert.equal(followed, 1);
  adoptBuild({ value: preview + '#7', t: 300, locked: true });
  assert.equal(devOn(), false);
  adoptBuild({ value: preview + '#7', t: 400 });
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
    const asked = [];
    const ctx = { localStorage: mk(ls), sessionStorage: mk(ss), URLSearchParams, Date, Number, JSON, Array, String,
      navigator: { onLine: true }, fetch: (url, init) => (asked.push([url, JSON.parse(init.body)]), Promise.resolve({ ok: true, json: async () => ({ build: 'development', t: 9 }) })),
      location: { pathname: path, search, hash: '', hostname: host, replace: u => { to = u; } } };
    ctx.top = ctx.self = ctx.window = ctx;
    vm.runInNewContext(code, ctx);
    return { to, ls, ss, asked, ask: ctx.__orbitBuildAsk };
  };
  let host = 'orbit.example';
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
  // The Pass asked at once (an Orbit installed on its own: its copy is its own), with the refresh token
  // as it is; not while this page is already on its way to the other build, signed out, or off the domain.
  assert.deepEqual(run('/app/', { 'orbit.account': id, 'orbit.refresh': 'r' }).asked, [['/api/eco', { op: 'build', refresh: 'r' }]]);
  assert.deepEqual(run('/__dev/b/development/app/', on).asked.length, 1);
  assert.deepEqual(run('/app/', on).asked, []);
  assert.deepEqual(run('/app/', {}).asked, []);
  host = 'localhost';
  assert.deepEqual(run('/app/', { 'orbit.account': id, 'orbit.refresh': 'r' }).asked, []);
});

// An Orbit installed on its own (its copy is its own): the Pass's word, asked by Orbit's page as it began,
// is waited for before any app is asked for, and a newer choice moves the window then (Jay 12-18).
test("the Pass's word moves Orbit's page to the chosen build before any app loads; an older word, or none in time, leaves the copy", async ctx => {
  const id = '1234567812345678';
  const map = new Map([['orbit.account', id], ['orbit.refresh', 'yes']]);
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  let dest = null;
  const location = { origin: 'https://orbit.example', pathname: '/app/', search: '?o=abc', hash: '', href: 'https://orbit.example/app/?o=abc', replace: u => { dest = u; } };
  for (const [key, value] of Object.entries({ top: globalThis, location, document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    addEventListener: () => {}, dispatchEvent: () => true, localStorage: storage, sessionStorage: storage, ORBIT_WINDOW: 1, fetch: async path => reply(path, preview) })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    ctx.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const clear = () => { for (const k of ['__orbitFollow', '__orbitReleaseWatch', '__orbitLeaving', '__orbitBuildAsk', '__orbitBuildAt']) delete globalThis[k]; };
  ctx.after(clear);
  const { watchRelease, devOn: on, EARLY_WAIT } = await import('../kit/orbit-mine.mjs');
  const open = (word, at = Date.now()) => {
    clear();
    dest = null;
    globalThis.__orbitBuildAsk = word;
    globalThis.__orbitBuildAt = at;
    let done = false;
    watchRelease().then(() => { done = true; });
    return new Promise(r => setTimeout(r, 40)).then(() => done);
  };
  // On in another Orbit: this one goes there now, once it has seen that round is still open.
  await open(Promise.resolve({ build: 'development', round: 7, t: 500, account: id }));
  assert.equal(dest, '/__dev/b/development/app/?o=abc');
  assert.equal(on(), true);
  assert.equal(map.get('orbit.release.time.' + id), '500');
  // The same word again, or an older one: nothing moves.
  location.pathname = '/__dev/b/development/app/';
  assert.equal(await open(Promise.resolve({ build: 'development', round: 7, t: 500, account: id })), true);
  assert.equal(await open(Promise.resolve({ build: '', t: 400, account: id })), true);
  assert.equal(on(), true);
  // Another account's word: not this one's.
  assert.equal(await open(Promise.resolve({ build: '', t: 900, account: '8765432187654321' })), true);
  assert.equal(on(), true);
  // Off in another Orbit, newer: the copy goes off. (This test's page loaded as Stable, so it stays:
  // on 開發版 the same word sends it back to Stable, by move(), as above.)
  assert.equal(await open(Promise.resolve({ build: '', t: 600, account: id })), true);
  assert.equal(on(), false);
  // No word in time: the copy decides, the page goes on.
  location.pathname = '/app/';
  assert.equal(await open(new Promise(() => {}), Date.now() - EARLY_WAIT - 10), true);
  assert.equal(dest, null);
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
  // The round is on the git branch it names (brand.mjs TRIAL, Jay 12-21); a round from before names none.
  const asked = [];
  await available({ ...manifest, git: 'orbit-2' }, url => (asked.push(url), ahead()));
  assert.ok(asked.length && asked.every(url => url.includes('/compare/main...orbit-2?')), asked[0]);
  asked.length = 0;
  await available(manifest, url => (asked.push(url), ahead()));
  assert.ok(asked.every(url => url.includes('/compare/main...development?')));
  for (const git of ['main', '../x', 'a/b/c', '', 'Orbit 2', '/x']) assert.equal(await available({ ...manifest, git }, ahead), false, git);
  // A branch with one / (a session's claude/…): its compare, the slash as it is.
  asked.length = 0;
  await available({ ...manifest, git: 'claude/try-x' }, url => (asked.push(url), ahead()));
  assert.ok(asked.every(url => url.includes('/compare/main...claude/try-x?')), asked[0]);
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
  assert.equal(await ready, 7);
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

test("the AI apps' connect page stays on the build it opened on, even where no 開發版 copy is kept (Jay 12-18: an empty file)", async ctx => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  let dest = null;
  const path = '/__dev/b/development/app/mcp/';
  const location = { origin: 'https://orbit.example', pathname: path, search: '?req=x', hash: '', href: 'https://orbit.example' + path + '?req=x', replace: u => { dest = u; } };
  for (const [key, value] of Object.entries({ top: globalThis, location, document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    addEventListener: () => {}, dispatchEvent: () => true, localStorage: storage, sessionStorage: storage, fetch: async p => reply(p, preview) })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    ctx.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const clear = () => { for (const k of ['__orbitFollow', '__orbitReleaseWatch', '__orbitLeaving', '__orbitBuildAsk', '__orbitBuildAt', 'ORBIT_STAY']) delete globalThis[k]; };
  ctx.after(clear);
  // (A copy of the module loaded on this page, as the phone loads it: its build is read from the address.)
  const { watchRelease } = await import('../kit/orbit-mine.mjs?connect-page');
  // (Without the mark, a sign-in window with nothing kept is sent to Stable's address, which has no such page.)
  clear();
  await Promise.race([watchRelease(), new Promise(r => setTimeout(r, 200))]);
  assert.equal(dest, '/app/mcp/?req=x');
  clear();
  dest = null;
  globalThis.ORBIT_STAY = true;
  await Promise.race([watchRelease(), new Promise(r => setTimeout(r, 200))]);
  assert.equal(dest, null);
  assert.equal(globalThis.__orbitFollow, undefined);
  // The page sets the mark before it loads the kit.
  const page = readFileSync(new URL('../site/app/mcp/index.html', import.meta.url), 'utf8');
  assert.ok(page.indexOf('window.ORBIT_STAY = true') > 0 && page.indexOf('window.ORBIT_STAY = true') < page.indexOf("import('#kit/orbit.mjs')"));
});

// 開發版 in rounds (Jay 12-18: what happens to its people once it's merged): a choice is for one round.
test('a 開發版 choice is kept for its round: merged or replaced, every device and the Pass go back to 穩定版, and the next round is turned on afresh', async ctx => {
  const { buildChoice } = await import('../kit/brand.mjs');
  assert.deepEqual(buildChoice('development#7'), { on: true, round: 7 });
  for (const v of ['development', 'development#0', 'development#x', '', null, 'design/orbit-ui#3']) assert.deepEqual(buildChoice(v), { on: false, round: 0 });
  // Only the round asked for will do.
  assert.equal(await releaseReady(preview, async p => reply(p, preview), 7), 7);
  assert.equal(await releaseReady(preview, async p => reply(p, preview), 6), false);
  assert.equal(await releaseReady(preview, async p => p.endsWith('/release.json') ? Response.json({ branch: preview, channel: 'development', active: true, commits }) : reply(p, preview)), false);
  // A phone on round 6 when round 7 is the one open: back to Stable, and the Pass's switch is turned off once.
  const id = '1234567812345678';
  const map = new Map([['orbit.account', id], ['orbit.refresh', 'yes'], [RELEASE_KEY, id], [DEV_APPS_KEY, '["app"]'], ['orbit.release.round', '6']]);
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  const location = { origin: 'https://orbit.example', pathname: '/app/', search: '', hash: '', href: 'https://orbit.example/app/', replace: () => {} };
  for (const [key, value] of Object.entries({ top: globalThis, location, document: { readyState: 'complete', querySelectorAll: () => [], querySelector: () => null },
    addEventListener: () => {}, dispatchEvent: () => true, localStorage: storage, sessionStorage: storage, ORBIT_WINDOW: 1, fetch: async path => reply(path, path.startsWith('/__dev/') ? preview : '') })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    ctx.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  for (const k of ['__orbitFollow', '__orbitReleaseWatch', '__orbitLeaving', '__orbitBuildAsk', '__orbitBuildAt']) delete globalThis[k];
  const { watchRelease, devRound, roundOver } = await import('../kit/orbit-mine.mjs');
  assert.equal(devRound(), 6);
  await watchRelease();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(devOn(), false);
  assert.equal(roundOver({ value: 'development#6', t: 9 }), true);
  assert.equal(roundOver({ value: 'development#7', t: 9 }), false);
  assert.equal(roundOver({ value: '', t: 10 }), false);
  // The Pass still saying round 6 never turns this phone back on (its time is past), and a fresh one it
  // turns on is moved only once follow() has seen round 6 is open, which it isn't.
  map.set('orbit.release.time.' + id, '9');
  adoptBuild({ value: 'development#6', t: 9 });
  assert.equal(devOn(), false);
  // The next round, turned on afresh, is that round's.
  adoptBuild({ value: 'development#7', t: 11 });
  assert.equal(devRound(), 7);
});

test("each 開發版 build is numbered: the same batch keeps its number, the next batch takes the next", async () => {
  const { nextRound, startOf } = await import('../deploy/round.mjs');
  assert.equal(startOf('1700000300\n1700000100\n\n1700000200\n'), 1700000100);
  assert.throws(() => startOf(''));
  assert.equal(nextRound(null, 1700000100), 1);
  assert.equal(nextRound({ round: 4, start: 1700000100 }, 1700000100), 4);
  assert.equal(nextRound({ round: 4, start: 1700000100 }, 1700000900), 5);
  // A build from before rounds: the first.
  assert.equal(nextRound({ branch: 'development', commits }, 1700000900), 1);
});

// The shared 開發版 (Jay 12-26: "留一台共用"): any branch, deployed by hand, offered only while something is on it.
test('the shared 開發版 is offered only while a branch is on it and open, by the name it was deployed with', async () => {
  const { sharedDev } = await import('../kit/orbit-mine.mjs');
  const live = { channel: 'development', branch: 'development', git: 'orbit-3', name: { zh: 'Orbit 3 新首頁', en: 'Orbit 3 home' }, round: 5, active: true, commits };
  const at = m => async url => (assert.ok(url.endsWith('/__dev/b/development/release.json'), url), Response.json(m));
  assert.deepEqual(await sharedDev(at(live)), { round: 5, name: { zh: 'Orbit 3 新首頁', en: 'Orbit 3 home' } });
  assert.deepEqual(await sharedDev(at({ ...live, name: undefined })), { round: 5, name: null });
  for (const off of [{ active: false }, { round: 0 }, { channel: 'stable' }, { branch: 'design/orbit-ui' }]) assert.equal(await sharedDev(at({ ...live, ...off })), null);
  assert.equal(await sharedDev(async () => new Response('', { status: 404 })), null);
  assert.equal(await sharedDev(async () => { throw Error('offline'); }), null);
});

test('the shared 開發版 builds the branch asked for, or on a push to main the one up now while open', async () => {
  const { plan, nameOf, branchOk } = await import('../deploy/shared-dev.mjs');
  assert.deepEqual(plan('orbit-3', 'Orbit 3 新首頁 / Orbit 3 home', null), { branch: 'orbit-3', name: { zh: 'Orbit 3 新首頁', en: 'Orbit 3 home' } });
  assert.deepEqual(plan('claude/try-x', '', null), { branch: 'claude/try-x', name: null });
  assert.deepEqual(nameOf('只有中文'), { zh: '只有中文', en: '只有中文' });
  for (const bad of ['main', 'Orbit 3', '../x', 'a/b/c', '-x', 'x;rm']) assert.throws(() => plan(bad, '', null), /branch name/, bad);
  assert.equal(branchOk('orbit-3'), true);
  // A push to main: the one up now, while it's open; nothing up or retired, nothing.
  assert.deepEqual(plan('', '', { git: 'orbit-3', active: true, name: { zh: 'A', en: 'B' } }), { branch: 'orbit-3', name: { zh: 'A', en: 'B' } });
  assert.equal(plan('', '', { git: 'orbit-3', active: false }), null);
  assert.equal(plan('', '', null), null);
});
