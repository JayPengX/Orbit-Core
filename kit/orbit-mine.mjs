// Each Orbit's own setup (Jay 2026-11-14): a home screen can hold several
// Orbits, each with its own name, its own apps (one app is fine: a one-app
// Orbit is how a single app is added now) and its own icon (a look,
// kit/brand.mjs LOOKS). Setup is optional: the plain Orbit has every app, the
// name Orbit and the first look.
//
// What tells two Orbits apart is a tag in the address the home-screen icon
// opens (/app/?o=<tag>): Android installs only one app per manifest id, and an
// iPhone gives each home-screen app storage of its own, empty at first, so a
// new Orbit learns its setup from its address. The tag is the setup itself
// (base64url of { n, a, l }), so it needs nothing stored anywhere to be read,
// and the proxy serves each tag's manifest from it (orbit-manifest.js). Once
// open, Orbit takes the tag out of the address (docs/ORBIT.md).
//
// Apps added or taken out later, inside an Orbit, are kept per tag on this
// device only (MINE_KEY: Android's Orbits share one storage): an iPad's Orbit
// and a phone's hold the apps each was set to (Jay 12-03: the plain Orbit's
// change on one followed to every device). The name and icon are the phone's:
// fixed when it was added.
import { BUILDS, buildChoice, buildRoot, APP_ORDER, BRANDS, pathOf, shortPathOf, repoPathOf, DEFAULT_LOOK, isLook, lookApp } from './brand.mjs';

export const MINE_KEY = 'orbit.mine.v1';
// This window's Orbit (sessionStorage): its tag, kept for a reload.
export const WHICH_KEY = 'orbit.which';
export const NAME_MAX = 20;

const b64 = {
  to: text => {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (const x of bytes) bin += String.fromCharCode(x);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  from: code => {
    const bin = atob(String(code).replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  }
};

// Only real apps, each once, in the family's order.
export const cleanApps = apps => {
  const want = new Set((Array.isArray(apps) ? apps : []).filter(id => BRANDS[id]));
  return APP_ORDER.filter(id => want.has(id));
};
export const cleanName = name => String(name ?? '').replace(/[\u0000-\u001f<>"]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// The name an Orbit is offered: an app's own for a one-app Orbit, else Orbit.
export const defaultName = apps => (apps.length === 1 ? BRANDS[apps[0]].short : 'Orbit');
// The look an Orbit is offered: a one-app Orbit wears its app's icon.
export const defaultLook = apps => (apps.length === 1 ? `app-${apps[0]}` : DEFAULT_LOOK);

// Each Orbit's own id (Jay 2026-11-14: a new Orbit opened with the apps
// picked in another): minted on the add page, so two Orbits alike in every
// other way never share the apps changed in one of them.
const ID = /^[a-z0-9]{6,12}$/;
export const newId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), b => '0123456789abcdefghijklmnopqrstuvwxyz'[b % 36]).join('');
// A setup made whole: every app when none is said, a name and a look.
export function cleanSetup(s = {}) {
  const apps = cleanApps(s.apps);
  const all = apps.length ? apps : [...APP_ORDER];
  const out = { name: cleanName(s.name) || defaultName(all), apps: all, look: isLook(s.look) ? s.look : defaultLook(all) };
  if (ID.test(s.id || '')) out.id = s.id;
  return out;
}
// The plain Orbit: every app, its name and first look.
export const isPlain = s => s.apps.length === APP_ORDER.length && s.name === 'Orbit' && s.look === DEFAULT_LOOK;

// A setup as its tag ('' for the plain Orbit without an id; the plain one
// with an id is its id alone), and back (null if it isn't one).
export function encodeSetup(setup) {
  const s = cleanSetup(setup);
  if (isPlain(s)) return s.id ? b64.to(JSON.stringify({ i: s.id })) : '';
  return b64.to(JSON.stringify({ n: s.name, a: s.apps.join('.'), l: s.look, ...(s.id ? { i: s.id } : {}) }));
}
export function decodeSetup(tag) {
  if (!tag || typeof tag !== 'string' || tag.length > 400 || !/^[A-Za-z0-9_-]+$/.test(tag)) return null;
  try {
    const x = JSON.parse(b64.from(tag));
    if (!x || typeof x !== 'object') return null;
    const id = ID.test(x.i || '') ? x.i : undefined;
    const apps = x.a == null && id ? [...APP_ORDER] : cleanApps(String(x.a || '').split('.'));
    if (!apps.length) return null;
    return cleanSetup({ name: x.n, apps, look: x.l, id });
  } catch {
    return null;
  }
}

// Where a look's home-screen pictures are (an app's look: that app's own).
export function lookFiles(look) {
  const app = lookApp(look);
  if (app) {
    const at = `/${BRANDS[app].slug}/icons/`;
    return { apple: `${at}apple-touch-icon.png`, icon: `${at}icon-512.png`, maskable: `${at}maskable-512.png` };
  }
  const at = `/app/looks/${isLook(look) ? look : DEFAULT_LOOK}/`;
  return { apple: `${at}apple.png`, icon: `${at}icon.png`, maskable: `${at}maskable.png` };
}

// The address an Orbit's icon opens, and its manifest's (served by the proxy).
export const startOf = tag => (tag ? `/app/?o=${tag}` : '/app/');
// Android: each Orbit at a path of its own, /app/o/<its id>/ (the site serves
// /app/'s files there: deploy/cf-site.mjs), the scope of its manifest. Chrome
// on Android calls a page "already installed" when it is inside an installed
// app's scope, so with every Orbit's scope '/' a second Orbit couldn't be added
// (Jay 11-24, a friend's Pixel). An iPhone keeps /app/ (each icon is its own anyway).
export const ownPath = tag => {
  const s = tag ? decodeSetup(tag) : null;
  return s ? `/app/o/${s.id || tag}/` : null;
};
export const manifestOf = tag => (tag ? `/api/orbit-manifest?o=${tag}` : '/app/manifest.webmanifest');

// A tag's web app manifest (the proxy's /orbit-manifest; the plain Orbit's
// own file, site/app/manifest.webmanifest, says the same).
export function orbitManifest(tag, { android = false } = {}) {
  const s = decodeSetup(tag);
  if (!s) return null;
  // (The id stays /app/?o=<tag> on both: an Orbit already added keeps being itself.)
  const own = android ? ownPath(tag) : null;
  const f = lookFiles(s.look);
  return {
    name: s.name,
    short_name: s.name,
    description: s.apps.length === 1 ? BRANDS[s.apps[0]].tag?.zh || '' : `${s.apps.map(id => BRANDS[id].short).join('、')}，在一個 Orbit 裡。`,
    lang: 'zh-Hant-TW',
    id: startOf(tag),
    start_url: own ? `${own}?o=${tag}` : startOf(tag),
    scope: own || '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f2f2f7',
    theme_color: '#f2f2f7',
    icons: [
      { src: f.icon, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: f.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}

// ---- Apps changed inside an Orbit ----
const read = (store, key) => {
  try {
    return JSON.parse(globalThis[store]?.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const write = (store, key, v) => {
  try {
    globalThis[store]?.setItem(key, JSON.stringify(v));
  } catch {}
};
// { [tag]: { apps, t } }, '' the plain Orbit.
export const mineSaved = () => {
  const m = read('localStorage', MINE_KEY);
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
};
// This window's tag ('' the plain Orbit).
export const whichTag = () => {
  try {
    return globalThis.sessionStorage?.getItem(WHICH_KEY) || '';
  } catch {
    return '';
  }
};
// An Orbit's apps now: changed inside it, else as it was set up.
export function appsOf(tag = whichTag(), saved = mineSaved()) {
  const own = cleanApps(saved[tag]?.apps);
  if (own.length) return own;
  return (decodeSetup(tag) || cleanSetup({})).apps;
}
// An Orbit's setup now (its name and look as added; its apps as now).
export const setupOf = (tag = whichTag()) => ({ ...(decodeSetup(tag) || cleanSetup({})), apps: appsOf(tag) });
export function setApps(tag, apps, now = Date.now()) {
  const clean = cleanApps(apps);
  if (!clean.length) return false;
  write('localStorage', MINE_KEY, { ...mineSaved(), [tag]: { apps: clean, t: now } });
  globalThis.dispatchEvent?.(new CustomEvent('orbit-mine'));
  return true;
}

// 開發版 is one switch for every app and Orbit's home, on every device of the account (Jay 12-18:
// "使用開發版就是套用到所有app所有裝置"). It is kept in the Pass (setting devBuild, newest wins) and
// copied into this device's storage, and the copy decides at once: Orbit's page reads it in its very
// first lines and opens the right build before anything else loads (site/app/index.html), so a launch
// loads once. The Pass's copy, read in the background, moves the window only when it changed on another
// device. (12-16 a launch loaded twice: Orbit's page opened on Stable, waited for the Pass, then went to
// 開發版 and loaded the whole kit again.) Only the outer Orbit window navigates; an embedded app never
// switches on its own. The copy is the list of every app's key while it's on (the 12-17 kit, still on
// a phone for a while, reads that list app by app), kept for the account signed in here.
export const RELEASE_KEY = 'orbit.release.account';
export const DEV_APPS_KEY = 'orbit.release.apps';
export const PASS_KEY = 'devBuild';
// The round (brand.mjs buildChoice) the copy was turned on for, and the last one this device saw end
// (`<account>:<round>`), so the Pass's switch is turned off by the first device that sees it (orbit.mjs).
export const ROUND_KEY = 'orbit.release.round';
const OVER_KEY = 'orbit.release.over';
const TIME = 'orbit.release.time.';
export const ORBIT_HOME = 'app';
const REOPEN = 'orbit.release.reopen';
const ESCAPE = 'orbit.release.stable';
// (The one switch for every app, synced through the Pass, before 12-17: its copy goes.)
try { globalThis.localStorage?.removeItem('orbit.release.branch'); } catch {}
export const devBase = buildRoot(globalThis.location?.pathname);
export const activeBuild = Object.keys(BUILDS).find(key => BUILDS[key] === devBase) || '';
export const development = !!activeBuild;
export const previews = ['development'];
const baseFor = name => previews.includes(name) ? BUILDS[name] : '';
export function releasePath(path, next = activeBuild) {
  const p = String(path || '');
  if (!/^\/(?!\/)/.test(p) || /[\\\r\n]/.test(p)) return '/app/';
  const clean = p.slice(buildRoot(p).length);
  if (!/^\/(app|Orbit-[A-Za-z]+|sports|transit|weather|class|money|news|words|beats|law|securities)(?:\/|$)/.test(clean)) return '/app/';
  const url = new URL(clean, 'https://orbit.invalid');
  if (url.pathname !== clean.split(/[?#]/)[0]) return '/app/';
  return baseFor(next) + clean;
}
// Which app a path is (its key in the dev list): an app's folder, else Orbit's home.
export function appOfPath(path) {
  const p = String(path || '');
  const clean = p.slice(buildRoot(p).length);
  return APP_ORDER.find(id => clean.startsWith(shortPathOf(id)) || clean.startsWith(repoPathOf(id))) || (/^\/app(?:\/|$)/.test(clean) ? ORBIT_HOME : '');
}
function owner() {
  const id = localStorage.getItem('orbit.account');
  return /^[0-9a-f]{16}$/.test(id) && localStorage.getItem('orbit.refresh') ? id : '';
}
export function releaseWindow() {
  try {
    const w = globalThis.top;
    if (!w || w.location.origin !== location.origin || !w.ORBIT_WINDOW && !/^\/(?:__dev\/(?:b\/development\/)?)?(?:app|sports|transit|weather|class|money|news|words|beats|law|securities|Orbit-[A-Za-z]+)\//.test(location.pathname)) return null;
    if (w !== globalThis && !w.ORBIT_HOST) return null;
    return w;
  } catch { return null; }
}

// Confirm the whole release is reachable. A partial upload, captive portal,
// offline cache or older kit never changes a user's choice.
// → for 開發版 its round (a number from 1), for Stable true, else false. `round`: only that round will do.
export async function releaseReady(next, fetcher = fetch, round = 0) {
  const base = baseFor(next);
  if (next && !base) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  const read = async path => {
    const response = await fetcher(base + path, { cache: 'no-store', redirect: 'error', signal: controller.signal });
    if (!response.ok) throw Error('unavailable');
    return response;
  };
  try {
    const folders = APP_ORDER.map(id => pathOf(id).slice(devBase.length));
    const [versions, manifest, door] = await Promise.all([
      Promise.all(['/Orbit-Core/kit/', ...folders].map(async folder => (await read(folder + 'version.json')).json())),
      next ? read('/release.json').then(r => r.json()) : null,
      read('/app/').then(r => r.text())
    ]);
    if (versions.some(v => !v || typeof v.version !== 'string' || !v.version)) return false;
    if (next) {
      if (manifest.branch !== next || manifest.channel !== 'development' || manifest.active !== true) return false;
      if (!Number.isInteger(manifest.round) || manifest.round < 1 || (round && manifest.round !== round)) return false;
      const repos = ['Orbit-Core', ...APP_ORDER.map(id => BRANDS[id].repo)];
      if (repos.some((repo, i) => {
        const sha = manifest.commits?.[repo];
        const v = i ? versions[i].version : versions[i].commit;
        return !/^[0-9a-f]{40}$/.test(sha) || !/^[0-9a-f]{7,40}$/.test(v) || !sha.startsWith(v);
      })) return false;
    }
    if (versions[0].channel !== (next ? 'development' : 'stable')) return false;
    if (!door.includes('ORBIT_KIT') || !door.includes('orbit-release-' + (next ? 'development' : 'stable'))) return false;
    return next ? manifest.round : true;
  } catch { return false; }
  finally { clearTimeout(timer); controller.abort(); }
}

export function releaseBusy(w) {
  if (!w) return true;
  try {
    const all = [w, ...Array.from(w.document.querySelectorAll('iframe.q-suite-frame'), f => f.contentWindow)];
    return all.some(win => {
      const doc = win.document;
      if (!doc || doc.readyState === 'loading' || win.location.href === 'about:blank') return true;
      const check = new win.Event('orbit-before-release', { cancelable: true });
      if (!win.dispatchEvent(check)) return true;
      for (const field of doc.querySelectorAll('textarea,input,[contenteditable=true],select')) {
        if (!field.getClientRects().length || field.disabled || field.readOnly || field.closest('.q-pass,.q-ask')) continue;
        if (field.isContentEditable) { if (field.textContent.trim()) return true; continue; }
        if (/^(hidden|button|range|search|submit|color|reset|radio|checkbox)$/.test(field.type)) continue;
        if (field.tagName === 'SELECT') {
          if (field.closest('form,dialog[open]') && [...field.options].some(o => o.defaultSelected && !o.selected)) return true;
          continue;
        }
        if (field.value !== field.defaultValue && (field.closest('form,dialog[open]') || doc.activeElement === field)) return true;
      }
      return !!doc.querySelector('[data-unsaved="true"],dialog[open].mn-entry');
    });
  } catch { return true; }
}

// Is 開發版 on, by this device's copy, for the account signed in here.
export function devOn() {
  try {
    const id = owner();
    if (!id || localStorage.getItem(RELEASE_KEY) !== id) return false;
    const list = JSON.parse(localStorage.getItem(DEV_APPS_KEY) || '[]');
    return Array.isArray(list) && list.length > 0;
  } catch { return false; }
}
// The round this device's copy is on (0: off, or a copy from before rounds, which no build matches).
export function devRound() {
  try { return devOn() ? Number(localStorage.getItem(ROUND_KEY)) || 0 : 0; } catch { return 0; }
}
// The Pass's switch still on for a round this device saw end: the session turns it off (orbit.mjs).
export function roundOver(setting) {
  try {
    const id = owner(), { on, round } = buildChoice(setting?.value);
    return !!id && on && !setting.locked && localStorage.getItem(OVER_KEY) === id + ':' + round;
  } catch { return false; }
}
// The build an app (or Orbit's home) opens from: 'development' while it's on, else Stable ('').
export const buildFor = app => (app && devOn() ? previews[0] : '');
// An app's path in the build chosen for that app (a suite frame, a link into it).
export const appPath = path => releasePath(path, buildFor(appOfPath(path)));
// The build this window (an app on its own, or Orbit's home) should be on.
const windowApp = w => (w.ORBIT_WINDOW ? ORBIT_HOME : appOfPath(w.location.pathname));
function requested() {
  try { return buildFor(windowApp(releaseWindow() || globalThis)); } catch { return ''; }
}
function remember(id, on, round = 0) {
  if (on) {
    localStorage.setItem(DEV_APPS_KEY, JSON.stringify([ORBIT_HOME, ...APP_ORDER]));
    localStorage.setItem(ROUND_KEY, String(round));
    localStorage.setItem(RELEASE_KEY, id);
  } else {
    localStorage.removeItem(RELEASE_KEY);
    localStorage.removeItem(DEV_APPS_KEY);
    localStorage.removeItem(ROUND_KEY);
  }
}
// Orbit's window: an open frame on another build than its app's choice.
function framesOff(w) {
  try {
    return Array.from(w.document.querySelectorAll('iframe.q-suite-frame'), f => f.contentWindow?.location.pathname).some(p => {
      const app = p && appOfPath(p);
      return app && buildRoot(p) !== (baseFor(buildFor(app)) || '');
    });
  } catch { return false; }
}
// The Pass's choice, read in any app (kit orbit.mjs, each wallet read): newer than this device's copy,
// it becomes the copy, and the window moves only if that changed what it's on.
export function adoptBuild(setting) {
  try {
    const id = owner();
    if (!id || !setting || setting.locked || !Number.isFinite(setting.t)) return;
    if (setting.t <= Number(localStorage.getItem(TIME + id) || 0)) return;
    localStorage.setItem(TIME + id, String(setting.t));
    const { on, round } = buildChoice(setting.value);
    // (/app/?stable=1 keeps this window's session on Stable.)
    if (on && sessionStorage.getItem(ESCAPE) === id) return;
    if (on === devOn() && round === devRound()) return;
    remember(id, on, round);
    releaseWindow()?.__orbitFollow?.(false);
  } catch {}
}
function move(w, next) {
  const apps = w.ORBIT_HOST?.held?.() || [];
  const current = w.ORBIT_HOST?.shown?.();
  const page = new URL(w.location.href);
  const tag = whichTag();
  let to = w.ORBIT_WINDOW ? baseFor(next) + '/app/' + page.search + page.hash : releasePath(page.pathname + page.search + page.hash, next);
  if (w.ORBIT_WINDOW && tag && !page.searchParams.has('o')) {
    const url = new URL(to, page);
    url.searchParams.set('o', tag);
    to = url.pathname + url.search + url.hash;
  }
  if (current && BRANDS[current]) {
    const params = new URLSearchParams({ open: appPath(pathOf(current)) });
    if (tag) params.set('o', tag);
    to = baseFor(next) + '/app/?' + params;
  }
  if (apps.length) w.sessionStorage.setItem(REOPEN, JSON.stringify({ apps, next, at: Date.now() }));
  w.location.replace(to);
  w.__orbitLeaving = true;
}
export function takeReopen() {
  try {
    const item = JSON.parse(sessionStorage.getItem(REOPEN) || 'null');
    sessionStorage.removeItem(REOPEN);
    if (item?.next === activeBuild && Date.now() - item.at < 45000 && Array.isArray(item.apps)) return APP_ORDER.filter(id => item.apps.includes(id) && appsOf().includes(id));
  } catch {}
  return [];
}
// 開發版 on or off for every app on every device: checked that the whole build is there first, saved
// to the Pass (save: its stamp), copied here, then the window moves (each frame opens again on its build).
export async function changeRelease(on, stillOpen, save) {
  const w = releaseWindow();
  if (!w || w.__orbitSwitching) return 'busy';
  w.__orbitSwitching = true;
  let id;
  try {
    id = owner();
    if (!id) return 'account';
    if (releaseBusy(w)) return 'busy';
    // (On: for the round open now, the one this device checked.)
    const round = on ? await releaseReady(previews[0]) : 0;
    if (on && !round) return 'unavailable';
    if (!stillOpen() || owner() !== id) return 'account';
    if (releaseBusy(w)) return 'busy';
    const old = devOn(), oldRound = devRound();
    try {
      const stamp = await save(on ? `${previews[0]}#${round}` : '');
      if (owner() !== id) return 'account';
      localStorage.setItem(TIME + id, String(stamp));
      sessionStorage.removeItem(ESCAPE);
      remember(id, on, round);
      if (devOn() !== on) throw Error('storage');
      if (releaseBusy(w)) return 'busy';
      move(w, requested());
    } catch {
      if (owner() === id && (devOn() !== old || devRound() !== oldRound)) remember(id, old, oldRound);
      return 'storage';
    }
    return 'ok';
  } catch { return 'storage'; }
  finally { w.__orbitSwitching = false; }
}

// The shared 開發版 now (Jay 12-26: one, any branch deployed to it by hand): its name and round while
// it's open, else null (nothing on it, merged, offline: the Pass says there's no 開發版).
export async function sharedDev(fetcher = fetch) {
  try {
    const res = await fetcher(baseFor(previews[0]) + '/release.json', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const m = await res.json();
    if (m.channel !== 'development' || m.branch !== previews[0] || m.active !== true || !Number.isInteger(m.round) || m.round < 1) return null;
    const name = m.name && typeof m.name.zh === 'string' && m.name.zh ? { zh: String(m.name.zh).slice(0, 40), en: String(m.name.en || m.name.zh).slice(0, 40) } : null;
    return { round: m.round, name };
  } catch { return null; }
}

// Returning to an already loaded preview needs only its live status.
async function stillPublished(branch) {
  try {
    const res = await fetch(baseFor(branch) + '/release.json', {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500)
    });
    if (res.status === 404 || res.status === 410) return false;
    if (!res.ok) return true;
    const manifest = await res.json();
    return manifest.branch === branch && manifest.active === true && manifest.round === devRound();
  } catch { return true; }
}

// A cold launch, a return from back/forward cache, or another open window.
// A direct link never opts anyone in. /app/?stable=1 is the escape hatch.
// A page that answers for one build only (window.ORBIT_STAY, set before the kit loads): the
// connect page (site/app/mcp/) posts to its own build's server, so it never moves. It did: opened
// in an AI app's sign-in window, with no 開發版 copy kept there, 開發版's page went to Stable's
// address, which has no such page, and the phone showed an empty file (Jay 12-18).
export async function watchRelease() {
  const w = releaseWindow();
  if (!w || w !== globalThis || w.__orbitReleaseWatch || w.ORBIT_STAY) return;
  w.__orbitReleaseWatch = true;
  try {
    const url = new URL(location.href);
    if (url.searchParams.get('stable') === '1') {
      sessionStorage.setItem(ESCAPE, owner());
      remember(owner(), false);
      sessionStorage.removeItem(REOPEN);
      url.searchParams.delete('stable');
      history.replaceState(history.state, '', url);
    }
  } catch {}
  let running;
  const follow = initial => {
    if (running) return running;
    running = (async () => {
      // Opening a wallet may start a background write while versions are in
      // flight. Allow that write to finish, without overriding a real edit.
      const settled = async () => {
        for (let i = 0; i < 10; i++) {
          if (!releaseBusy(w)) return true;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        return !releaseBusy(w);
      };
      while (!w.__orbitSwitching && !w.__orbitLeaving) {
        const wanted = requested();
        const listed = devOn();
        if (!wanted && !development && !framesOff(w)) return;
        const id = owner();
        if (!initial && !(await settled())) return;
        const from = location.href;
        let next = wanted;
        // (Already on it, as Orbit's page opened it: only whether it's still published, one small file,
        // nothing waited on. A withdrawn or merged build: the choice of it does nothing any more, so it goes.)
        // (A round merged, or a newer one open: this one's choice goes, here and, by the session, in the Pass.)
        const round = devRound();
        if (listed && !(await (next === activeBuild ? stillPublished(previews[0]) : releaseReady(previews[0], fetch, round)))) {
          if (devOn() !== listed || devRound() !== round) continue;
          if (!(await releaseReady(''))) return;
          if (round) localStorage.setItem(OVER_KEY, id + ':' + round);
          remember(id, false);
          next = '';
        }
        if (requested() !== next) continue;
        if ((next === activeBuild && !framesOff(w)) || (!initial && !(await settled()))) return;
        if (w.__orbitLeaving || w.__orbitSwitching || owner() !== id) return;
        if (location.href !== from || requested() !== next) continue;
        move(w, next);
      }
    })().catch(() => {}).finally(() => { running = null; });
    return running;
  };
  w.__orbitFollow = follow;
  w.addEventListener('storage', e => { if ([DEV_APPS_KEY, RELEASE_KEY, 'orbit.account'].includes(e.key)) follow(false); });
  w.addEventListener('pageshow', e => { if (e.persisted) { w.__orbitLeaving = false; follow(false); } });
  // (Every 15 minutes while any app is on 開發版: is the build still there. A timer that never keeps a test's process alive.)
  if (development || devOn()) w.setInterval(() => { if (!document.hidden) follow(false); }, 15 * 60_000)?.unref?.();
  // (The Pass's own word, asked by Orbit's page in its first lines: no app loads before it, a moment at most.)
  // (Gone to the other build: Orbit's page asks for nothing more here.)
  if (await passWord(w)) return new Promise(() => {});
  // (This device's copy.)
  try { follow(true); } catch {}
}

// The Pass's word on 開發版 as Orbit's page opens (site/app/index.html asks the Worker in its first
// lines, eco.js ecoBuild), waited for up to EARLY_WAIT from then, before any app is asked for: an Orbit
// installed on its own keeps a copy of its own, and opened on Stable after the switch was turned on in
// another one (Jay 12-18: on in Sports, Weather alone stayed on Stable). Newer than the copy, it
// becomes the copy, and a window on the other build goes there now, its app not loaded yet: one load.
// → whether it went. No answer in time (offline, slow): the copy decides, the Pass's read follows.
export const EARLY_WAIT = 1500;
async function passWord(w) {
  const ask = w.__orbitBuildAsk;
  if (!ask) return false;
  w.__orbitBuildAsk = null;
  const left = Math.max(0, (Number(w.__orbitBuildAt) || 0) + EARLY_WAIT - Date.now());
  let timer;
  const got = await Promise.race([Promise.resolve(ask).catch(() => null), new Promise(done => { timer = setTimeout(() => done(null), left); })]);
  clearTimeout(timer);
  try {
    const id = owner();
    if (!id || !got || got.account !== id || (got.build !== '' && got.build !== previews[0]) || !Number.isFinite(got.t)) return false;
    if (got.t <= Number(localStorage.getItem(TIME + id) || 0)) return false;
    localStorage.setItem(TIME + id, String(got.t));
    const on = got.build === previews[0] && Number.isInteger(got.round) && got.round > 0;
    // (/app/?stable=1 keeps this window's session on Stable.)
    if (on && sessionStorage.getItem(ESCAPE) === id) return false;
    if (on !== devOn() || (on && got.round !== devRound())) remember(id, on, on ? got.round : 0);
    const next = requested();
    // (To 開發版: follow() checks the round is still open before it moves, so a choice of a round
    // already merged never sends a phone there and back.)
    if (next) return false;
    if (next === activeBuild || w.__orbitSwitching || w.__orbitLeaving) return false;
    move(w, next);
    return true;
  } catch { return false; }
}

// The Pass read as an app opens or comes back: in the background, never holding the app (it held it
// up to 4.5 s, 12-16, waiting for the Pass to say which build). A changed choice moves the window from
// adoptBuild.
export function releaseGate(win, read) {
  Promise.resolve().then(read).catch(() => {});
  return Promise.resolve();
}
