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
import { APP_ORDER, BRANDS, pathOf, DEFAULT_LOOK, isLook, lookApp } from './brand.mjs';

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

// The account on this device chooses a build. The normal path is always Stable.
// Only the outer Orbit window navigates. An embedded app never switches on its own.
export const RELEASE_KEY = 'orbit.release.account';
const REOPEN = 'orbit.release.reopen';
export const devBase = '/__dev';
export const development = !!globalThis.location?.pathname?.startsWith(devBase + '/');
export function releasePath(path, next = development) {
  const p = String(path || '');
  if (!/^\/(?!\/)/.test(p) || /[\\\r\n]/.test(p)) return '/app/';
  const clean = p.startsWith(devBase + '/') ? p.slice(devBase.length) : p;
  if (!/^\/(app|Orbit-[A-Za-z]+|sports|transit|weather|class|money|news|words|beats|law|securities)(?:\/|$)/.test(clean)) return '/app/';
  const url = new URL(clean, 'https://orbit.invalid');
  if (url.pathname !== clean.split(/[?#]/)[0]) return '/app/';
  return (next ? devBase : '') + clean;
}
function owner() {
  const id = localStorage.getItem('orbit.account');
  return /^[0-9a-f]{16}$/.test(id) && localStorage.getItem('orbit.refresh') ? id : '';
}
export function releaseWindow() {
  try {
    const w = globalThis.top;
    if (!w || w.location.origin !== location.origin || !w.ORBIT_WINDOW && !/^\/(?:__dev\/)?(?:app|sports|transit|weather|class|money|news|words|beats|law|securities|Orbit-[A-Za-z]+)\//.test(location.pathname)) return null;
    if (w !== globalThis && !w.ORBIT_HOST) return null;
    return w;
  } catch { return null; }
}

// Confirm the whole release is reachable. A partial upload, captive portal,
// offline cache or older kit never changes a user's choice.
export async function releaseReady(next, fetcher = fetch) {
  const base = next ? devBase : '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  const read = async path => {
    const response = await fetcher(base + path, { cache: 'no-store', redirect: 'error', signal: controller.signal });
    if (!response.ok) throw Error('unavailable');
    return response;
  };
  try {
    const folders = APP_ORDER.map(id => pathOf(id).replace(/^\/__dev\//, '/'));
    const versions = await Promise.all(['/Orbit-Core/kit/', ...folders].map(async folder => (await read(folder + 'version.json')).json()));
    if (versions.some(v => !v || typeof v.version !== 'string' || !v.version)) return false;
    if (versions[0].channel !== (next ? 'development' : 'stable')) return false;
    const door = await (await read('/app/')).text();
    return door.includes('ORBIT_KIT') && door.includes('orbit-release-' + (next ? 'development' : 'stable'));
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

function requested() {
  const id = owner();
  return !!id && localStorage.getItem(RELEASE_KEY) === id;
}
function move(w, next) {
  const apps = w.ORBIT_HOST?.held?.() || [];
  const current = w.ORBIT_HOST?.shown?.();
  const page = new URL(w.location.href);
  const tag = whichTag();
  let to = w.ORBIT_WINDOW ? (next ? devBase : '') + '/app/' + page.search + page.hash : releasePath(page.pathname + page.search + page.hash, next);
  if (w.ORBIT_WINDOW && tag && !page.searchParams.has('o')) {
    const url = new URL(to, page);
    url.searchParams.set('o', tag);
    to = url.pathname + url.search + url.hash;
  }
  if (current && BRANDS[current]) {
    const params = new URLSearchParams({ open: releasePath(pathOf(current), next) });
    if (tag) params.set('o', tag);
    to = (next ? devBase : '') + '/app/?' + params;
  }
  if (apps.length) w.sessionStorage.setItem(REOPEN, JSON.stringify({ apps, next, at: Date.now() }));
  w.location.replace(to);
}
export function takeReopen() {
  try {
    const item = JSON.parse(sessionStorage.getItem(REOPEN) || 'null');
    sessionStorage.removeItem(REOPEN);
    if (item?.next === development && Date.now() - item.at < 45000 && Array.isArray(item.apps)) return APP_ORDER.filter(id => item.apps.includes(id) && appsOf().includes(id));
  } catch {}
  return [];
}
export async function changeRelease(next, stillOpen) {
  const w = releaseWindow();
  if (!w || w.__orbitSwitching) return 'busy';
  w.__orbitSwitching = true;
  let id;
  try {
    id = owner();
    if (!id) return 'account';
    if (releaseBusy(w)) return 'busy';
    if (!(await releaseReady(next))) return 'unavailable';
    if (!stillOpen() || owner() !== id) return 'account';
    if (releaseBusy(w)) return 'busy';
    const old = localStorage.getItem(RELEASE_KEY);
    try {
      if (next) localStorage.setItem(RELEASE_KEY, id);
      else localStorage.removeItem(RELEASE_KEY);
      if (requested() !== next) throw Error('storage');
      move(w, next);
    } catch {
      if (old) localStorage.setItem(RELEASE_KEY, old);
      else localStorage.removeItem(RELEASE_KEY);
      return 'storage';
    }
    return 'ok';
  } catch { return 'storage'; }
  finally { w.__orbitSwitching = false; }
}

// A cold launch, a return from back/forward cache, or another open window.
// A direct link never opts anyone in. /app/?stable=1 is the escape hatch.
export function watchRelease() {
  const w = releaseWindow();
  if (!w || w !== globalThis || w.__orbitReleaseWatch) return;
  w.__orbitReleaseWatch = true;
  try {
    const url = new URL(location.href);
    if (url.searchParams.get('stable') === '1') {
      localStorage.removeItem(RELEASE_KEY);
      sessionStorage.removeItem(REOPEN);
      url.searchParams.delete('stable');
      history.replaceState(history.state, '', url);
    }
  } catch {}
  let checking = false;
  const follow = async initial => {
    if (checking || w.__orbitSwitching) return;
    checking = true;
    try {
      const next = requested();
      if (next === development || (!initial && releaseBusy(w))) return;
      const from = location.href;
      // If the preview has been withdrawn the normal URL stays usable.
      if (next && !(await releaseReady(true))) return;
      if (location.href !== from || requested() !== next || (!initial && releaseBusy(w))) return;
      move(w, next);
    } catch { /* unavailable storage leaves Stable in place */ }
    finally { checking = false; }
  };
  w.addEventListener('storage', e => { if (e.key === RELEASE_KEY) follow(false); });
  w.addEventListener('pageshow', e => { if (e.persisted) follow(false); });
  w.addEventListener('focus', () => follow(false));
  return follow(true);
}
