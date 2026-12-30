// ---- How Orbit is used, counted without knowing who (Jay 2026-11-14) ----
// Jay: "if collecting data from users could help our app or give us
// analytical data, start collecting". What helps: which apps and tabs are
// opened, how fast they open, what breaks, where people stop in sign-in or
// setup, and on what kind of screen. What doesn't, and is never sent: who
// you are (no account id, no device id, no address kept), what you type or
// keep (notes, money, searches, schedules), where you are, what a page's
// address carries after its tab name (#qh= sign-ins, a stock, a law).
//
//   - What is used, by name (Jay 12-30: "collect more data aggressively… it gotta be no personal
//     stamp"): the buttons tapped and sheets opened (their names in the code, by themselves), and what
//     an app says with usageCount('league', 'nba'), usageHas('league', [...]): public things only (a
//     league, a news topic, a kind of transport), never a place, a stock, a search or a name typed.
//   - Whose it is, only as mine or not mine: the owner's own passes (marked in the admin panel) say so,
//     so his use can be left out. Everyone else's say nothing.
//   - Counts only. The phone keeps, for itself, the day it first opened each
//     app and the last day, week and month it did (localStorage
//     `orbit.usage.days.v1`); a beacon then says "first open today" as a flag,
//     never an id, so the proxy (usage.js) can add up devices a day, a week,
//     a month, and how many come back, without telling one from another.
//   - A beacon (sendBeacon, a few hundred bytes) as the page is put away,
//     at most one every 30 s; what wasn't sent waits on the phone for the
//     next one. Never from a page off our domain (a preview, a test).
//   - Off: the Pass sheet's 使用統計 switch (following the account, as
//     連結 does), or a browser asking sites not to track (Global Privacy
//     Control). Off sends nothing and clears what waits.
//   - What is said, why and for how long: /privacy/ (site/privacy/).
//
// The proxy reads the same shapes with `cleanBeacon` (used both sides).

import { BRANDS } from './brand.mjs';
import { API, onDomain } from './domain.mjs';

const WAIT_KEY = 'orbit.usage.wait.v1:'; // + the app: what waits to be sent
const DAYS_KEY = 'orbit.usage.days.v1'; // each app's first, last day, week and month here
const OFF_KEY = 'orbit.usage.off.v1';
// (v2: said once more on 12-30, as what is used is counted by name too.)
const NOTICE_KEY = 'orbit.usage.notice.v2';
const EVERY_MS = 30_000;
const DAY_MS = 86_400_000;
const ERRS = 15; // different errors a beacon

// ---- The shapes (both sides) ----
// An app's id: the kit's (BRANDS), Orbit itself ('suite'), the Pass's page,
// the giveaway, the policy pages.
export const USAGE_APPS = [...Object.keys(BRANDS), 'suite', 'pass', 'key', 'legal'];
const NAME = /^[a-z][a-z0-9-]{0,23}$/;
const STEP = /^[a-z][a-z0-9-]{0,23}:[a-z][a-z0-9-]{0,31}$/;
// What's used: 'area:what', both from the code or a public list (never typed words).
const USE = /^[a-z][a-z0-9-]{0,15}:[a-z0-9][a-z0-9.-]{0,39}$/;
// Slow moments (perfWatch): a tap that took 200 ms or more to answer, one of half a second, an opening with no connection.
const PERF = ['tap', 'slow', 'stuck', 'offline'];
// Load times, in buckets (ms: the upper edge).
export const LOAD_EDGES = [500, 1000, 1500, 2000, 3000, 5000, 8000, 15000];
export const loadBucket = ms => String(LOAD_EDGES.find(e => ms < e) || 'more');
export const DIMS = {
  where: ['orbit', 'home', 'web'],
  dev: ['phone', 'tablet', 'computer'],
  os: ['ios', 'android', 'mac', 'windows', 'other'],
  lang: ['zh', 'en'],
  theme: ['dark', 'light'],
  signed: ['yes', 'no']
};

// Taiwan's day, its week (the Monday) and its month: the proxy counts by Taiwan's.
export const twDayOf = (t = Date.now()) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
export function weekOf(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

// Not breakage: the browser's note that a ResizeObserver's answer moved the layout (nothing is lost), and a
// read the page called off itself (AbortError). They were 9 in 10 of the counted errors (Jay 11-26:
// "check the 使用 tab's most common errors"), hiding the real ones.
export const NOT_AN_ERROR = /^ResizeObserver loop|^The (operation|user) (was )?abort|^AbortError|signal is aborted/i;
// An error said without anything a person typed or kept: addresses,
// numbers, quoted text and long words go; at most 100 characters, with the
// file's name (never its path or query) and where in it: the function's name in the code, else the
// line (a deployed file is one line, so the line alone said nothing).
export function errSig(message, file = '', at = 0) {
  let m = String(message || 'error')
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/\S+@\S+/g, '<at>')
    .replace(/(["'`“「])[^"'`”」]*(["'`”」])/g, '$1…$2')
    .replace(/\b[0-9a-f]{12,}\b/gi, '<id>')
    .replace(/\d+(\.\d+)?/g, '#')
    .replace(/[^\x20-\x7e一-鿿…<>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const f = String(file || '')
    .split(/[?#]/)[0]
    .split('/')
    .pop()
    .replace(/[^\w.-]/g, '')
    .slice(0, 40);
  return f ? `${m} @${f}:${/^[A-Za-z_$][\w$]{0,39}$/.test(at) ? at : Math.max(0, at | 0)}` : m;
}
// Where an error came from, by its stack's first line in a file of ours: { file, at }.
export function errAt(stack) {
  for (const l of String(stack || '').split('\n')) {
    const m = l.match(/([\w.-]+\.m?js)(?:\?[^:]*)?:(\d+)(?::\d+)?/);
    if (m) return { file: m[1], at: (l.match(/^\s*(?:at\s+)?(?:async\s+)?(?:[\w$]+\.)*([A-Za-z_$][\w$]*)\s*(?:@|\()/) || [])[1] || Number(m[2]) || 0 };
  }
  return { file: '', at: 0 };
}
// Where it happened, as { os, tab, kit }: the system and its version (ios27), the tab, the kit's hash.
const WHERE = { os: /^[a-z]{2,8}\d{0,3}$/, tab: NAME, kit: /^[0-9a-f]{6}$/ };

// A beacon, as the proxy takes it (anything else dropped): null when it's
// no beacon at all.
export function cleanBeacon(b) {
  if (!b || typeof b !== 'object' || b.v !== 1 || !USAGE_APPS.includes(b.app)) return null;
  const n = (v, max) => Math.min(Math.max(0, Math.floor(Number(v) || 0)), max);
  const flags = v => (Array.isArray(v) ? [n(v[0], 1), n(v[1], 1)] : [0, 0]);
  const counts = (o, re, max, limit) =>
    Object.fromEntries(
      Object.entries(o && typeof o === 'object' ? o : {})
        .filter(([k]) => re.test(k))
        .slice(0, limit)
        .map(([k, v]) => [k, n(v, max)])
        .filter(([, v]) => v > 0)
    );
  const dims = {};
  for (const [k, vals] of Object.entries(DIMS)) if (vals.includes(b.dims?.[k])) dims[k] = b.dims[k];
  const coh = typeof b.coh === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.coh) ? b.coh : '';
  const errs = {};
  const at = {};
  for (const [k, v] of Object.entries(b.err && typeof b.err === 'object' ? b.err : {}).filter(([k]) => !NOT_AN_ERROR.test(k)).slice(0, ERRS)) {
    const [, file = '', where = 0] = k.match(/ @([\w.-]+):([\w$]+)$/) || [];
    const s = errSig(k.replace(/ @[\w.-]+:[\w$]+$/, ''), file, where);
    if (!s) continue;
    errs[s] = (errs[s] || 0) + n(v, 50);
    const w = Object.entries(b.at?.[k] || {}).filter(([x, y]) => typeof y === 'string' && WHERE[x]?.test(y));
    if (w.length) at[s] = Object.fromEntries(w);
  }
  return {
    app: b.app,
    open: n(b.open, 20),
    day: flags(b.day),
    week: flags(b.week),
    month: flags(b.month),
    fresh: flags(b.fresh),
    dims,
    coh,
    tabs: counts(b.tabs, NAME, 500, 30),
    step: counts(b.step, STEP, 50, 20),
    load: b.load == null ? null : n(b.load, 600_000),
    sec: n(b.sec, 6 * 3_600),
    use: counts(b.use, USE, 200, 80),
    has: counts(b.has, USE, 1, 80),
    perf: counts(b.perf, { test: k => PERF.includes(k) }, 500, 8),
    mine: b.mine === true,
    at,
    err: errs
  };
}

// ---- On the phone ----
const g = globalThis;
const store = {
  get(k) {
    try {
      return JSON.parse(g.localStorage?.getItem(k) || 'null');
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v == null) g.localStorage?.removeItem(k);
      else g.localStorage?.setItem(k, JSON.stringify(v));
    } catch {}
  }
};

// Whether counting is on here: the person's switch (on unless turned off),
// and no Global Privacy Control.
export const usageAsked = () => Boolean(store.get(OFF_KEY));
export function usageOn() {
  if (g.navigator?.globalPrivacyControl === true) return false;
  return store.get(OFF_KEY)?.off !== true;
}
// The switch: kept here (with its time), and on the pass when signed in
// (`s`: the session, as the 連結 switch). Off clears what waits.
export function setUsageOn(on, s = null) {
  const v = { off: !on, t: Date.now() };
  store.set(OFF_KEY, v);
  if (!on) {
    pending = null;
    store.set(WAIT_KEY + appId(), null);
  }
  s?.write?.({ wallet: { settings: { usage: { value: on ? 'on' : 'off', t: v.t } } } })?.catch?.(() => {});
  return on;
}
// The pass's choice, when newer than this device's.
export function adoptUsage(wallet) {
  const held = wallet?.settings?.usage;
  const mine = store.get(OFF_KEY);
  if (!held?.value || !(Number(held.t) > (Number(mine?.t) || 0))) return false;
  store.set(OFF_KEY, { off: held.value === 'off', t: Number(held.t) });
  if (held.value === 'off') pending = null;
  return true;
}
// The first-open notice, seen (kit pass.mjs / orbit.mjs show it once).
export const usageNoticeSeen = () => Boolean(store.get(NOTICE_KEY)) || usageAsked();
export const markUsageNotice = () => store.set(NOTICE_KEY, Date.now());

// What the kit tells us about this page (orbit.mjs fills them in).
export const usageProbe = { signed: () => false, inSuite: () => false, mine: () => false, kit: () => '' };

let pending = null;
let started = false;
let lastSent = 0;
let shownAt = 0;
let tabNow = '';

function appId() {
  const d = g.document?.documentElement?.dataset?.app;
  if (d && USAGE_APPS.includes(d)) return d;
  const first = String(g.location?.pathname || '').split('/')[1] || '';
  if (first === 'app') return 'suite';
  if (first === 'privacy' || first === 'terms') return 'legal';
  if (first === 'pass' || first === '') return 'pass';
  if (first === 'key') return 'key';
  return Object.keys(BRANDS).find(k => BRANDS[k].slug === first) || '';
}
function dims() {
  const ua = String(g.navigator?.userAgent || '');
  const touch = (g.navigator?.maxTouchPoints || 0) > 1;
  const w = Math.min(g.screen?.width || 0, g.screen?.height || 0);
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch);
  const os = ios ? 'ios' : /Android/.test(ua) ? 'android' : /Macintosh/.test(ua) ? 'mac' : /Windows/.test(ua) ? 'windows' : 'other';
  const coarse = g.matchMedia?.('(pointer: coarse)').matches;
  const dev = !coarse && !touch ? 'computer' : w >= 600 ? 'tablet' : 'phone';
  const home = g.matchMedia?.('(display-mode: standalone)').matches || g.navigator?.standalone === true;
  let framed = false;
  try {
    framed = g.parent !== g && Boolean(g.parent?.ORBIT_HOST);
  } catch {}
  return {
    where: framed || usageProbe.inSuite() ? 'orbit' : home ? 'home' : 'web',
    dev,
    os,
    lang: /^en/i.test(g.document?.documentElement?.lang || '') ? 'en' : 'zh',
    theme: g.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    signed: usageProbe.signed() ? 'yes' : 'no'
  };
}
const fresh = () => ({ open: 0, day: [0, 0], week: [0, 0], month: [0, 0], fresh: [0, 0], tabs: {}, step: {}, use: {}, has: {}, perf: {}, load: null, sec: 0, err: {}, at: {} });
function bag() {
  if (!pending) pending = { ...fresh(), ...store.get(WAIT_KEY + appId()) };
  return pending;
}
const add = (o, k, by = 1) => (o[k] = (o[k] || 0) + by);

// This page's opening: first today, this week, this month, ever (this app
// and any app), and the week this phone first opened Orbit.
function opened(now = Date.now()) {
  const app = appId();
  const b = bag();
  b.open = (b.open || 0) + 1;
  const seen = store.get(DAYS_KEY) || {};
  const day = twDayOf(now);
  const week = weekOf(day);
  const month = day.slice(0, 7);
  const mark = (k, idx) => {
    const was = seen[k] || {};
    if (!was.first) {
      was.first = day;
      b.fresh[idx] = 1;
    }
    if (was.day !== day) b.day[idx] = 1;
    if (was.week !== week) b.week[idx] = 1;
    if (was.month !== month) b.month[idx] = 1;
    seen[k] = { ...was, day, week, month };
  };
  mark(app, 0);
  mark('*', 1);
  b.coh = weekOf(seen['*'].first);
  b.dims = dims();
  if (g.navigator?.onLine === false) add(b.perf, 'offline');
  store.set(DAYS_KEY, seen);
}

export function usageTab(id) {
  if (!started || !NAME.test(String(id))) return;
  tabNow = String(id);
  add(bag().tabs, tabNow);
}
// Something used, by its name in the code or a public list: usageCount('league', 'nba').
export function usageCount(area, what = 'on', by = 1) {
  const k = `${area}:${String(what ?? '').toLowerCase()}`;
  if (!started || !USE.test(k)) return;
  const { use } = bag();
  if (use[k] || Object.keys(use).length < 80) add(use, k, by);
}
// What's followed or switched on here, once a device a week: usageHas('league', ['nba', 'cpbl']); none: 'none'.
export function usageHas(area, list) {
  if (!started) return;
  const seen = store.get(DAYS_KEY) || {};
  const week = weekOf(twDayOf());
  const k = `has:${appId()}:${area}`;
  if (seen[k] === week) return;
  const { has } = bag();
  for (const x of list.length ? new Set(list.map(v => String(v).toLowerCase())) : ['none']) if (USE.test(`${area}:${x}`)) has[`${area}:${x}`] = 1;
  store.set(DAYS_KEY, { ...seen, [k]: week });
}
// A step in a flow (sign-in, sign-up, Orbit's setup): 'area:step'.
export function usageStep(name) {
  if (!started || !STEP.test(String(name))) return;
  add(bag().step, String(name));
}
export function noteError(message, file, line, stack = '') {
  if (NOT_AN_ERROR.test(String(message || ''))) return;
  const b = bag();
  const from = errAt(stack);
  const k = errSig(message, from.file || file, from.file ? from.at : line);
  if (!b.err[k] && Object.keys(b.err).length >= ERRS) return;
  add(b.err, k);
  const v = (String(g.navigator?.userAgent || '').match(/Version\/(\d+)|Chrome\/(\d+)/) || []).slice(1).find(Boolean) || '';
  b.at[k] = { os: `${dims().os}${v}`, ...(tabNow ? { tab: tabNow } : {}), kit: String(usageProbe.kit() || '').slice(0, 6) };
}
// The buttons tapped, by their name in the code (data-action, data-act, data-tool, a fixed id): what each app's
// features are used for, with nothing for the app to say. A name with a digit in it is a thing's, not a
// button's: not counted.
const TAP = /^[a-z][a-z-]{2,31}$/;
function tapWatch() {
  g.document.addEventListener(
    'click',
    e => {
      const el = e.target?.closest?.('[data-action], [data-act], [data-tool], button[id], a[id]');
      const name = String(el?.dataset?.action || el?.dataset?.act || el?.dataset?.tool || el?.id || '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
      if (TAP.test(name)) usageCount('tap', name);
    },
    { capture: true, passive: true }
  );
  // How long a tap took to be answered (Event Timing, where the browser has it).
  try {
    let last = 0;
    new g.PerformanceObserver(list => {
      for (const x of list.getEntries()) {
        if (!x.interactionId || x.interactionId === last) continue;
        last = x.interactionId;
        add(bag().perf, x.duration >= 500 ? 'stuck' : x.duration >= 200 ? 'slow' : 'tap');
      }
    }).observe({ type: 'event', durationThreshold: 40 });
  } catch {}
}

// What waits, sent if it's been 30 s since the last (else kept on the
// phone for the next time): true when a beacon went.
export function sendUsage(now = Date.now()) {
  if (!started || !pending) return false;
  if (!usageOn()) {
    pending = null;
    return false;
  }
  if (shownAt) {
    pending.sec += Math.round((now - shownAt) / 1000);
    shownAt = g.document?.visibilityState === 'visible' ? now : 0;
  }
  const p = pending;
  if (!p.open && ![p.tabs, p.step, p.use, p.has, p.err].some(o => Object.keys(o).length) && p.load == null && p.sec < 5) return false;
  const app = appId();
  let sent = false;
  if (now - lastSent >= EVERY_MS) {
    try {
      sent = typeof g.navigator?.sendBeacon === 'function' && g.navigator.sendBeacon(`${API}/usage`, new Blob([JSON.stringify({ v: 1, app, ...p, ...(usageProbe.mine() ? { mine: true } : {}) })], { type: 'text/plain' }));
    } catch {}
  }
  if (sent) {
    lastSent = now;
    // (What it's opened with goes along with each: the counts can be read for phones or for iPads alone.)
    pending = { ...fresh(), dims: p.dims };
    store.set(WAIT_KEY + app, null);
  } else store.set(WAIT_KEY + app, p);
  return sent;
}

export function watchUsage() {
  if (started || !g.document || !g.location || !onDomain || !usageOn() || !appId()) return;
  started = true;
  opened();
  shownAt = g.document.visibilityState === 'visible' ? Date.now() : 0;
  // How long until the loading cover lifts (boot.js's #loading hidden), from the page's start.
  const cover = g.document.getElementById('loading');
  if (cover && !cover.hidden && typeof MutationObserver === 'function') {
    const mo = new MutationObserver(() => {
      if (!cover.hidden && cover.isConnected) return;
      mo.disconnect();
      if (bag().load == null) bag().load = Math.round(g.performance?.now?.() || 0);
    });
    mo.observe(cover, { attributes: true, attributeFilter: ['hidden'] });
    if (g.document.body) mo.observe(g.document.body, { childList: true });
  }
  g.addEventListener('error', e => e?.message && noteError(e.message, e.filename, e.lineno, e.error?.stack));
  g.addEventListener('unhandledrejection', e => e?.reason?.name !== 'AbortError' && noteError(e?.reason?.message || String(e?.reason || 'rejected'), '', 0, e?.reason?.stack));
  tapWatch();
  g.document.addEventListener('visibilitychange', () => {
    if (g.document.visibilityState === 'hidden') sendUsage();
    else shownAt = Date.now();
  });
  g.addEventListener('pagehide', () => sendUsage());
}

if (g.document) {
  if (g.document.readyState === 'loading') g.document.addEventListener('DOMContentLoaded', () => watchUsage(), { once: true });
  else setTimeout(() => watchUsage(), 0);
}
