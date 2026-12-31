// The kit: what every app shares, Orbit's and Orbit's. It lives in
// Orbit-Core/kit/ and is served from Orbit-Core's GitHub Pages; every
// app loads it from there (kit/loader.html), so one push changes it for all.
//
//   Orbit Securities   stock   where money lives and grows
//   Orbit Class         orbit   the class schedule
//   Orbit Weather       weather one forecast, pinned places
//   Orbit Transit       transit the map, buses, trains and metros
//   Orbit Sports        match   scores, schedules and stats
//   Orbit Words         vocab   English words
//   Orbit Beats         beats   beat pieces arranged into songs
//   Orbit Money         money   the person's own spending, accounts and invoices
//   Orbit News          news    each story as every side's outlets tell it
//
// The names, colours and marks are brand.mjs's. The Orbit Pass (the
// account, its looks, the truth about the money, every app and its guide) is the
// sheet behind every app's account button (pass.mjs).
//
// One account works everywhere: the Orbit Pass, a 10-character code for
// Orbit-Core's /eco. It is required: every app opens on a sign-in screen
// until the device is signed in, and the data proxy only answers signed-in
// apps. A device keeps a revocable sign-in, never the pass; another device
// signs in with the pass or a 10-minute device code. Behind the pass is one
// NT$ money pool (play money only), and the pass is the only place anything
// is saved.
//
// Every app at once, each in one place: Sports, Securities and the rest all
// run side by side, but one app runs on one device at a time (Safari and the
// home-screen app count as two). Opening the same app somewhere else makes
// that one live; the one left behind stops refreshing and says so, with a
// button to continue there. Links between the apps carry the sign-in along.

import { BRANDS, APP_ORDER, FAMILY, pathOf, homeOf, appIcon, familyMark, heroColors } from './brand.mjs';
import { DEV, cleanDev, TRIAL } from './brand.mjs';
import { releaseGate, changeRelease, adoptBuild, roundOver, PASS_KEY, releaseBusy, releaseWindow, watchRelease, devOn, sharedDev, encodeSetup, startOf, newId, WHICH_KEY, appsOf, whichTag } from './orbit-mine.mjs';
import { API, DOMAIN, MCP, SITE as HOME, HELLO, isApi, onDomain } from './domain.mjs';
import { passkeyHere, passkeyName, deviceName, makePasskey, usePasskey, forgetPasskey, cancelled } from './passkey.mjs';
import { icons, cell, pullToRefresh, setSheetDetent, toast, sheet, heroStyle, h as node } from './ui.mjs';
import { scrollBusy } from './hold-place.mjs';
import { covered, fitBeside, undock } from './wide.mjs';
import * as V from './vault.mjs';
import { NOTICE_KINDS } from './notice-kinds.mjs';
import { mergeHeard } from './family.mjs';
// (A picture drawn again never flashes: steady-pics.mjs, on import.)
import './steady-pics.mjs';
// (A phone's own outside reads counted, and sent back when one fails: source-watch.mjs, on import.)
import './source-watch.mjs';
// (How the apps are used, as counts with no id: usage.mjs, on import; its switch on the Pass sheet.)
import { usageProbe, usageTab, usageStep, usageOn, setUsageOn, adoptUsage, usageNoticeSeen, markUsageNotice } from './usage.mjs';

export const ECO_URL = `${API}/eco`;
export const PROXY_URL = `${API}/sports-proxy`;
export { API };

// The developer settings (devconfig.mjs, the admin panel's 設定): how often
// live data is read again, the switches. The device's copy at once, the
// Worker's read every five minutes behind it (a change reaches an open app
// within minutes, a reopened one at once).
const DEV_URL = `${API}/config`;
const DEV_KEY = 'orbit.dev';
let devNow = (() => {
  try {
    return cleanDev(JSON.parse(localStorage.getItem(DEV_KEY) || '{}'));
  } catch {
    return cleanDev();
  }
})();
let devReadAt = 0;
// (A page on localhost, our tools' previews reading the real Worker through its dev door, reads
// live data a third as often: they were two thirds of the server's day, 11-14. ?beat=real for
// the phones' pace.)
const LIVE_BEATS = new Set(['sportsList', 'sportsGame', 'f1Board', 'f1Feed', 'transitLive', 'transitBike']);
const beatHere = (() => {
  try {
    return /^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || '') && !/[?&]beat=real\b/.test(globalThis.location?.search || '') ? 3 : 1;
  } catch {
    return 1;
  }
})();
export const dev = key => {
  const v = devNow[key] ?? DEV[key]?.def;
  return beatHere > 1 && LIVE_BEATS.has(key) && typeof v === 'number' ? v * beatHere : v;
};
export function readDev() {
  if (typeof window === 'undefined' || Date.now() - devReadAt < 5 * 60_000) return;
  devReadAt = Date.now();
  fetch(DEV_URL, { signal: AbortSignal.timeout(8_000) })
    .then(r => (r.ok ? r.json() : null))
    .then(x => {
      if (!x) return;
      devNow = cleanDev(x);
      try {
        localStorage.setItem(DEV_KEY, JSON.stringify(devNow));
      } catch {}
    })
    .catch(() => {});
}
readDev();
// fn again every dev(key) seconds, the setting read at each beat (a change
// applies at the next one). Answers a stop.
// A sheet under a finger or on its way out: a live redraw then stutters
// the drag; a finger on the page or a fling still running: iOS stops a
// scroll whose content is swapped under it. Each beat waits till it's over.
export const sheetHeld = () => typeof document !== 'undefined' && Boolean(document.querySelector('dialog.q-sheet.q-dragging, dialog.q-sheet.q-leaving'));
// A beat put off for a finger or a scroll runs anyway past this: a live
// page is never held for good by a gesture the page lost the end of.
export const BEAT_WAIT_MAX_MS = 10_000;
export function everyDev(key, fn) {
  let timer = 0;
  let stopped = false;
  let heldSince = 0;
  const beat = soon => {
    timer = setTimeout(() => {
      if (stopped) return;
      // (Hidden, or open somewhere else: nothing asked; the beat runs the
      // moment the page is back and live.)
      if (beatsAsleep()) return void sleepingBeats.add(() => !stopped && ((heldSince = 0), beat(0)));
      readDev();
      // (A finger on the screen or a scroll still running: tried again in a moment, not drawn under it.)
      if (sheetHeld() || scrollBusy()) {
        heldSince ||= Date.now();
        if (Date.now() - heldSince < BEAT_WAIT_MAX_MS) return beat(400);
      }
      heldSince = 0;
      try {
        fn();
      } finally {
        beat();
      }
    }, soon ?? Math.max(1, dev(key)) * 1000);
  };
  beat();
  return () => ((stopped = true), clearTimeout(timer));
}
export const SITE = HOME;
export const BRAND = { name: 'Orbit', pass: 'Orbit Pass' };
export { BRANDS, FAMILY, appIcon, familyMark };

// Every app, by the id it stores under.
export const APPS = Object.fromEntries(
  Object.entries(BRANDS).map(([id, b]) => [id, { name: b.name, short: b.short, path: pathOf(id), color: b.color, role: b.role }])
);
export const appName = app => APPS[app]?.name || app;

// ---- The economy -------------------------------------------------------------------
//
// Balanced so money matters:
// a new pass opens with NT$200,000; every Monday (Taiwan time) pays a fixed
// NT$10,000, the same for every account, like a salary (eco.js pays it,
// back pay for weeks nobody came). With the wealth level rewards and 急難紓困
// for someone with nothing, those are the only money Orbit gives (the only
// borrowing is 融資 in Securities). All of it is shown in
// Securities (its 資金 tab: pay, 紓困, 財富等級, 真相); the Pass itself
// is the account and the family, never money.
export const ECONOMY = {
  start: 200_000,
  weekly: PAY_WEEK
};

// What the account is worth: the pool and Securities' holdings.
export const worthOf = wallet => poolBalance(wallet) + finiteOr0(wallet?.snap?.stock?.holdings);
// 財富等級: what the account is worth (worthOf) puts it on a level; the
// first time it reaches one, Orbit's economy pays the level's reward once
// (eco.js RANKS, the same table: `eco:rank:<id>`).
export const WEALTH_RANKS = [
  { id: 'start', min: 0, reward: 0, icon: '🌱', zh: '起步', en: 'Starter' },
  { id: 'thrifty', min: 300_000, reward: 30_000, icon: '🪙', zh: '小資族', en: 'Saver' },
  { id: 'solid', min: 500_000, reward: 50_000, icon: '💼', zh: '穩健', en: 'Steady' },
  { id: 'welloff', min: 1_000_000, reward: 100_000, icon: '🏡', zh: '百萬身價', en: 'Millionaire' },
  { id: 'affluent', min: 3_000_000, reward: 250_000, icon: '💎', zh: '富裕', en: 'Wealthy' },
  { id: 'tenmil', min: 10_000_000, reward: 600_000, icon: '👑', zh: '千萬富翁', en: 'Ten-millionaire' },
  { id: 'hundredmil', min: 100_000_000, reward: 3_000_000, icon: '🚀', zh: '億萬大亨', en: 'Tycoon' }
];
const rankName = (id, i) => {
  const r = WEALTH_RANKS.find(x => x.id === id);
  return r ? (i ? r.en : r.zh) : id;
};
// Where the money came from and went (all time, NT$): what the system gave
// (opening money, pay, level rewards, the owner's grants), the government
// (govOf: relief less taxes), Orbit's overdraft interest, and the account's own result (markets, savings: worth less the
// other three).
// 政府 (kit/gov.mjs): the same figures the admin page adds up.
import { govOf } from './gov.mjs';
import { twDay, finiteOr0, deviceNow } from './format.mjs';
export { govOf };
export function moneySides(wallet) {
  const gave = { start: 0, pay: 0, rank: 0, other: 0 };
  // What Orbit charges: overdraft interest.
  let fees = 0;
  for (const e of wallet?.entries || []) {
    if (e.app !== 'eco') continue;
    const a = Number(e.amount) || 0;
    if (e.kind === 'start') gave.start += a;
    else if (e.kind === 'pay') gave.pay += a;
    else if (e.kind === 'rank') gave.rank += a;
    // (A correction or prize from the admin page: money Orbit gave, either way.)
    else if (e.kind === 'rebase' || e.kind === 'admin') gave.other += a;
    else if (e.kind === 'od') fees -= a;
  }
  const given = gave.start + gave.pay + gave.rank + gave.other;
  const gov = govOf(wallet);
  const worth = worthOf(wallet);
  return { gave, given, fees, worth, gov, own: worth - given + fees - gov.net };
}
// The weekly pay: fixed, whatever the account holds (eco.js PAY.week).
export const paydayFor = () => ECONOMY.weekly;
// Below zero: an overdraft (1% a month, eco.js), fixed by selling something
// in Securities or borrowing on margin there.
export const OVERDRAFT_RATE = 0.01;

// The weekly pay and 急難紓困: pay.mjs, shared with the Worker.
import { PAY_WEEK, RELIEF, reliefCheck, nextPayday } from './pay.mjs';
export { PAY_WEEK, RELIEF, reliefCheck, nextPayday };

// ---- Looks: an avatar and a frame, free for everyone ------------------------------------
//
// The account button in every app can wear an avatar (the wallet setting
// `avatar`: { id }, one of brand.mjs's drawn planets) and a frame around
// it (`frame`: { id }), chosen in the Orbit Pass sheet (外觀). Every one is
// open to every account.
import { AVATARS, MEDAL_AVATARS, DEFAULT_AVATAR, avatarSrc } from './brand.mjs';
export { AVATARS, MEDAL_AVATARS, DEFAULT_AVATAR, avatarSrc };
export const FRAMES = [
  'bronze', 'silver', 'jade', 'gold', 'neon', 'aurora', 'sakura', 'ocean', 'ember', 'mint', 'sapphire', 'ruby', 'legend', 'prism', 'mythic', 'celestial',
  'pearl', 'matcha', 'milktea', 'sunset', 'midnight', 'forest', 'candy', 'lava', 'skylantern'
].map(id => ({ id }));

// Milestones: one for each app and one for the family, each in three tiers
// (銅, 銀, 金), every tier reached once and kept for good. Earning the
// first wears the milestone's avatar and frame (`ms-<id>`, both), drawn in
// the metal of the highest tier reached. Broad on purpose: goals anyone
// gets to by using the app. How far along:
// - what the wallet shows already: apps opened (`pass`), what the account
//   is worth (`stock`, worthOf);
// - `days`: the Taiwan days the app was opened, counted by the kit;
// - the rest: a count the app reports with milestone(s, id, n), or adds one
//   to with milestone(s, id).
// Kept on the pass as the wallet setting `ms.<id>`: { n, d (the last day
// counted), t (the tier reached), done (any tier: what an older kit reads) }.
// Before tiers there was one goal; a `done` from then is tier `was`.
export const TIERS = [
  { id: 'bronze', zh: '銅', en: 'Bronze' },
  { id: 'silver', zh: '銀', en: 'Silver' },
  { id: 'gold', zh: '金', en: 'Gold' }
];
const APP_COUNT = Object.keys(APPS).length;
// The Explorer first, then the apps in the family's order (APP_ORDER).
export const MILESTONES = [
  { id: 'pass', goals: [3, 6, APP_COUNT], was: 3, zh: 'Orbit 旅人', en: 'Explorer', unit: { zh: '個 App', en: 'apps' }, do: { zh: '用過 {n} 個 App', en: 'Use {n} Orbit apps' } },
  { id: 'stock', goals: [300_000, 1_000_000, 10_000_000], was: 2, money: true, zh: '身價', en: 'Net worth', unit: { zh: '', en: '' }, do: { zh: '身價到 {n}', en: 'Reach {n}' } },
  { id: 'vocab', goals: [100, 500, 2000], was: 2, zh: '單字量', en: 'Vocabulary', unit: { zh: '字', en: 'words' }, do: { zh: '熟記 {n} 個單字', en: 'Master {n} words' } },
  { id: 'beats', goals: [3, 10, 50], was: 2, zh: '歌單', en: 'Songbook', unit: { zh: '首', en: 'songs' }, do: { zh: '收藏 {n} 首歌', en: 'Keep {n} songs' } },
  { id: 'transit', goals: [3, 10, 50], was: 2, zh: '旅程', en: 'Journeys', unit: { zh: '趟', en: 'trips' }, do: { zh: '跟著導航抵達 {n} 趟', en: 'Finish {n} trips' } },
  { id: 'law', goals: [3, 10, 50], was: 2, zh: '好奇心', en: 'Curious mind', unit: { zh: '問', en: 'asked' }, do: { zh: '問 {n} 個法律問題', en: 'Ask {n} law questions' } },
  { id: 'match', goals: [7, 30, 100], was: 2, days: true, zh: '鐵粉', en: 'Superfan', unit: { zh: '天', en: 'days' }, do: { zh: '{n} 天打開 Sports', en: 'Open Sports on {n} days' } },
  { id: 'weather', goals: [7, 30, 100], was: 2, days: true, zh: '看天的人', en: 'Sky watcher', unit: { zh: '天', en: 'days' }, do: { zh: '{n} 天看天氣', en: 'Check the weather on {n} days' } },
  { id: 'orbit', goals: [7, 30, 100], was: 2, days: true, zh: '全勤', en: 'Attendance', unit: { zh: '天', en: 'days' }, do: { zh: '{n} 天打開課表', en: 'Open Class on {n} days' } },
  { id: 'money', goals: [7, 30, 100], was: 2, days: true, zh: '天天記帳', en: 'Daily books', unit: { zh: '天', en: 'days' }, do: { zh: '{n} 天記帳', en: 'Keep the books on {n} days' } },
  { id: 'news', goals: [7, 30, 100], was: 2, days: true, zh: '兼聽', en: 'Both sides', unit: { zh: '天', en: 'days' }, do: { zh: '{n} 天看新聞', en: 'Read the news on {n} days' } }
].sort((a, b) => (a.id === 'pass' ? -1 : b.id === 'pass' ? 1 : APP_ORDER.indexOf(a.id) - APP_ORDER.indexOf(b.id)));
const MS_FRAMES = MILESTONES.map(m => ({ id: `ms-${m.id}`, ms: m.id }));
const msKept = (wallet, id) => setting(wallet, `ms.${id}`, null) || {};
const keptTier = (m, kept) => Math.min(3, kept.t != null ? Math.floor(finiteOr0(kept.t)) : kept.done ? m.was : 0);
const tierAt = (m, n) => m.goals.filter(g => n >= g).length;
// { n, tier (0 none … 3 gold), goal (the next tier's, or gold's), from (the
// tier before's goal), done (a tier reached), max (gold) } for one
// milestone; n never past gold.
export function milestoneOf(wallet, m) {
  const kept = msKept(wallet, m.id);
  const n = m.id === 'pass' ? Object.keys(APPS).filter(a => wallet?.apps?.[a]).length : m.id === 'stock' ? Math.max(0, worthOf(wallet)) : finiteOr0(kept.n);
  const tier = Math.max(keptTier(m, kept), tierAt(m, n));
  return { n: Math.min(n, m.goals[2]), tier, goal: m.goals[Math.min(tier, 2)], from: tier ? m.goals[Math.min(tier, 3) - 1] : 0, done: tier > 0, max: tier === 3 };
}
export const earned = (wallet, id) => {
  const m = MILESTONES.find(x => x.id === id);
  return Boolean(m && wallet && milestoneOf(wallet, m).done);
};
const tierOf = (wallet, id) => {
  const m = MILESTONES.find(x => x.id === id);
  return m && wallet ? milestoneOf(wallet, m).tier : 0;
};
// What may be worn: the free ones, and an earned one.
const wearable = (wallet, x) => (x ? (x.ms || x.app ? earned(wallet, x.ms || x.app) : true) : false);
const worn = (wallet, key, list) => {
  const x = list.find(y => y.id === setting(wallet, key, null)?.id);
  return wearable(wallet, x) ? x : null;
};
// A milestone's avatar comes back as `ms-<id>.<tier>`, the tier's drawing
// (avatarSrc), and its frame with `tier`, for frameClass.
export const avatarOf = wallet => {
  const x = worn(wallet, 'avatar', [...AVATARS, ...MEDAL_AVATARS]);
  return x?.app ? { ...x, id: `${x.id}.${tierOf(wallet, x.app)}` } : x;
};
export const frameOf = wallet => {
  const x = worn(wallet, 'frame', [...FRAMES, ...MS_FRAMES]);
  return x?.ms ? { ...x, tier: tierOf(wallet, x.ms) } : x;
};
// The classes that draw a frame (a milestone's in its tier's metal).
export const frameClass = f => (f ? `q-framed q-frame-${f.id}${f.tier ? ` q-ms-t${f.tier}` : ''}` : '');

// An app's count toward its milestone: `n` the count now, or none to add
// one. Written to the pass only as it moves a tenth of the way to the next
// tier (or gets there), so a count reported often costs nothing.
const msWriting = new Set();
export function milestone(s, id, n = null) {
  const m = MILESTONES.find(x => x.id === id);
  const w = s?.wallet;
  if (!m || !w || msWriting.has(id)) return;
  const kept = msKept(w, id);
  const st = milestoneOf(w, m);
  if (st.max) return;
  const was = finiteOr0(kept.n);
  const now = n == null ? was + 1 : Math.max(was, Math.floor(finiteOr0(n)));
  const step = x => Math.floor((x / st.goal) * 10);
  if (now === was || (n != null && now < st.goal && step(now) === step(was))) return;
  msWrite(s, id, msValue(m, kept, now));
}
const msValue = (m, kept, n) => {
  const t = Math.max(keptTier(m, kept), tierAt(m, n));
  return { ...kept, n, t: t || undefined, done: t > 0 || undefined };
};
function msWrite(s, id, value) {
  msWriting.add(id);
  s.write?.({ wallet: settingPatch(`ms.${id}`, JSON.parse(JSON.stringify(value))) })
    .catch(() => {})
    .finally(() => msWriting.delete(id));
}
// Each time the wallet arrives: today counted for this app (once a Taiwan
// day), and a tier the wallet shows reached kept (worth can fall again;
// the tier stays).
function msTick(s) {
  const w = s.wallet;
  // (測試工具's clock moved: no made-up days counted on the real Pass.)
  if (!w || !s.pass || globalThis.ORBIT_TEST?.active?.includes('clock')) return;
  const day = twDay(Date.now());
  const own = MILESTONES.find(m => m.days && m.id === s.app);
  if (own) {
    const kept = msKept(w, own.id);
    if (kept.d !== day && !msWriting.has(own.id)) msWrite(s, own.id, { ...msValue(own, kept, finiteOr0(kept.n) + 1), d: day });
  }
  for (const m of MILESTONES) {
    if (m.id !== 'pass' && m.id !== 'stock') continue;
    const kept = msKept(w, m.id);
    const t = milestoneOf(w, m).tier;
    if (t > keptTier(m, kept) && !msWriting.has(m.id)) msWrite(s, m.id, { ...kept, t, done: true });
  }
}

// ---- Language ------------------------------------------------------------------------

export function detectLang() {
  try {
    const saved = localStorage.getItem('orbit.lang');
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {}
  // Chinese for a phone in any Chinese (or saying none); English for every
  // other one, a phone in Japanese or Spanish too (2026-11-06: those opened
  // in Chinese, the worst guess for people outside Taiwan).
  const langs = globalThis.navigator?.languages?.length ? globalThis.navigator.languages : [globalThis.navigator?.language || 'zh-TW'];
  return langs.some(l => /^zh/i.test(l)) ? 'zh' : 'en';
}

// The phone's own time zone ('' if unknown): Weather's first look by address
// sends it, so a phone on Taiwan's clock behind a VPN opens on Taipei.
export const phoneZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
};
export const pick = (lang, zh, en) => (lang === 'en' ? en : zh);

// ---- Codes ---------------------------------------------------------------------------

export const PASS_PATTERN = /^[2-9A-HJ-NP-Z]{10}$/;
export const DEVICE_CODE_PATTERN = /^[2-9A-HJ-NP-Z]{8}$/;
// (Full-width letters and digits, ＡＢ２３ as a 注音 keyboard types them, are the same code: they made a right pass wrong.)
export function cleanCode(text) {
  return String(text || '')
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s-]/g, '');
}
export const formatPass = code => (code && code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code && code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code || '');

// ---- Storage -------------------------------------------------------------------------
//
// A device keeps its refresh token (a revocable sign-in for this device) and
// the account's id, never the pass itself: the pass is typed to sign in,
// shown once when it's made, and that's all.

// Keyboard or touch: the focus ring shows only after a key that moves focus
// (orbit.css), never for focus a tap or the code put somewhere.
if (typeof document !== 'undefined') {
  const root = document.documentElement;
  document.addEventListener('keydown', e => ['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && root.setAttribute('data-q-keys', ''), true);
  document.addEventListener('pointerdown', () => root.removeAttribute('data-q-keys'), true);
}

const KEY = { refresh: 'orbit.refresh', account: 'orbit.account', wallet: 'orbit.wallet', ai: 'orbit.ai', aff: 'orbit.aff', dismiss: 'orbit.dismiss' };
// This device's localStorage, never throwing (a private window, storage
// full or blocked): a string, or a value as JSON (`fallback` when there's
// none or it can't be read); null (or undefined) removes the key.
export function readStore(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writeStore(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}
export const readJson = (key, fallback) => {
  try {
    return JSON.parse(readStore(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
export const writeJson = (key, value, replacer) => {
  try {
    writeStore(key, value == null ? null : JSON.stringify(value, replacer));
  } catch {}
};

// The signed-in account's id on this device (the first 16 characters of
// the pass's hash, from the refresh token), '' when signed out.
export function storedAccount() {
  const id = readStore(KEY.account) || '';
  return /^[0-9a-f]{16}$/.test(id) && readStore(KEY.refresh) ? id : '';
}
// (What usage.mjs counts a device by: signed in or not, in Orbit or not; never who.)
usageProbe.signed = () => Boolean(storedAccount());
usageProbe.inSuite = () => inSuite();
usageProbe.kit = () => String(globalThis.ORBIT_KIT?.version || '').replace(/^k/, '');
usageProbe.mine = () => Boolean(dataSession?.wallet?.mine);
function accountOf(refresh) {
  try {
    const body = String(refresh).split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(body + '==='.slice((body.length + 3) % 4))).d.slice(0, 16);
  } catch {
    return '';
  }
}
export function cachedWallet(account = storedAccount()) {
  const saved = readJson(KEY.wallet, null);
  return saved && account && saved.account === account ? saved.wallet : null;
}
function cacheWallet(account, wallet) {
  if (account && wallet) writeStore(KEY.wallet, JSON.stringify({ account, wallet }));
}
// What's left of this account's Orbit AI, as the Worker last said (ai-allow.js aiLeft):
// { n, per: 'day' | 'month' | 'total', left, until } (n, left null: no limit), or null for none.
export function aiAllowance(account = storedAccount()) {
  const saved = readJson(KEY.ai, null);
  return account && saved?.account === account ? saved.ai || null : null;
}
// Orbit AI shut for this account, as the Worker last said: 'level' (none: no
// verified email, or an allowance of 0), 'used' (all of it used for now), '' open
// or not known yet. The Worker refuses whatever the phone does; here it's
// shown before a tap (Jay 11-14: "I have to try it then it reject me"):
// <html data-ai-lock>, every AI tap (.q-ai-tap, [data-ai-tap]) shown locked,
// a tap on one says why (aiLockText) and asks nothing; one marked
// data-ai-free only shows an answer kept for everyone, so it stays open.
export function aiLock(account = storedAccount()) {
  if (!account) return '';
  const saved = readJson(KEY.ai, null);
  const known = saved?.account === account;
  const ai = known ? saved.ai : null;
  if (ai) return ai.left === 0 ? 'used' : '';
  return known ? 'level' : '';
}
export function aiLockText(lock = aiLock(), lang = 'zh') {
  const en = lang === 'en';
  if (lock === 'used') {
    const per = aiAllowance()?.per;
    const back = { day: en ? ' Back tomorrow.' : '明天再來。', month: en ? ' Back next month.' : '下個月再來。' }[per] || '';
    return en ? `Your Orbit AI points are used up for now.${back}` : `你的 Orbit AI 點數用完了，${back || '之後再來。'}`;
  }
  // ('level' and no verified email, Orbit-Core ai-allow.js ruleOf: one added in Orbit Pass opens its free AI a day.)
  if (lock === 'level' && !cachedWallet()?.mail) return en ? 'Add an email to your Orbit Pass to use Orbit AI.' : '在 Orbit Pass 加上 Email，就能用 Orbit AI。';
  return lock ? (en ? 'This Orbit Pass doesn’t include Orbit AI.' : '這組 Orbit Pass 沒有 Orbit AI。') : '';
}
// At the start of an AI-only step: true (and why, said) when this account has no Orbit AI now.
export function aiStop() {
  const lock = aiLock();
  if (lock) toast(aiLockText(lock, detectLang()));
  return Boolean(lock);
}
function markAi() {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  const lock = aiLock();
  if (lock) root.dataset.aiLock = lock;
  else delete root.dataset.aiLock;
}
// A tap on a locked AI tap: why, and nothing asked (before the app's own handler).
if (globalThis.document?.addEventListener)
  document.addEventListener(
    'click',
    e => {
      const lock = document.documentElement.dataset.aiLock;
      // (data-ai-free: it only shows an answer kept for everyone, which costs nothing.)
      if (!lock || !e.target?.closest?.('.q-ai-tap, [data-ai-tap]') || e.target.closest('[data-ai-free]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toast(aiLockText(lock, detectLang()));
    },
    true
  );
// The app's own data as last read or written on this device (under the
// account), so a cold start paints at once, before the Worker answers.
// Only small ones (Securities keeps its own compressed copy).
const payloadKey = app => `orbit.payload.${app}`;
export function cachedPayload(app, account = storedAccount()) {
  const saved = readJson(payloadKey(app), null);
  return saved && account && saved.account === account ? saved.payload : null;
}
function cachePayload(app, account, payload) {
  if (!account || typeof payload !== 'string') return;
  writeStore(payloadKey(app), payload.length < 200_000 ? JSON.stringify({ account, payload }) : null);
}

// ---- The Worker ----------------------------------------------------------------------

// (JSON sent as plain text, and saves as a POST: a request the browser sends
// at once, where a JSON content type, a PATCH or a DELETE is asked about
// first, a second request and a round trip before every save.)
//
// A weak connection: a request that gets no answer in time (or is lost on the
// way) is sent again once, on a fresh connection, a moment later, instead of
// one wait of 25 s that left the app on "—" (a save on weak 4G hung for
// minutes). Each try has 10 s plus a second for every 20 KB it sends (a big
// save on a slow upload still gets there). Every call can be sent twice: the
// Worker's entries have fixed ids and a write sets the whole payload.
// Without a connection at all it isn't tried (the app's next sync sends it).
//
// The first try waits less (5 s plus the same for its size): a call with no
// answer by then has almost always stalled (a connection the phone left dead,
// or one an update's reload cut a request on), and the second, asked at once,
// gets through. Sports' first opening after an update sat 20 s on its loading
// screen on the opening's sign-in call, where closing the app and opening it
// again took 5 (2026-10-31).
export const callWait = (bytes, tries = 1) => (tries ? 10_000 : 5_000) + Math.round(bytes / 20);
export const CALL_RETRY_MS = 1_500;
// (The session's own, makeSession, unlocks the app's data as it comes: kit vault.mjs.)
const ecoCall = (...a) => call(...a);
async function call(method, query = '', body, { keepalive = false } = {}) {
  const text = body ? JSON.stringify(body) : undefined;
  if (globalThis.navigator?.onLine === false) throw Object.assign(new Error('offline'), { code: 'OFFLINE' });
  let res;
  for (let tries = 0; ; tries++) {
    try {
      res = await fetch(`${ECO_URL}${query}`, {
        method,
        headers: body ? { 'Content-Type': 'text/plain;charset=UTF-8' } : {},
        body: text,
        // (Sent as the page is put away: carried on after it, up to the browser's 64 KB.)
        ...(keepalive && (text?.length || 0) < 60_000 ? { keepalive: true } : {}),
        signal: AbortSignal.timeout(callWait(text?.length || 0, tries))
      });
      break;
    } catch (error) {
      if (tries >= 1 || globalThis.navigator?.onLine === false) throw error;
      // (A try that ran out of time is asked again at once; one that failed, a moment later.)
      if (error?.name !== 'TimeoutError') await new Promise(done => setTimeout(done, CALL_RETRY_MS));
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data?.error?.message || `HTTP ${res.status}`);
    error.code = data?.error?.code || `HTTP_${res.status}`;
    error.status = res.status;
    error.live = data?.live || null;
    if (data?.error?.index != null) error.index = data.error.index;
    error.after = retryAfter(res);
    for (const k of ['why', 'max', 'until', 'need', 'place', 'of', 'again']) if (data?.error?.[k] != null) error[k] = data.error[k];
    throw error;
  }
  return data;
}
const qs = params => `?${new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString()}`;

export function randomId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// ---- Data through the proxy: batched, remembered, shared ------------------------------
//
// proxyJson(url, { ttl, trim, persist }) is how every app reads outside data
// (ESPN, Kambi, Yahoo…) through the data proxy:
//
//   - the same URL asked twice within `ttl` is answered from memory;
//   - with `persist` (the default), the answer is also kept on the device
//     (Cache Storage), so it survives closing the app: a copy younger than
//     `ttl` is used without asking the proxy at all, and peekJson(url) gives
//     the last copy of any age for painting at once while a fresh one loads;
//   - requests made within a few milliseconds of each other go to the proxy
//     as one batch (`?batch=1&u=…`, up to 24): the Worker plan bills per
//     request, and a first paint asks for about 28 lists at once. A batch
//     that fails is asked again one by one.
//
// The session token comes from the app's orbitSession (the last one made).
let dataSession = null;

// ---- One live copy of an app (Jay 2026-11-06) -----------------------------------------
//
// The same app open twice (two tabs, two windows, two devices): only the one
// in use keeps reading. The others go quiet (`quiet()`): no reads to our
// Worker but the Pass's own (/eco, /config), no everyDev beats, the box
// 已在別處開啟 with 在這裡繼續 over the page. Nothing is lost: a quiet copy's
// saves are refused (the Worker's live session, eco.js) and the app saves
// again when it's live (`active`). Two devices: the Worker says which
// session is live; two tabs of one browser (one session): a BroadcastChannel.
let quietNow = false;
const liveWaiters = new Set();
export const quiet = () => quietNow;
// Resolves at once while live, else when this copy is live again.
export const liveAgain = () => (quietNow ? new Promise(done => liveWaiters.add(done)) : Promise.resolve());
function setQuiet(next) {
  if (quietNow === next) return;
  quietNow = next;
  if (next) return;
  for (const done of [...liveWaiters]) done();
  liveWaiters.clear();
  rouseBeats();
}
// A read a quiet copy doesn't make: our Worker's, but the Pass's own.
export const pausable = url => {
  if (!isApi(url)) return false;
  try {
    return !/\/(eco|config)$/.test(new URL(url, globalThis.location?.href).pathname);
  } catch {
    return false;
  }
};
// (An AbortError: given up, never counted against the network: watchNet.)
const pausedError = () => Object.assign(new Error('paused: open somewhere else'), { name: 'AbortError', code: 'ORBIT_PAUSED' });
// everyDev's beats held while hidden or quiet, run at once when back.
const sleepingBeats = new Set();
const beatsAsleep = () => quietNow || (typeof document !== 'undefined' && document.visibilityState === 'hidden');
function rouseBeats() {
  if (beatsAsleep()) return;
  for (const run of [...sleepingBeats]) {
    sleepingBeats.delete(run);
    run();
  }
}
if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', rouseBeats);
const DATA_CACHE = 'orbit-data-v1';
const DATA_KEEP_MS = 4 * 86_400_000;
const memory = new Map();
const dataKey = (url, trim) => `https://orbit.data/${trim ? `${trim}!` : ''}${encodeURIComponent(url)}`;
const hasCaches = () => typeof caches !== 'undefined' && typeof Response !== 'undefined';
// A copy as kept: its text, parsed when it's used and once (a copy too old to answer, that the
// fresh answer replaces, is never parsed at all; one that can't be read has no data).
function copyOf(at, text) {
  let data;
  let parsed = false;
  return {
    at,
    text,
    get data() {
      if (!parsed) {
        parsed = true;
        try {
          data = JSON.parse(text);
        } catch {
          data = undefined;
        }
      }
      return data;
    }
  };
}
async function persisted(key) {
  if (!hasCaches()) return null;
  try {
    const cache = await caches.open(DATA_CACHE);
    const hit = await cache.match(key);
    if (!hit) return null;
    return copyOf(Number(hit.headers.get('x-at')) || 0, await hit.text());
  } catch {
    return null;
  }
}
// (Cache Storage on a phone now and then never answers: its copy is waited
// on PERSIST_WAIT_MS at most, a read never held up for good behind it, as
// Transit's own copies are.)
const PERSIST_WAIT_MS = 1500;
const persistedSoon = key => Promise.race([persisted(key), new Promise(r => setTimeout(r, PERSIST_WAIT_MS, null))]);
async function persist(key, text) {
  if (!hasCaches()) return;
  try {
    const cache = await caches.open(DATA_CACHE);
    await cache.put(key, new Response(text, { headers: { 'content-type': 'application/json', 'x-at': String(Date.now()) } }));
    prune();
  } catch {}
}
// The copies are written when the page is idle, a few at a time (the
// newest of each key; one a turn where there's no idle time, as Safari),
// not in a block in the middle of a tab tap: a full board's
// hundreds of answers kept at once were a quarter second of a phone's time.
// (A few milliseconds at a time where the page is never idle, not one copy every 4 s: Sports, open
// 15 s, had kept none of its 10 season packs, and every reopen asked for 590 KB of them again, 12-22.)
// (And every copy still waiting as the page goes out of sight: the person may not come back to it.)
const keeping = new Map();
let keepTimer = 0;
const keepSome = ms => {
  const until = Date.now() + ms;
  for (const [k, v] of keeping) {
    keeping.delete(k);
    persist(k, typeof v === 'string' ? v : JSON.stringify(v));
    if (Date.now() >= until) break;
  }
};
function keepLater(key, got) {
  keeping.set(key, got);
  if (keepTimer) return;
  const idle = globalThis.requestIdleCallback ? f => globalThis.requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(() => f(null), 0);
  const run = deadline => {
    keepSome(deadline && !deadline.didTimeout ? Math.max(1, deadline.timeRemaining() - 2) : 6);
    keepTimer = keeping.size ? idle(run) || 1 : 0;
  };
  keepTimer = idle(run) || 1;
}
if (typeof document !== 'undefined') {
  const keepAll = () => keeping.size && keepSome(Infinity);
  document.addEventListener?.('visibilitychange', () => document.visibilityState === 'hidden' && keepAll());
  globalThis.addEventListener?.('pagehide', keepAll);
}
// Now and then (every 6 hours on this device, while it's idle), what's
// older than a few days goes. It read every copy kept: at each app's open
// it was a tenth to half a second of work, beside the app's own reads.
const PRUNED_KEY = 'orbit.dataPruned';
const PRUNE_EVERY_MS = 6 * 3_600_000;
let prunedAt = 0;
function prune() {
  try {
    prunedAt = Math.max(prunedAt, Number(globalThis.localStorage?.getItem(PRUNED_KEY)) || 0);
  } catch {}
  if (Date.now() - prunedAt < PRUNE_EVERY_MS) return;
  prunedAt = Date.now();
  try {
    globalThis.localStorage?.setItem(PRUNED_KEY, String(prunedAt));
  } catch {}
  const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 5000));
  idle(async () => {
    try {
      const cache = await caches.open(DATA_CACHE);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        if (Date.now() - (Number(res?.headers.get('x-at')) || 0) > DATA_KEEP_MS) await cache.delete(req);
      }
    } catch {}
  });
}
export function clearData() {
  memory.clear();
  if (hasCaches()) caches.delete(DATA_CACHE).catch(() => {});
}
// Signed out: nothing of the account stays on this device. The Orbit apps
// share one origin, so every app's keys in this storage go (the account,
// the wallet, each app's copy and its own settings; a home-screen app on a
// phone has storage of its own), this tab's too, and the kept data. Only
// how the device itself is set up stays: its language and its screen's
// safe area, and the kit's version (the app files stay cached, so the
// sign-in screen opens offline).
// (`orbit.had`: an account was signed in here once. Kept past sign-out so the
// sign-in screen points to finding that one before making another: one
// account a person, Jay 11-14.)
export const HAD_KEY = 'orbit.had';
const DEVICE_KEYS = new Set(['orbit.lang', 'orbit.safeBottom', 'orbit.kit', 'orbit.kitFiles', HAD_KEY]);
// (This window's own, sessionStorage: which Orbit it is (its tag, kit orbit-mine.mjs) and that it is Orbit's
// window. They are the home-screen icon's, not the account's, and the address no longer says them once Orbit
// is open: wiped with the rest, a sign-out inside an Orbit of a few apps opened the plain Orbit of every app,
// or an Orbit of the one app in view, until the icon was tapped again, 11-17.)
const WINDOW_KEYS = new Set([WHICH_KEY, 'orbit.suite']);
// `keepKeys`: signed out by the Pass, not by the person (a new pass made
// elsewhere, the recovery email, 登出所有裝置): the data keys stay (kit
// vault.mjs), so signing in here again with the new pass brings the data
// back, locked again by it. Nothing is readable without signing in: the data
// itself goes, and a key opens only what the Pass gives a signed-in device.
// (`side`: a side tool's page off Orbit's host (site/connect/): only Orbit's own keys go; the
// tool's, and its site's, are theirs, never the Pass's (大學選系's whole record on jaypengx.com).)
export function wipeDevice({ keepKeys = false, side = false } = {}) {
  for (const store of [globalThis.localStorage, globalThis.sessionStorage]) {
    try {
      const keys = [];
      for (let i = 0; i < store.length; i++) keys.push(store.key(i));
      for (const k of keys) if (!(store === globalThis.localStorage ? DEVICE_KEYS : WINDOW_KEYS).has(k) && (!side || /^orbit[.:]/.test(k))) store.removeItem(k);
    } catch {}
  }
  clearData();
  // (The data keys too, when the person signed out here.)
  if (!keepKeys) V.forgetKeys();
}
// The last copy kept on this device, of any age: { at, data } or null.
export const peekJson = (url, { trim = '' } = {}) => persistedSoon(dataKey(url, trim));

// (`read`: a data proxy read, which takes a session run out up to 6 hours
// (orbit-token.js READ_GRACE_MS): the token kept on the device goes at once,
// not after the sign-in's round trip, when the app opens again after a while.)
async function dataToken(renew = false, read = false) {
  const s = dataSession;
  if (!s) return '';
  const kept = read && !renew ? s.readToken?.() : '';
  if (kept) return kept;
  return s.ensureToken({ renew }).catch(() => s.token || '');
}
// A read's time limit, `wait`: for its answer to start, then again for each
// piece of it that comes. A limit on the whole read dropped a big answer on a
// slow link while it was still coming (a season's pack or a batch of
// scoreboards, hundreds of KB, on a busy 3G link: dropped near its end, then
// asked again or read from another source, twice the download, 2026-11-05).
// A connection that has gone quiet still fails in `wait`.
function patient(wait) {
  const ctl = new AbortController();
  let timer = 0;
  let last = 0;
  // (Each piece read gives it `wait` more, by when it came: one timer that looks again when it's due,
  // not a timer cleared and set for every piece, thousands on a board of reads, 220 ms of a slowed
  // phone's Sports reopen, 12-22.)
  const due = () => {
    const left = last + wait - Date.now();
    timer = left > 0 ? setTimeout(due, left) : 0;
    if (!timer) ctl.abort(new DOMException('The operation timed out.', 'TimeoutError'));
  };
  const arm = () => {
    last = Date.now();
    if (!timer) timer = setTimeout(due, wait);
  };
  arm();
  const done = () => {
    clearTimeout(timer);
    timer = 0;
  };
  return {
    signal: ctl.signal,
    arm,
    done,
    // The answer's text, each piece read giving it `wait` more.
    async text(res) {
      try {
        const reader = res.body?.getReader?.();
        if (!reader) return await res.text();
        const decoder = new TextDecoder();
        let out = '';
        for (;;) {
          arm();
          const { done: end, value } = await reader.read();
          if (end) return out + decoder.decode();
          out += decoder.decode(value, { stream: true });
        }
      } finally {
        done();
      }
    }
  };
}
// A proxy ask with this app's token: turned away for it (401: a token signed
// before the proxy's secret changed, or run out), asked once more with a new one.
// Signed out on the family's own pages, a data read is never sent: the proxy
// can only refuse it, and each refusal is one of the day's 100,000 (Sports
// behind the sign-in screen sent 30 to 50 at every opening, 2026-11-18). The
// answer here is the proxy's own. (A local preview still asks: the dev door.)
const REFUSED = '{"error":{"code":"ORBIT_PASS_REQUIRED","message":"Sign in with a Orbit Pass."}}';
async function signedFetch(address, init) {
  if (onDomain && address.startsWith(PROXY_URL) && !storedAccount()) return new Response(REFUSED, { status: 401, headers: { 'Content-Type': 'application/json' } });
  const withToken = t => fetch(`${address}${t ? `&qt=${encodeURIComponent(t)}` : ''}`, init);
  const res = await withToken(await dataToken(false, address.startsWith(PROXY_URL)));
  return res.status === 401 && dataSession ? withToken(await dataToken(true)) : res;
}
// One of the Worker's own routes, signed with the
// app's session; null when it can't be had.
// `body`: sent as a POST (text/plain: no preflight).
// (`errors`: a refused ask's own answer too, { error, status }, for saying why.)
export async function workerJson(path, query, { timeout = 8000, body = null, errors = false } = {}) {
  try {
    const init = body == null ? {} : { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body };
    const wait = patient(timeout);
    const res = await signedFetch(`${ECO_URL.replace(/\/eco$/, path)}?${query || 'v=1'}`, { ...init, signal: wait.signal }).catch(error => (wait.done(), Promise.reject(error)));
    const text = await wait.text(res);
    const json = () => {
      try {
        return JSON.parse(text);
      } catch {
        return {};
      }
    };
    if (!res.ok && errors) return { error: 'upstream', ...json(), status: res.status };
    return res.ok ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

// One language (Jay 11-13: "a full English experience"): an English page's
// Chinese with no English of its own (a law the MOJ never translated, a bus
// company's notice, a fund's name) put into English by plain translation
// (the Worker's POST /tr, Google, each text kept a month there and here on
// the phone). An app opts in for what it draws inside `root`: every short
// piece of text (an element holding text only, up to 200 characters) still
// in Chinese, unless it or a parent says `translate="no"` or `data-keep`;
// drawn again (a redraw, a list growing), asked again, from the phone's copy
// at once. The Chinese stays as written when none can be had (offline, the
// month's characters gone). → a stop function.
const TR_STORE = 'orbit.tr.en';
const TR_HAN = /[\u3400-\u9fff]/;
let trKept = null;
const trMemory = () => {
  if (trKept) return trKept;
  try {
    trKept = new Map(Object.entries(JSON.parse(localStorage.getItem(TR_STORE) || '{}')));
  } catch {
    trKept = new Map();
  }
  return trKept;
};
const trSave = () => {
  try {
    const all = [...trMemory()].slice(-1500);
    localStorage.setItem(TR_STORE, JSON.stringify(Object.fromEntries(all)));
  } catch {}
};
export function translateMarked(root = globalThis.document?.body, { lang = globalThis.document?.documentElement?.lang } = {}) {
  if (!root || !/^en/.test(lang || '') || typeof MutationObserver === 'undefined') return () => {};
  const asked = new Set();
  let timer = 0;
  let busy = false;
  const pieces = () =>
    [...root.querySelectorAll('*')].filter(el => {
      if (el.childElementCount || !el.firstChild || /^(SCRIPT|STYLE|TEXTAREA|INPUT|OPTION|svg|path|title)$/i.test(el.tagName) || el.closest('[translate="no"], [data-keep]')) return false;
      const t = el.textContent.trim();
      return t.length > 0 && t.length <= 200 && TR_HAN.test(t);
    });
  const paint = () => {
    const kept = trMemory();
    const left = [];
    for (const el of pieces()) {
      const t = el.textContent.trim();
      const v = kept.get(t);
      if (v) {
        el.textContent = v;
        el.lang = 'en';
        el.dataset.zh = t;
      } else left.push(t);
    }
    return left;
  };
  const run = async () => {
    const want = [...new Set(paint())].filter(t => !asked.has(t)).slice(0, 40);
    if (!want.length || busy) return;
    busy = true;
    for (const t of want) asked.add(t);
    const r = await workerJson('/tr', '', { body: JSON.stringify({ to: 'en', texts: want }), timeout: 12_000 });
    busy = false;
    // (No answer (not signed in yet, offline): asked again on the next redraw.)
    if (!r) for (const t of want) asked.delete(t);
    const got = Object.entries(r?.tr || {}).filter(([, v]) => typeof v === 'string' && v && !TR_HAN.test(v));
    if (got.length) {
      for (const [k, v] of got) trMemory().set(k, v);
      trSave();
      paint();
    }
    // (More waiting than one ask takes: the next forty.)
    if (got.length && pieces().some(el => !asked.has(el.textContent.trim()))) later();
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 350);
  };
  const watch = new MutationObserver(later);
  watch.observe(root, { childList: true, subtree: true, characterData: true });
  later();
  return () => (watch.disconnect(), clearTimeout(timer));
}
// Which app asks: the proxy counts each app's asks apart (Securities' quotes
// left running never use up Sports' minute).
const appParam = () => (dataSession?.app ? `&app=${dataSession.app}` : '');
const proxyAddress = (url, trim) => `${PROXY_URL}?url=${encodeURIComponent(url)}${trim ? `&trim=${trim}` : ''}${appParam()}`;
async function fetchOne(url, trim, timeout, extra = '') {
  for (let attempt = 0; ; attempt++) {
    try {
      const wait = patient(timeout);
      const res = await signedFetch(`${proxyAddress(url, trim)}${extra}`, { signal: wait.signal }).catch(error => (wait.done(), Promise.reject(error)));
      if (!res.ok) throw (wait.done(), Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, after: retryAfter(res) }));
      return await wait.text(res);
    } catch (error) {
      // Too many asks (429) is never asked again at once: that only keeps the limit hit.
      if (attempt >= 1 || (error.status >= 400 && error.status < 500)) throw error;
      await new Promise(r => setTimeout(r, 700));
    }
  }
}
// The batch queue (the proxy answers 24 at most; one it didn't is asked alone).
const BATCH_MAX = 24;
let queue = [];
let flushTimer = 0;
function enqueue(url, trim, timeout) {
  return new Promise((resolve, reject) => {
    queue.push({ url, trim, timeout, resolve, reject });
    if (queue.length >= BATCH_MAX) flush();
    else if (!flushTimer) flushTimer = setTimeout(flush, 12);
  });
}
async function flush() {
  clearTimeout(flushTimer);
  flushTimer = 0;
  const items = queue.splice(0, BATCH_MAX);
  if (queue.length) flushTimer = setTimeout(flush, 0);
  if (!items.length) return;
  const one = item => fetchOne(item.url, item.trim, item.timeout).then(item.resolve, item.reject);
  if (items.length === 1) return void items.forEach(one);
  // Each item once: its answer, or asked again alone (a failed source, or
  // none came), or its failure.
  const done = new Set();
  const settle = (i, got) => {
    const item = items[i];
    if (!item || done.has(i)) return;
    done.add(i);
    if (got?.s === 200) item.resolve(got.b);
    else if (got?.s >= 500 || !got) one(item);
    else item.reject(Object.assign(new Error(`HTTP ${got.s}`), { status: got.s }));
  };
  let wait = null;
  try {
    const u = items.map(i => `&u=${encodeURIComponent(i.trim ? `${i.trim}!${i.url}` : i.url)}`).join('');
    // `lines`: the proxy writes each item the moment it's in, a line of its
    // own ({ i, s, b }), taken here as it comes: a batch answered whole
    // waited on its slowest item. (A proxy from before answers whole: { r }.)
    wait = patient(Math.max(...items.map(i => i.timeout)));
    const res = await signedFetch(`${PROXY_URL}?batch=1&lines=1${u}${appParam()}`, { signal: wait.signal });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, after: retryAfter(res) });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let whole = false;
    for (;;) {
      // (Each piece that comes gives the batch its time again: a slow link is never cut off mid-answer.)
      wait.arm();
      const { done: end, value } = await reader.read();
      // (A line ends only in what just came: a 2 MB line isn't searched again at each piece of it.)
      let from = text.length;
      text += decoder.decode(value || new Uint8Array(), { stream: !end });
      whole ||= text.startsWith('{"r":');
      for (let nl; !whole && (nl = text.indexOf('\n', from)) >= 0; from = 0) {
        const line = text.slice(0, nl);
        text = text.slice(nl + 1);
        if (line) {
          const got = JSON.parse(line);
          settle(got.i, got);
        }
      }
      if (end) break;
    }
    if (whole) JSON.parse(text).r?.forEach((got, i) => settle(i, got));
    items.forEach((item, i) => settle(i, null));
  } catch (error) {
    // Over the limit: each asked again alone would only count against it more.
    if (error?.status === 429 || error?.status === 401) items.forEach(item => item.reject(error));
    else items.forEach((item, i) => settle(i, null));
  } finally {
    wait?.done();
  }
}
// A read that failed, in the 除錯紀錄 (where, and why; never the token).
const recFail = (url, error) => {
  try {
    const u = new URL(url);
    rec('proxy-fail', { url: u.hostname === 'clients5.google.com' ? u.hostname : `${u.hostname}${u.pathname}${u.search}`.slice(0, 200), status: error?.status || 0, error: String(error?.name || error?.message || error).slice(0, 60) });
  } catch {}
};

// A text in another language (English company descriptions for a Chinese
// reader…), through the proxy's translate route, kept a month everywhere.
// to: 'zh-TW' | 'en' | …; resolves to the original text if it can't.
// A text with Chinese already in it (a name put in before translating) is
// English to translate: Google's guess calls it Chinese and hands it back as
// it was. An empty answer (Google busy; older copies kept one) is asked again
// as English, a read of its own.
export async function translate(text, to = 'zh-TW', from = 'auto') {
  const q = String(text || '').slice(0, 4500);
  if (!q.trim()) return q;
  const ask = async sl => {
    try {
      const got = await proxyJson(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sl}&tl=${to}&q=${encodeURIComponent(q)}`, { ttl: 30 * 86_400_000 });
      const out = Array.isArray(got) ? (Array.isArray(got[0]) ? got[0][0] : got[0]) : null;
      return typeof out === 'string' && out.trim() ? out : '';
    } catch {
      return '';
    }
  };
  const sl = from === 'auto' && to.startsWith('zh') && /[A-Za-z]/.test(q) && /[\u3400-\u9fff]/.test(q) ? 'en' : from;
  return (await ask(sl)) || (sl !== 'en' && to !== 'en' ? await ask('en') : '') || q;
}

// A list that failed (after the kit's own second try) is failed for a little
// while too: as long as it would have been kept, a minute at most, so the
// parts of a page that want it don't each ask a source that's down again.
const FAILED_HOLD_MS = 60_000;
// How long a refusal says to wait (Retry-After, in seconds): ms, at most FAILED_HOLD_MS; none said, 0.
const retryAfter = res => (res?.status === 429 ? Math.min(FAILED_HOLD_MS, Math.max(0, Number(res.headers?.get?.('Retry-After')) || 0) * 1000) : 0);
// A failed or stale read asked again after this.
const RETRY_MS = 15_000;
// A read over for good is answered from what the proxy keeps (sports.js),
// in the batch like any other. `mirror: false`: this one from its source,
// never a kept copy, asked on its own.
// (`alone`: never in a batch, which answers only when its slowest read is
// in: a league's table waited on its playoffs' game days, 2026-10-15.)
// ESPN's core API turns the proxy away (403 on every path, 2026-10-22) but
// answers a phone itself (open to any page): read from the device, kept
// like any other.
// Wikidata and Wikipedia answer any page (origin=*): Sports' footballer
// honours (an ESPN id to its article's 榮譽 section), read by the phone.
const DIRECT_HOSTS = new Set(['sports.core.api.espn.com', 'www.wikidata.org', 'en.wikipedia.org']);
const isDirect = url => {
  try {
    return DIRECT_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
};
async function fetchDirect(url, timeout) {
  const wait = patient(timeout);
  const res = await fetch(url, { signal: wait.signal }).catch(error => (wait.done(), Promise.reject(error)));
  if (!res.ok) throw (wait.done(), Object.assign(new Error(`HTTP ${res.status}`), { status: res.status }));
  return wait.text(res);
}
// Jolpica (F1's results) answers a phone itself too, but turns the proxy
// away whenever Cloudflare's shared addresses have used its allowance (it
// counts per address: 429 on every path, 2026-11-03; F1's 數據 waited
// seconds on each page and a driver's teams never came). A read the proxy
// couldn't get (turned away, down, no answer) is read from the device at
// once, and the device reads that host itself for ten minutes after: no
// trip to a proxy that will say no. (The answer is the source's own, never
// trimmed: its readers take both.)
const SELF_TOO = new Set(['api.jolpi.ca']);
const SELF_FOR_MS = 10 * 60_000;
const selfUntil = new Map();
const hostOf = url => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};
function proxyOrSelf(url, timeout, ask) {
  const host = hostOf(url);
  if (!SELF_TOO.has(host)) return ask();
  if ((selfUntil.get(host) || 0) > Date.now()) return fetchDirect(url, timeout);
  return ask().catch(error => {
    // (Not there, or not allowed: the source's own answer, the same from here.)
    if (error?.status && error.status < 500 && error.status !== 429) throw error;
    selfUntil.set(host, Date.now() + SELF_FOR_MS);
    return fetchDirect(url, timeout).catch(() => Promise.reject(error));
  });
}
// ESPN's site API and MLB's own (statsapi) answer any page too, each kept a
// few seconds on its own CDN (2026-11-06): a read of theirs the proxy
// wouldn't trim is the device's own, no trip through the proxy. Every Sports
// read went through it before (its batches were 42% of the Worker's CPU,
// 2026-11-05), an open live game's every 3 s. A read the device can't get (a
// network that keeps the host out, a page that isn't theirs, turned away) is
// the proxy's, and that host the proxy's for ten minutes after. Until the
// device has read a host, its first reads get 6 s to start answering: a
// network that drops them is never waited on for 20.
// Polymarket's price lines (a live game's every minute), OpenF1's tables,
// Open-Meteo's forecast and ELTA's list (22 KB gzipped) answer any page as
// well (CORS open, no key; 2026-11-10, Jay: "Everything in our apps that
// could be read from our phone should be read from our phone"): the same.
const DEVICE_FIRST = new Set(['site.api.espn.com', 'site.web.api.espn.com', 'statsapi.mlb.com', 'clob.polymarket.com', 'api.openf1.org', 'api.open-meteo.com', 'piceltaott-elta.cdn.hinet.net']);
const proxyUntil = new Map();
const deviceOk = new Set();
async function deviceFirst(url, timeout, ask, valid = null) {
  const host = hostOf(url);
  if ((proxyUntil.get(host) || 0) > Date.now()) return ask();
  try {
    const text = await fetchDirect(url, deviceOk.has(host) ? timeout : Math.min(timeout, 6_000));
    // (A captive portal's page or a block page, not JSON: not the source's answer.)
    if (!/^\s*[[{]/.test(text.slice(0, 64)) || !/[\]}]\s*$/.test(text.slice(-64))) throw new Error('not JSON');
    // (Nor one without the source's shape: the proxy's copy may be whole.)
    if (valid && !valid(JSON.parse(text))) throw new Error('not the source’s shape');
    deviceOk.add(host);
    return text;
  } catch (error) {
    // (Not there: the source's own answer, the same through the proxy.)
    if (error?.status === 404) throw error;
    deviceOk.delete(host);
    proxyUntil.set(host, Date.now() + SELF_FOR_MS);
    return ask();
  }
}
// `valid(data)`: the source's shape, when an answer can look fine and hold
// nothing (an empty object, an error's JSON, a list gone): one that isn't is
// a failed read (the device's copy answers; nothing saved over it).
export function proxyJson(url, { ttl = 60_000, trim = '', persist: keep = true, timeout = 20_000, mirror = true, alone = false, valid = null } = {}) {
  const ask = () => (!mirror ? fetchOne(url, trim, timeout, '&mirror=0') : alone ? fetchOne(url, trim, timeout) : enqueue(url, trim, timeout));
  return keptJson(url, dataKey(url, trim), { ttl, keep, valid }, () => (isDirect(url) ? fetchDirect(url, timeout) : !trim && DEVICE_FIRST.has(hostOf(url)) ? deviceFirst(url, timeout, ask, valid) : proxyOrSelf(url, timeout, ask)));
}
// The family's data (the proxy's /data/, kept in R2 on Cloudflare; built at
// night and through the day): what doesn't change in a day (a league's
// season, sports/<league>/<year>.json), read from there, never through the
// data proxy's sources. Kept and failed like proxyJson's; a pack not there
// (not built yet) is a failure (404) the app reads another way.
export const PACKS_URL = `${API}/data/`;
// A pack's last copy on the device, of any age ({ at, data } or null): to
// paint at once while packJson reads it again (as peekJson for proxyJson).
export const peekPack = path => persistedSoon(dataKey(`${PACKS_URL}${path}`, ''));
export function packJson(path, { ttl = 3 * 3_600_000, timeout = 30_000, valid = null } = {}) {
  const url = `${PACKS_URL}${path}`;
  return keptJson(url, dataKey(url, ''), { ttl, keep: true, valid }, async () => {
    const wait = patient(timeout);
    // (Asked of the server each time: the domain hands a browser 4 hours
    // (Cloudflare's Browser Cache TTL) where a pack says 2 minutes, so the
    // browser's own copy would answer for hours; a pack unchanged is a 304.)
    const res = await fetch(url, { signal: wait.signal, cache: 'no-cache' }).catch(error => (wait.done(), Promise.reject(error)));
    if (!res.ok) throw (wait.done(), Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, after: retryAfter(res) }));
    return wait.text(res);
  });
}
// A live read (asked every few seconds) is kept on the device at most once a
// minute: each copy is a whole answer's write (an MLB game's is 0.9 MB).
const LIVE_KEEP_MS = 60_000;
// An answer the same as the copy it replaces is taken as that copy (never parsed again: a live
// game's unchanged board every few seconds, the day's lists at each opening), and one that lives
// less than this isn't written again either: its copy is too old to answer by the next opening.
// (Copies parsed twice and written again unchanged were a second of a slowed phone's Sports
// reopen, 12-22.)
const SAME_KEEP_MS = 10 * 60_000;
const keptAt = new Map(); // key → when it was last written to the device
// A read on its way this long is taken for lost (a network that swallowed it,
// a body that never ended): asked anew, never waited on by every later ask.
const PENDING_MAX_MS = 45_000;
function keptJson(url, key, { ttl, keep, valid = null }, read) {
  const hit = memory.get(key);
  const lost = hit?.pending && !hit.waiting && Date.now() - hit.at >= PENDING_MAX_MS;
  if (hit && !lost && Date.now() - hit.at < (hit.failed ? Math.min(ttl, hit.hold) : hit.stale ? Math.min(ttl, RETRY_MS) : ttl)) return hit.promise;
  // A read still on its way is that read, however long it's taking (up to
  // PENDING_MAX_MS): never a second one alongside it (on a slow link a page
  // asked every 2 s was being downloaded two and three times over).
  if (hit?.pending && !lost) return hit.promise;
  // (The entry is there before its read starts: an answer this page already
  // had, young enough, is handed back at once, and it was set on an entry
  // not made yet, 2026-11-06: the read failed and its day was taken for
  // half read.)
  const entry = { at: Date.now(), promise: null, failed: false, stale: false, pending: true };
  const promise = (entry.promise = (async () => {
    // The last answer this page had is the copy to fall back on: the
    // device's is read (and parsed) only for a key's first read here.
    // (The device's copy is parsed only where it's used: `saved.data` reads it.)
    const saved = keep ? (hit?.data !== undefined ? { at: hit.dataAt, data: hit.data, text: hit.text } : await persistedSoon(key)) : null;
    if (saved && Date.now() - saved.at < ttl && saved.data !== undefined) return ((entry.data = saved.data), (entry.dataAt = saved.at), (entry.text = saved.text), saved.data);
    // Open somewhere else (quiet): the copy this page has, of any age, asked
    // again once live; none, the read waits till then (one for each key).
    if (quietNow && saved && saved.data !== undefined) return ((entry.stale = true), (entry.data = saved.data), (entry.dataAt = saved.at), (entry.text = saved.text), saved.data);
    if (quietNow) {
      entry.waiting = true;
      await liveAgain();
      entry.waiting = false;
      entry.at = Date.now();
    }
    let got;
    let data;
    let same = false;
    try {
      got = await read();
      // (The same text as the copy: that copy, parsed once if at all.)
      same = typeof got === 'string' && saved?.text === got && saved.data !== undefined;
      // (An answer that isn't JSON, cut off or a captive portal's page, is a
      // failed read like any other: the device's copy answers, nothing saved.)
      data = same ? saved.data : typeof got === 'string' ? JSON.parse(got) : got;
      // (Nor is one that isn't the source's shape: `valid`.)
      if (valid && !valid(data)) throw Object.assign(new Error('not the source’s shape'), { status: 0 });
    } catch (error) {
      // A fresh read failed: the copy this device has (of any age) is the
      // answer, and it's asked again soon. A league that read fine an hour
      // ago never turns into "no data" for a refused minute.
      if (!saved || saved.data === undefined) throw error;
      recFail(url, error);
      entry.stale = true;
      entry.data = saved.data;
      entry.dataAt = saved.at;
      entry.text = saved.text;
      return saved.data;
    }
    entry.data = data;
    entry.dataAt = Date.now();
    entry.text = typeof got === 'string' ? got : undefined;
    // Kept on the device off the critical path (a live one once a minute; a short-lived one that
    // hasn't changed, not again).
    if (keep && !(same && ttl < SAME_KEEP_MS) && (ttl >= LIVE_KEEP_MS || !(Date.now() - (keptAt.get(key) || 0) < LIVE_KEEP_MS))) {
      keptAt.set(key, Date.now());
      if (keptAt.size > 500) keptAt.delete(keptAt.keys().next().value);
      keepLater(key, got);
    }
    return data;
  })());
  memory.set(key, entry);
  promise.then(
    () => Object.assign(entry, { pending: false }, entry.stale ? { at: Date.now() } : {}),
    error => {
      entry.pending = false;
      recFail(url, error);
      // Too many asks: as long as the proxy says, else a minute; signed out: a minute. Anything else (a slow or
      // failed source): asked again soon.
      if (memory.get(key) === entry) Object.assign(entry, { at: Date.now(), failed: true, hold: error?.after || (error?.status === 429 || error?.status === 401 ? FAILED_HOLD_MS : RETRY_MS) });
    }
  );
  if (memory.size > 500) memory.delete(memory.keys().next().value);
  return promise;
}

// ---- The session ---------------------------------------------------------------------
//
// const q = orbitSession('stock');
// q.on('wallet', w => ...)      the wallet changed (pool, settings…)
// q.on('active', live => ...)   true: this app is the live one; false: paused
// q.on('claim', c => ...)      every claim's end (opening, coming back,
//                               q.claim(), a sign-in), also one that changed
//                               nothing: { ok, active, live, changed }
//                               (ok false: it didn't reach the Worker)
// q.on('signedout', () => ...)
// await q.start()               signs in (the gate) and makes this app live;
//                               resolves to the first reply ({ payload, inbox,
//                               wallet } or { offline })
// q.pass                        the account's id on this device ('' signed out)
// q.read({ data, inbox })       { wallet, pool, payload, inbox } (app data when data)
// q.write({ payload, wallet })  only while live
// q.putNow(key, v, at)          what this app is in the middle of (a trip, a
//                               timer), v null once it's over: on the Pass
//                               while this place runs the app (eco.js eco-now)
// q.now, q.on('now', shelf => …) the Pass's { key: { v, at } } as the last
//                               sign-in, claim or read brought it: the place
//                               that takes the app over goes on from there
// q.proxy(url, extra)           the data proxy's address for `url`, signed in

// No two-finger zoom in any Orbit app. iOS ignores the viewport's
// user-scalable=no in Safari and doesn't honour touch-action for pinches
// everywhere, so the pinch itself is stopped: its gesture events (Safari),
// a move with two fingers down (every touch browser) and ctrl+wheel (a
// trackpad pinch). One finger still scrolls and every tap still works.
function noZoom() {
  if (typeof document === 'undefined' || document.__orbitNoZoom) return;
  document.__orbitNoZoom = true;
  const stop = e => e.cancelable && e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('touchmove', e => e.touches && e.touches.length > 1 && stop(e), { passive: false });
  globalThis.addEventListener?.('wheel', e => e.ctrlKey && stop(e), { passive: false });
}
noZoom();

// A tap felt, as iOS's own controls do: Safari (iOS 18 on) gives a native
// switch a haptic tick when it's tapped, so a hidden one is tapped. Only
// during a tap (a gesture), and nothing where there's no such switch.
export function haptic() {
  if (typeof document === 'undefined' || !document.body) return;
  try {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.style.display = 'none';
    label.setAttribute('aria-hidden', 'true');
    label.append(input);
    document.body.append(label);
    label.click();
    label.remove();
  } catch {}
}
// Also as a global, for ui.mjs's tick (which doesn't import this file).
if (typeof globalThis !== 'undefined') globalThis.orbitHaptic = haptic;

// A swipe keeps its velocity. Taps use the shorter return path, with a
// distinct timing for the switcher. Reduced motion closes immediately.
export function closeSheet(d, speed = 0) {
  if (!d?.open || d.classList.contains('q-leaving')) return;
  if (typeof DOMMatrixReadOnly !== 'function' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return d.close();
  // Where the finger left it (a swipe's translateY) and how far is left to go: the
  // way to the foot measured from its place at rest, as the transform is (from where
  // it was dragged to, it stopped that far short of the foot, then vanished: the owner, 2026-10-18).
  if (d.classList.contains('q-docked')) return leaveBeside(d);
  const now = new DOMMatrixReadOnly(getComputedStyle(d).transform === 'none' ? undefined : getComputedStyle(d).transform).m42 || 0;
  const foot = Math.ceil(innerHeight - (d.getBoundingClientRect().top - now) + 40);
  const rest = Math.max(1, foot - now);
  const ms = speed > 0 ? Math.round(Math.min(500, Math.max(380, 380 + rest / 8 - speed * 60))) : d.classList.contains('q-suite-sheet') ? 270 : 300;
  // The curve starts as fast as the finger moved (its first handle's slope is
  // the speed, in the curve's units); without a finger, an even start (iOS's
  // ✕ doesn't throw the sheet: half the way gone in a tenth of a second read as too quick).
  const slope = speed > 0 ? (speed * ms) / rest : 0;
  const ease = speed > 0 ? `cubic-bezier(0.25, ${Math.min(1, Math.max(0.05, slope * 0.25)).toFixed(3)}, 0.3, 1)` : 'cubic-bezier(0.3, 0.3, 0.2, 1)';
  d.classList.remove('q-settle', 'q-dragging');
  // The size it has now, held while it goes: a rule for an open sheet (sized to
  // its rows) let go of, an app's own taller one took over and the sheet jumped up
  // before it slid (Transit's 公車站牌, Jay 12-11).
  const held = `${d.getBoundingClientRect().height}px`;
  d.style.minHeight = d.style.maxHeight = held;
  d.style.setProperty('--q-leave', `${ms}ms`);
  d.style.setProperty('--q-leave-ease', ease);
  d.classList.add('q-leaving');
  // Past the foot of the screen (a wide screen's card sits in its middle: 110% of its own height left it in view).
  d.style.transform = `translateY(${foot}px)`;
  let done = false;
  const shut = () => {
    if (done) return;
    done = true;
    d.close();
    d.classList.remove('q-leaving');
    d.style.transform = d.style.minHeight = d.style.maxHeight = '';
    d.style.removeProperty('--q-leave-ease');
  };
  d.addEventListener('transitionend', e => e.target === d && e.propertyName === 'transform' && shut());
  setTimeout(shut, ms + 60);
}
// Docked beside the page: off to the right, the page taking its room back as it goes.
function leaveBeside(d) {
  d.style.setProperty('--q-leave', '240ms');
  d.classList.add('q-leaving', 'q-risen');
  undock();
  d.style.transform = 'translateX(calc(100% + 24px))';
  setTimeout(() => d.close(), 250);
}
if (typeof globalThis !== 'undefined') globalThis.orbitCloseSheet = closeSheet;

// Where a sheet's swipe comes to when the finger lets go: 'close' (down past 120 px
// or flicked), 'expand' (a medium sheet pulled up: large), 'shrink' (a large sheet
// that opened medium, pulled down: back to medium; a hard flick still closes it) or
// 'settle' (springs back). dy: where the sheet is (rubber-banded); raw: the finger's
// travel; speed: px/ms, down positive.
export function sheetVerdict({ dy = 0, raw = 0, speed = 0, detent = '', expandable = false } = {}) {
  if (expandable && detent === 'medium' && (raw < -40 || speed < -0.4)) return 'expand';
  if (speed > -0.2 && (dy > 120 || (dy > 24 && speed > 0.5))) return expandable && detent === 'large' && speed < 1.2 ? 'shrink' : 'close';
  return 'settle';
}

// A finger in the strip down a sheet's right edge where iOS's scroll bar
// sits, on a sheet with more to scroll: the bar's, never the sheet's swipe
// down (Jay 2026-11-17: held at a sheet's top and dragged down, the bar
// couldn't be grabbed; the sheet took it for a swipe and the scroll was stopped).
// node: what the finger landed on; stop: the sheet (or its scrolling body),
// as far as it looks; true when the first box from there up that scrolls up
// and down has the finger within SCROLL_BAR_EDGE of its right edge.
export const SCROLL_BAR_EDGE = 24;
export function onScrollBar(node, x, stop) {
  if (!stop?.contains?.(node)) return false;
  for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 1 && (n === stop || /auto|scroll/.test(globalThis.getComputedStyle?.(n).overflowY || ''))) return x > n.getBoundingClientRect().right - SCROLL_BAR_EDGE;
    if (n === stop) break;
  }
  return false;
}

// A sheet swiped down from its top closes, as on iOS (a phone's bottom
// sheets, dialog.q-sheet: on a wide screen it couldn't be swiped away
// there, the owner 2026-10-18): it follows the finger and closes past 120 px or
// on a flick (its speed over the last tenth of a second, not since the
// touch), else springs back. Not from a field or a sideways list, and not
// while the sheet is scrolled (that finger scrolls it).
function sheetSwipe() {
  if (typeof document === 'undefined' || document.__orbitSheetSwipe) return;
  document.__orbitSheetSwipe = true;
  let sheet = null;
  let y0 = 0;
  let x0 = 0;
  let dy = 0;
  let dragging = false;
  // The finger's last moves: [time, y], for its speed when it lets go.
  let trail = [];
  // A sheet's rise plays once (.q-risen): risen, grabbed, or shut and reset for its next opening.
  document.addEventListener('animationend', e => (e.animationName === 'q-sheet-up' || e.animationName === 'q-pop-in') && e.target.classList?.contains('q-sheet') && e.target.classList.add('q-risen'));
  document.addEventListener('close', e => e.target.classList?.remove('q-risen'), true);
  document.addEventListener(
    'touchstart',
    e => {
      const s = e.target.closest?.('dialog.q-sheet[open]');
      sheet = null;
      if (!s || e.touches.length !== 1 || s.scrollTop > 0 || s.matches('.q-leaving, .q-docked')) return;
      // (Nor from what a finger reads or drags sideways, [data-noswipe]: a chart scrubbed, a strip;
      // a scrub begun a little downward with the sheet at its top pulled the sheet along and it
      // sprang back on letting go, Jay 12-15, a game's 勝率走勢.)
      if (e.target.closest('input, textarea, select, [contenteditable], .q-chips, .ot-scroll-chips, .leaflet-container, [data-no-sheet-swipe], [data-noswipe]')) return;
      if (onScrollBar(e.target, e.touches[0].clientX, s)) return;
      // A box inside the sheet that scrolls (a list, a timeline): the finger is its, not the sheet's.
      for (let n = e.target; n && n !== s; n = n.parentElement) {
        if (n.scrollTop > 0) return;
        const oy = globalThis.getComputedStyle?.(n).overflowY || '';
        if (/auto|scroll/.test(oy) && n.scrollHeight > n.clientHeight + 1) return;
      }
      sheet = s;
      [x0, y0, dy, dragging] = [e.touches[0].clientX, e.touches[0].clientY, 0, false];
      trail = [[e.timeStamp, 0]];
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!sheet) return;
      const y = e.touches[0].clientY - y0;
      const x = e.touches[0].clientX - x0;
      if (!dragging) {
        // Up, or sideways: not a swipe down (the sheet scrolls, the list slides).
        if (Math.abs(x) > Math.abs(y) + 4) return void (sheet = null);
        if (y < -4) {
          // (A sheet with more to show scrolls up; one that fits gives a little;
          // a medium one is pulled up to large first, as iOS's.)
          const grows = sheet.hasAttribute('data-expandable') && sheet.getAttribute('data-detent') === 'medium';
          if (!grows && sheet.scrollHeight > sheet.clientHeight + 1) return void (sheet = null);
          dragging = true;
          sheet.classList.add('q-dragging', 'q-risen');
          return;
        }
        // Downward from the first move on, the finger is the sheet's: left
        // alone below 8 px, Safari began scrolling the page behind with it.
        if (y > 0 && y >= Math.abs(x) && e.cancelable) e.preventDefault();
        if (y < 4) return;
        // From here, not from the touch: the sheet moves on with the finger
        // instead of jumping the first few pixels it was held still for.
        y0 += 4;
        dragging = true;
        // Taken from where it is (still rising, or springing back).
        sheet.classList.remove('q-settle');
        sheet.classList.add('q-dragging', 'q-risen');
      }
      // Down with the finger; pulled up, it gives a little and no more (iOS's rubber band).
      const yy = e.touches[0].clientY - y0;
      dy = yy >= 0 ? yy : -Math.sqrt(-yy) * 2.2;
      sheet.style.transform = `translateY(${dy}px)`;
      trail.push([e.timeStamp, yy]);
      while (trail.length > 2 && e.timeStamp - trail[0][0] > 100) trail.shift();
      if (e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  const end = () => {
    const s = sheet;
    sheet = null;
    if (!s || !dragging) return;
    dragging = false;
    s.classList.remove('q-dragging');
    const [[ta, ya], [tb, yb]] = [trail[0], trail.at(-1)];
    const speed = tb > ta ? (yb - ya) / (tb - ta) : 0;
    const verdict = sheetVerdict({ dy, raw: yb, speed, detent: s.getAttribute('data-detent') || '', expandable: s.hasAttribute('data-expandable') });
    if (verdict === 'close') {
      haptic();
      return closeSheet(s, speed);
    }
    s.classList.add('q-settle');
    s.style.transform = '';
    // A medium sheet pulled up grows to large; one grown, pulled down, goes back.
    if (verdict !== 'settle') {
      haptic();
      setSheetDetent(s, verdict === 'expand' ? 'large' : 'medium');
    }
    setTimeout(() => s.classList.remove('q-settle'), 500);
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
}
sheetSwipe();

// Every segmented control on the page (.q-seg, the kit's), however an app
// draws it (a builder, an HTML string redrawn whole): its options counted,
// the chosen one found (aria-pressed / aria-selected), and its thumb slid
// there from where that control's thumb last was (a control is known by
// its options' words), so a redraw still moves like iOS's.
function segThumbs() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || document.__orbitSegs) return;
  document.__orbitSegs = true;
  const last = new Map();
  const keyOf = seg => seg.dataset.key || [...seg.children].map(b => b.textContent.trim()).join('|');
  const fit = seg => {
    const kids = [...seg.children].filter(b => !b.hidden);
    if (!kids.length) return;
    const i = Math.max(0, kids.findIndex(b => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true'));
    seg.style.setProperty('--q-seg-n', String(kids.length));
    if (seg.dataset.to != null) return;
    const key = keyOf(seg);
    const was = last.get(key);
    last.set(key, i);
    const now = seg.style.getPropertyValue('--q-seg-i');
    if (now === String(i)) return;
    if (was != null && was !== i && !now && seg.isConnected) {
      // (Put where it was with no slide, that place taken, then slid once:
      // a redraw that had it laid out already (a sheet keeping its scroll)
      // had it slide back to where it was and then forward again, a shake
      // at Low Power Mode's 30 frames, Jay 11-16.)
      seg.classList.add('q-seg-set');
      seg.style.setProperty('--q-seg-i', String(was));
      void getComputedStyle(seg, '::before').transform;
      seg.classList.remove('q-seg-set');
    }
    seg.style.setProperty('--q-seg-i', String(i));
  };
  const scan = root => {
    if (root.nodeType !== 1) return;
    if (root.classList.contains('q-seg')) fit(root);
    root.querySelectorAll?.('.q-seg').forEach(fit);
  };
  const start = () => {
    scan(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'attributes') {
          const seg = m.target.parentElement;
          if (seg?.classList.contains('q-seg')) fit(seg);
        } else {
          // Its options drawn anew inside the same control (the Pass sheet's
          // tabs): the control itself never arrives, so it's fitted here.
          if (m.target.classList?.contains('q-seg')) fit(m.target);
          m.addedNodes.forEach(scan);
        }
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected'] });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
segThumbs();

// A search field's ✕ (.q-search-clear, the kit's): the field emptied as if
// typed away (its own input event, so the app's search runs), and kept for typing.
if (typeof document !== 'undefined' && !document.__orbitSearchClear) {
  document.__orbitSearchClear = true;
  document.addEventListener('click', e => {
    const x = e.target.closest?.('.q-search-clear');
    const input = x?.closest('.q-search')?.querySelector('input');
    if (!input) return;
    e.preventDefault();
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
}

// A phone or a tablet: html.q-touch (iOS's press behaviour, below, and the
// upright turn). boot.js sets it earlier in the apps that load it.
if (typeof document !== 'undefined' && isPhoneOrTablet()) document.documentElement.classList.add('q-touch');

// Pressed only when pressed (the owner, 2026-10-11): iPhone Safari puts
// :active on whatever a finger lands on, so scrolling a list greyed every
// card it passed. On a phone or tablet every :active in every sheet (the
// kit's and the app's, the same origin) becomes [data-q-press], and that is
// set as iOS does it: after the finger has rested a moment, or briefly on a
// quick tap, and never once it moves or the page scrolls (pointercancel).
export const PRESS_DELAY = 90;
export const pressSelector = sel => sel.replace(/:active\b/g, '[data-q-press]');
function pressOnlyWhenPressed() {
  if (typeof document === 'undefined' || document.__orbitPress || !document.documentElement.classList.contains('q-touch')) return;
  document.__orbitPress = true;
  const done = new WeakSet();
  let sheets = -1;
  const fixRules = rules => {
    for (const r of rules || []) {
      if (r.selectorText?.includes(':active')) r.selectorText = pressSelector(r.selectorText);
      else if (r.cssRules) fixRules(r.cssRules);
    }
  };
  const fixSheets = () => {
    if (document.styleSheets.length === sheets) return;
    sheets = document.styleSheets.length;
    for (const s of document.styleSheets) {
      if (done.has(s)) continue;
      try {
        fixRules(s.cssRules);
        done.add(s);
      } catch {
        // (Still loading: asked again at the next press.)
        sheets = -1;
      }
    }
  };
  // (When the start is done, not in it: every rule of every sheet read and the pressed ones
  // rewritten cost the first screen 164 ms on a slowed phone, 12-22. A press before then does it first.)
  const idle = () => (globalThis.requestIdleCallback ? requestIdleCallback(fixSheets, { timeout: 1500 }) : setTimeout(fixSheets, 300));
  idle();
  addEventListener('load', idle);
  document.addEventListener('DOMContentLoaded', idle);
  let held = [];
  let timer = 0;
  let start = null;
  let target = null;
  const clear = () => {
    clearTimeout(timer);
    timer = 0;
    target = null;
    for (const n of held) n.removeAttribute('data-q-press');
    held = [];
  };
  const mark = el => {
    for (let n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      n.setAttribute('data-q-press', '');
      held.push(n);
    }
  };
  document.addEventListener('pointerdown', e => {
    clear();
    fixSheets();
    if (!e.isPrimary || !(e.target instanceof Element)) return;
    target = e.target;
    start = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'touch') return mark(target);
    timer = setTimeout(() => ((timer = 0), target && mark(target)), PRESS_DELAY);
  }, true);
  document.addEventListener('pointermove', e => {
    if (target && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clear();
  }, true);
  document.addEventListener('pointerup', () => {
    // A tap quicker than the delay still shows it was pressed, for a moment.
    if (timer && target) {
      const t = target;
      clear();
      mark(t);
      setTimeout(clear, 120);
    } else setTimeout(clear, 0);
  }, true);
  document.addEventListener('pointercancel', clear, true);
  document.addEventListener('scroll', () => held.length || timer ? clear() : 0, { capture: true, passive: true });
}
pressOnlyWhenPressed();

// A mouse over anything that lights when pressed lights it the same way
// (Jay 11-14: "the mouse hovering on card light up effect is not
// consistent"): every :active rule that only paints a background (the
// kit's rows, an app's own), the kit's and each app's sheets alike, is
// copied as :hover for a mouse or trackpad (a finger has no hover; a
// pressed-only rule stays the phone's). One rule for all, so a row in
// Sports lights as one in Money does.
export const hoverSelector = sel =>
  sel
    .split(/,(?![^()]*\))/)
    .filter(p => /:active\b/.test(p) && !/:not\([^)]*:active/.test(p) && !/:hover\b/.test(p))
    .map(p => p.replace(/:active\b/g, ':hover').replace(/:is\(:hover, \[data-q-press\]\)/g, ':hover'))
    .join(', ');
function hoverLikePress() {
  if (typeof document === 'undefined' || document.__orbitHover || typeof matchMedia === 'undefined' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.__orbitHover = true;
  const done = new WeakSet();
  const out = document.createElement('style');
  out.id = 'q-hover';
  let sheets = -1;
  const walk = (rules, acc) => {
    for (const r of rules || []) {
      if (r.cssRules && !r.selectorText) {
        // (@media and the like: only those that hold for this screen.)
        if (r.media && !matchMedia(r.media.mediaText).matches) continue;
        walk(r.cssRules, acc);
        continue;
      }
      if (!r.selectorText?.includes(':active') || !r.style) continue;
      // (Its background only, as written: a shorthand with var() reads back
      // empty longhands. A press that also moves or recolours keeps that to the press.)
      const decl = r.style.cssText
        .split(/;(?![^()]*\))/)
        .map(d => d.trim())
        .filter(d => /^background(?:-color|-image)?\s*:/.test(d));
      if (!decl.length) continue;
      const sel = hoverSelector(r.selectorText);
      if (sel) acc.push(`${sel} { ${decl.join('; ')}; }`);
    }
  };
  const fix = () => {
    if (document.styleSheets.length === sheets) return;
    sheets = document.styleSheets.length;
    const acc = [];
    for (const s of document.styleSheets) {
      if (s.ownerNode === out || done.has(s)) continue;
      try {
        walk(s.cssRules, acc);
        done.add(s);
      } catch {
        sheets = -1;
      }
    }
    if (!acc.length) return;
    out.textContent += acc.join('\n') + '\n';
    if (!out.isConnected) document.head.append(out);
    sheets = document.styleSheets.length;
  };
  fix();
  addEventListener('load', fix);
  document.addEventListener('DOMContentLoaded', fix);
  document.addEventListener('pointerover', fix, { passive: true, capture: true });
}
hoverLikePress();

// A 再看 / 再顯示 (show more) tap leaves the page where it was: what was in
// view stays in view and the new rows come in under it (Jay 11-14: News's
// 再看 20 則 and Law's 再顯示 N 個會期 "jump the UI"). Every scroller round
// the button is held for the moment its list is drawn again or its button
// taken away (a browser's scroll anchoring kept the button in place, so the
// rows went in above the reader; a focused button removed moved the page).
export const MORE_SEL = '.q-more, .lw-more, [data-keep-scroll]';
function holdScrollOnMore() {
  if (typeof document === 'undefined' || document.__orbitMore) return;
  document.__orbitMore = true;
  document.addEventListener(
    'click',
    e => {
      const b = e.target instanceof Element && e.target.closest(MORE_SEL);
      if (!b || b.getAttribute('aria-expanded') === 'true') return;
      const held = [];
      for (let p = b.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight && p.scrollTop) held.push([p, p.scrollTop]);
      const se = document.scrollingElement;
      if (se && !held.some(([p]) => p === se)) held.push([se, se.scrollTop]);
      const put = () => held.forEach(([p, top]) => p.scrollTop !== top && (p.scrollTop = top));
      // (After the app's own handler, and once more after its next frame.)
      queueMicrotask(put);
      requestAnimationFrame(() => (put(), requestAnimationFrame(put)));
    },
    true
  );
}
holdScrollOnMore();

// Every switch in every app (.q-switch: the kit's builders' and the apps' own
// HTML), one way (Jay 2026-11-03: "doesn't have the smoothness"): a tap is felt
// (haptic), and a finger can drag the knob across: it follows the finger (the
// track's colour fills as it goes) and, let go past the middle, the switch is
// tapped for the app (a click, so the app's own handler flips it); let go on
// the side it started, nothing changes. The click the browser sends after a
// drag is swallowed, so a drag is never also a tap. The look is orbit.css's.
export function switchOn(sw) {
  return sw.getAttribute('aria-checked') === 'true' || sw.classList.contains('on') || Boolean(sw.previousElementSibling?.matches?.('input:checked'));
}
// Where the knob sits (px from its start) and how far it can go, for a finger
// `dx` along from where it landed (pure, for the tests).
export function switchDrag(on, dx, run) {
  const x = Math.max(0, Math.min(run, (on ? run : 0) + dx));
  return { x, p: run > 0 ? x / run : on ? 1 : 0 };
}
function switchGlide() {
  if (typeof document === 'undefined' || document.__orbitSwitch) return;
  document.__orbitSwitch = true;
  const feel = () => {
    haptic();
    try { globalThis.navigator?.vibrate?.(8); } catch {}
  };
  let drag = null;
  let swallow = null;
  let swallowTimer = 0;
  document.addEventListener('click', e => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (swallow && e.isTrusted && (swallow.contains(t) || t.contains(swallow) || t === swallow.previousElementSibling)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      swallow = null;
      return;
    }
    // A label's hidden checkbox before its .q-switch: the input's own click
    // is the one felt (the label's comes first and makes it).
    if (t.matches('input[type=checkbox]') && t.nextElementSibling?.classList.contains('q-switch')) return feel();
    const sw = t.closest('.q-switch');
    if (!sw || sw.disabled || sw.previousElementSibling?.matches?.('input[type=checkbox]')) return;
    feel();
  }, true);
  const end = commit => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (!d.moved) return;
    const { sw } = d;
    sw.classList.remove('q-sw-drag');
    sw.style.removeProperty('--q-sw-x');
    sw.style.removeProperty('--q-sw-p');
    clearTimeout(swallowTimer);
    swallow = sw;
    swallowTimer = setTimeout(() => (swallow = null), 600);
    if (commit && d.p > 0.5 !== d.on) sw.click();
  };
  document.addEventListener('pointerdown', e => {
    end(false);
    if (!e.isPrimary || e.button > 0 || !(e.target instanceof Element)) return;
    const sw = e.target.closest('.q-switch');
    if (!sw || sw.disabled) return;
    const r = sw.getBoundingClientRect();
    const cs = getComputedStyle(sw);
    const grow = parseFloat(cs.getPropertyValue('--q-sw-grow')) || 7;
    // The knob is the track's height less 2px each side; pressed, it is `grow` wider.
    const run = r.width - 4 - (r.height - 4) - grow;
    if (!(run > 0)) return;
    drag = { sw, id: e.pointerId, x0: e.clientX, y0: e.clientY, on: switchOn(sw), run, moved: false, p: 0 };
  }, true);
  document.addEventListener('pointermove', e => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    if (!d.moved) {
      if (Math.abs(dx) < 4) return;
      if (Math.abs(e.clientY - d.y0) > Math.abs(dx)) return void (drag = null);
      d.moved = true;
      d.sw.classList.add('q-sw-drag');
    }
    const { x, p } = switchDrag(d.on, dx, d.run);
    d.p = p;
    d.sw.style.setProperty('--q-sw-x', `${x}px`);
    d.sw.style.setProperty('--q-sw-p', p.toFixed(3));
  }, true);
  document.addEventListener('pointerup', e => drag && e.pointerId === drag.id && end(true), true);
  document.addEventListener('pointercancel', e => drag && e.pointerId === drag.id && end(true), true);
}
switchGlide();

// The solid strip under the phone's status bar (see .q-statusbar in orbit.css).
function statusStrip() {
  if (typeof document === 'undefined' || !document.body || document.querySelector('.q-statusbar')) return;
  const bar = document.createElement('div');
  bar.className = 'q-statusbar';
  bar.setAttribute('aria-hidden', 'true');
  document.body.prepend(bar);
}
// Every screen, either way up (Jay 2026-10-31: "properly work on all
// resolution horizontal or vertical"). The page is laid out for the screen it
// is on; <html> carries what kind of screen that is, read off its size, so the
// kit and the apps lay out by it (orbit.css "Every screen"):
//   q-tabrail the tabs down the left side instead of along the foot: a phone on
//            its side (too short for a bar at the foot) and a wide screen
//   q-side   a phone on its side: short, so its title and first controls share a row (.q-top)
//   q-float  sheets as cards in the middle, not up from the foot (a tablet, a computer)
//   q-wide   the content has room for two columns side by side (640 px and up; a phone on its side 540)
//   q-w3     room for three (1000 px and up)
// --q-sbw is a computer's scroll bar, which 100vw counts and the page hasn't.
// screenFit() is what it is now; onScreen(fn) calls fn with it on each change.
const screenFns = new Set();
let screenNow = null;
export function screenFit() {
  if (screenNow) return screenNow;
  if (typeof document === 'undefined' || !document.documentElement) return { rail: false, side: false, float: false, desk: false, wide: false, w3: false, width: 390 };
  return measureScreen();
}
export function onScreen(fn) {
  screenFns.add(fn);
  return () => screenFns.delete(fn);
}
let insetProbe = null;
// (The computer's side bar: orbit.css --q-desk-w.)
const DESK_W = 200;
// The top inset seen this way up, kept (--q-top-seen), and the screen's
// height (--q-vh), not taken while the keys may be up (their own sheet
// rules: --q-vvh). Back in an installed app iOS can answer an inset of 0 and
// a stale screen for a moment: a sheet ran up under the clock, Jay 12-19.
const topSeen = {};
function holdTop(root, cs, w, h) {
  const way = w > h ? 'l' : 'p';
  const top = cs ? parseFloat(cs.paddingTop) || 0 : 0;
  if (top > (topSeen[way] || 0)) topSeen[way] = top;
  const seen = `${Math.round(topSeen[way] || 0)}px`;
  if (root.style.getPropertyValue('--q-top-seen') !== seen) root.style.setProperty('--q-top-seen', seen);
  const typing = document.activeElement?.matches?.('input, textarea, select, [contenteditable]');
  if (!typing && h > 0 && root.style.getPropertyValue('--q-vh') !== `${h}px`) root.style.setProperty('--q-vh', `${h}px`);
}
function measureScreen() {
  const root = document.documentElement;
  const w = root.clientWidth || globalThis.innerWidth || 390;
  const h = globalThis.innerHeight || root.clientHeight || 844;
  if (!insetProbe && document.body) {
    insetProbe = document.createElement('div');
    insetProbe.setAttribute('aria-hidden', 'true');
    insetProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding-left:var(--q-inset-l,0px);padding-right:var(--q-inset-r,0px);padding-top:env(safe-area-inset-top,0px)';
    document.body.append(insetProbe);
  }
  const cs = insetProbe && typeof getComputedStyle === 'function' ? getComputedStyle(insetProbe) : null;
  const insets = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
  holdTop(root, cs, w, h);
  // A computer (a mouse or a trackpad, 1000 px and up): the rail is the
  // page's side bar, down the whole left edge with the app's name at its top
  // and the account at its foot (Jay 2026-11-06, his laptop: the rail and the
  // account floated as two pills beside a narrow page). An iPad, even with a
  // trackpad, is touch first and keeps its rail.
  const desk = w >= 1000 && Boolean(globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches);
  // (A phone on its side: too short for a bar at the foot or a title of its own row.)
  const side = w > h && h <= 520;
  const rail = desk || side || w >= 1100;
  const float = w >= 600 && h > 520;
  // (The rail's room: the slim one on a phone on its side, a tablet's wider,
  // a computer's side bar; orbit.css --q-tabrail-w + 12.)
  // (And less what a detail docked beside the page takes: wide.mjs.)
  const room = Math.round(w - insets - (desk ? DESK_W + 28 : side ? 90 : rail ? (w >= 600 ? 112 : 92) : 0));
  const width = room - fitBeside({ room, w, h });
  const now = { rail, side, float, desk, wide: width >= (side ? 540 : 640), w3: width >= 1000, width };
  const sbw = Math.max(0, Math.round((globalThis.innerWidth || w) - w));
  if (root.style.getPropertyValue('--q-sbw') !== `${sbw}px`) root.style.setProperty('--q-sbw', `${sbw}px`);
  for (const [k, cls] of [['rail', 'q-tabrail'], ['side', 'q-side'], ['float', 'q-float'], ['desk', 'q-desk'], ['wide', 'q-wide'], ['w3', 'q-w3']]) if (root.classList.contains(cls) !== now[k]) root.classList.toggle(cls, now[k]);
  const was = screenNow;
  screenNow = now;
  if (was && (was.rail !== now.rail || was.side !== now.side || was.float !== now.float || was.desk !== now.desk || was.wide !== now.wide || was.w3 !== now.w3 || was.width !== now.width)) for (const fn of screenFns) {
    try {
      fn(now);
    } catch (e) {
      console.error(e);
    }
  }
  return now;
}
globalThis.orbitMeasure = measureScreen;
globalThis.orbitRoom = () => screenFit().width;
function watchScreen() {
  if (typeof document === 'undefined' || document.documentElement.dataset.qScreen) return;
  document.documentElement.dataset.qScreen = '1';
  measureScreen();
  let frame = 0;
  const again = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => ((frame = 0), measureScreen()));
  };
  globalThis.addEventListener?.('resize', again);
  // A turn of the iPad: measured again as it settles (Jay 11-15, an iPad
  // turned upright in Orbit's window: its app kept the rail's room down the
  // left and lost its tabs. Safari tells a frame of a resize before the
  // frame has its new size, so the old one was measured and kept.)
  // (In 除錯紀錄, a second after a turn: every size the phone gives then, Jay 11-17: turned on its side and back
  // upright, the page sank below the screen's foot on an iPhone, never in Chromium.)
  const sizes = () => {
    if (!recOn()) return;
    const vv = globalThis.visualViewport;
    let frame = '';
    try {
      const r = globalThis.frameElement?.getBoundingClientRect();
      if (r) frame = `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}`;
    } catch {}
    const root = document.documentElement;
    rec('turn', { inner: `${innerWidth}x${innerHeight}`, client: `${root.clientWidth}x${root.clientHeight}`, vv: vv ? `${Math.round(vv.width)}x${Math.round(vv.height)}@${Math.round(vv.offsetTop)} s${vv.scale}` : '', scroll: Math.round(globalThis.scrollY || 0), page: root.scrollHeight, screen: `${screen.width}x${screen.height}`, safeBottom: getComputedStyle(root).getPropertyValue('--q-safe-bottom'), frame });
  };
  const turned = () => (again(), [150, 450, 1000].forEach(ms => setTimeout(again, ms)), setTimeout(sizes, 1000), setTimeout(() => recOn() && rec('layers', layersNow()), 1200));
  globalThis.screen?.orientation?.addEventListener?.('change', turned);
  globalThis.addEventListener?.('orientationchange', turned);
  // (Not on every change of the page's own box: on an iPad in Orbit's frame
  // that measured, laid out and measured again without end, the tab bar's
  // entrance restarting, the rail, the account and the switcher invisible yet
  // answering taps, on every pass; Jay 11-15.)
  // (Shown again: an app in Orbit's window hidden as a tab, or the phone's
  // screen back on. A size change while hidden went unmeasured on an iPad,
  // the app laid out for the old one, its tab bar gone; Jay 11-14.)
  // (And again as it settles: back in an installed app, iOS's sizes come right a moment late, Jay 12-19.)
  // (In the next frame, before it's painted: measured at once, mid-start, it laid the page out an extra time, 12-22.)
  const back = () => (again(), [150, 450, 1000].forEach(ms => setTimeout(again, ms)));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && (back(), recOn() && setTimeout(() => rec('layers', layersNow()), 1000)));
  globalThis.addEventListener?.('pageshow', back);
  // (A mouse plugged into a tablet, or taken away.)
  globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').addEventListener?.('change', again);
  // (A page that grows a scroll bar on a computer: the width it leaves.)
  let seenW = 0;
  if (typeof ResizeObserver === 'function') new ResizeObserver(es => es[0].contentRect.width !== seenW && ((seenW = es[0].contentRect.width), again())).observe(document.documentElement);
}
// The phone paints its own status bar above the page in the theme colour (or
// black), so the theme colour is the strip's: one colour from the top of the
// screen down to the page, never a black band with a seam under it. Kept in
// step with light and dark and with an app recolouring the strip.
// (A colour mixed in CSS, the glow's, reads back as color(srgb r g b): the tag is given plain rgb.)
export const plainColour = c => {
  const m = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(String(c || '').trim());
  if (!m) return c;
  if (m[4] !== undefined && Number(m[4]) === 0) return 'transparent';
  return `rgb(${m.slice(1, 4).map(v => Math.round(Math.min(1, Math.max(0, Number(v))) * 255)).join(', ')})`;
};
// (Once a frame, as the browser works out the page's styles anyway: read at each change, a start-up
// worked them out 6 times over for it, 12-22. Never in a frame, Orbit's window: only the top page's tag
// colours the phone's strip. A page out of sight draws no frames: the timer.)
let themeSoon = false;
function syncThemeColor() {
  if (themeSoon || globalThis.top !== globalThis) return;
  themeSoon = true;
  const go = () => themeSoon && ((themeSoon = false), themeColorNow());
  const frames = typeof requestAnimationFrame === 'function';
  if (frames) requestAnimationFrame(go);
  setTimeout(go, frames ? 250 : 0);
}
function themeColorNow() {
  // (Called by observers and listeners that can outlive their page: a test's
  // torn-down document, a colour-scheme change after it's gone.)
  if (typeof document === 'undefined' || !document?.head) return;
  const bar = document.querySelector('.q-statusbar');
  if (!bar || typeof getComputedStyle !== 'function') return;
  const colour = plainColour(getComputedStyle(bar).backgroundColor);
  if (!colour || /^rgba\(.*,\s*0\)$|^transparent$/.test(colour)) return;
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
  if (metas.length === 1 && !metas[0].media && metas[0].content === colour) return;
  // (A new tag, not the old one's content changed: iOS Safari, on the
  // Simulator, kept the first colour when only the content changed, so a
  // switch to dark left a light strip above a dark page.)
  metas.forEach(m => m.remove());
  document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color', content: colour }));
}
// Back at once if an app redraws its body (innerHTML) and takes it away.
function keepStatusStrip() {
  statusStrip();
  watchScreen();
  syncThemeColor();
  if (typeof MutationObserver === 'function') {
    // (The colour read again only when the strip came back or the body's
    // look really changed: a tap's haptic adds and removes a node, and an
    // app re-setting a class it has, each forced a style recalculation.)
    const look = () => `${document.body.className}|${document.body.getAttribute('style') || ''}|${document.body.dataset.theme || ''}|${document.body.dataset.sky || ''}`;
    let seen = look();
    new MutationObserver(() => {
      // (A test's page torn down under a pending observer: nothing to keep.)
      if (typeof document === 'undefined' || !document?.body) return;
      const had = document.querySelector('.q-statusbar');
      statusStrip();
      const now = look();
      if (had && now === seen) return;
      seen = now;
      syncThemeColor();
    }).observe(document.body, { childList: true, attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-sky'] });
    new MutationObserver(() => typeof document !== 'undefined' && syncThemeColor()).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
  }
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeColor);
  globalThis.addEventListener?.('load', syncThemeColor);
}
if (typeof document !== 'undefined') document.body ? keepStatusStrip() : document.addEventListener('DOMContentLoaded', keepStatusStrip);

let writing = 0;
if (typeof window !== 'undefined') {
  window.addEventListener?.('orbit-before-release', e => { if (writing) e.preventDefault(); });
  watchRelease();
}

// The heartbeat (another device's changes, whether this is still the app's
// live session) every 2 minutes: a read of the pass each time; back on screen it's
// asked at once anyway (wake), and a write from an app no longer live is
// refused by the Worker whatever the beat.
export function orbitSession(app, { lang = detectLang(), heartbeat = 120_000, side = false } = {}) {
  // The app's colour and meaning tokens (orbit.css) follow <html data-app>;
  // kit/apps.mjs writes it into the page, this covers a page it hasn't yet.
  if (typeof document !== 'undefined' && document.documentElement && !document.documentElement.dataset.app) document.documentElement.dataset.app = app;
  // Every app notes the kit's newest version for its next opening, also
  // the apps that don't watch for updates (watchUpdates puts it in place
  // at once).
  // (A page that watches already asks with every check.)
  if (typeof document !== 'undefined') setTimeout(() => watching || kitLatest(), 4000);
  const made = makeSession(app, { lang, heartbeat, side });
  // A link to a guide (#help=<app>:<topic>) opens the Orbit Pass
  // sheet on it, once the app's first screen is up.
  const help = typeof location !== 'undefined' && /(?:^|[#&])help=([a-z]+)(?::([a-z0-9]+))?/.exec(location.hash);
  if (help && typeof document !== 'undefined') setTimeout(() => !covered() && openHelp(made, help[1], help[2] || null), 800);
  made.app ??= app;
  made.on('wallet', () => msTick(made));
  dataSession = made;
  return made;
}
function makeSession(app, { lang, heartbeat, side = false }) {
  const listeners = {};
  const emit = (name, value) => (listeners[name] || []).forEach(fn => fn(value));
  let token = '';
  let tokenAt = 0;
  // The session's token kept on this device with its time (each app's own:
  // the apps share one origin), so a cold start's first data call goes out
  // with it rather than after a sign-in round trip (every opening of a
  // home-screen app iOS had closed waited on one: Weather's forecast a second
  // or more later). Taken only for the account signed in here and well inside
  // its 20 minutes (orbit-token.js SESSION_MS); the refresh token beside it
  // is the stronger key already. Gone with the account (signedOut, wipeDevice).
  const tokenKey = `orbit.token:${app}`;
  // (One older, up to 6 hours, still reads public data through the proxy: readToken.)
  let keptRead = ['', 0];
  // The updateTime of the app's data last read or written here (null: not
  // known). Sent with each save (`seen`): one over a version this device never
  // saw keeps the one it replaces on the Pass (doc-store.js history).
  let dataAt = null;
  // What's under way and the family's notebook as the Pass last gave them
  // (eco.js eco-now): their versions (null: none read yet), so an unchanged
  // one isn't sent again; `shelf`, this app's.
  let nowTime = null;
  let famTime = null;
  let shelf = null;
  // (Orbit's window opens on an app with something under way: kit suite.mjs
  // setLive. `until`: when it ends by itself. Only from the place that runs it.)
  const liveKeys = {};
  function tellLive() {
    if (!inSuite()) return;
    const mine = Object.values(liveKeys).filter(x => x.on);
    const any = mine.length > 0 || Object.values(shelf || {}).some(e => e && e.v != null);
    const until = mine.length && mine.every(x => x.until) ? Math.max(...mine.map(x => x.until)) : null;
    import('./suite.mjs')
      .then(m => m.setLive?.(app, any, { url: `${location.pathname}${location.hash}`, until }))
      .catch(() => {});
  }
  const sawData = res => typeof res?.updateTime === 'string' && (res.payload !== undefined || res.unchanged) && (dataAt = res.updateTime);
  try {
    const kept = JSON.parse(readStore(tokenKey) || 'null');
    if (kept?.t && kept.account && kept.account === storedAccount() && Date.now() - kept.at < 12 * 60_000) [token, tokenAt] = [kept.t, kept.at];
    else if (kept?.t && kept.account && kept.account === storedAccount()) keptRead = [kept.t, kept.at];
  } catch {}
  let active = false;
  let live = null;
  let wallet = cachedWallet();
  // ---- The app's data locked on this phone (kit vault.mjs; Jay 11-15) ----
  // Every reply's data unlocked as it comes; every save locked as it goes;
  // the pass, at the moments it's typed (signing in, a new pass), opens the
  // account's vault or makes it. Securities stays open: the Worker fills its
  // orders. `locked`: this device holds no key for the data it was sent.
  const sealable = () => !V.PLAIN_APPS.has(app) && V.supported();
  // (The account's own vault and the wallet's parts, the look worn, its
  // settings, are the account's, not this app's data: opened and locked in
  // every app, Securities too, whose data alone stays plain. Jay 11-15: no
  // ring, no avatar in Securities only.)
  const vaultable = () => V.supported();
  let locked = false;
  const call = (...a) => ecoCall(...a).then(openReply);
  async function openReply(res) {
    if (!res || typeof res.payload !== 'string' || !V.isLocked(res.payload) || !sealable()) return res;
    const id = V.vaultOf(res.payload);
    const key = await keyFor(id);
    const open = key ? await V.unseal(key, res.payload) : null;
    if (open != null) return { ...res, payload: open };
    // (Locked under a vault the account no longer has: never read as nothing
    // and saved over, Jay 11-15 "all my saved things are lost"; kept as it is.)
    if (!locked) ((locked = true), emit('locked', true));
    // (Never a page stuck loading on data it can't read, Jay 11-15: this
    // device's own last copy shown meanwhile, else nothing; nothing saved
    // over the locked data till the key comes, write's ECO_PAYLOAD_LOCKED.)
    return { ...res, payload: cachedPayload(app) ?? '', locked: true };
  }
  // The vault's key for this account on this device, or null: taken from the
  // Worker once where this device has none (eco.js ecoVaultKey: every signed-in
  // device of the account; nothing to type).
  let asking = null;
  const fetchKey = () =>
    (asking ||= Promise.race([withToken(qt => ecoCall('POST', '', { op: 'vault-key', qt })), new Promise(res => setTimeout(() => res(null), 8_000))])
      .then(async r => {
        if (!r?.key || !r.id) return null;
        const key = await crypto.subtle.importKey('raw', V.unb64(r.key), 'AES-GCM', true, ['encrypt', 'decrypt']);
        await V.holdKey(r.id, key);
        return { id: r.id, key };
      })
      .catch(() => null)
      .finally(() => (asking = null)));
  // (A vault a phone made before the Worker kept its copy: the key this device
  // holds given to it, once, so every other device opens with nothing typed; eco.js ecoVaultEscrow.)
  let gave = false;
  const giveKey = async (id, key) => {
    if (gave || !wallet?.vault || wallet.vault.id !== id || wallet.vault.escrow) return;
    gave = true;
    await withToken(async qt => ecoCall('POST', '', { op: 'vault-escrow', qt, key: await rawOf(key) }))
      .then(res => res?.vault && wallet && setWallet({ ...wallet, vault: res.vault }))
      .catch(() => null);
  };
  const keyFor = async id => {
    if (!id) return null;
    const held = await V.heldKey(id);
    if (held) return void giveKey(id, held), held;
    return fetchKey().then(k => (k?.id === id ? k.key : null));
  };
  const keyNow = async () => keyFor(wallet?.vault?.id);
  // (`key`: the data key itself, for the recovery copy the Worker seals with
  // a secret of its own, opened only for a recovery email's session: eco.js
  // ecoVaultKey. Its vault as it is, without the copy: given once more.)
  const rawOf = async key => (key ? V.b64(await crypto.subtle.exportKey('raw', key)) : undefined);
  const postVault = async (pass, vault, fresh = false, key = null) =>
    withToken(async qt => ecoCall('POST', '', { op: 'vault', qt, passcode: cleanCode(pass), vault: { v: vault.v, id: vault.id, rounds: vault.rounds, salt: vault.salt, iv: vault.iv, pass: vault.pass }, key: await rawOf(key), ...(fresh ? { fresh: true } : {}) })).then(res => {
      if (res?.vault && wallet) setWallet({ ...wallet, vault: res.vault });
      return res;
    });
  // The pass as typed opens the vault (or makes it, or locks it again after a
  // new pass on a device that holds its key). → 'open' | 'made' | 'old' (the
  // pass is the account's, the vault an older pass's) | 'wrong' | ''.
  async function vaultPass(pass, { fresh = false } = {}) {
    if (!vaultable() || !pass) return '';
    try {
      const v = wallet?.vault;
      if (v && !fresh) {
        const key = await V.openVault(v, pass);
        if (key) {
          await V.holdKey(v.id, key);
          // (A vault from before the recovery copy: given it now.)
          if (!v.escrow) await postVault(pass, v, false, key).catch(() => null);
          unlocked();
          return 'open';
        }
        const held = await keyNow();
        if (held) return void (await postVault(pass, await V.relock(held, v, pass), false, held)) || 'open';
        // (Its own vault sent back, unchanged: is the pass the account's?)
        return (await postVault(pass, v).then(() => 'old', e => (e?.code === 'INVALID_PASSCODE' ? 'wrong' : '')));
      }
      const made = await V.makeVault(pass);
      const res = await postVault(pass, made.vault, fresh, made.key).catch(async e => {
        if (e?.code !== 'ECO_VAULT_EXISTS') throw e;
        // (Another device made it first: that one, read and opened.)
        await s.read?.().catch(() => null);
        return null;
      });
      if (!res) return wallet?.vault ? vaultPass(pass) : '';
      await V.holdKey(made.vault.id, made.key);
      unlocked();
      return 'made';
    } catch (e) {
      return e?.code === 'INVALID_PASSCODE' ? 'wrong' : '';
    }
  }
  // Unlocked after the app read locked data: opened again, with it (every app of this device, Orbit's frames too).
  function unlocked() {
    if (typeof document === 'undefined') return;
    try {
      const c = new BroadcastChannel('orbit-vault');
      c.postMessage('open');
      c.close();
    } catch {}
    if (locked) location.reload();
  }
  if (typeof document !== 'undefined')
    try {
      new BroadcastChannel('orbit-vault').onmessage = () => locked && location.reload();
    } catch {}
  markAi();
  // When the Worker's copy of the wallet held here was made: a read sends it,
  // and an unchanged wallet doesn't come back (`same`).
  let walletAt = '';
  let timer = 0;
  let started = false;
  // Another tab of this browser has the app (one session for both: the
  // Worker can't tell them apart). Said on a channel by the tab that claims.
  let tabAway = false;
  const tabId = Math.random().toString(36).slice(2);
  const liveTabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('orbit-live') : null;
  const sayTabs = type => {
    try {
      liveTabs?.postMessage({ type, app, account: storedAccount(), tab: tabId });
    } catch {}
  };
  if (liveTabs) {
    liveTabs.unref?.();
    liveTabs.onmessage = event => {
      const m = event.data || {};
      if (m.app !== app || m.tab === tabId || !m.account || m.account !== storedAccount() || !started) return;
      if (m.type === 'live') {
        tabAway = true;
        setActive(false, { app, tab: true });
      }
      // The tab that had it closed: this one, on screen and quiet for it, goes on.
      if (m.type === 'gone' && tabAway && document.visibilityState === 'visible') takeTab();
    };
    globalThis.addEventListener?.('pagehide', () => active && sayTabs('gone'));
  }
  // Live again in this browser at once (the Worker's word follows).
  function takeTab() {
    tabAway = false;
    sayTabs('live');
    if (live?.tab) setActive(true, null);
  }

  const s = {
    app,
    lang,
    get pass() {
      return storedAccount();
    },
    get token() {
      return token;
    },
    get wallet() {
      return wallet;
    },
    get ai() {
      return aiAllowance();
    },
    get pool() {
      return poolBalance(wallet);
    },
    get active() {
      return active;
    },
    get live() {
      return live;
    },
    get now() {
      return shelf;
    },
    // A save goes through: live, or quiet only for another tab of this
    // browser (the same session: nothing a person did is held back).
    get canSave() {
      return active || Boolean(live?.tab);
    },
    on(name, fn) {
      (listeners[name] ||= []).push(fn);
      return s;
    }
  };

  // The wallet's own parts (settings, figures) locked as the data is: opened
  // here for the apps (kit vault.mjs openParts), each locked string once.
  const parts = new Map();
  let rawWallet = null, openingSettings = null;
  // 開發版's switch locked by a kit before 12-18: Orbit's page, which asks the Worker for it before
  // anything loads (eco.js ecoBuild), can't read it; saved again open (vault.mjs OPEN_SETTINGS), once.
  let buildOpened = false;
  const keepBuildOpen = w => {
    const raw = rawWallet?.settings?.[PASS_KEY], open = w?.settings?.[PASS_KEY];
    if (buildOpened || !raw || 'value' in raw || !open || open.locked || !('value' in open)) return;
    buildOpened = true;
    setTimeout(() => saveSettings({ [PASS_KEY]: { value: open.value, t: (Number(raw.t) || 0) + 1 } }).catch(() => (buildOpened = false)), 3000);
  };
  // A round of 開發版 merged (or a newer one open), seen here first: the Pass's switch goes back to
  // 穩定版 for every device (Jay 12-18: what happens to 開發版's people once it is merged), once.
  let roundEnded = '';
  const endRound = w => {
    const set = w?.settings?.[PASS_KEY];
    if (!roundOver(set) || roundEnded === set.value) return;
    roundEnded = set.value;
    saveSettings({ [PASS_KEY]: { value: '', t: (Number(set.t) || 0) + 1 } }).catch(() => (roundEnded = ''));
  };
  function setWallet(w) {
    if (!w) return;
    rawWallet = w;
    const { wallet: opened, missing } = V.openParts(w, parts);
    if (missing.length && vaultable())
      openingSettings = keyNow()
        .then(key => V.unlockParts(missing, key, parts))
        .then(() => rawWallet === w && setWallet(w))
        .catch(() => null);
    // (A part still being unlocked keeps what was already open here: the
    // avatar and frame never drop to the default for the moment the key
    // takes, Jay 11-15: the picture flashed entering Securities.)
    if (missing.length && wallet?.settings && opened?.settings) {
      const settings = { ...opened.settings };
      for (const [k, v] of Object.entries(settings)) if (v?.locked && wallet.settings[k] && !wallet.settings[k].locked) settings[k] = wallet.settings[k];
      w = { ...opened, settings };
    } else w = opened;
    wallet = w;
    cacheWallet(storedAccount(), w);
    // The pass's notice switches (newer here: sent up).
    adoptNotifyPrefs(w);
    adoptLinkWay(w);
    // (開發版, chosen on another device: kit orbit-mine.mjs.)
    adoptBuild(w?.settings?.[PASS_KEY]);
    keepBuildOpen(w);
    endRound(w);
    adoptUsage(w);
    emit('wallet', w);
    setTimeout(() => syncPrefs(s), 0);
  }
  function setActive(next, where = null) {
    // (Live for the Worker but another tab here has it: still quiet.)
    if (next && tabAway) return;
    live = where;
    setQuiet(started && !next);
    if (active === next) return;
    active = next;
    emit('active', next);
    if (!next) showMoved(s);
    else hideMoved();
  }
  function absorb(data) {
    if (data.refresh) {
      writeStore(KEY.refresh, data.refresh);
      writeStore(KEY.account, accountOf(data.refresh));
      writeStore(HAD_KEY, '1');
    }
    if (data.token) {
      token = data.token;
      tokenAt = Date.now();
      writeStore(tokenKey, JSON.stringify({ t: token, at: tokenAt, account: storedAccount() }));
    }
    if (data.wallet) {
      walletAt = data.walletTime || '';
      setWallet(data.wallet);
      // (The reply's wallet as the apps read it: its locked parts opened.)
      data.wallet = wallet;
    }
    if ('ai' in data && (JSON.stringify(data.ai ?? null) !== JSON.stringify(aiAllowance()) || readJson(KEY.ai, null)?.account !== storedAccount())) {
      writeStore(KEY.ai, JSON.stringify({ account: storedAccount(), ai: data.ai ?? null }));
      markAi();
      emit('ai', data.ai ?? null);
    }
    if (typeof data.payload === 'string') cachePayload(app, storedAccount(), data.payload);
    if (data.active != null) setActive(Boolean(data.active), data.live || null);
    if (data.family && typeof data.family === 'object') {
      famTime = data.familyTime ?? '';
      // (Facts told here the Pass hasn't got yet go up: told before it kept them, or offline.)
      const up = mergeHeard(data.family);
      if (Object.keys(up).length) putLater({ family: up }, 4000);
    }
    if (data.now && typeof data.now === 'object') {
      nowTime = data.nowTime ?? '';
      shelf = data.now;
      emit('now', shelf);
      tellLive();
    }
    return data;
  }

  // ---- What's under way and the family's notebook, on the Pass ----
  // Coalesced (a second or so: a few writes a trip), sent at once as the
  // page is put away (iOS stops it next), tried again later when it didn't
  // get through. This app's own only from the place that runs it: a paused
  // copy's state is the one taken over, never sent over the new one.
  const pending = { set: {}, family: {} };
  let putTimer = 0;
  let putting = null;
  let putHooked = false;
  function putLater(part, ms = 1200) {
    for (const k of ['set', 'family']) Object.assign(pending[k], part[k] || {});
    if (!putHooked && typeof document !== 'undefined') {
      putHooked = true;
      document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && putNow({ keepalive: true }));
      globalThis.addEventListener?.('pagehide', () => putNow({ keepalive: true }));
    }
    if (!putTimer) putTimer = setTimeout(() => putNow(), ms);
  }
  async function putNow({ keepalive = false } = {}) {
    clearTimeout(putTimer);
    putTimer = 0;
    if (putting) await putting;
    const set = s.canSave ? pending.set : {};
    const family = pending.family;
    pending.set = {};
    pending.family = {};
    const body = { ...(Object.keys(set).length ? { set } : {}), ...(Object.keys(family).length ? { family } : {}) };
    if (!(body.set || body.family) || !storedAccount()) return;
    putting = withToken(qt => call('POST', '', { op: 'now', qt, ...body }, { keepalive }))
      .then(res => {
        if (res.nowTime) nowTime = res.nowTime;
        if (res.familyTime) famTime = res.familyTime;
        if (res.moved) setActive(false, res.live || live);
      })
      .catch(error => {
        // (Refused for good: too big, or an older Worker. Moved: the place that took over has it.)
        if (error?.status === 400 || error?.status === 413 || error?.code === 'ECO_SESSION_MOVED' || error?.code === 'ECO_SIGNED_OUT') return;
        for (const k of ['set', 'family']) for (const [key, e] of Object.entries(body[k] || {})) if (!(pending[k][key]?.at >= e.at)) pending[k][key] = e;
        if (!putTimer) putTimer = setTimeout(() => putNow(), 30_000);
      })
      .finally(() => (putting = null));
    return putting;
  }
  s.putNow = (key, v, at = Date.now(), opts = null) => {
    if (s.canSave !== false) {
      liveKeys[key] = { on: v != null, until: Number(opts?.until) || null };
      tellLive();
    }
    return putLater({ set: { [key]: { v: v ?? null, at } } });
  };
  globalThis.addEventListener?.('orbit-family', event => event?.detail && putLater({ family: event.detail }, 4000));

  // Every way of signing in ends here: a refresh token for this device.
  const signIn = body => claimed(call('POST', '', { ...body, app, inbox: true, ...(usageOn() ? {} : { nu: true }) }).then(res => absorb({ ...res, active: true })));
  // (The pass as typed opens the account's vault on this device, or makes it: kit vault.mjs.)
  const login = code =>
    DEVICE_CODE_PATTERN.test(cleanCode(code))
      ? signIn({ op: 'pair-redeem', code: cleanCode(code) })
      : signIn({ op: 'login', passcode: cleanCode(code) }).then(async res => (await vaultPass(code), res));
  // A new pass: a code mailed to the address that goes on it first (Jay 11-14).
  const create = (addr, code, name = '') => signIn({ op: 'create', addr, code, ...(name ? { name } : {}) }).then(async res => (res?.passcode && (await vaultPass(res.passcode)), res));
  // A session from the device's refresh token (claim: make this app live).
  // One at a time: a data fetch that needs a token while the start's sign-in
  // is on its way waits for that one (not a second call to the Worker).
  let refreshing = null;
  let refreshedAt = 0;
  function refresh(opts) {
    const p = refreshOnce(opts);
    refreshing = p;
    const done = () => refreshing === p && (refreshing = null);
    p.then(() => ((refreshedAt = Date.now()), done()), done);
    return p;
  }
  // A usable token: the one held, the sign-in already on its way, or a new one.
  async function freshToken() {
    // One in hand and young: used as it is, not held for a refresh under way
    // (the sign-in's, at every opening).
    if (token && Date.now() - tokenAt <= 15 * 60_000) return;
    if (refreshing) await refreshing.catch(() => {});
    if (!token || Date.now() - tokenAt > 15 * 60_000) await (refreshing || refresh({ claim: false }));
  }
  // A claim (this app made live) said when it ends, every time: `active`
  // fires only when it changes, so a claim on coming back that finds this
  // app still live said nothing, and an app couldn't tell it had landed.
  function claimed(p) {
    // (Opened in a tab behind: the tab in use keeps it till this one is looked at.)
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') takeTab();
    const was = active;
    const end = ok => emit('claim', { ok, active, live, changed: active !== was });
    return p.then(
      res => (res?.signedOut || end(true), res),
      error => {
        end(false);
        throw error;
      }
    );
  }
  // (`since`: the updateTime of the app's data held here; still the same,
  // it doesn't come back: `unchanged`. A Worker without it sends it anyway.)
  function refreshOnce({ claim = false, data = false, since = '' } = {}) {
    return claim ? claimed(refreshCall({ claim, data, since })) : refreshCall({ claim, data, since });
  }
  async function refreshCall({ claim, data, since }) {
    const ref = readStore(KEY.refresh);
    if (!ref) return signedOut();
    try {
      // (Its token taken in before its data is opened: a device without the key
      // asks the Worker for it with that token. Opened first, the ask waited on
      // this very sign-in, forever: Jay 11-15, Weather stuck loading on a computer.)
      const res = await openReply(absorb(await ecoCall('POST', '', { op: 'refresh', refresh: ref, app, claim, data, inbox: data, ...(usageOn() ? {} : { nu: true }), w: wallet ? walletAt : '', since: data ? since : '', ...(nowTime != null ? { ns: nowTime } : {}), ...(famTime != null ? { fs: famTime } : {}) })));
      if (data) sawData(res);
      if (res.same) res.wallet = wallet;
      return res;
    } catch (error) {
      if (error.code === 'ECO_SIGNED_OUT' || error.code === 'ECO_TOKEN_INVALID') {
        // (Replaced meanwhile, by a new pass or a sign-in in another app or
        // frame on this device: that one asked, never a sign-out. Jay 11-14:
        // recovered by email, a frame still on the old sign-in wiped the new
        // one while he copied his new pass.)
        const now = readStore(KEY.refresh);
        if (now && now !== ref) return refreshCall({ claim, data, since });
        return signedOut();
      }
      throw error;
    }
  }
  function signedOut({ chosen = false } = {}) {
    const had = Boolean(storedAccount());
    // An account was signed in here: everything of it goes, its data keys
    // only when the person signed out (wipeDevice keepKeys). (Never signed
    // in, a token asked for by a data fetch: nothing to wipe.)
    if (had) wipeDevice({ keepKeys: !chosen, side });
    else for (const k of [KEY.refresh, KEY.account, KEY.wallet, KEY.ai, payloadKey(app), tokenKey]) writeStore(k, null);
    markAi();
    token = '';
    keptRead = ['', 0];
    dataAt = null;
    wallet = null;
    active = false;
    setQuiet(false);
    emit('signedout');
    // Signed out while in use (another device signed everyone out, the
    // pass changed): straight back to the sign-in screen, like a new device.
    // In Orbit's window: the window itself, so Orbit's own sign-in, never
    // the app's (Jay 11-14: signed out in an app, he landed on that app's
    // sign-in page).
    if (started && had && typeof location !== 'undefined') setTimeout(startOver, 60);
    return { signedOut: true };
  }
  // Every call with the session token: a fresh one on expiry, once.
  async function withToken(fn) {
    await freshToken();
    if (!token) {
      const error = new Error('not live');
      error.code = 'ECO_SESSION_MOVED';
      error.live = live;
      setActive(false, live);
      throw error;
    }
    try {
      return await fn(token);
    } catch (error) {
      if (error.code === 'ECO_TOKEN_INVALID') {
        await refresh({ claim: false });
        return fn(token);
      }
      if (error.code === 'ECO_SIGNED_OUT') signedOut();
      if (error.code === 'ECO_SESSION_MOVED') setActive(false, error.live);
      throw error;
    }
  }

  // An ask only the account's owner may make (a new pass, a passkey taken off, the recovery email:
  // eco.js proven). Refused for want of proof, the person proves it (proveYou: Face ID on a passkey of
  // the account, else the pass, a form password managers fill) and it is asked again; twice at most.
  async function proved(run) {
    let extra = {};
    for (let i = 0; ; i++) {
      try {
        return await withToken(qt => run(qt, extra));
      } catch (error) {
        if (error?.code !== 'ECO_PROOF_NEEDED' || i >= 2) throw error;
        const p = await proveYou(s, { wrong: Boolean(extra.passcode) });
        if (!p) throw error;
        extra = p.passcode ? { passcode: p.passcode } : {};
      }
    }
  }

  s.login = login;
  // An owner's own act asked of the Worker by a page of its own (site/mcp/: an app let in, mcp.js):
  // run(qt, extra) with the session, proved (Face ID or the pass) when the Worker asks for it.
  s.prove = run => proved(run);
  s.create = create;
  // The vault: the pass as typed (vaultPass's answer), whether this device's data is locked.
  s.vault = (pass, opts) => vaultPass(pass, opts);
  Object.defineProperty(s, 'locked', { get: () => locked });
  s.hasVault = () => Boolean(wallet?.vault);
  s.vaultKey = keyNow;
  // ({ data, since }: the app's data in the same request, as for read.)
  s.claim = ({ data = false, since = '' } = {}) => refresh({ claim: true, data, since });
  // (This device's notices stop with the sign-out: the Worker told while the session still runs, 2.5 s at most.)
  s.signOut = async () => {
    await Promise.race([forgetPush(s), new Promise(done => setTimeout(done, 2500))]).catch(() => {});
    signedOut({ chosen: true });
  };
  // Every other device signed out; this one stays signed in.
  // (`keep`: this device's own push endpoints: the others are sent no more of the account's notices, push.js keepDevices.)
  s.signOutEverywhere = () => withToken(qt => call('POST', '', { op: 'signout-all', qt, keep: pushEndpoints() })).then(absorb);
  // A new pass for the account: shown once, the old one stops working.
  // (`full`: the whole sign-in reply, the new pass in it: freshGate's.)
  s.rotate = ({ full = false } = {}) =>
    (async () => {
      // (A vault this device can't open would stay locked by the old pass: opened first, s.vault.)
      if (wallet?.vault && vaultable() && !(await keyNow())) {
        const error = new Error('locked');
        error.code = 'ECO_VAULT_LOCKED';
        throw error;
      }
      return proved((qt, x) => call('POST', '', { op: 'rotate', qt, keep: pushEndpoints(), ...x })).then(async res => {
        absorb(res);
        if (res?.passcode) await vaultPass(res.passcode);
        return full ? res : res.passcode;
      });
    })();
  // A device code: sign in on another device within 10 minutes, once.
  s.deviceCode = () => withToken(qt => call('POST', '', { op: 'pair-create', qt }));
  // Passkeys (passkey.mjs makes and uses them; the Worker checks): a
  // challenge first (fetched ahead of the tap), then the key's answer.
  s.passkeyBegin = () => call('POST', '', { op: 'passkey-begin' });
  s.passkeyLogin = (challenge, credential) => signIn({ op: 'passkey-login', challenge, credential });
  // (`x`: { passcode }, the owner's proof typed for it; the reply's `proven` says whether a key made now is kept.)
  s.passkeyAddBegin = (x = {}) => withToken(qt => call('POST', '', { op: 'passkey-add-begin', qt, ...x }));
  s.passkeyAdd = (challenge, credential) => withToken(qt => call('POST', '', { op: 'passkey-add', qt, challenge, credential, device: deviceName() })).then(absorb);
  s.passkeyRemove = id => proved((qt, x) => call('POST', '', { op: 'passkey-remove', qt, id, ...x })).then(absorb);
  // The owner proven by a passkey of the account (eco.js proven): this session given back proven.
  s.passkeyProve = (challenge, credential) => withToken(qt => call('POST', '', { op: 'passkey-prove', qt, challenge, credential })).then(absorb);
  // The recovery email (pass-mail.mjs's screens; the Worker's pass-mail.js):
  // a code mailed to link it, and one to sign in by it when the pass is lost
  // (a fresh session: a new pass next, freshGate).
  s.mailBegin = addr => proved((qt, x) => call('POST', '', { op: 'mail-begin', qt, addr, lang: s.lang, ...x }));
  s.mailConfirm = code => withToken(qt => call('POST', '', { op: 'mail-confirm', qt, code, lang: s.lang })).then(absorb);
  s.mailRecoverBegin = addr => call('POST', '', { op: 'mail-recover-begin', addr, lang: s.lang });
  // (Signed in by the recovery email: the data's key handed back to this
  // device, once, so the new pass made next locks it again and nothing is
  // missing; eco.js ecoVaultKey.)
  s.mailRecover = (addr, code) =>
    signIn({ op: 'mail-recover', addr, code }).then(async res => {
      if (vaultable())
        await withToken(qt => ecoCall('POST', '', { op: 'vault-key', qt }))
          .then(async r => r?.key && r.id && V.holdKey(r.id, await crypto.subtle.importKey('raw', V.unb64(r.key), 'AES-GCM', true, ['encrypt', 'decrypt'])))
          .catch(() => null);
      return res;
    });
  s.createStart = addr => call('POST', '', { op: 'create-start', addr, app, lang: s.lang });
  // The Pass's name (Orbit-Core eco.js passName, Jay 12-09: "used as identity across apps").
  s.rename = name => withToken(qt => call('POST', '', { op: 'name', qt, name })).then(absorb);
  // (The heartbeat's read every 2 minutes: the whole wallet, up to hundreds
  // of KB, came back each time, and every app redrew for it.)
  // (`since`: the updateTime of the app's data held here; while it's still
  // the same, { unchanged: true, updateTime } comes back without `payload`.
  // An older Worker sends the data anyway: no `unchanged` means changed.)
  s.read = ({ data = false, inbox = false, since = '' } = {}) =>
    withToken(qt => call('GET', qs({ qt, app: data ? app : '', inbox: inbox ? '1' : '', w: wallet ? walletAt : '', since: data ? since : '', ns: data ? nowTime : '', fs: data ? famTime : '' }))).then(res => {
      absorb(res);
      if (data) sawData(res);
      if (res.same) res.wallet = wallet;
      return res;
    });
  // The account's settings alone, saved from this app whether it is the live one or not (eco.js
  // ecoSettings, by this device's refresh token; newest wins, setting by setting). A switch moved in
  // an app another place had opened since was refused, or never sent (syncPrefs waited for `active`),
  // and stayed on this phone until a live app's next read sent it up, up to 2 minutes: the other
  // apps saw it late (Jay 12-18: "動了通知的設定，切去另一個卻要等個幾分鐘").
  async function saveSettings(settings) {
    const ref = readStore(KEY.refresh);
    if (!ref) throw Object.assign(new Error('signed out'), { code: 'ECO_SIGNED_OUT' });
    const key = vaultable() && wallet?.vault && !locked ? await keyNow() : null;
    const shut = key ? await V.sealParts({ settings }, key, wallet.vault.id, parts) : { settings };
    const res = await call('POST', '', { op: 'settings', refresh: ref, settings: shut.settings, w: wallet ? walletAt : '' });
    absorb(res);
    if (res.same) res.wallet = wallet;
    return res;
  }
  const settingsOnly = patch => patch && Object.keys(patch.settings || {}).length && !patch.entries?.length && !Object.keys(patch.snap || {}).length;
  // (`base`: the updateTime this save was merged over; another version on
  // the Pass refuses it, ECO_DATA_CHANGED: read, merge, save again.)
  // (Settings alone, from an app that isn't live: saveSettings, never refused for it.)
  const write = ({ payload, wallet: patch, base } = {}) =>
    payload === undefined && !s.canSave && settingsOnly(patch) ? saveSettings(patch.settings) : withToken(async qt => {
      if (!s.canSave) {
        const error = new Error('not live');
        error.code = 'ECO_SESSION_MOVED';
        error.live = live;
        throw error;
      }
      const keep = typeof payload === 'string' ? { seen: dataAt ?? undefined, base: base || undefined } : {};
      // Locked as it goes, when the account has a vault (kit vault.mjs); a device without its key saves nothing over it.
      let sent = payload;
      if (typeof payload === 'string' && sealable() && wallet?.vault) {
        // (This page read data it couldn't open: what it holds isn't the account's, never saved over it.)
        const key = locked ? null : await keyNow();
        if (!key) {
          const error = new Error('locked');
          error.code = 'ECO_PAYLOAD_LOCKED';
          throw error;
        }
        sent = await V.seal(key, wallet.vault.id, payload);
      }
      // (The wallet's own parts locked as they go too, where this device holds the key; else
      // sent open and locked by the Worker's next sweep: eco.js sealWalletParts.)
      // (Only for a patch that carries them: a save of the data alone never waits on the key twice.)
      const hasParts = patch && (Object.keys(patch.settings || {}).length || Object.keys(patch.snap || {}).length);
      const key = hasParts && vaultable() && wallet?.vault && !locked ? await keyNow() : null;
      const shut = key ? await V.sealParts(patch, key, wallet.vault.id, parts) : patch;
      return call('POST', qs({ app }), { op: 'write', qt, payload: sent, wallet: shut, w: wallet ? walletAt : '', ...keep });
    }).then(res => {
      if (typeof payload === 'string') {
        cachePayload(app, storedAccount(), payload);
        if (typeof res.updateTime === 'string') dataAt = res.updateTime;
      }
      absorb(res);
      if (res.same) res.wallet = wallet;
      return res;
    });
  s.write = async args => {
    writing++;
    try { return await write(args); }
    finally { writing--; }
  };
  // 急難紓困 (pay.mjs): the Worker checks and writes it.
  s.relief = () => withToken(qt => call('POST', '', { op: 'relief', qt })).then(res => (absorb(res), res));
  // The app's own data as it stood before (kept 30 days): with no `updated`
  // the list ({ versions: [{ updated, at }] }, newest first), else that
  // version ({ payload }). Read only (Money's three meals put back, 2026-11-01).
  s.past = (updated = '') => withToken(qt => call('POST', qs({ app }), { op: 'past', qt, updated }));
  s.dropInbox = id => withToken(qt => call('POST', qs({ app }), { op: 'drop-inbox', qt, inbox: id }));
  // Other passes into this one (they're deleted after).
  s.merge = passes => withToken(qt => call('POST', '', { op: 'merge', qt, sources: passes.map(passcode => ({ passcode })) })).then(absorb);
  s.op = (op, body = {}) => withToken(qt => call('POST', '', { op, qt, ...body }));
  // The data proxy, signed in.
  s.proxy = (url, extra = '') => `${PROXY_URL}?url=${encodeURIComponent(url)}${extra}&app=${app}${token ? `&qt=${encodeURIComponent(token)}` : ''}`;
  // A token for a data proxy read, without waiting: the one held or kept, up
  // to 6 hours old (READ_GRACE_MS, less a margin); '' when there's none.
  s.readToken = () => {
    const [t, at] = token ? [token, tokenAt] : keptRead;
    return t && storedAccount() && Date.now() - at < 5.5 * 3_600_000 ? t : '';
  };
  // (`renew`: a new one now, whatever the age of this one: the proxy turned it away.)
  // (`read`: for a public read that takes a run-out session (the data proxy,
  // Weather, Transit): the one kept, up to 6 hours old, at once when there is one.)
  s.ensureToken = async ({ renew = false, read = false } = {}) => {
    if (read && !renew && s.readToken()) return s.readToken();
    if (renew) tokenAt = 0;
    await freshToken();
    return token;
  };

  // Sign in (the gate, when this device isn't), take a sign-in handed over
  // by a link, and make this app live.
  // Installed before an app can paint its cached content. The suite can
  // await this same check when raising a kept frame, including a music app.
  const guarded = !side && typeof window !== 'undefined' && releaseWindow() && !window.ORBIT_WINDOW;
  let opening, finishOpening;
  if (guarded && storedAccount()) {
    const startedPass = new Promise(resolve => { finishOpening = resolve; });
    opening = releaseGate(window, () => startedPass, true).finally(() => { opening = null; });
  }
  if (guarded) window.__orbitBeforeShow = () => opening || wake(true);
  s.start = opts => {
    const start = startSession(opts);
    if (finishOpening) {
      const done = finishOpening;
      finishOpening = null;
      start.then(() => openingSettings, () => null).then(done, done);
    }
    return start;
  };
  const startSession = async ({ data = true } = {}) => {
    if (started) return s.first || {};
    // Every app behind the same two doors (Jay, 2026-10-18): on a phone, the
    // home screen only (installGate, its page covered and nothing started),
    // then a Orbit Pass (signInGate below). An app that asked first is
    // covered once.
    // (A side tool off Orbit, in a browser: no home screen asked for. site/connect/.)
    if (!side && typeof document !== 'undefined' && installGate(app, lang)) return new Promise(() => {});
    started = true;
    let first = null;
    try {
      first = await takeHandoff(app);
      sawData(first);
      if (first) await claimed(Promise.resolve(first).then(f => (absorb({ ...f, active: true }), f)));
      if (!first && storedAccount()) {
        first = await refresh({ claim: true, data });
        if (first?.signedOut) first = null;
      }
    } catch (error) {
      // Too many in at once (the Worker's door, door.js): a place in line,
      // asked again until a seat frees up. Otherwise offline: the cached
      // wallet stands in until the next try.
      first = error?.code === 'ORBIT_FULL' ? await waitInLine(s, error, () => refresh({ claim: true, data })) : { offline: true, error };
    }
    if (!first) first = await signInGate(s);
    // A pass someone handed over: replaced before the app opens (the
    // Worker opens nothing else with it; eco.js freshPass).
    if (first?.fresh) first = await freshGate(s, first);
    // Every pass has a name and an email: one without is asked for them before the app opens.
    if (!side && !first?.offline) await aboutGate(s);
    s.first = first;
    // A moment after opening: the one-time note on usage counts (usageNotice);
    // a while after, signed in: the passkey offer.
    // (None of these for a side tool: its page, not the kit's, speaks to the person.)
    if (!side) setTimeout(() => usageNotice(s), 4_000);
    // The first open of an app with a guide on this account: the guide runs by itself (coach.mjs).
    if (!side && !first?.offline) setTimeout(() => import('./coach.mjs').then(m => m.guideOffer(s)).catch(() => {}), 6_000);
    if (!side && !first?.offline) setTimeout(() => passkeyOffer(s).catch(() => {}), 12_000);
    // Jay's answer in 聯絡 Orbit not read yet: said once a page (contact.mjs).
    if (!side && !first?.offline) setTimeout(() => contactOffer(s), 5_000);
    // (The data locked and this device without its key yet: taken quietly, nothing asked.)
    s.on?.('locked', () => keyWait(s));
    if (s.locked) keyWait(s);
    // The loading screen's line (boot.js): signed in, the app's data next.
    globalThis.__bootStep?.('', 0.8);
    loop();
    // The first reply: what the app merges its own copy with (never the
    // session itself: an app that took the session for the reply saw "no
    // data" and saved over the pass).
    return first || {};
  };
  function loop() {
    clearInterval(timer);
    timer = setInterval(beat, heartbeat);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (globalThis.__orbitRaising) takeTab();
        else wake();
      }
    });
    globalThis.addEventListener?.('pageshow', event => event.persisted && wake());
    // A desktop window can lose focus without becoming hidden. Internal
    // focus moves between frames must not request another refresh.
    if (guarded) {
      let away = false;
      const host = releaseWindow();
      window.addEventListener?.('blur', () => { away = !host?.document.hasFocus(); });
      window.addEventListener?.('focus', () => {
        if (away && !document.hidden && !opening && !waking && !globalThis.__orbitRaising) wake();
        away = false;
      });
    }
    globalThis.addEventListener?.('online', wake);
  }
  // Back on screen: live again if this tab gave way to another tab here;
  // the Worker asked whether another device has it meanwhile (then quiet,
  // 在這裡繼續 takes it back: a screen left on never takes it from the one
  // in use). Hidden (back online in the background), nothing.
  let waking = null;
  const WAKE_GAP_MS = 10_000;
  function wake(beforeShow = false) {
    if (waking) return waking;
    if (!storedAccount()) return;
    if (beforeShow !== true && document.visibilityState === 'hidden') return;
    takeTab();
    // (The Pass read moments ago, as Orbit shows a frame it just opened: nothing to catch up on.
    // Each such opening asked the Worker a second time, 12-23: Transit in Orbit, every reopen.)
    if (beforeShow !== true && Date.now() - refreshedAt < WAKE_GAP_MS) return;
    const read = () => refresh({ claim: false }).then(() => openingSettings).catch(() => {});
    waking = (guarded ? releaseGate(window, read) : read()).finally(() => { waking = null; });
    return waking;
  }
  function beat() {
    if (document.visibilityState === 'hidden' || !storedAccount() || !active) return;
    s.read().catch(() => {});
  }

  s.appUrl = (other, hash = '') => appUrl(other, hash);
  // A link to another app that arrives signed in (apps on a phone's home
  // screen don't share storage): a sealed sign-in, good for 3 minutes.
  s.go = async (other, hash = '') => {
    // (In Orbit's window: opened in place, already signed in, with back to here.)
    if (inSuite()) {
      try {
        return (await import('./suite.mjs')).go(other, hash);
      } catch {}
    }
    let target = appUrl(other, hash);
    if (isStandalone() && storedAccount()) {
      try {
        const { handoff } = await s.op('handoff');
        if (handoff) target = appUrl(other, [String(hash || '').replace(/^#/, ''), `qh=${handoff}`].filter(Boolean).join('&'));
      } catch {}
    }
    globalThis.location.assign(target);
  };
  return s;
}

export function appUrl(app, hash = '') {
  const h = String(hash || '').replace(/^#/, '');
  return `${APPS[app]?.path || '/'}${h ? `#${h}` : ''}`;
}

// A sign-in handed over in the address (#qh=<sealed>): taken out of the
// address at once and traded for this device's own sign-in. null if none.
// Never over a sign-in the device already has: a link made with someone else's hand-over put their account
// on this device in place of its own, with nothing said, and what the apps keep here went on under it (11-17).
export async function takeHandoff(app) {
  const loc = globalThis.location;
  if (!loc?.hash) return null;
  const parts = loc.hash.slice(1).split('&');
  const at = parts.findIndex(p => p.startsWith('qh=') || p.startsWith('qp='));
  if (at < 0) return null;
  const [k, v] = [parts[at].slice(0, 2), decodeURIComponent(parts[at].slice(3))];
  parts.splice(at, 1);
  try {
    globalThis.history?.replaceState(globalThis.history.state, '', `${loc.pathname}${loc.search}${parts.length ? `#${parts.join('&')}` : ''}`);
  } catch {}
  try {
    sessionStorage.setItem('orbit.visit', '1');
  } catch {}
  if (k !== 'qh' || storedAccount()) return null;
  try {
    return await call('POST', '', { op: 'redeem', handoff: v, app, inbox: true });
  } catch {
    return null;
  }
}

// ---- The pool --------------------------------------------------------------------------

const cash = s => (typeof s?.cash === 'number' && Number.isFinite(s.cash) ? s.cash : 0);
export function poolBalance(wallet) {
  if (!wallet) return 0;
  const entries = (wallet.entries || []).reduce((sum, e) => sum + e.amount, 0);
  return Math.round((entries + Object.values(wallet.snap || {}).reduce((sum, s) => sum + cash(s), 0)) * 100) / 100;
}
const KIND = {
  start: ['開戶金', 'Opening money'],
  pay: ['薪水', 'Pay'],
  rebase: ['經濟調整', 'Adjustment'],
  relief: ['急難紓困', 'Emergency relief'],
  rank: ['財富等級獎勵', 'Wealth level reward'],
  od: ['透支利息', 'Overdraft interest'],
  merge: ['合併帶入', 'Carried over']
};
export function describeEntry(e, lang = 'zh') {
  const i = lang === 'en' ? 1 : 0;
  const what = KIND[e.kind]?.[i] || e.kind;
  const from = e.app === 'eco' ? 'Orbit' : APPS[e.app]?.short || e.app;
  const peer = e.peer ? ` ${e.peer}` : '';
  const note = e.kind === 'rank' && e.app === 'eco' && e.note ? rankName(e.note, i) : e.note;
  return `${from} · ${what}${peer}${note ? ` · ${note}` : ''}`;
}

export const setting = (wallet, key, fallback = null) => wallet?.settings?.[key]?.value ?? fallback;
export const settingPatch = (key, value) => ({ settings: { [key]: { value, t: Date.now() } } });

export function money(x, { sign = false, cents = false } = {}) {
  const v = Number(x) || 0;
  const body = Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: cents ? 2 : 0, minimumFractionDigits: 0 });
  // What rounds to nothing carries no sign: never +NT$0 or −NT$0.
  const zero = !/[1-9]/.test(body);
  return `${zero ? '' : v < 0 ? '−' : sign && v > 0 ? '+' : ''}NT$${body}`;
}

// ---- Taiwan days -------------------------------------------------------------------------

export const taipeiDay = (t = Date.now()) => twDay(t);

// ---- Recommendations: one engine for every app -------------------------------------------
//
// Affinity: every meaningful action (opening a match, a bet, a trade, a
// watch) adds weight to the keys it's about ('team:mlb:LAD', 'league:mlb',
// 'sport:baseball', 'sym:2330.TW', 'sector:tech' …), decaying with a half
// life, so the model follows what the person does now. Each app keeps its
// own map (and syncs its strongest keys to the wallet); ranking reads all
// the apps' maps together, so a sector traded in Securities lifts its
// stocks' news.
//
// Ranking: score = quality × (1 + affinity) + exploration, then a diversity
// pass (maximal marginal relevance) so one team or sector doesn't fill the
// list, with a little exploration for keys seldom seen (so the list learns
// instead of repeating itself) and items the person dismissed pushed down.

const HALF_LIFE = 21 * 86_400_000;
const AFF_SYNC_KEYS = 40;
const decay = (v, t, now) => v * 0.5 ** ((now - t) / HALF_LIFE);

export function affinityOf(app) {
  return readJson(`${KEY.aff}.${app}`, {});
}
export function recordAffinity(app, keys, weight = 1, now = Date.now()) {
  const map = affinityOf(app);
  for (const k of [].concat(keys).filter(Boolean)) {
    const had = map[k];
    map[k] = { v: (had ? decay(had.v, had.t, now) : 0) + weight, t: now, n: (had?.n || 0) + 1 };
  }
  // Keep it small: the strongest 300.
  const kept = Object.entries(map)
    .sort((a, b) => decay(b[1].v, b[1].t, now) - decay(a[1].v, a[1].t, now))
    .slice(0, 300);
  writeStore(`${KEY.aff}.${app}`, JSON.stringify(Object.fromEntries(kept)));
}
// The strongest keys for the wallet (aff:<app>).
export function affinityPatch(app, now = Date.now()) {
  const top = Object.entries(affinityOf(app))
    .map(([k, a]) => [k, Math.round(decay(a.v, a.t, now) * 100) / 100])
    .filter(([, v]) => v > 0.05)
    .sort((a, b) => b[1] - a[1])
    .slice(0, AFF_SYNC_KEYS);
  return settingPatch(`aff:${app}`, Object.fromEntries(top));
}
// Everything known: this device's maps and every app's synced map (the
// larger of the two per key), key -> weight. `apps`: only those apps' maps
// (Orbit Sports, an add-on, reads its own).
export function affinity(wallet, now = Date.now(), apps = Object.keys(APPS)) {
  const out = {};
  const add = (k, v) => (out[k] = Math.max(out[k] || 0, v));
  for (const app of apps) {
    for (const [k, a] of Object.entries(affinityOf(app))) add(k, decay(a.v, a.t, now));
    for (const [k, v] of Object.entries(setting(wallet, `aff:${app}`, {}) || {})) add(k, Number(v) || 0);
  }
  return out;
}

export function dismiss(id) {
  const d = readJson(KEY.dismiss, {});
  d[id] = Date.now();
  const kept = Object.entries(d)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 200);
  writeStore(KEY.dismiss, JSON.stringify(Object.fromEntries(kept)));
}
const dismissed = () => readJson(KEY.dismiss, {});

// items: [{ id, keys: [...], quality (0..1), group }]; returns the best
// `n`, each with `why` (its strongest matching key) and `score`. `lift`:
// what the person opened and passed over among picks shown before
// (feedback.mjs lifter), × on each score.
export function rank(items, { wallet, n = 10, diversity = 0.35, explore = 0.08, now = Date.now(), aff = affinity(wallet, now), lift = null } = {}) {
  const gone = dismissed();
  const max = Math.max(1, ...Object.values(aff));
  const scored = items.map(item => {
    let best = 0;
    let why = null;
    let seen = 0;
    for (const k of item.keys || []) {
      const v = (aff[k] || 0) / max;
      if (v > best) [best, why] = [v, k];
      if (aff[k]) seen++;
    }
    const q = Math.max(0, Math.min(1, item.quality ?? 0.5));
    // A little for the unexplored: items touching nothing known yet.
    const novelty = seen ? 0 : explore * (0.5 + hash01(`${item.id}:${taipeiDay(now)}`));
    const penalty = gone[item.id] ? 0.25 : 1;
    return { ...item, why, score: (q * (0.6 + 1.4 * best) + novelty) * penalty * (lift ? lift(item) : 1) };
  });
  // Maximal marginal relevance over groups.
  const picked = [];
  const groups = {};
  const pool = scored.sort((a, b) => b.score - a.score);
  while (picked.length < n && pool.length) {
    let bi = 0;
    let bv = -Infinity;
    for (let i = 0; i < Math.min(pool.length, 60); i++) {
      const c = pool[i];
      const v = c.score * (1 - diversity) ** (groups[c.group] || 0);
      if (v > bv) [bi, bv] = [i, v];
    }
    const [c] = pool.splice(bi, 1);
    groups[c.group] = (groups[c.group] || 0) + 1;
    picked.push(c);
  }
  return picked;
}
function hash01(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

// ---- Help: every app's guide, in the Orbit Pass sheet (help.mjs) ------------------------

// ---- Screens -----------------------------------------------------------------------------

// The kit's element helper (ui.mjs h), as the pages have always called it.
export { node as el };

const typedPass = text => cleanCode(text).replace(/[^2-9A-HJ-NP-Z]/g, '').slice(0, 10);
// No maxlength: a pass is copied as ABCDE-23456 (11 characters), and a
// maxlength of 10 cut its last character off before the dash was taken out.
// `save`: the field a password manager keeps the pass from ('current-password'
// to sign in, 'new-password' for a new one), with the keyboard's passkey
// suggestion beside it where there are passkeys; without, a plain field
// (other passes typed in to merge).
let passIds = 0;
function passInput(label, { save = '' } = {}) {
  const input = node('input', { class: 'q-pass-input', id: `q-pass-${++passIds}`, type: save ? 'password' : 'text', inputmode: 'text', autocomplete: save ? `${save}${save === 'current-password' && passkeyHere() ? ' webauthn' : ''}` : 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', placeholder: 'ABCDE23456', 'aria-label': label, ...(save ? { name: 'password' } : {}) });
  input.addEventListener('input', () => {
    input.value = typedPass(input.value);
  });
  return input;
}
// The username a password manager files the pass under: always "Orbit Pass".
const passUser = () => node('input', { class: 'q-pass-user', type: 'text', name: 'username', autocomplete: 'username', value: BRAND.pass, readonly: '', tabindex: '-1', 'aria-hidden': 'true' });
// A pass field with its 顯示 button (it types as dots, as a password does).
function passField(input, lang) {
  const en = lang === 'en';
  const eye = node('button', {
    class: 'q-pass-eye',
    type: 'button',
    text: en ? 'Show' : '顯示',
    onclick: () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.textContent = show ? (en ? 'Hide' : '隱藏') : en ? 'Show' : '顯示';
      input.focus();
    }
  });
  return node('div', { class: 'q-pass-field' }, [input, eye]);
}
// The Pass's name as typed (Orbit-Core eco.js passName: the same cleaning, the same most).
export const NAME_MAX = 20;
export const cleanName = v => (typeof v === 'string' ? v : '').normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
export const nameOk = v => Boolean(cleanName(v)) && [...cleanName(v)].length <= NAME_MAX;
const ERR = {
  SYNC_PASSCODE_NOT_FOUND: ['找不到這組通行碼。', 'No Orbit Pass has this code.'],
  ECO_CREATE_CLOSED: ['現在不開放自己建立，請向分享 Orbit 給你的人索取。', 'Making a pass is closed for now: ask the person who shared Orbit with you.'],
  ECO_CREATE_FULL: ['今天能建立的 Orbit Pass 已經滿了，明天再試。', 'No more new passes today. Try again tomorrow.'],
  PASS_LEVEL: ['這組 Orbit Pass 沒有 Orbit AI。', 'This Orbit Pass doesn’t include Orbit AI.'],
  AI_USED: ['這組 Orbit Pass 的 Orbit AI 點數用完了。', 'This Orbit Pass’s Orbit AI points are used up for now.'],
  ECO_PAIR_NOT_FOUND: ['這組裝置代碼無效或已過期（10 分鐘內、只能用一次）。', 'That device code isn’t valid or has expired (10 minutes, once).'],
  RATE_LIMITED: ['嘗試太多次，請稍後再試。', 'Too many tries. Please wait a little.'],
  ORBIT_FULL: ['現在人有點多，請過一兩分鐘再試。', 'Orbit is busy. Try again in a minute or two.'],
  ECO_RELIEF_REFUSED: ['目前不符合急難紓困資格。', 'You don’t qualify for relief right now.'],
  ECO_SESSION_MOVED: ['這個 App 已在別處開啟，回到這裡後再試一次。', 'This app is open somewhere else. Come back here and try again.'],
  ECO_PASSKEY_UNKNOWN: ['這個通行密鑰已不在任何 Orbit Pass 上，請用通行碼登入。', 'This passkey isn’t on any Orbit Pass any more. Sign in with your pass.'],
  ECO_PASSKEY_INVALID: ['這個通行密鑰無法使用，請再試一次或用通行碼登入。', 'That passkey didn’t work. Try again, or use your pass.'],
  ECO_PASSKEY_EXPIRED: ['等太久了，請再試一次。', 'That took too long. Please try again.'],
  ECO_PASSKEY_TAKEN: ['這個通行密鑰已經加入過了。', 'This passkey is already added.'],
  ECO_PASSKEY_FULL: ['最多 10 個通行密鑰，請先移除一個。', 'Ten passkeys at most: remove one first.'],
  ECO_MAIL_INVALID: ['請輸入完整的電子郵件地址。', 'Enter a whole email address.'],
  ECO_MAIL_CODE_WRONG: ['驗證碼不對或已過期，請再試一次或重寄。', 'That code is wrong or has expired. Try again, or send a new one.'],
  ECO_MAIL_WAIT: ['剛寄過，請等一分鐘再重寄。', 'One was just sent. Wait a minute to send another.'],
  ECO_MAIL_TOO_MANY: ['今天寄給這個信箱的驗證碼太多了，請明天再試。', 'Too many codes to this address today. Try again tomorrow.'],
  ECO_MAIL_TAKEN: ['這個信箱已是另一個 Orbit Pass 的救援信箱。', 'This address is already another Orbit Pass’s recovery email.'],
  ECO_MAIL_SAME: ['這個信箱已經是你的救援信箱。', 'This is already your recovery email.'],
  ECO_NAME_INVALID: [`名字要 1 到 ${NAME_MAX} 個字，一行。`, `A name is 1 to ${NAME_MAX} characters, one line.`],
  ECO_MAIL_BUSY: ['今天能寄的信已經寄完了，請明天再試。', 'Orbit has sent all the mail it can today. Please try again tomorrow.'],
  ECO_MAIL_OFF: ['現在無法寄信，請稍後再試。', 'Email can’t be sent right now. Please try again later.'],
  INVALID_PASSCODE: ['請輸入 10 碼通行碼（例如 ABCDE-23456）或 8 碼裝置代碼。', 'Enter your 10-character pass (like ABCDE-23456) or an 8-character device code.'],
  ECO_DATA_CHANGED: ['另一台裝置剛改過，請再試一次。', 'Another device just changed this. Please try again.'],
  ECO_PROOF_NEEDED: ['要先確認是你，才能做這項變更。', 'Confirm it’s you first to make this change.'],
  ECO_PASSKEY_OTHER: ['這個通行密鑰是另一個 Orbit Pass 的。', 'That passkey is another Orbit Pass’s.'],
  OFFLINE: ['沒有網路連線，連上後會再試一次。', 'No connection. It tries again once you’re online.']
};
// Only a call that got no answer is the connection's fault: one Orbit
// answered and refused (a `status`) says so with its code, never "check the
// network" (Class's saves were refused for a day under that line, 2026-11-03).
export const errorText = (error, lang) => {
  const e = ERR[error?.code];
  if (e) return lang === 'en' ? e[1] : e[0];
  // (Too many asks, or Orbit's server busy or out of the day's free amount (Cloudflare's own
  // refusal, 1027, 503…): busy, not an error code (Jay 11-14: "handle it like we expect it").)
  if (error?.status === 429 || error?.status >= 500) return lang === 'en' ? 'Orbit is busy right now. Please try again in a little while.' : 'Orbit 現在比較忙，請稍後再試。';
  if (error?.status) {
    const code = error.code || `HTTP_${error.status}`;
    return lang === 'en' ? `Orbit answered with an error (${code}). Please try again later.` : `Orbit 回覆錯誤（${code}），請稍後再試。`;
  }
  return lang === 'en' ? 'Couldn’t reach Orbit. Check the connection and try again.' : '無法連線到 Orbit，請檢查網路後再試一次。';
};

// Orbit's own screens (sign-in, install, "in use elsewhere") always sit on
// top of everything: each is a modal <dialog> on the browser's top layer,
// where no z-index of an app can reach it, and if an app opens a sheet of
// its own while one is up, the Orbit screen is put back on top at once.
// Esc doesn't close them.
const onTop = new Set();
let topWatch = null;
function keepOnTop(dialog) {
  dialog.addEventListener('cancel', e => e.preventDefault());
  document.body.append(dialog);
  try {
    dialog.showModal();
  } catch {
    dialog.setAttribute('open', '');
  }
  onTop.add(dialog);
  topWatch ||= new MutationObserver(records => {
    if (!records.some(r => r.target !== dialog && r.target.tagName === 'DIALOG' && r.target.open && !onTop.has(r.target))) return;
    for (const d of onTop) {
      if (!d.isConnected || !d.open) continue;
      d.close();
      try {
        d.showModal();
      } catch {}
    }
  });
  topWatch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  return dialog;
}
function dropFromTop(dialog) {
  if (!dialog) return;
  onTop.delete(dialog);
  if (dialog.open) dialog.close();
  dialog.remove();
}

// The sign-in screen: nothing of the app shows until there's a pass.
// A real form a password manager knows (iCloud Keychain, Chrome, Bitwarden
// offer to save the pass and fill it in later): a username that is always
// "Orbit Pass" (one entry for orbit.<domain>, every app and the admin page's
// next to it under its own name) and the pass as a password. A device code
// typed here is no password: the field stops being one before it's sent, so
// nothing offers to save it over the pass. Where passkeys work, a button
// (and the keyboard's passkey suggestion) signs in with one.
// One look in every app and in Orbit (Jay 11-14: no app's own sign-in):
// Orbit's mark with the apps circling it, "Orbit", one line, Orbit's colour;
// on a wide screen the ring stands beside the form. `look` (an Orbit of
// one's own, site/app): { ring: { core, apps }, title } over that.
export const ORBIT_ACCENT = '#5e5ce6';
// Orbit's own screens (the sign-in, a new pass) in Orbit's colour over any app: its accent and
// its hero's, which the main button reads (an app's own --q-hero-b would win otherwise).
const orbitTint = () => {
  const c = heroColors(ORBIT_ACCENT);
  return `--q-accent:${ORBIT_ACCENT};--q-hero-b:${c.b};--q-hero-a:${c.a};--q-hero-on:${c.on}`;
};
const orbitMarkSrc = () => `data:image/svg+xml,${encodeURIComponent(familyMark())}`;
// Orbit's mark (`core`, a picture's address) with `apps` circling it.
export function orbitRing({ core = orbitMarkSrc(), apps = APP_ORDER } = {}) {
  const spin = node('div', { class: 'q-orbit-ring-spin' });
  apps.forEach((id, i) => {
    const at = node('span', { class: 'q-orbit-ring-at', style: `--a:${(360 / apps.length) * i}deg` });
    at.append(node('img', { class: 'q-orbit-ring-icon', src: `data:image/svg+xml,${encodeURIComponent(appIcon(id, { crisp: true }))}`, alt: '' }));
    spin.append(at);
  });
  return node('div', { class: 'q-orbit-ring', 'aria-hidden': 'true' }, [node('img', { class: 'q-orbit-ring-core', src: core, alt: '' }), node('div', { class: 'q-orbit-ring-path' }), spin]);
}
function signInGate(s, look = null) {
  const en = s.lang === 'en';
  document.getElementById('loading')?.setAttribute('hidden', '');
  return new Promise(resolve => {
    const input = passInput(BRAND.pass, { save: 'current-password' });
    const error = node('p', { class: 'q-gate-error', role: 'alert' });
    const enter = node('button', { class: 'q-btn primary block', type: 'submit', text: en ? 'Sign in' : '登入' });
    const keys = passkeyHere() ? passkeyGate(s, error, res => finish(res), on => busy(on)) : null;
    const make = node('button', { class: 'q-btn block q-gate-make', type: 'button', text: en ? 'Make a new Orbit Pass' : '建立新的 Orbit Pass', onclick: () => (usageStep('pass:make-open'), swap(m => m.createPanel(s, { done: made, back: unswap, recover, had: readStore(HAD_KEY) === '1' }))) });
    const busy = on => [enter, input, keys?.button, make].forEach(b => b && (b.disabled = on));
    let over = false;
    // (The sign-in screen's steps, counted with no id: admin's 使用 › 登入的步驟.)
    const finish = res => {
      if (over) return;
      over = true;
      if (res) usageStep(made.ok ? 'pass:make-ok' : 'pass:signin-ok');
      keys?.stop();
      dropFromTop(gate);
      document.documentElement.classList.remove('q-signing-in');
      resolve(res);
    };
    // A pass made (createPanel): shown once to keep, then in.
    const made = async res => {
      made.ok = true;
      if (res?.passcode) await showNewPass(s, res.passcode);
      finish(res);
    };
    const done = async task => {
      busy(true);
      error.textContent = '';
      try {
        finish(await task());
      } catch (e) {
        error.textContent = errorText(e, s.lang);
        busy(false);
        input.type = 'password';
      }
    };
    const form = node(
      'form',
      {
        class: 'q-gate-form',
        method: 'post',
        action: '#',
        onsubmit: event => {
          event.preventDefault();
          const code = cleanCode(input.value);
          if (!PASS_PATTERN.test(code) && !DEVICE_CODE_PATTERN.test(code)) return void (error.textContent = errorText({ code: 'INVALID_PASSCODE' }, s.lang));
          if (DEVICE_CODE_PATTERN.test(code)) input.type = 'text';
          done(() => s.login(code));
        }
      },
      [passUser(), node('label', { class: 'q-gate-label', for: input.id, text: en ? 'Your Orbit Pass or a device code' : 'Orbit Pass 或裝置代碼' }), passField(input, s.lang), error, enter]
    );
    const top = [orbitRing(look?.ring), node('h1', { class: 'q-gate-title', text: look?.title || 'Orbit' }), node('p', { class: 'q-gate-lede', text: en ? 'Ten apps, one Orbit Pass.' : '十個 App，一個 Orbit Pass。' })];
    // A pass forgotten: a code to the recovery email (pass-mail.mjs) in the
    // form's place, where mail can be sent (dev passMail, read again shortly
    // on a device that hasn't asked yet).
    const forgot = node('button', {
      class: 'q-mail-link q-gate-forgot',
      type: 'button',
      text: en ? 'Forgot your pass? Use your recovery email' : '忘記通行碼？用救援信箱找回',
      onclick: () => recover()
    });
    const recover = (addr = '') => (usageStep('pass:recover-open'), swap(m => m.recoverPanel(s, { done: res => finish(res), back: unswap, addr })));
    // A panel of pass-mail.mjs (用信箱找回, 建立) in the form's place; back: the form again.
    let panel = null;
    const unswap = () => {
      panel?.el.remove();
      panel = null;
      rest.forEach(n => n.style.removeProperty('display'));
      forgot.disabled = make.disabled = false;
    };
    const swap = async open => {
      forgot.disabled = make.disabled = true;
      try {
        const m = await mailKit();
        panel?.el.remove();
        panel = open(m);
        rest.forEach(n => n.style.setProperty('display', 'none'));
        rest[0].before(panel.el);
        panel.focus();
      } catch (e) {
        error.textContent = errorText(e, s.lang);
        forgot.disabled = make.disabled = false;
      }
    };
    // 忘記通行碼 and 建立新的 Orbit Pass: on the screen from its first frame,
    // whatever the settings say (Jay 11-14: 建立 popping in late, or its place
    // kept blank then filled, made him tap the wrong button). Mail that can't
    // go, or sign-up closed (設定), is said in the panel a tap opens.
    const rest = [
      form,
      ...(keys ? [keys.row] : []),
      forgot,
      make,
      node('p', { class: 'q-gate-note', text: en ? 'Signed in on another device? There, Orbit Pass › Devices gives a code for this one.' : '已在其他裝置登入？在那裡的 Orbit Pass › 裝置取得裝置代碼，就能在這裡登入。' })
    ];
    const box = node('div', { class: 'q-gate-box q-gate-split' }, [node('div', { class: 'q-gate-side' }, top), node('div', { class: 'q-gate-main' }, rest)]);
    const gate = node('dialog', { class: 'q-gate', 'aria-modal': 'true', style: orbitTint() }, [box]);
    document.documentElement.classList.add('q-signing-in');
    // Alone on screen: any sheet the app had open closes first.
    for (const d of document.querySelectorAll('dialog[open]')) if (!onTop.has(d)) d.close();
    keepOnTop(gate);
    usageStep('pass:signin-shown');
    keys?.start();
    // (No keyboard on its own: the field is tapped when wanted. Jay 11-14.)
    // An invite (admin's 邀請 QR code, /app/?join):
    // 建立 opened at once, where a pass can be made. (A device signed in never sees this screen.)
    if (/[?&]join(?:[=&]|$)/.test(globalThis.location?.search || '')) setTimeout(() => !over && !make.disabled && make.click(), 80);
  });
}

// Sign in without starting an app (Orbit's own page, site/app, and the
// Pass sheet asked for while signed out): the sign-in screen, then a handed-
// over pass replaced. Answers the sign-in reply.
export async function signInScreen(s, look = null) {
  let res = await signInGate(s, look);
  if (res?.fresh) res = await freshGate(s, res);
  await aboutGate(s);
  return res;
}

// Every Orbit Pass has a name and an email (Jay 12-30: "a mandatory step for all existing and new
// orbit pass to have a name"; the email, asked of every new one since 11-14, of the older ones too):
// what a pass is missing, asked before the app opens, one screen a thing. The email only where mail
// can be sent; where the code can't go today, or the owner can't be proven here, on to the app and
// asked again at the next opening (never locked out of one's own data).
export const passLacks = (w, mail = dev('passMail')) => (w ? [...(w.name ? [] : ['name']), ...(w.mail || !mail ? [] : ['mail'])] : []);
async function aboutGate(s) {
  if (typeof document === 'undefined' || globalThis.__DEMO || !passLacks(s.wallet).length) return;
  document.getElementById('loading')?.setAttribute('hidden', '');
  document.documentElement.classList.add('q-signing-in');
  try {
    if (passLacks(s.wallet).includes('name')) await aboutStep(s, 'name', () => nameStep(s));
    if (passLacks(s.wallet).includes('mail')) await aboutStep(s, 'mail', async done => (await mailKit()).mailStep(s, done));
  } catch {
    // (The kit's mail half not to be had now: at the next opening.)
  } finally {
    document.documentElement.classList.remove('q-signing-in');
  }
}
// One of them on screen till the pass has it: given here, or in another app or tab of this device
// (read again as this one comes to the front), or `done()`.
async function aboutStep(s, what, make) {
  let leave;
  const left = new Promise(ok => (leave = ok));
  const { title, lede, body, focus } = await make(() => leave());
  const gate = passScreen(s, { title, lede, body });
  const look = () => !passLacks(s.wallet).includes(what) && leave();
  const back = () => document.visibilityState === 'visible' && s.read().then(look, () => {});
  s.on('wallet', look);
  document.addEventListener('visibilitychange', back);
  usageStep(`pass:${what}-asked`);
  focus?.();
  await left;
  document.removeEventListener('visibilitychange', back);
  if (!passLacks(s.wallet).includes(what)) usageStep(`pass:${what}-ok`);
  dropFromTop(gate);
}
function nameStep(s) {
  const T = (zh, e) => (s.lang === 'en' ? e : zh);
  const input = node('input', { class: 'q-pass-input q-name-input', type: 'text', name: 'nickname', autocomplete: 'nickname', maxlength: String(NAME_MAX * 2), placeholder: T('例如：小明', 'e.g. Sam'), 'aria-label': T('名字', 'Name') });
  const error = node('p', { class: 'q-gate-error', role: 'alert' });
  const go = node('button', { class: 'q-btn primary block', type: 'submit', text: T('繼續', 'Continue') });
  const form = node('form', { class: 'q-mail-step', method: 'post', action: '#' }, [input, error, go]);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    error.textContent = nameOk(input.value) ? '' : errorText({ code: 'ECO_NAME_INVALID' }, s.lang);
    if (error.textContent) return;
    go.disabled = true;
    try {
      // (The wallet that comes back has it: the screen goes.)
      await s.rename(cleanName(input.value));
    } catch (e) {
      error.textContent = errorText(e, s.lang);
      go.disabled = false;
    }
  });
  return { title: T('幫你的 Orbit Pass 取個名字', 'Name your Orbit Pass'), lede: T('每個 App 都用這個名字認你，之後可以改。', 'Every app knows you by it. You can change it later.'), body: [form] };
}

// A pass someone handed over (the owner issued it): the first sign-in
// replaces it before anything else (Jay 2026-11-03), in two steps: a new
// pass of the person's own (required), then a passkey offered (encouraged,
// skippable) where this browser can make one. Answers the sign-in reply of
// the new pass, the app's first.
function passScreen(s, { title, lede, body }) {
  const gate = node('dialog', { class: 'q-gate q-fresh', 'aria-modal': 'true', style: orbitTint() }, [
    node('div', { class: 'q-gate-box' }, [
      node('img', { class: 'q-gate-icon', src: orbitMarkSrc(), alt: '', width: '72', height: '72' }),
      node('p', { class: 'q-gate-brand', text: 'ORBIT PASS' }),
      node('h1', { class: 'q-gate-title', text: title }),
      node('p', { class: 'q-gate-lede', text: lede }),
      node('div', { class: 'q-gate-form' }, body)
    ])
  ]);
  for (const d of document.querySelectorAll('dialog[open]')) if (!onTop.has(d)) d.close();
  keepOnTop(gate);
  return gate;
}
// (`first`: the sign-in reply; `recovered`, signed in by the recovery email:
// the lost pass is replaced.)
function freshGate(s, first = null) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  document.getElementById('loading')?.setAttribute('hidden', '');
  document.documentElement.classList.add('q-signing-in');
  // Step 1: the new pass.
  const step1 = new Promise(resolve => {
    const error = node('p', { class: 'q-gate-error', role: 'alert' });
    const go = node('button', {
      class: 'q-btn primary block',
      type: 'button',
      text: T('換一組新的通行碼', 'Get a new pass'),
      onclick: async () => {
        go.disabled = true;
        error.textContent = '';
        try {
          const res = await s.rotate({ full: true });
          dropFromTop(gate);
          resolve(res);
        } catch (e) {
          error.textContent = errorText(e, s.lang);
          go.disabled = false;
        }
      }
    });
    const gate = passScreen(
      s,
      first?.recovered
        ? { title: T('帳戶已找回', 'You’re back in'), lede: T('換一組新的通行碼，舊的就不能再用。', 'Get a new pass: the old one stops working.'), body: [go, error] }
        : { title: T('先換掉這組通行碼', 'Replace this pass first'), lede: T('這組是別人給你的，先換成你自己的。', 'It was given to you. Make it yours before you start.'), body: [go, error] }
    );
  });
  return step1.then(async res => {
    // (The passkey's challenge asked for now, on the new pass's session,
    // while its pass is noted: Safari takes the request only in the tap.)
    const ch = passkeyHere() ? addChallenge(s) : null;
    ch?.get().catch(() => {});
    await showNewPass(s, res.passcode);
    // Step 2: a passkey, encouraged; 以後再說 goes on without one.
    const withKey = ch ? await freshKey(s, ch) : false;
    document.documentElement.classList.remove('q-signing-in');
    // (Asked here: the one-time passkey offer never asks again.)
    s.write({ wallet: settingPatch('passkeyAsk', withKey ? 'yes' : 'no') }).catch(() => {});
    writeStore(KEY_TIP_AT, String(Date.now()));
    return res;
  });
}
function freshKey(s, ch) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  return new Promise(resolve => {
    const error = node('p', { class: 'q-gate-error', role: 'alert' });
    const done = ok => (dropFromTop(gate), resolve(ok));
    const add = node('button', {
      class: 'q-btn primary block q-passkey-btn',
      type: 'button',
      html: `${icons.key || ''}<span>${T('加入通行密鑰', 'Add a passkey')}</span>`,
      onclick: async () => {
        add.disabled = later.disabled = true;
        error.textContent = '';
        try {
          if (await addPasskey(s, ch)) return done(true);
        } catch (e) {
          error.textContent = errorText(e, s.lang);
        }
        add.disabled = later.disabled = false;
      }
    });
    const later = node('button', { class: 'q-btn block', type: 'button', text: T('以後再說', 'Not now'), onclick: () => done(false) });
    const gate = passScreen(s, { title: T('加入 Face ID 登入', 'Sign in with Face ID'), lede: T('建議加入：之後不必輸入通行碼。', 'Recommended: no pass to type next time.'), body: [add, later, error] });
  });
}

// The passkey half of the sign-in screen: { row, button, start, stop }.
// The challenge is asked for as the screen opens (Safari takes a passkey
// request only during the tap itself) and again before it runs out; where
// the browser offers passkeys in the keyboard (conditional mediation), it
// waits there too, and the button takes over from it.
// `lock(on)`: the whole form held (the pass box, 登入, this button) while
// a passkey is checked, and let go when it fails or is closed.
function passkeyGate(s, error, signedIn, lock) {
  const en = s.lang === 'en';
  let begin = null;
  let wait = null;
  let quiet = null;
  let timer = 0;
  let stopped = false;
  const fresh = () => begin && begin.exp - Date.now() > 30_000;
  const ask = async () => {
    try {
      begin = await s.passkeyBegin();
      // (An answer with no challenge or no end time is no challenge: kept, its next ask was setTimeout(NaN),
      // at once, and the gate asked again hundreds of times a second.)
      if (!begin?.challenge || !Number.isFinite(begin.exp)) begin = null;
    } catch {
      begin = null;
    }
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(ask, begin ? Math.max(30_000, begin.exp - Date.now() - 45_000) : 60_000);
    return begin;
  };
  const run = async (challenge, credential) => {
    lock(true);
    try {
      signedIn(await s.passkeyLogin(challenge, credential));
    } catch (e) {
      if (e.code === 'ECO_PASSKEY_UNKNOWN') forgetPasskey(credential.id);
      error.textContent = errorText(e, s.lang);
      lock(false);
      ask().then(listen);
    }
  };
  // The keyboard's suggestion (iOS 16+, Chrome, Edge): a passkey picked there signs in.
  const listen = async () => {
    if (stopped || !(await globalThis.PublicKeyCredential?.isConditionalMediationAvailable?.().catch(() => false))) return;
    if (!fresh()) await ask();
    if (!begin || stopped) return;
    quiet?.abort();
    quiet = new AbortController();
    const challenge = begin.challenge;
    try {
      const cred = await usePasskey(challenge, { signal: quiet.signal, conditional: true });
      if (!stopped) run(challenge, cred);
    } catch {}
  };
  const button = node('button', {
    class: 'q-btn block q-passkey-btn',
    type: 'button',
    html: `${icons.key || ''}<span>${en ? 'Sign in with a passkey' : '用通行密鑰登入'}</span>`,
    onclick: async () => {
      error.textContent = '';
      quiet?.abort();
      lock(true);
      const b = fresh() ? begin : await ask();
      if (!b) {
        lock(false);
        error.textContent = errorText({}, s.lang);
        return;
      }
      try {
        wait = new AbortController();
        const cred = await usePasskey(b.challenge, { signal: wait.signal });
        await run(b.challenge, cred);
      } catch (e) {
        lock(false);
        if (!cancelled(e)) error.textContent = errorText({ code: 'ECO_PASSKEY_INVALID' }, s.lang);
        ask().then(listen);
      }
    }
  });
  const row = node('div', { class: 'q-gate-or' }, [node('span', { class: 'q-gate-or-line', text: en ? 'or' : '或' }), button]);
  return {
    row,
    button,
    start: () => ask().then(listen),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      quiet?.abort();
    }
  };
}
// "This app is open somewhere else": this one waits.
let movedEl = null;
function showMoved(s) {
  if (movedEl || typeof document === 'undefined') return;
  const en = s.lang === 'en';
  const name = APPS[s.app]?.name || 'Orbit';
  movedEl = node('dialog', { class: 'q-moved', 'aria-modal': 'true' }, [
    node('div', { class: 'q-moved-box' }, [
      node('p', { class: 'q-moved-title', text: en ? 'Open somewhere else' : '已在別處開啟' }),
      node('p', { class: 'q-moved-text', text: en ? `${name} is in use in another tab or on another device, so it paused here.` : '別的分頁或裝置正在用，這裡先暫停。' }),
      node('button', {
        class: 'q-btn primary block',
        type: 'button',
        text: en ? 'Continue here' : '在這裡繼續',
        onclick: async event => {
          event.currentTarget.disabled = true;
          try {
            await s.claim();
          } finally {
            if (movedEl) movedEl.querySelector('button').disabled = false;
          }
        }
      })
    ])
  ]);
  keepOnTop(movedEl);
}
// Orbit is full (door.js): the person's place in line, asked again every
// `again` seconds until in (or offline: the cached wallet, as ever).
async function waitInLine(s, error, retry) {
  if (typeof document === 'undefined') return { offline: true, error };
  const en = s.lang === 'en';
  // (One line on a 320 phone: 排第 12 位，輪到你會自動開啟。)
  const lineText = e => (en ? `${e?.place ? `Number ${e.place} in line.` : 'In line.'} Opens on your turn.` : `${e?.place ? `排第 ${e.place} 位` : '排隊中'}，輪到你會自動開啟。`);
  const text = node('p', { class: 'q-moved-text', text: lineText(error) });
  const box = node('dialog', { class: 'q-moved q-line', 'aria-modal': 'true', 'aria-live': 'polite' }, [node('div', { class: 'q-moved-box' }, [node('p', { class: 'q-moved-title', text: en ? 'Orbit is busy' : '現在人有點多' }), text])]);
  keepOnTop(box);
  globalThis.__bootStep?.('', 0.8);
  let last = error;
  try {
    for (;;) {
      await new Promise(done => setTimeout(done, Math.max(10, Math.min(60, Number(last?.again) || 20)) * 1000));
      try {
        const got = await retry();
        return got?.signedOut ? null : got;
      } catch (e) {
        if (e?.code !== 'ORBIT_FULL') return { offline: true, error: e };
        last = e;
        text.textContent = lineText(e);
      }
    }
  } finally {
    dropFromTop(box);
  }
}
function hideMoved() {
  dropFromTop(movedEl);
  movedEl = null;
}

// ---- The account sheet: the same in every app ---------------------------------------------
//
// accountSheet(s, { extra }) opens a sheet with the pass, the pool, the
// apps, and the security actions. `extra`: an element the app adds (its
// own settings).

// extra(): the app's own settings for the sheet (an element), optional.
// The button is the account's badge (a person in the Orbit mark's colours),
// never the balance: the balance lives inside the sheet.
const PERSON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-4 4.2-6 7.5-6s6.3 2 7.5 6"/></svg>';
export function accountButton(s, { extra = null } = {}) {
  const btn = node('button', { class: 'q-account', type: 'button', 'aria-label': s.lang === 'en' ? 'Orbit Pass' : 'Orbit Pass 帳戶', title: BRAND.pass });
  const dot = node('span', { class: 'q-account-dot', 'aria-hidden': 'true' });
  // The avatar worn (the default planet once signed in), else the person.
  const paint = () => {
    const a = avatarOf(s.wallet);
    const f = frameOf(s.wallet);
    btn.replaceChildren();
    for (const c of [...btn.classList]) if (c.startsWith('q-frame-') || c.startsWith('q-ms-t')) btn.classList.remove(c);
    if (f) btn.classList.add(...frameClass(f).split(' '));
    else btn.classList.remove('q-framed');
    if (a || s.wallet) btn.append(node('img', { class: 'q-avatar', alt: '', src: avatarSrc(a?.id || DEFAULT_AVATAR) }));
    else btn.innerHTML = PERSON_SVG;
    btn.append(dot);
    btn.classList.toggle('signed', Boolean(s.wallet));
    // (Jay answered in 聯絡 Orbit and it isn't read yet: the dot turns red.)
    btn.classList.toggle('q-has-reply', contactUnread(s) > 0);
  };
  paint();
  s.on('wallet', paint);
  contactPaints.add(paint);
  // The sheet's code is fetched while the app sits idle, and again from the
  // finger's touch: fetched only at the tap, a phone on 4G waited a second
  // for it after each kit deploy (Jay 2026-10-27, "sometimes slow").
  btn.addEventListener('pointerdown', warmPass, { passive: true });
  btn.addEventListener('click', () => accountSheet(s, { extra: extra ? extra() : null }));
  warmPassLater();
  shownAccount = { s, extra };
  return btn;
}
// The account this page drew its button for, as Orbit's switcher shows it
// at its top (suite.mjs; Jay 11-14: the Pass, its settings and signing out
// reached from the switcher, not only from inside an app): the face worn,
// the account's number, and its sheet. null before the app drew its button.
let shownAccount = null;
export function passNow() {
  if (!shownAccount) return null;
  const { s, extra } = shownAccount;
  const a = avatarOf(s.wallet);
  return {
    signedIn: Boolean(storedAccount()),
    face: a || s.wallet ? avatarSrc(a?.id || DEFAULT_AVATAR) : '',
    no: accountNumber(s.pass),
    open: () => accountSheet(s, { extra: extra ? extra() : null })
  };
}

// ---- Dialogs: Orbit's own, never the browser's alert/confirm ---------------------------
//
// ask({ title, body, ok, cancel, danger }) resolves true or false; tell({
// title, body, ok }) resolves once closed. A centred card over the page (and
// over an open sheet), Esc or a tap outside cancels.
// `points`: short rows ([icon, title, line]) under the body, instead of a
// paragraph that says the same. A point may also be { icon, text, tint }: icon
// a key of the kit's icons, drawn as a small tinted icon, then one line of text.
const isIconPoint = p => p != null && typeof p === 'object' && !Array.isArray(p);
const iconPoint = ({ icon, text = '', tint = '' }) =>
  node('li', { class: 'q-ask-icon-point' }, [
    node('span', { class: 'q-ask-mark ico', 'aria-hidden': 'true', ...(Object.hasOwn(icons, icon) ? { html: icons[icon] } : { text: icon == null ? '' : String(icon) }), ...(tint ? { style: `--t:${tint}` } : {}) }),
    node('span', {}, [node('strong', { text })])
  ]);
export function ask({ title, body = '', points = [], ok = '', cancel = '', danger = false, icon = '', tint = '', lang = detectLang(), alertOnly = false } = {}) {
  // `icon` a key of the kit's icons ('ticket'): a 56px colour tile (`tint`); anything else (an emoji) as before.
  const named = typeof icon === 'string' && Object.hasOwn(icons, icon);
  const en = lang === 'en';
  return new Promise(resolve => {
    const dialog = node('dialog', { class: `q-ask${danger ? ' danger' : ''}${named ? ' pro' : ''}`, 'aria-labelledby': 'q-ask-title' });
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      dialog.classList.add('out');
      setTimeout(() => {
        dialog.close();
        dialog.remove();
      }, 140);
      resolve(value);
    };
    const okBtn = node('button', { class: `q-btn ${danger ? 'danger' : 'primary'}`, type: 'button', text: ok || (alertOnly ? (en ? 'OK' : '好') : en ? 'Continue' : '繼續'), onclick: () => finish(true) });
    dialog.append(
      ...[
      icon ? (named ? node('div', { class: 'q-ask-icon q-tile', 'aria-hidden': 'true', html: icons[icon], ...(tint ? { style: `--t:${tint}` } : {}) }) : node('div', { class: 'q-ask-icon', 'aria-hidden': 'true', text: icon })) : null,
      node('h2', { id: 'q-ask-title', class: 'q-ask-title', text: title }),
      body ? node('p', { class: 'q-ask-body', text: body }) : null,
      points.length
        ? node('ul', { class: 'q-ask-points' }, points.map(point => (isIconPoint(point) ? iconPoint(point) : (([mark, head, line]) => node('li', {}, [node('span', { class: 'q-ask-mark', 'aria-hidden': 'true', text: mark }), node('span', {}, [node('strong', { text: head }), line ? node('small', { text: line }) : null].filter(Boolean))]))(point))))
        : null,
      node('div', { class: 'q-ask-actions' }, [
        alertOnly ? null : node('button', { class: 'q-btn', type: 'button', text: cancel || (en ? 'Cancel' : '取消'), onclick: () => finish(false) }),
        okBtn
      ])
      ].filter(Boolean)
    );
    dialog.addEventListener('cancel', event => (event.preventDefault(), finish(alertOnly)));
    dialog.addEventListener('click', event => event.target === dialog && finish(alertOnly));
    document.body.append(dialog);
    dialog.showModal();
    (alertOnly || !danger ? okBtn : dialog.querySelector('.q-btn:not(.danger)'))?.focus();
  });
}
export const tell = (opts = {}) => ask({ ...opts, alertOnly: true }).then(() => undefined);

// The Orbit Pass sheet, in every app (the account button, #help= links; its
// 說明 tab is the one place the guide lives now): Pass (this account), 外觀
// (avatar and frame), App (every app) and 說明 (every app's guide). Never
// money: that's Securities'. Loaded when first opened (pass.mjs). tab:
// 'pass' | 'looks' | 'apps' | 'help';
// help: { app, topic } for the guide to open on.
// The sheet's module, once: the first tap opens it from memory when the
// page fetched it while idle (warmPassLater), and its guides (help.mjs)
// follow it, also while idle.
let passing = null;
export function warmPass() {
  passing ||= import('./pass.mjs').catch(e => ((passing = null), Promise.reject(e)));
  return passing;
}
// Not before the first screen is up (the loading cover gone), and the
// guides (help.mjs, 38 KB) only once the sheet is opened: fetched while the
// app sat idle 4 s in, they took a second of a 3G link from the first
// screen's own reads in every app (tools/speed.mjs, 2026-11-05).
let passWarmed = false;
function warmPassLater() {
  if (passWarmed) return;
  passWarmed = true;
  const idle = f => (globalThis.requestIdleCallback ? globalThis.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 2000));
  const up = () => !globalThis.document?.getElementById('loading') || document.getElementById('loading').hidden;
  const when = () => (up() ? idle(() => warmPass().catch(() => {})) : setTimeout(when, 1000));
  setTimeout(when, 1000);
}
export async function accountSheet(s, { extra = null, tab = 'pass', help = null } = {}) {
  // (Signed out, there's no Pass to show: its settings mean nothing yet. The sign-in instead.)
  if (typeof document !== 'undefined' && tab !== 'help' && !storedAccount()) return signInScreen(s);
  const { openPass } = await warmPass();
  return openPass(s, { extra, tab, help });
}
export const openHelp = (s, app = s.app, topic = null) => accountSheet(s, { tab: 'help', help: { app, topic } });
// Sharing a link: the sheet with its QR code, styled by the person and saved
// as PNG or SVG (share.mjs, loaded when first opened). { url, title, app, icon, lang }.
export async function shareSheet(opts = {}) {
  const { shareSheet: open } = await import('./share.mjs');
  return open({ lang: detectLang(), ...opts });
}

// The account at a glance: its number and since when. Never a balance:
// money is Securities' alone.
// The account number: the first 6 of the account's id (a name for the
// account, never the pass itself; what the admin page finds it by). Only 6:
// an older pass's id is its plain SHA-256, and the 12 shown before were
// enough to guess the pass from a screenshot.
const accountNumber = id => (id ? id.slice(0, 6).toUpperCase() : '');
// The head of the Pass tab, its hero (DESIGN §1, Orbit 2 12-23): who you are
// here (the avatar and frame worn, the name you gave your Pass) on the Pass's
// colour, the pass's number, how far along the milestones are; a tap opens
// 外觀, where the medals live.
function accountCard(s, onLooks) {
  const en = s.lang === 'en';
  const w = s.wallet || {};
  const a = avatarOf(w);
  const f = frameOf(w);
  const got = MILESTONES.reduce((n, m) => n + milestoneOf(w, m).tier, 0);
  const all = MILESTONES.length * TIERS.length;
  return node('button', { class: 'q-hero-card q-pass-head', type: 'button', style: heroStyle(ORBIT_ACCENT), onclick: onLooks, 'aria-label': en ? `Orbit Pass, looks and milestones ${got} of ${all}` : `Orbit Pass，外觀與里程碑 ${got} / ${all}` }, [
    node('span', { class: `q-pc-face ${frameClass(f)}` }, [node('img', { alt: '', src: avatarSrc(a?.id || DEFAULT_AVATAR) })]),
    node('span', { class: 'q-ph-text' }, [
      w.name ? node('span', { class: 'q-hc-eyebrow', text: BRAND.pass }) : null,
      node('strong', { class: 'q-ph-name', text: w.name || BRAND.pass }),
      // (Each part kept whole, the line wrapping only between them: a no-break space inside each.)
      node('small', { class: 'q-hc-sub num', text: [en ? `No. ${accountNumber(s.pass)}` : `帳號 ${accountNumber(s.pass)}`, en ? `${got}/${all} milestones` : `里程碑 ${got}/${all}`].map(x => x.replace(/ /g, '\u00a0')).join(' · ') })
    ]),
    node('span', { class: 'q-ph-go', 'aria-hidden': 'true' })
  ]);
}

// The Pass tab: the account, then its settings in groups, as iOS's own
// Settings: 登入與安全 (another device, passkeys, the recovery email, a new
// pass, everyone else out), 通知, 隱私 (使用統計, the policy), 一般 (links,
// 除錯紀錄), and 登出 alone at the foot. Every row an icon, a name and at
// most a few words; no notes under the cards (Jay 2026-11-14: "super messy and ugly"). close() closes
// the sheet (before a new pass is shown over everything).
export function passAccount(s, { extra = null, close = () => {}, looks = () => {} } = {}) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const note = node('p', { class: 'q-sheet-note', role: 'status' });
  // A row that does one thing: its icon, its name (a few words under), a tap.
  const act = (icon, tint, title, fn, { sub = '', danger = false } = {}) =>
    cell({
      icon: icons[icon],
      tint,
      title,
      sub,
      danger,
      onClick: async event => {
        const b = event.currentTarget;
        b.disabled = true;
        try {
          await fn();
        } catch (e) {
          note.textContent = errorText(e, s.lang);
        } finally {
          b.disabled = false;
        }
      }
    });
  // A device code, shown with its countdown, under its row.
  const device = node('div', { class: 'q-device', hidden: true });
  let tick = 0;
  const showCode = ({ code, exp }) => {
    clearInterval(tick);
    const left = node('span', { class: 'q-device-left' });
    const paint = () => {
      const ms = exp - Date.now();
      if (ms <= 0) {
        clearInterval(tick);
        device.hidden = true;
        return;
      }
      left.textContent = T(`在另一台裝置輸入，${Math.ceil(ms / 60_000)} 分鐘內有效`, `Enter it on the other device · ${Math.ceil(ms / 60_000)} min left`);
    };
    device.replaceChildren(node('strong', { class: 'q-device-code num', text: formatPass(code) }), left);
    device.hidden = false;
    paint();
    tick = setInterval(paint, 15_000);
  };
  const group = (label, rows, head = null) => [head || node('h3', { class: 'q-sheet-h', text: label }), node('div', { class: 'q-rows q-pass-group' }, rows.filter(Boolean))];
  const nodes = [
    // (The head, the account as the tab's hero; under it its name and what Orbit AI it has left.)
    accountCard(s, looks),
    node('div', { class: 'q-rows q-pass-group q-pass-me' }, [nameRow(s, act), ...aiRows(s)]),
    ...(extra ? [extra] : []),
    ...group(T('登入與安全', 'Sign-in & security'), [
      node('div', {}, [act('phone', 'var(--q-blue)', T('登入另一台裝置', 'Sign in on another device'), async () => showCode(await s.deviceCode()), { sub: T('取得一次性代碼', 'Get a one-time code') }), device]),
      passkeyRows(s, note),
      mailSlot(s, note),
      act('lock', 'var(--q-gray)', T('更換通行碼', 'Change my pass'), async () => {
        if (!(await ask({ lang: s.lang, icon: 'lock', tint: 'var(--q-gray)', title: T('換一組新的通行碼？', 'Get a new pass?'), body: T('舊通行碼立即失效，其他裝置會登出。新通行碼只顯示一次。', 'The old pass stops working and other devices sign out. The new one is shown once.'), ok: T('換新通行碼', 'Get a new pass'), danger: true }))) return;
        const passcode = await s.rotate();
        // The sheet closes first: a modal sheet stays above everything else,
        // so the new pass would open behind it.
        close();
        await showNewPass(s, passcode);
      }),
      act('signout', 'var(--q-orange)', T('登出其他所有裝置', 'Sign out other devices'), async () => {
        if (!(await ask({ lang: s.lang, icon: 'signout', tint: 'var(--q-orange)', title: T('登出其他所有裝置？', 'Sign out every other device?'), body: T('除了這台，所有裝置都會登出。', 'Every device but this one is signed out.'), ok: T('全部登出', 'Sign them out'), danger: true }))) return;
        await s.signOutEverywhere();
        note.textContent = T('其他裝置都已登出。', 'Every other device is signed out.');
      })
    ]),
    ...group(T('通知', 'Notifications'), notifyRows(s, note)),
    ...group(T('隱私', 'Privacy'), usageRows(s)),
    // (一般's label is 測試工具's door: seven taps, as 除錯紀錄's was.)
    ...group('', [releaseRow(s), connectorRow(s), contactRow(s, act), inHomeApp() ? linkRows(s) : null, recRows(s, note), testerOn() ? act('wrench', 'var(--q-gray)', T('測試工具', 'Tester tools'), () => (close(), openTester(s))) : null], testerHead(s, T('一般', 'General'), close)),
    node('div', { class: 'q-rows q-pass-group q-pass-out' }, [
      node('button', {
        class: 'q-row-btn danger',
        type: 'button',
        text: T('登出', 'Sign out'),
        onclick: async () => {
          if (!(await ask({ lang: s.lang, icon: 'signout', tint: 'var(--q-red)', title: T('在這台裝置登出？', 'Sign out on this device?'), body: T('這台裝置上的資料會清除，都還留在 Orbit Pass。', 'This device is wiped; everything stays on your Orbit Pass.'), ok: T('登出', 'Sign out') }))) return;
          await s.signOut();
          startOver();
        }
      })
    ]),
    note
  ];
  // card(): the head drawn again alone (a milestone or a look changed while
  // the tab is open), the rest (a device code counting down, a note) left as it is.
  const card = () => nodes[0].firstChild.replaceWith(accountCard(s, looks));
  return { nodes, card, stop: () => clearInterval(tick) };
}
// Orbit AI's allowance, a row under the account (none while there's none to show).
function aiRows(s) {
  const value = node('span', { class: 'q-cell-value num' });
  const row = node('div', { class: 'q-cell' }, [node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-indigo)', html: icons.ai || icons.spark }), node('span', { class: 'q-cell-text' }, [node('span', { text: 'Orbit AI' })]), value]);
  const paint = () => {
    value.textContent = aiLeftText(s.ai, s.lang);
    row.hidden = !value.textContent;
  };
  paint();
  s.on?.('ai', () => row.isConnected && paint());
  return [row];
}
// ---- The recovery email (pass-mail.mjs, loaded when first needed) -----------------------

let mailing = null;
export const mailKit = () => (mailing ||= import('./pass-mail.mjs').catch(e => ((mailing = null), Promise.reject(e))));
// The Pass tab's 救援信箱, drawn once its module is in. Only where mail can be sent
// (dev passMail, the Worker's), or there is one. One block of
// rows in 登入與安全 (pass-mail.mjs's head and sub: never shown here).
// Orbit AI left, one quiet line under the account (Jay 11-14: allowances, seen calmly);
// nothing for a pass without Orbit AI (its taps are hidden too).
// What's left, the row's value: 今天還有 12 點, 不限點數 (到 12/31); '' with none.
// (`auto`, a 基本 pass's free AI a day by Orbit's AI money left, Orbit-Core ai-allow.js: in points,
// a quick answer one, a deep one 25: 今天還有 30 點.)
export function aiLeftText(ai, lang = 'zh') {
  const en = lang === 'en';
  if (ai?.auto) return en ? `${ai.left ?? 0} points left today` : `今天還有 ${ai.left ?? 0} 點`;
  if (!ai || ai.n === 0) return '';
  const when = { day: en ? 'today' : '今天', month: en ? 'this month' : '這個月', total: '' }[ai.per] ?? '';
  const day = ai.until ? new Date(ai.until + 8 * 3_600_000).toISOString().slice(5, 10).replace('-', '/') : '';
  const until = day ? (en ? ` (until ${day})` : `（到 ${day}）`) : '';
  if (ai.left == null) return `${en ? 'No limit' : '不限點數'}${until}`;
  return en ? `${ai.left} points left${when ? ` ${when}` : ''}${until}` : `${when}還有 ${ai.left} 點${until}`;
}
// The Pass's name (Jay 12-09: "the user names their pass, used as identity across apps and
// searchable in admin"): given as it's made (pass-mail.mjs createPanel) or here; shown at the
// head of every app's Pass sheet, and to Jay in the admin panel. → the row.
function nameRow(s, act) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const had = s.wallet?.name || '';
  return act('user', 'var(--q-indigo)', T('名字', 'Name'), async () => {
    const name = await askName(s, had);
    if (name == null || name === had) return;
    try {
      await s.rename(name);
      toast(T(`你的 Orbit Pass 叫「${name}」了`, `Your Orbit Pass is “${name}” now`));
    } catch (e) {
      toast(errorText(e, s.lang));
    }
  }, { sub: had || T('還沒取名字：每個 App 都用這個名字認你', 'No name yet: every app knows you by it') });
}
// A name typed: → it cleaned, or null (left).
export function askName(s, now = '') {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  return new Promise(resolve => {
    const dialog = node('dialog', { class: 'q-ask pro', 'aria-labelledby': 'q-name-title' });
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      dialog.classList.add('out');
      setTimeout(() => (dialog.close(), dialog.remove()), 140);
      resolve(value);
    };
    const input = node('input', { class: 'q-field', type: 'text', name: 'nickname', autocomplete: 'nickname', maxlength: String(NAME_MAX * 2), value: now, 'aria-label': T('名字', 'Name'), placeholder: T('例如：小明', 'e.g. Sam') });
    const error = node('p', { class: 'q-mail-error', role: 'alert' });
    const ok = node('button', { class: 'q-btn primary', type: 'submit', text: T('儲存', 'Save') });
    const form = node('form', { method: 'dialog', class: 'q-name-form' }, [input, error, node('div', { class: 'q-ask-actions' }, [node('button', { class: 'q-btn', type: 'button', text: T('取消', 'Cancel'), onclick: () => finish(null) }), ok])]);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!nameOk(input.value)) return void (error.textContent = errorText({ code: 'ECO_NAME_INVALID' }, s.lang));
      finish(cleanName(input.value));
    });
    dialog.append(
      node('div', { class: 'q-ask-icon q-tile', 'aria-hidden': 'true', html: icons.user, style: '--t:var(--q-indigo)' }),
      node('h2', { id: 'q-name-title', class: 'q-ask-title', text: T('你的 Orbit Pass 叫什麼？', 'What’s your Orbit Pass called?') }),
      node('p', { class: 'q-ask-body', text: T(`每個 App 都用這個名字認你，最多 ${NAME_MAX} 個字。`, `Every app knows you by it, up to ${NAME_MAX} characters.`) }),
      form
    );
    dialog.addEventListener('cancel', event => (event.preventDefault(), finish(null)));
    document.body.append(dialog);
    dialog.showModal();
    setTimeout(() => input.focus(), 50);
  });
}

function mailSlot(s, note) {
  const box = node('div', { class: 'q-mail', id: 'q-mail', hidden: true });
  if (dev('passMail') || s.wallet?.mail)
    mailKit()
      .then(m => m.mailRows(s, note, { head: node('span'), box, sub: node('span') }))
      .catch(() => {});
  return box;
}

// ---- Passkeys: the Pass sheet's list and the one-time offer -----------------------------

// A challenge to make a passkey, asked for ahead of the tap (Safari takes
// the request only during it): { get(), fresh() }.
// The owner proven again (eco.js proven: a new pass, a passkey, the recovery email; the security
// audit, 2026-12-01): Face ID on a passkey of the account where this browser can, or the pass, in a
// form password managers fill. One tap each, never on its own: only from the person's own ask.
// → { passkey: true } (the session given back proven), { passcode } (sent with the ask), or null (left).
export function proveYou(s, { wrong = false } = {}) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const keys = passkeyHere() && passkeysOf(s).length > 0;
  // (The passkey's challenge asked for now: Safari takes the request only in the tap.)
  const pre = keys ? s.passkeyBegin().catch(() => null) : null;
  return new Promise(resolve => {
    const dialog = node('dialog', { class: 'q-ask pro', 'aria-labelledby': 'q-prove-title' });
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      dialog.classList.add('out');
      setTimeout(() => {
        dialog.close();
        dialog.remove();
      }, 140);
      resolve(value);
    };
    const error = node('p', { class: 'q-gate-error', role: 'alert', text: wrong ? T('通行碼不對，請再試一次。', 'That pass isn’t right. Try again.') : '' });
    const input = passInput(BRAND.pass, { save: 'current-password' });
    const form = node('form', { class: 'q-prove-form', method: 'post', action: '#', onsubmit: event => {
      event.preventDefault();
      const code = typedPass(input.value);
      if (code.length !== 10) return void (error.textContent = T('請輸入 10 碼通行碼。', 'Enter your 10-character pass.'));
      finish({ passcode: code });
    } }, [passUser(), input, node('button', { class: 'q-btn primary block', type: 'submit', text: T('確認', 'Confirm') })]);
    const viaKey = keys
      ? node('button', {
          class: 'q-btn block',
          type: 'button',
          text: T('用通行密鑰確認', 'Confirm with a passkey'),
          onclick: async event => {
            const b = event.currentTarget;
            b.disabled = true;
            error.textContent = '';
            try {
              const begin = await pre;
              if (!begin?.challenge) throw Object.assign(new Error('expired'), { code: 'ECO_PASSKEY_EXPIRED' });
              await s.passkeyProve(begin.challenge, await usePasskey(begin.challenge));
              finish({ passkey: true });
            } catch (e) {
              b.disabled = false;
              if (!cancelled(e)) error.textContent = errorText(e, s.lang);
            }
          }
        })
      : null;
    dialog.append(
      ...[
        node('div', { class: 'q-ask-icon q-tile', 'aria-hidden': 'true', html: icons.lock || icons.key || '', style: '--t:var(--q-blue)' }),
        node('h2', { id: 'q-prove-title', class: 'q-ask-title', text: T('確認是你', 'Confirm it’s you') }),
        node('p', { class: 'q-ask-body', text: T('這項變更只有本人能做。', 'Only you can make this change.') }),
        viaKey,
        form,
        error,
        node('div', { class: 'q-ask-actions' }, [node('button', { class: 'q-btn', type: 'button', text: T('取消', 'Cancel'), onclick: () => finish(null) })])
      ].filter(Boolean)
    );
    dialog.addEventListener('cancel', event => (event.preventDefault(), finish(null)));
    document.body.append(dialog);
    try {
      dialog.showModal();
    } catch {
      dialog.setAttribute('open', '');
    }
  });
}
function addChallenge(s) {
  let begin = null;
  let asking = null;
  const get = () =>
    (asking ||= s
      .passkeyAddBegin()
      .then(b => (begin = b))
      .finally(() => (asking = null)));
  const fresh = () => (begin && begin.exp - Date.now() > 30_000 ? begin : null);
  // (After an add or a removal: the one in hand lists the keys as they were, so
  // the same phone again would make a second key over its first, not be refused.)
  const renew = () => ((begin = null), get().catch(() => {}));
  return { get, fresh, renew };
}
// Made and kept: the challenge in hand (or fetched now), then the browser's
// sheet (Face ID, Windows Hello, a phone by QR…). true once added; false if
// the person closed the sheet.
async function addPasskey(s, ch) {
  let begin = ch.fresh() || (await ch.get());
  // (The owner not proven lately, eco.js proven: proven first; then Safari makes the key only in a tap,
  // so one more, on 加入.)
  if (begin?.proven === false) {
    const T = (zh, e) => (s.lang === 'en' ? e : zh);
    const p = await proveYou(s);
    if (!p) return false;
    begin = await s.passkeyAddBegin(p.passcode ? { passcode: p.passcode } : {});
    if (!begin?.proven) throw Object.assign(new Error('proof'), { code: 'ECO_PROOF_NEEDED' });
    if (!(await ask({ lang: s.lang, icon: 'key', tint: 'var(--q-blue)', title: T('加入通行密鑰', 'Add a passkey'), body: T('下次用它登入，免輸入通行碼。', 'Next time, sign in with it.'), ok: T('加入', 'Add') }))) return false;
  }
  try {
    const cred = await makePasskey(begin);
    await s.passkeyAdd(begin.challenge, cred);
    ch.renew();
    return true;
  } catch (e) {
    ch.get().catch(() => {});
    if (cancelled(e) || e?.name === 'InvalidStateError') return e?.name === 'InvalidStateError' ? 'here' : false;
    throw e;
  }
}
const dayOf = (t, en) => new Date(t).toLocaleDateString(en ? 'en-US' : 'zh-TW', { month: 'short', day: 'numeric', ...(Date.now() - t > 300 * 86_400_000 ? { year: 'numeric' } : {}) });
const passkeysOf = s => (Array.isArray(s.wallet?.passkeys) ? s.wallet.passkeys : []);

// The Pass tab's 通行密鑰: every passkey of the account (named by who keeps
// it, when added and last used), each removable, and a row to add one where
// this browser can. Shown also where it can't, once there are some. One
// block of rows in 登入與安全.
function passkeyRows(s, note) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const here = passkeyHere();
  const ch = here ? addChallenge(s) : null;
  const box = node('div', { class: 'q-passkeys' });
  const keyIcon = () => node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-blue)', html: icons.key });
  const add = async event => {
    const b = event.currentTarget;
    b.disabled = true;
    note.textContent = '';
    try {
      const done = await addPasskey(s, ch);
      if (done === true) note.textContent = T('已加入通行密鑰，下次可以直接用它登入。', 'Passkey added: next time, sign in with it.');
      if (done === 'here') note.textContent = T('這台裝置已經有這個 Orbit Pass 的通行密鑰。', 'This device already has a passkey for this Orbit Pass.');
    } catch (e) {
      note.textContent = errorText(e, s.lang);
    } finally {
      b.disabled = false;
    }
  };
  const paint = () => {
    const keys = passkeysOf(s);
    box.hidden = !here && !keys.length;
    box.replaceChildren(
      // None yet: one row that says what it is and adds one.
      ...(!keys.length && here ? [node('div', { class: 'q-cell' }, [keyIcon(), node('span', { class: 'q-cell-text' }, [node('span', { text: T('通行密鑰', 'Passkey') }), node('small', { text: T('用 Face ID 或指紋登入', 'Face ID or a fingerprint') })]), node('button', { class: 'q-cell-act', type: 'button', text: T('加入', 'Add'), onclick: add })])] : []),
      ...keys.map(k =>
        node('div', { class: 'q-cell' }, [
          keyIcon(),
          node('span', { class: 'q-cell-text' }, [node('span', { text: passkeyName(k, s.lang) }), node('small', { text: [T(`${dayOf(k.t, en)} 加入`, `Added ${dayOf(k.t, en)}`), k.used ? T(`${dayOf(k.used, en)} 用過`, `used ${dayOf(k.used, en)}`) : T('還沒用過', 'not used yet')].join(' · ') })]),
          node('button', {
            class: 'q-cell-act danger',
            type: 'button',
            text: T('移除', 'Remove'),
            onclick: async event => {
              const b = event.currentTarget;
              if (!(await ask({ lang: s.lang, icon: 'key', tint: 'var(--q-blue)', title: T('移除這個通行密鑰？', 'Remove this passkey?'), body: T(`「${passkeyName(k, s.lang)}」就不能再登入這個 Orbit Pass。`, `“${passkeyName(k, s.lang)}” will no longer sign in to this Orbit Pass.`), ok: T('移除', 'Remove'), danger: true }))) return;
              b.disabled = true;
              try {
                await s.passkeyRemove(k.id);
                forgetPasskey(k.id);
                ch?.renew();
                note.textContent = T('已移除通行密鑰。', 'Passkey removed.');
              } catch (e) {
                b.disabled = false;
                note.textContent = errorText(e, s.lang);
              }
            }
          })
        ])
      ),
      ...(keys.length && here && keys.length < 10 ? [node('button', { class: 'q-row-btn q-row-add', type: 'button', text: T('再加一個通行密鑰', 'Add another passkey'), onclick: add })] : [])
    );
  };
  paint();
  if (here) ch.get().catch(() => {});
  s.on('wallet', () => box.isConnected && paint());
  return box;
}

// A while after an app opens signed in, where this browser can make a
// passkey and the account has none: a quiet banner, as Orbit's own (quietTip;
// Jay 2026-11-14 "use similar approach ... to encourage setting up pass
// key"). At most every 3 days on a device, gone by itself in a few seconds;
// 加入 makes one at once; 不再顯示 is one tap, kept for the account
// (passkeyAsk 'never', every device). The Pass sheet's 通行密鑰 adds one any time.
export const KEY_TIP_AT = 'orbit.keytip.at';
export const KEY_TIP_EVERY = 3 * 86_400_000;
// The data locked and this device without its key (Jay 11-15: a page asking
// for the Pass to read your own data "should never exist"): the key taken
// from the Worker quietly, again every minute and when the app comes back,
// till it opens (kit makeSession `unlocked` opens every app of the device).
let keyWaiting = false;
export function keyWait(s) {
  if (keyWaiting || typeof document === 'undefined' || !s?.vaultKey) return;
  keyWaiting = true;
  // (Opened again once in a few minutes at most: a key that doesn't open the
  // data never reloads the page over and over, Jay 11-15 "stuck loading".)
  const tryNow = () =>
    s.locked &&
    s.vaultKey().then(
      k => {
        if (!k) return;
        try {
          if (Date.now() - (Number(sessionStorage.getItem('orbit.vault.reload')) || 0) < 180_000) return;
          sessionStorage.setItem('orbit.vault.reload', String(Date.now()));
        } catch {
          return;
        }
        location.reload();
      },
      () => null
    );
  setInterval(tryNow, 60_000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tryNow());
  tryNow();
}
export async function passkeyOffer(s) {
  if (typeof document === 'undefined' || !passkeyHere() || !s.wallet || passkeysOf(s).length || s.wallet.settings?.passkeyAsk?.value === 'never') return;
  if (globalThis.navigator?.webdriver || installCovered) return;
  const at = Number(readStore(KEY_TIP_AT));
  if (at > 0 && Date.now() - at < KEY_TIP_EVERY) return;
  const T = (zh, e) => (s.lang === 'en' ? e : zh);
  const ch = addChallenge(s);
  if (!(await ch.get().catch(() => null))) return;
  // (Nothing else of Orbit's on screen first: no sheet, no sign-in, no dialog, no other banner.)
  if (covered() || document.visibilityState === 'hidden' || passkeysOf(s).length || bannerEl?.isConnected) return;
  writeStore(KEY_TIP_AT, String(Date.now()));
  quietTip({
    accent: '#0a84ff',
    mark: node('span', { class: 'q-tip-mark', html: icons.key || '' }),
    label: T('通行密鑰', 'Passkey'),
    title: T('加入通行密鑰', 'Add a passkey'),
    line: /iPhone|iPad|Macintosh/.test(globalThis.navigator?.userAgent || '') ? T('下次用 Face ID 登入，免輸入通行碼。', 'Next time, sign in with Face ID.') : T('下次用指紋或臉孔登入，免輸入通行碼。', 'Next time, sign in with your fingerprint or face.'),
    go: T('加入', 'Add'),
    never: T('不再顯示', 'Don’t show again'),
    onGo: async () => {
      try {
        if ((await addPasskey(s, ch)) === true) toast(T('已加入通行密鑰', 'Passkey added'));
      } catch (e) {
        toast(errorText(e, s.lang));
      }
    },
    onNever: () => s.write({ wallet: settingPatch('passkeyAsk', 'never') }).catch(() => {})
  });
}

export function showNewPass(s, passcode) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const shown = formatPass(passcode);
  const tail = V.cleanPass(passcode).slice(-5);
  return new Promise(resolve => {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    const ok = node('button', { class: 'q-btn primary block', type: 'button', text: T('我已經記下來了', 'I’ve saved it'), disabled: true });
    const copy = node('button', {
      class: 'q-btn small',
      type: 'button',
      text: T('複製', 'Copy'),
      onclick: () => navigator.clipboard?.writeText(shown).then(() => (copy.textContent = T('已複製', 'Copied')))
    });
    const hint = node('small', { class: 'q-newpass-hint' });
    const check = node('input', { class: 'q-pass-input q-newpass-check num', type: 'text', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '5', placeholder: '•••••', 'aria-label': T('通行碼最後 5 個字', 'The last 5 characters of your pass') });
    check.addEventListener('input', () => {
      const typed = V.cleanPass(check.value);
      ok.disabled = typed !== tail;
      hint.textContent = typed.length === 5 && typed !== tail ? T('不對：請對照上面的通行碼。', 'That doesn’t match: check the pass above.') : '';
    });
    const box = node('dialog', { class: 'q-gate q-newpass', style: orbitTint() }, [
      node('div', { class: 'q-gate-box' }, [
        node('p', { class: 'q-gate-brand', text: 'ORBIT PASS' }),
        node('h1', { class: 'q-gate-title', text: T('這是你的新通行碼', 'This is your new pass') }),
        node('div', { class: 'q-pass-code' }, [node('strong', { class: 'num', text: shown }), copy]),
        node('p', { class: 'q-gate-lede', text: T('只會顯示這一次，請記在安全的地方。', 'Shown only once: keep it somewhere safe.') }),
        node('label', { class: 'q-newpass-label', text: T('記好以後，輸入通行碼的最後 5 個字確認：', 'Once it’s saved, type its last 5 characters to confirm:') }),
        check,
        hint,
        ok
      ])
    ]);
    // Sent as a form when confirmed, so a password manager offers to keep
    // the new pass (in place of the old one under "Orbit Pass").
    const saver = node('form', { class: 'q-pass-saver', method: 'post', action: '#', onsubmit: event => event.preventDefault() }, [passUser(), node('input', { class: 'q-pass-user', type: 'password', name: 'password', autocomplete: 'new-password', value: shown, readonly: '', tabindex: '-1', 'aria-hidden': 'true' })]);
    box.querySelector('.q-gate-box').append(saver);
    // Not closed by Esc or a tap outside: only by the confirmed button.
    ok.addEventListener('click', () => {
      try {
        saver.requestSubmit?.();
      } catch {}
      dropFromTop(box);
      resolve();
    });
    keepOnTop(box);
  });
}

// ---- Notifications: the same in every app --------------------------------------------
//
// notify(s, { title, body, tag, hash }) shows an in-app banner while the app
// is on screen, and a system notification when it isn't (once allowed in
// the account sheet, per device). `tag` keeps one notice per thing (a slip,
// a match), `hash` is where tapping it goes, `kind` is its NOTICE_KINDS entry
// (a kind turned off in the account sheet is dropped).
//
// A phone stops an app in the background, so what's known ahead (a game's
// start, a class, a streak about to end) and what the Worker can find out
// itself (a final score, a price reached) goes to the Worker as a list,
// schedulePush(s, items), and arrives as a push notice while the app is
// closed (Orbit-Core/push.js).

// Notices on for the pass (every app, every device) and allowed on this one.
export const notifyOn = () => notifyPrefs().on === true && globalThis.Notification?.permission === 'granted';

const PUSH_URL = ECO_URL.replace(/\/eco$/, '/push');
async function pushPost(s, path, body) {
  const token = await s.ensureToken?.().catch(() => s.token || '');
  if (!token) return null;
  // text/plain: no preflight request.
  return fetch(`${PUSH_URL}/${path}?qt=${encodeURIComponent(token)}`, { keepalive: path === 'prefs', method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);
}
// This device's push endpoints, as given to the Worker (enablePush's marks, one an app; in Orbit all the same).
function pushEndpoints() {
  const marks = Object.keys(APPS).map(app => readStore(`orbit.push.sub.${app}`) || '');
  return [...new Set(marks.map(m => m.slice(0, Math.max(0, m.indexOf('|')))).filter(Boolean))];
}
// Signed out here by the person: the Worker drops this device from the account's lists (push.js /push/forget),
// or it went on showing the account's notices, signed out, and beside the next person's signed in on it.
async function forgetPush(s) {
  const endpoints = pushEndpoints();
  if (endpoints.length) await pushPost(s, 'forget', { endpoints });
}
const keyBytes = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), c => c.charCodeAt(0));
// This device's push subscription, given to the Worker (again each day, or
// whenever it changes). False when this browser can't take pushes (an
// iPhone needs the app on the home screen, iOS 16.4 or later).
export async function enablePush(s, force = false) {
  if (!notifyOn() || !globalThis.navigator?.serviceWorker) return false;
  try {
    // In Orbit (every app framed in /app/): the home-screen app's own worker
    // takes the pushes, never the framed app's (/sports/…): iOS delivers a
    // push only to the installed web app, so a subscription from a frame's
    // worker, or one left from a standalone app taken off the home screen,
    // never showed (Jay 11-14: a test notice never came).
    // An app that isn't in this Orbit's list sends nothing to it.
    const orbit = inSuite() ? { o: whichTag(), apps: appsOf(whichTag()) } : null;
    if (orbit && !orbit.apps.includes(s.app)) return false;
    const own = orbit ? await navigator.serviceWorker.getRegistration(orbitPath()).catch(() => null) : null;
    const reg = own || (await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 4000))]));
    if (!reg?.pushManager) return false;
    // The Worker's key, asked once a day (it was asked at every list change).
    const day = new Date().toDateString();
    const kept = readJson('orbit.push.key', null);
    const key = kept?.day === day && kept.key ? kept.key : (await fetch(`${PUSH_URL}/key`).then(r => r.json())).key;
    if (key && !(kept?.day === day && kept.key === key)) writeStore('orbit.push.key', JSON.stringify({ key, day }));
    let sub = await reg.pushManager.getSubscription();
    // One made with another key is replaced.
    const keyed = sub?.options?.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key : true;
    if (sub && !keyed) await sub.unsubscribe().catch(() => {});
    if (!sub || !keyed) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    // (An Orbit's list changed: given again, so the Worker drops what it left.)
    const mark = `${sub.endpoint}|${orbit ? `${orbit.o}:${orbit.apps.join(',')}|` : ''}${new Date().toDateString()}`;
    const storeKey = `orbit.push.sub.${s.app}`;
    if (!force && readStore(storeKey) === mark) return true;
    // (`dev`: which device, so a computer's never takes the phone's: push.js subsOf.)
    if (await pushPost(s, 'subscribe', { sub: sub.toJSON(), lang: s.lang, dev: deviceName(), ...(orbit ? { via: 'orbit', o: orbit.o, apps: orbit.apps } : {}) })) writeStore(storeKey, mark);
    else rec('push', { k: 'not-taken', host: new URL(sub.endpoint).host });
    return true;
  } catch (e) {
    // (Why this device takes no notices, in 除錯紀錄: Jay 11-15, a computer that never got the test notice.)
    rec('push', { k: 'failed', error: String(e?.name || e).slice(0, 40), message: String(e?.message || '').slice(0, 120), inSuite: inSuite() });
    return false;
  }
}
// The app's coming notices, for the Worker to send while the app is closed:
// [{ at, title, body, tag, hash, kind, check, until }] (check: see push.js). The
// whole list each time (it replaces the last); sent only when it changed.
// `more`: the Worker has things of its own to tell here (Securities' orders and plans).
export async function schedulePush(s, items, { more = false } = {}) {
  if (!s?.app) return;
  // (The 測試工具's clock moved: a notice at a made-up time never goes to the Worker.)
  if (globalThis.ORBIT_TEST?.active?.includes('clock')) return void rec('push-held', { app: s.app, items: items.length });
  const storeKey = `orbit.push.list.${s.app}`;
  // Turned off: the Worker's list emptied too (once).
  if (!notifyOn()) {
    // (Something of the person's own to send, and the pass wants notices: this phone asked, once.)
    if (more || items.some(x => x && kindOn(s.app, x.kind))) offerNotices(s);
    if (readStore(storeKey) && readStore(storeKey) !== '[]' && (await pushPost(s, 'schedule', { items: [] }))) writeStore(storeKey, '[]');
    return;
  }
  const base = `${globalThis.location?.origin || SITE}${APPS[s.app]?.path || '/'}`;
  const list = items
    .filter(x => x && Number.isFinite(x.at) && kindOn(s.app, x.kind))
    .map(x => ({ at: Math.round(x.at), title: x.title || '', body: x.body || '', tag: `${s.app}:${x.tag || x.title}`, ...(x.kind ? { kind: x.kind } : {}), url: `${base}${x.hash ? `#${x.hash}` : ''}`, ...(x.check ? { check: x.check } : {}), ...(x.until ? { until: Math.round(x.until) } : {}), ...(x.quiet ? { quiet: x.quiet } : {}) }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 60);
  const text = JSON.stringify(list);
  // (The same list, and this phone given to the Worker today: nothing to send. Each new day it's given
  // again, as enablePush means to: a subscription the browser renewed reaches the Worker, the list kept alive.)
  if (readStore(storeKey) === text && readStore(`orbit.push.sub.${s.app}`)?.endsWith(`|${new Date().toDateString()}`)) return;
  if (!(await enablePush(s))) return;
  const before = readStore(storeKey);
  if (await pushPost(s, 'schedule', { items: list })) {
    keepPushed(s.app, before);
    writeStore(storeKey, text);
  }
}
// 測試工具: a notice from the Worker a minute from now (the real minute,
// whatever the tester's clock says), the app's own list sent with it unchanged.
export async function pushTest(s, { title = 'Orbit 測試通知', body = '', hash = '' } = {}) {
  if (!(await enablePush(s, true))) return false;
  const now = globalThis.Date.real?.() ?? Date.now();
  const kept = readJson(`orbit.push.list.${s.app}`, []);
  const base = `${globalThis.location?.origin || SITE}${APPS[s.app]?.path || '/'}`;
  const test = { at: now + 60_000, title, body: body || new Date().toLocaleString(), tag: `${s.app}:tester`, url: `${base}${hash ? `#${hash}` : ''}` };
  return Boolean(await pushPost(s, 'schedule', { items: [...(Array.isArray(kept) ? kept : []), test].sort((a, b) => a.at - b.at).slice(0, 60) }));
}
// What the Worker had on the list and whose time has come was sent as a
// phone notice: remembered (two days) when the list is replaced, so the app
// doesn't show it again as a banner once its item is off the new list (a
// class's notice, then the app opened later in the same break).
const PUSHED_MS = 2 * 86_400_000;
function keepPushed(app, listText) {
  const now = Date.now();
  let kept = {};
  try {
    kept = JSON.parse(readStore(`orbit.push.sent.${app}`) || '{}') || {};
    for (const x of JSON.parse(listText || '[]')) if (x?.tag && x.at <= now) kept[x.tag] = x.at;
  } catch {}
  writeStore(`orbit.push.sent.${app}`, JSON.stringify(Object.fromEntries(Object.entries(kept).filter(([, at]) => at > now - PUSHED_MS))));
}
function pushedHere(app, key) {
  try {
    const now = Date.now();
    if (JSON.parse(readStore(`orbit.push.list.${app}`) || '[]').some(x => x.tag === key)) return true;
    const at = JSON.parse(readStore(`orbit.push.sent.${app}`) || '{}')[key];
    return Number.isFinite(at) && at > now - PUSHED_MS;
  } catch {
    return false;
  }
}


// The switches belong to the pass, not the device: the wallet setting
// `notify` ({ on, off: ['stock:alert', …] }, newest wins), so every app and
// every device follows the same ones (apps on a phone's home screen don't
// even share storage). This device keeps a copy (`orbit.notify.prefs`, with
// the time it was set) for when it's offline, and sends a newer one up when
// its app is the live one. `on` is "system notices wanted"; each device (and,
// on an iPhone, each app) still has to be allowed once by the phone.
const PREFS_KEY = 'orbit.notify.prefs';
const cleanPrefs = v => ({
  ...(typeof v?.on === 'boolean' ? { on: v.on } : {}),
  // (The ask closed once, anywhere: never asked again, in any app or on any device.)
  ...(v?.quiet === true ? { quiet: true } : {}),
  off: [...new Set((Array.isArray(v?.off) ? v.off : []).filter(k => typeof k === 'string' && /^[a-z]+:[a-z]+$/.test(k)))].sort()
});
export function notifyPrefs() {
  const saved = readJson(PREFS_KEY, null);
  return saved && typeof saved === 'object' ? { ...cleanPrefs(saved), t: Number(saved.t) || 0 } : { off: [], t: 0 };
}
const samePrefs = (a, b) => a.on === b.on && Boolean(a.quiet) === Boolean(b.quiet) && a.off.join() === b.off.join();
function savePrefs(next, s) {
  const prefs = { ...cleanPrefs(next), t: Math.max(Date.now(), notifyPrefs().t + 1) };
  writeStore(PREFS_KEY, JSON.stringify(prefs));
  if (s) syncPrefs(s);
  return prefs;
}
// Whether notices of this kind are wanted (every kind is, until turned off).
// `<app>:all` is that whole app off (its own switch: Sports off never stops Weather).
export const kindOn = (app, kind) => {
  const off = notifyPrefs().off;
  return !off.includes(`${app}:all`) && (!kind || !off.includes(`${app}:${kind}`));
};
export const setAppNotices = (app, on, s = null) => setKind(app, 'all', on, s);
export function setKind(app, kind, on, s = null) {
  const prefs = notifyPrefs();
  const off = prefs.off.filter(k => k !== `${app}:${kind}`);
  if (!on) off.push(`${app}:${kind}`);
  return savePrefs({ ...prefs, off }, s);
}
export const setNotifyOn = (on, s = null) => savePrefs({ ...notifyPrefs(), on: Boolean(on) }, s);
// The pass's copy and this device's, made one: the newer wins; a newer (or
// never uploaded) copy here goes up from any app, live or not; the Worker's
// copy (for notices sent while the app is closed) follows.
let syncingPrefs = null;
if (typeof window !== 'undefined') {
  const repaintPrefs = () => document.querySelectorAll('.q-notice-kinds').forEach(el => el.refreshPrefs?.());
  window.addEventListener?.('storage', event => { if (event.key === PREFS_KEY) repaintPrefs(); });
  window.__orbitFlushPrefs = () => syncingPrefs;
  window.addEventListener?.('orbit-prefs', repaintPrefs);
}
export function adoptNotifyPrefs(wallet) {
  const held = wallet?.settings?.notify;
  const mine = notifyPrefs();
  if (!held?.value || !(Number(held.t) > mine.t)) return false;
  writeStore(PREFS_KEY, JSON.stringify({ ...cleanPrefs(held.value), t: Number(held.t) }));
  globalThis.window?.dispatchEvent?.(new Event("orbit-prefs"));
  return true;
}
export async function syncPrefs(s) {
  if (syncingPrefs) return syncingPrefs;
  if (!s?.wallet) return;
  let at = 0;
  syncingPrefs = (async () => {
    adoptNotifyPrefs(s.wallet);
    const mine = notifyPrefs();
    at = mine.t;
    const held = s.wallet.settings?.notify;
    const heldPrefs = held?.value ? cleanPrefs(held.value) : null;
    const worth = mine.t > 0 || mine.on !== undefined || mine.off.length;
    // (From any app, live or not: the kit's write sends settings alone either way.)
    if (worth && (!heldPrefs || (mine.t > (Number(held.t) || 0) && !samePrefs(mine, heldPrefs)))) {
      const t = mine.t || Date.now();
      const { t: _, ...value } = mine;
      await s.write({ wallet: { settings: { notify: { value, t } } } }).catch(() => null);
    }
    // The Worker's copy, once per change.
    const now = notifyPrefs();
    const text = JSON.stringify({ on: now.on !== false, off: now.off });
    const key = 'orbit.push.prefs.' + storedAccount();
    if (readStore(key) !== text && (await pushPost(s, 'prefs', JSON.parse(text)))) writeStore(key, text);
  })().finally(() => {
    syncingPrefs = null;
    // (A switch moved while this was on its way, several turned off in a row: it goes up too. The last ones
    // stayed on this device until the app was next opened: the Pass and the Worker, which sends the notices
    // while the app is closed, still had them on, 11-17.)
    if (notifyPrefs().t !== at) return syncPrefs(s);
  });
  return syncingPrefs;
}

// Notices were turned on for the pass (on another device or in another
// app), but the phone hasn't been asked here yet: a banner offers it (the
// phone asks only after a tap) once this app has a notice of the person's
// own to send (a team followed, a reminder set), never as the app opens.
// Once per app on a device, ever; closed, never again anywhere (Jay
// 2026-10-21: "keep giving me in app notification to turn on notification").
function offerNotices(s) {
  if (typeof document === 'undefined' || !s.pass || !('Notification' in globalThis)) return;
  if (notifyPrefs().on !== true || notifyPrefs().quiet || Notification.permission !== 'default') return;
  if (readStore('orbit.notify.offered') || bannerEl?.isConnected) return;
  const T = (zh, e) => (s.lang === 'en' ? e : zh);
  bannerEl?.remove();
  const el = node('div', { class: 'q-banner q-banner-ask', role: 'dialog', 'aria-label': T('開啟通知', 'Turn on notices'), style: `--q-accent:${APPS[s.app].color}` }, [
    node('img', { src: './favicon.svg', alt: '' }),
    node('div', {}, [node('strong', { text: T('在這裡也開啟通知？', 'Notices here too?') }), node('span', { text: T(`你的 Orbit Pass 開啟了通知，${APPS[s.app].short} 在這台裝置還需要允許一次。`, `Your Orbit Pass has notices on; ${APPS[s.app].short} on this device needs allowing once.`) })]),
    node('button', { class: 'q-banner-go', type: 'button', text: T('允許', 'Allow') }),
    node('button', { class: 'q-banner-x', type: 'button', 'aria-label': T('關閉', 'Close'), text: '×' })
  ]);
  writeStore('orbit.notify.offered', String(Date.now()));
  const gone = noticeLife(el);
  el.querySelector('.q-banner-x').addEventListener('click', () => (savePrefs({ ...notifyPrefs(), quiet: true }, s), gone()));
  el.querySelector('.q-banner-go').addEventListener('click', async () => {
    gone();
    const p = await Notification.requestPermission().catch(() => 'denied');
    if (p === 'granted') enablePush(s, true);
  });
  document.body.append(el);
  bannerEl = el;
}

// How long a quiet banner stays (quietTip): brief, so 不再顯示 is never the only way out.
export const TIP_FOR = 5_000;


// A quiet banner that asks for one thing (Orbit recommended, a passkey):
// its mark, a line, a go button and 不再顯示 under the words. Brief (Jay
// 2026-11-14: one that hangs on pushes people to 不再顯示): gone by itself
// after TIP_FOR, at once on a scroll or a tap elsewhere; a touch on it gives
// it TIP_FOR more. Answers the banner, or nothing when another is up.
export const QUIET_TIP_FOR = TIP_FOR;
export function quietTip({ accent = '', mark = null, label = '', title, line, go, never = '', onGo = () => {}, onNever = () => {}, cls = '' }) {
  // (Never in a showcase demo, window.__DEMO: nobody's account is there to ask.)
  // (Nor over a guide that's running, coach.mjs: it holds the screen till it ends.)
  if (typeof document === 'undefined' || !document.body || bannerEl?.isConnected || globalThis.__DEMO || document.querySelector('.q-coach')) return null;
  const acts = [node('button', { class: 'q-banner-go', type: 'button', text: go }), never ? node('button', { class: 'q-orbit-tip-never', type: 'button', text: never }) : null];
  const el = node('div', { class: `q-banner q-banner-ask q-orbit-tip ${cls}`.trim(), role: 'dialog', 'aria-label': label || title, style: accent ? `--q-accent:${accent}` : '' }, [
    mark,
    node('div', {}, [node('strong', { text: title }), node('span', { text: line }), node('p', { class: 'q-orbit-tip-acts' }, acts.filter(Boolean))])
  ]);
  const gone = noticeLife(el);
  el.querySelector('.q-orbit-tip-never')?.addEventListener('click', () => (gone(), onNever()));
  el.querySelector('.q-banner-go').addEventListener('click', () => (gone(), onGo()));
  document.body.append(el);
  bannerEl = el;
  return el;
}

// Every notice's life, the same for all (Jay 2026-11-14: "unify… all can be
// swiped off, all stay the same amount of time"): TIP_FOR on screen, a touch
// on it gives it TIP_FOR more; a swipe up takes it away (11-14: up only), as does
// a scroll or a tap elsewhere. Answers its gone(); `onGone(how)` after
// ('swipe', 'time', 'away' or 'tap').
export function noticeLife(el, { onGone = () => {} } = {}) {
  let timer = 0;
  let done = false;
  let start = null;
  el.dataset.qSwiped = '';
  const outside = event => !el.contains(event.target) && gone('away');
  const off = () => {
    clearTimeout(timer);
    removeEventListener('scroll', away, true);
    removeEventListener('pointerdown', outside, true);
  };
  function gone(how = 'tap') {
    if (done) return;
    done = true;
    off();
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
    onGone(how);
  }
  const away = () => gone('away');
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => gone('time'), TIP_FOR);
  };
  const move = (dx, dy) => {
    el.style.setProperty('--q-dx', `${dx}px`);
    el.style.setProperty('--q-dy', `${dy}px`);
  };
  el.addEventListener('pointerdown', e => {
    wait();
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  el.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    // (Up only, as a phone's own banners: never held and moved about. Jay 11-14.)
    const dy = Math.min(0, e.clientY - start.y);
    if (dy > -6) return;
    el.classList.add('q-drag');
    move(0, dy);
  });
  const end = e => {
    if (!start || (e && e.pointerId !== start.id)) return;
    const dx = parseFloat(el.style.getPropertyValue('--q-dx')) || 0;
    const dy = parseFloat(el.style.getPropertyValue('--q-dy')) || 0;
    start = null;
    el.classList.remove('q-drag');
    if (dy < -30) {
      // (A swipe isn't a tap: the click that follows it is let go.)
      el.dataset.qSwiped = '1';
      move(0, -160);
      gone('swipe');
      return;
    }
    if (dx || dy) el.dataset.qSwiped = '1';
    move(0, 0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => {
    if (el.dataset.qSwiped !== '1') return;
    el.dataset.qSwiped = '';
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  addEventListener('scroll', away, { capture: true, passive: true });
  addEventListener('pointerdown', outside, true);
  wait();
  return gone;
}

// Orbit's window's own folder: /app/, or an Orbit's own path on Android (/app/o/<id>/, kit orbit-mine.mjs ownPath).
function orbitPath() {
  try {
    return /^\/app\/o\/[^/]+\//.exec(globalThis.top.location.pathname)?.[0] || '/app/';
  } catch {
    return '/app/';
  }
}

// A switch: role=switch, aria-checked.
function toggle(on, label, onchange) {
  const b = node('button', { class: 'q-switch', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label });
  b.addEventListener('click', async () => {
    // (Felt by switchGlide, as every switch is.)
    const next = b.getAttribute('aria-checked') !== 'true';
    const ok = await onchange(next);
    if (ok !== false) b.setAttribute('aria-checked', String(next));
  });
  return b;
}

// The account sheet's notices: system notices for the pass (on, off, or
// not allowed yet by this phone), then 每個 App 的通知, folded: every kind
// of notice with what it is and its own switch, this app's first. All of
// them follow the pass to every app and device. Rows for the 通知 group.
function notifyRows(s, note) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const supported = 'Notification' in globalThis;
  const state = () => {
    if (!supported) return notifyPrefs().on ? T('已開啟；這個瀏覽器收不到', 'On; this browser can’t show them') : T('這個瀏覽器不支援', 'Not supported here');
    if (Notification.permission === 'denied') return T('已封鎖，到設定打開', 'Blocked in Settings');
    if (notifyOn()) return T('每個 App、每台裝置', 'Every app, every device');
    if (notifyPrefs().on) return T('這台還沒允許：點開關', 'Not allowed here yet: tap');
    return T('關閉', 'Off');
  };
  const sub = node('small', { text: state() });
  const master = node('div', { class: 'q-cell' }, [
    // Notifications' own red tile, as iOS's Settings draws it (no emoji).
    node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-red)', html: icons.bell }),
    node('span', { class: 'q-cell-text' }, [node('span', { text: T('系統通知', 'System notices') }), sub]),
    supported
      ? toggle(notifyOn(), T('系統通知', 'System notices'), async on => {
          if (!on) {
            setNotifyOn(false, s);
            sub.textContent = state();
            schedulePush(s, []);
            return true;
          }
          const p = await Notification.requestPermission().catch(() => 'denied');
          if (p === 'granted') {
            setNotifyOn(true, s);
            enablePush(s, true);
          } else note.textContent = T('請到系統設定允許通知。', 'Allow notifications in system settings.');
          sub.textContent = state();
          return p === 'granted';
        })
      : null
  ]);
  // This app's kinds first, then the rest.
  // (Then 聯絡 Orbit's, the one group that's no app's: NOTICE_KINDS.pass.)
  const order = [...[s.app, ...Object.keys(NOTICE_KINDS).filter(a => a !== s.app)].filter(a => NOTICE_KINDS[a] && APPS[a]), 'pass'];
  const all = order.flatMap(app => NOTICE_KINDS[app].map(([kind]) => [app, kind]));
  const count = node('span', { class: 'q-cell-value num' });
  const paintCount = () => {
    const on = all.filter(([a, k]) => kindOn(a, k)).length;
    count.textContent = on === all.length ? T('全部開啟', 'All on') : T(`${on} 項開啟`, `${on} on`);
  };
  paintCount();
  const appMark = app => node('img', { src: app === 'pass' ? orbitMarkSrc() : `data:image/svg+xml,${encodeURIComponent(appIcon(app, { crisp: true }))}`, alt: '', width: 20, height: 20 });
  const groupName = app => (app === 'pass' ? T('聯絡 Orbit', 'Contact Orbit') : APPS[app].short);
  const kinds = node(
    'div',
    { class: 'q-notice-kinds', hidden: true },
    order.map(app =>
      node('div', { class: 'q-notice-group' }, [
        node('p', { class: 'q-notice-app' }, [appMark(app), document.createTextNode(groupName(app)), toggle(kindOn(app), T(`${groupName(app)} 的通知`, `${groupName(app)} notices`), on => void (setAppNotices(app, on, s), paintCount()))]),
        ...NOTICE_KINDS[app].map(([kind, zh, e, dzh, de]) =>
          node('div', { class: 'q-notice-row' }, [
            node('div', { class: 'q-notice-text' }, [node('strong', { text: T(zh, e) }), node('small', { class: 'q-notice-sub', text: T(dzh, de) })]),
            toggle(kindOn(app, kind), T(zh, e), on => void (setKind(app, kind, on, s), paintCount()))
          ])
        )
      ])
    )
  );
  const fold = node('button', { class: 'q-cell chevron q-fold', type: 'button', 'aria-expanded': 'false' }, [node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-red)', html: icons.list }), node('span', { class: 'q-cell-text' }, [node('span', { text: T('App 通知', 'App notices') })]), count]);
  fold.addEventListener('click', () => {
    kinds.hidden = !kinds.hidden;
    fold.setAttribute('aria-expanded', String(!kinds.hidden));
  });
  // A retained app can still have its Pass open when another app edits it.
  kinds.refreshPrefs = () => {
    master.querySelector('[role=switch]')?.setAttribute('aria-checked', String(notifyOn()));
    sub.textContent = state();
    [...kinds.children].forEach((group, i) => {
      const app = order[i];
      group.querySelectorAll('[role=switch]').forEach((control, j) =>
        control.setAttribute('aria-checked', String(kindOn(app, j ? NOTICE_KINDS[app][j - 1][0] : 'all'))));
    });
    paintCount();
  };
  return [master, fold, kinds];
}

// ---- Links out of Orbit ---------------------------------------------------------------------
// (Jay 2026-11-10: "link opened from the add to home screen app … directly to
// safari app instead of a pop up?", then "sometimes I want the quick view but
// only safari app has my extensions … you decide how it works across the
// app".) On an iPhone or iPad, a Home Screen app opens another site in iOS's
// quick view, a sheet over the app. One switch on the Pass sheet (打開連結,
// following the pass to every app and device) sends them to the Safari app
// itself instead: `x-safari-https://`, the address iOS hands to Safari. The
// quick view stays the default. Links that open another app (Maps, 高鐵's
// T Express: `opensApp`) are left to iOS either way. YouTube's go to the
// YouTube app by its own address (youtube://…: `youtubeApp`), and to the web
// page when the app doesn't open within 1.5 s (Jay 2026-12-14: "it doesn't
// open the YouTube app anymore": iOS's own hand-off failed in a Home Screen
// app). Everything outside a Home Screen app (a browser tab, a computer) is iOS's.
// Every app's links follow it without a line of their own: the page's taps
// on an <a> are read here; a link opened by code goes through `openLink`.
const LINKS_KEY = 'orbit.links.v1';
export const inHomeApp = () => typeof navigator !== 'undefined' && navigator.standalone === true;
export function linkPrefs() {
  const v = readJson(LINKS_KEY, null);
  return { way: v?.way === 'safari' ? 'safari' : 'quick', t: Number(v?.t) || 0 };
}
export const linkWay = () => linkPrefs().way;
export function setLinkWay(way, s = null) {
  const v = { way: way === 'safari' ? 'safari' : 'quick', t: Date.now() };
  writeStore(LINKS_KEY, JSON.stringify(v));
  s?.write?.({ wallet: { settings: { links: { value: v.way, t: v.t } } } })?.catch?.(() => {});
  return v.way;
}
// The pass's choice, when newer than this device's.
export function adoptLinkWay(wallet) {
  const held = wallet?.settings?.links;
  if (!held?.value || !(Number(held.t) > linkPrefs().t)) return false;
  writeStore(LINKS_KEY, JSON.stringify({ way: held.value === 'safari' ? 'safari' : 'quick', t: Number(held.t) }));
  return true;
}
const APP_LINKS = [/^tv\.apple\.com$/, /(^|\.)youtube\.com$/, /^youtu\.be$/, /^(apps|maps|music|podcasts|books)\.apple\.com$/, /^maps\.google\.[a-z.]+$/, /^maps\.app\.goo\.gl$/, /(^|\.)thsrc\.com\.tw$/, /(^|\.)eltaott\.tv$/];
export function opensApp(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return false;
  }
  return APP_LINKS.some(r => r.test(u.hostname)) || (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && /^\/maps(\/|$)/.test(u.pathname));
}
// The YouTube app's own address for a YouTube page ('' for any other).
export function youtubeApp(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return '';
  }
  if (!/^https?:$/.test(u.protocol)) return '';
  if (u.hostname === 'youtu.be' && u.pathname.length > 1) return `youtube://www.youtube.com/watch?v=${u.pathname.slice(1)}${u.search ? `&${u.search.slice(1)}` : ''}`;
  return /(^|\.)youtube\.com$/.test(u.hostname) ? `youtube://www.youtube.com${u.pathname}${u.search}` : '';
}
// The address a tap on `href` goes to in a Home Screen app: the YouTube app's for
// YouTube; Safari's own for another site, when the person chose Safari; else `href` as it is.
export function linkHref(href, { home = inHomeApp(), way = linkWay(), here = typeof location !== 'undefined' ? location.origin : '' } = {}) {
  if (home && youtubeApp(href)) return youtubeApp(href);
  if (!home || way !== 'safari' || !/^https?:\/\//i.test(href || '') || opensApp(href)) return href;
  try {
    if (new URL(href).origin === here) return href;
  } catch {
    return href;
  }
  return `x-safari-${href}`;
}
// The window a page outside goes from: Orbit's own when this app is held in
// it (kit suite.mjs host), so Safari's address opens from the window itself.
function outer() {
  try {
    return globalThis.top !== globalThis && globalThis.top.location.origin === location.origin ? globalThis.top : globalThis;
  } catch {
    return globalThis;
  }
}
// Away to `to` from the window the page is held in; an app's address that
// doesn't open it (the page still in front 1.5 s on) falls back to the web page
// `href`, Safari's own when chosen.
const APP_WAIT = 1500;
function leave(to, href) {
  const win = outer();
  win.location.href = to;
  if (!to.startsWith('youtube://')) return;
  let away = false;
  const hidden = () => document.visibilityState === 'hidden' && (away = true);
  document.addEventListener('visibilitychange', hidden);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', hidden);
    if (!away && document.visibilityState !== 'hidden') win.location.href = linkWay() === 'safari' ? `x-safari-${href}` : href;
  }, APP_WAIT);
}
// A link opened by code (a tap's own handler): the way the person chose.
export function openLink(href) {
  const to = linkHref(href);
  if (to !== href) {
    leave(to, href);
    return null;
  }
  return globalThis.open?.(href, '_blank', 'noopener') ?? null;
}
// Every <a> tapped anywhere in the app (its own handler first: a read counted).
if (typeof document !== 'undefined' && !document.__orbitLinks) {
  document.__orbitLinks = true;
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.('a[href]');
    if (!a || a.hasAttribute('download') || a.hasAttribute('data-q-quick')) return;
    const to = linkHref(a.href);
    if (to === a.href) {
      // (Held in Orbit's window: another site opens over it, never inside an app's frame.)
      if (outer() === globalThis || (a.target && a.target !== '_self') || !/^https?:/i.test(a.href) || new URL(a.href).origin === location.origin) return;
      e.preventDefault();
      globalThis.open(a.href, '_blank', 'noopener');
      return;
    }
    e.preventDefault();
    leave(to, a.href);
  });
}
// The shared 開發版 (Jay 12-26: one, any branch deployed to it by hand) for every app and Orbit's home, on every
// device signed in to this Pass (Jay 12-18: "使用開發版就是套用到所有app所有裝置"): kept in the Pass, copied to
// each device (kit orbit-mine.mjs). Offered only while something is on it (sharedDev); else 目前沒有開發版,
// and a device still on one that ended can go back to 穩定版.
function releaseRow(s) {
  if (!releaseWindow()) return null;
  const T = (zh, en) => s.lang === 'en' ? en : zh;
  const title = T('搶先試用', 'Try early');
  const icon = () => node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-indigo)', html: icons.grid });
  const row = node('div', { class: 'q-cell' }, [icon(), node('span', { class: 'q-cell-text' }, [node('span', { text: title }), node('small', { role: 'status', text: devOn() ? T('正在檢查版本…', 'Checking availability…') : T('目前沒有開發版', 'There is currently no dev version') })])]);
  sharedDev().then(dev => {
    if (!dev && !devOn()) return;
    row.replaceChildren(...releaseChoice(s, dev?.name || TRIAL, title));
  });
  return row;
}
function releaseChoice(s, name, title) {
  const T = (zh, en) => s.lang === 'en' ? en : zh;
  const stable = T('穩定版', 'Stable');
  // What's on it by the name it was deployed with, no number.
  const preview = T(name.zh, name.en);
  const sub = node('small', { role: 'status', text: T('套用到此通行證的所有 App 和所有裝置', 'Applies to every app on every device with this Pass') });
  const choice = node('select', { 'aria-label': title, 'data-release': 'all', style: {
    font: 'inherit', maxWidth: '100%', minHeight: '44px', color: 'var(--q-label)', background: 'var(--q-fill-3)', border: 'none', borderRadius: '12px', paddingInline: '10px'
  } }, [['', stable], ['on', preview]].map(([value, text]) => node('option', { value, text })));
  // (A build withdrawn or merged reads plain 穩定版, Jay 12-17: its choice goes with it.)
  choice.value = devOn() ? 'on' : '';
  const previous = choice.value;
  choice.addEventListener('change', async () => {
    const on = choice.value === 'on';
    choice.disabled = true;
    try {
      const busy = T('請先在各 App 儲存或完成編輯', 'Finish editing or saving in open apps first');
      if (syncingPrefs) await syncingPrefs;
      if (releaseBusy(releaseWindow())) { sub.textContent = busy; return; }
      if (!await ask({
        lang: s.lang, icon: 'grid', tint: 'var(--q-indigo)',
        title: T(`切換到${on ? preview : stable}？`, `Switch to ${on ? preview : stable}?`),
        body: T(`所有 App 都會切換，你登入此通行證的其他裝置下次打開時也會。Orbit 會重新載入，播放會暫停。${on ? '這一輪併入穩定版後會自動回到穩定版，下一輪要再打開。' : ''}`, `Every app switches, and so do your other devices with this Pass the next time they open. Orbit will reload. Playback will stop.${on ? ' Once this round is merged into Stable you go back to Stable; turn the next round on again.' : ''}`),
        ok: T('儲存並重新載入', 'Save and reload')
      })) return;
      sub.textContent = T('正在檢查版本…', 'Checking availability…');
      const result = await changeRelease(on, () => choice.isConnected && choice.closest('dialog')?.open, async name => {
        const patch = settingPatch(PASS_KEY, name);
        patch.settings[PASS_KEY].t = Math.max(patch.settings[PASS_KEY].t, (Number(s.wallet?.settings?.[PASS_KEY]?.t) || 0) + 1);
        await s.write({ wallet: patch });
        return patch.settings[PASS_KEY].t;
      });
      if (result === 'ok') return;
      sub.textContent = result === 'busy' ? busy : result === 'storage' ? T('無法儲存設定', 'Couldn’t save the setting') : result === 'account' ? T('請重新開啟 Orbit Pass', 'Reopen Orbit Pass') : T('目前無法使用這個版本', 'This build is unavailable');
    } finally { choice.disabled = false; choice.value = previous; }
  });
  return [
    node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-indigo)', html: icons.grid }),
    node('span', { class: 'q-cell-text' }, [node('span', { text: title }), choice, sub])
  ];
}

// The Pass sheet's row: the switch, with what it does now.
function linkRows(s) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const say = () => (linkWay() === 'safari' ? T('在 Safari App 打開', 'Open in the Safari app') : T('在 App 裡快速檢視', 'A quick view in the app'));
  const sub = node('small', { text: say() });
  return node('div', { class: 'q-cell' }, [
    node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-blue)', html: icons.compass }),
    node('span', { class: 'q-cell-text' }, [node('span', { text: T('用 Safari 開連結', 'Links in Safari') }), sub]),
    toggle(linkWay() === 'safari', T('連結用 Safari App 打開', 'Open links in the Safari app'), on => {
      setLinkWay(on ? 'safari' : 'quick', s);
      sub.textContent = say();
      return true;
    })
  ]);
}

// ---- Usage counts (usage.mjs): the switch and the one-time note ----------------
// (Jay 2026-11-14: collect what helps, with a policy.) Counts with no id;
// what and why: /privacy/. On unless turned off here, following the pass.
export const PRIVACY_URL = `${HOME}/privacy/`;
export const TERMS_URL = `${HOME}/terms/`;
// (Over the app, never in its place: a Home Screen app has no back button.)
// (In a sheet over the app, never a new window: a home-screen app has no back button, Jay 11-14.)
function openPolicy(s, url = PRIVACY_URL) {
  const en = s?.lang === 'en';
  const frame = node('iframe', { class: 'q-policy-frame', src: `${url}?lang=${en ? 'en' : 'zh'}`, title: en ? 'Privacy policy and terms' : '隱私權政策與使用條款' });
  frame.style.cssText = 'display:block;width:100%;height:calc(100dvh - 140px);border:0;background:transparent';
  sheet({ title: en ? 'Privacy and terms' : '隱私權與條款', body: [frame], detent: 'large', cls: 'q-policy-sheet', closeLabel: en ? 'Close' : '關閉' });
}
function usageRows(s) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const gpc = globalThis.navigator?.globalPrivacyControl === true;
  const say = () => (gpc ? T('瀏覽器要求不追蹤：不傳送', 'Your browser asks not to: none sent') : usageOn() ? T('匿名的次數，不知道你是誰', 'Anonymous, never who you are') : T('關閉', 'Off'));
  const sub = node('small', { text: say() });
  return [
    node('div', { class: 'q-cell' }, [
      node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-gray)', html: icons.chart }),
      node('span', { class: 'q-cell-text' }, [node('span', { text: T('使用統計', 'Usage stats') }), sub]),
      gpc
        ? null
        : toggle(usageOn(), T('使用統計', 'Usage stats'), on => {
            setUsageOn(on, s);
            sub.textContent = say();
            return true;
          })
    ].filter(Boolean)),
    cell({ icon: icons.shield, tint: 'var(--q-green)', title: T('隱私權政策與使用條款', 'Privacy policy and terms'), chevron: true, onClick: () => openPolicy(s) })
  ];
}
// Once on a device, a moment after an app opens: what's counted and the
// policy (a quiet banner, as Orbit's others). Off is in Orbit Pass › 隱私,
// not on the banner (Jay 2026-11-14).
// Once for the account too (Jay 11-14: "only show once for a account"):
// kept in its settings, so another device or a home-screen app with its own
// storage doesn't show it again.
export function usageNotice(s) {
  if (typeof document === 'undefined' || usageNoticeSeen() || s?.wallet?.settings?.usageSeen12?.value || !usageOn() || globalThis.navigator?.webdriver || installCovered) return;
  if (covered() || document.visibilityState === 'hidden' || bannerEl?.isConnected) return;
  const T = (zh, e) => (s?.lang === 'en' ? e : zh);
  const shown = quietTip({
    mark: node('span', { class: 'q-tip-mark', html: icons.chart || icons.ai || '' }),
    label: T('使用統計', 'Usage stats'),
    title: T('匿名使用統計', 'Anonymous usage stats'),
    line: T('Orbit 只記哪些功能、聯盟和主題被打開，快不快，有沒有出錯，不知道你是誰。', 'Orbit counts which features, leagues and topics open, how fast and what breaks, never who you are.'),
    go: T('隱私權政策', 'Privacy policy'),
    onGo: () => openPolicy(s)
  });
  if (!shown) return;
  markUsageNotice();
  if (s?.wallet) s.write?.({ wallet: settingPatch('usageSeen12', 'yes') }).catch(() => {});
}

// Where a notice's tap points (its #hash), in the open page: a new hash as
// any link, the same one told again (hashchange), so the app opens that
// game, pin or tab even when its sheet was closed since. Another app's
// address (or another page) is navigated to.
export function goNotice(url) {
  if (typeof location === 'undefined') return;
  let to;
  try {
    to = new URL(url, location.href);
  } catch {
    return;
  }
  // (Held in Orbit's window: the app it's for shown there, at that place.)
  let host = null;
  try {
    // (A frame's host, or Orbit's window itself: its worker takes every app's pushes.)
    host = (globalThis.parent !== globalThis ? globalThis.parent.ORBIT_HOST : null) || globalThis.ORBIT_HOST || null;
  } catch {}
  if (host?.open && to.origin === location.origin) return void host.open(`${to.pathname}${to.search}${to.hash}`);
  // (A page's address only, never a script's.)
  if (!/^https?:$/.test(to.protocol)) return;
  if (to.origin !== location.origin || to.pathname !== location.pathname) return void location.assign(to.href);
  if (to.hash && to.hash !== location.hash) return void (location.hash = to.hash);
  if (to.hash) globalThis.dispatchEvent?.(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }));
}
const shown = new Set();
export async function notify(s, { title, body = '', tag = '', hash = '', kind = '' }) {
  if (!kindOn(s.app, kind)) return;
  const key = `${s.app}:${tag || title}`;
  if (tag && shown.has(key)) return;
  if (tag) shown.add(key);
  // One the Worker sends (or already sent) this device as a phone notice
  // (schedulePush, push on here): no banner on top of it.
  if (tag && notifyOn() && readStore(`orbit.push.sub.${s.app}`) && pushedHere(s.app, key)) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') return queueBanner(s, { title, body, hash });
  if (!notifyOn()) return;
  const options = { body, tag: key, icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url: `${APPS[s.app].path}${hash ? `#${hash}` : ''}` } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) return void (await reg.showNotification(title, options));
    const n = new Notification(title, options);
    n.onclick = () => {
      globalThis.focus?.();
      if (hash) goNotice(`#${hash}`);
      n.close();
    };
  } catch {}
}
// Notices that come together (the first sign-in on a device, catching up
// after a while away) are one banner: the first, and how many more.
let bannerQueue = null;
function queueBanner(s, notice) {
  if (bannerQueue) return void bannerQueue.push(notice);
  bannerQueue = [notice];
  setTimeout(() => {
    const list = bannerQueue;
    bannerQueue = null;
    if (list.length === 1) return banner(s, list[0]);
    const zh = (s.lang || detectLang()) !== 'en';
    banner(s, { title: list[0].title, body: zh ? `還有 ${list.length - 1} 則通知` : `and ${list.length - 1} more`, hash: list[0].hash, more: list.slice(1) });
  }, 700);
}
let bannerEl = null;
function banner(s, { title, body, hash, more = [] }) {
  bannerEl?.remove();
  const el = node('div', { class: 'q-banner', role: 'status', style: `--q-accent:${APPS[s.app].color}` }, [
    node('img', { src: './favicon.svg', alt: '' }),
    node('div', {}, [node('strong', { text: title }), body ? node('span', { text: body }) : null])
  ]);
  const gone = noticeLife(el);
  let open = false;
  el.addEventListener('click', () => {
    // A grouped banner: the first tap lists them all, the next closes it.
    if (more.length && !open) {
      open = true;
      el.classList.add('open');
      el.append(node('ul', { class: 'q-banner-more' }, more.map(n => node('li', {}, [node('strong', { text: n.title }), n.body ? node('span', { text: n.body }) : null]))));
      return;
    }
    if (hash) goNotice(`#${hash}`);
    gone();
  });
  document.body.append(el);
  bannerEl = el;
}

// ---- Shell: installed-only on phones, and always the newest version ------------------------

// Whether to ask the phone where it is now: iOS is asked unprompted once
// per app (`key`, the app's own note that it asked), never at every open,
// return or tick; a phone that would ask again (iOS's 允許一次, 下次詢問, a
// grant that lapsed) is left alone and the app uses the last place it
// kept, until the person taps to locate (`force`). 'yes' | 'no' | 'denied'.
// (Transit asked at every open and every minute; Weather once.)
export async function mayLocate(key, { force = false } = {}) {
  let state = 'unknown';
  try {
    state = (await navigator.permissions?.query({ name: 'geolocation' }))?.state || 'unknown';
  } catch {}
  if (state === 'denied') return 'denied';
  if (state === 'granted') return 'yes';
  if (!force && readStore(key) === '1') return 'no';
  writeStore(key, '1');
  return 'yes';
}
// Orbit, every app in one home-screen app (suite.mjs; its page is /app/):
// true in its window only. On an iPhone or iPad each home-screen app has its
// own storage, so Orbit's mark there is enough; elsewhere (Android, a
// computer) apps of one site share storage, so only the window's own
// sessionStorage says it (set by /app/, kept across the window's pages).
// The page loaded again from the start; inside Orbit's window the window
// itself (same site, its frame host's page), so every app in it starts over.
function startOver() {
  try {
    const up = globalThis.parent;
    if (up && up !== globalThis && up.ORBIT_HOST) return void up.location.reload();
  } catch {}
  location.reload();
}
export function inSuite() {
  try {
    if (globalThis.sessionStorage?.getItem('orbit.suite') === '1') return true;
    if (isIOS() && isStandalone() && Boolean(globalThis.localStorage?.getItem('orbit.suite.v1'))) return true;
    // (A computer's browser: every app's page is Orbit's, its apps beside it, Jay 11-15; never a tool's browser.)
    return typeof document !== 'undefined' && globalThis.top === globalThis && !isPhoneOrTablet() && !globalThis.navigator?.webdriver;
  } catch {
    return false;
  }
}
export function isStandalone() {
  return Boolean(globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.matchMedia?.('(display-mode: fullscreen)').matches || globalThis.navigator?.standalone);
}
export function isPhoneOrTablet() {
  const ua = globalThis.navigator?.userAgent || '';
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return true;
  return /Macintosh/.test(ua) && (globalThis.navigator?.maxTouchPoints || 0) > 1;
}
const isIOS = () => /iPhone|iPad|iPod/i.test(globalThis.navigator?.userAgent || '') || (/Macintosh/.test(globalThis.navigator?.userAgent || '') && (globalThis.navigator?.maxTouchPoints || 0) > 1);
// Apps whose links open in their own browser, which can't add to the home
// screen (named so the page can say where you are).
const IN_APPS = [
  [/\bLine\//i, 'LINE'],
  [/Instagram/i, 'Instagram'],
  [/Barcelona/i, 'Threads'],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'],
  [/MicroMessenger/i, 'WeChat'],
  [/Messenger|MESSENGER/, 'Messenger'],
  [/KAKAOTALK/i, 'KakaoTalk'],
  [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
  [/Discord/i, 'Discord'],
  [/; wv\)/, '']
];
const inAppName = (ua = globalThis.navigator?.userAgent || '') => IN_APPS.find(([re]) => re.test(ua))?.[1];
// On phones and tablets the apps run from the home screen only, every one
// of them: opened from another app or a link in Safari, it asks to be added
// too (a hand-over no longer lets it run in the browser). Returns true when
// it covered the page (the app shouldn't start).
let installCovered = false;
// Chrome on Android offers its own install (an app, not a bookmark): kept
// from the moment the kit loads, shown as a button on the gate.
let installPrompt = null;
let installButton = null;
globalThis.addEventListener?.('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  if (installButton) installButton.hidden = false;
});
// The app this home-screen window was opened as (kept for the window only):
// another app opened from inside it (the Pass's 打開, a link) loads in the
// same window, still "standalone", and must be added and opened on its own too.
// iPhone only: Android keeps each app's pages in its own window already, and
// moves a tab with its sessionStorage (Chrome → the new app's window), so the
// key there named the app it came from and the new app never opened.
const WINDOW_APP = 'orbit.window';
function windowApp(app) {
  try {
    const was = sessionStorage.getItem(WINDOW_APP);
    if (was && APPS[was]) return was;
    sessionStorage.setItem(WINDOW_APP, app);
  } catch {}
  return app;
}
// How this phone adds an app to its home screen: which browser, which
// version (Safari 26 hides Share behind ⋯), or another app's browser that
// has to hand the page to a real one first.
export function installWay(ua = globalThis.navigator?.userAgent || '', touch = globalThis.navigator?.maxTouchPoints || 0) {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  const android = /Android/i.test(ua);
  if (!ios && !android) return { way: 'computer' };
  const app = inAppName(ua);
  if (app != null) return { way: app === 'LINE' ? 'line' : ios ? 'inapp-ios' : 'inapp-android', app };
  if (ios) {
    const ipad = /iPad/.test(ua) || /Macintosh/.test(ua);
    if (/CriOS/.test(ua)) return { way: 'ios-chrome' };
    if (/FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave|GSA\//.test(ua) || !/Safari\//.test(ua)) return { way: 'ios-other' };
    const v26 = Number(/Version\/(\d+)/.exec(ua)?.[1] || 0) >= 26;
    return { way: ipad ? 'ipad-safari' : v26 ? 'ios-safari-26' : 'ios-safari', v26 };
  }
  if (/SamsungBrowser/.test(ua)) return { way: 'samsung' };
  if (/Chrome\//.test(ua) && !/EdgA|OPR\/|Firefox|YaBrowser|MiuiBrowser|HeyTapBrowser|VivoBrowser|UCBrowser|DuckDuckGo|HuaweiBrowser/.test(ua)) return { way: 'android-chrome' };
  return { way: 'android-other' };
}
// The buttons the steps name, drawn as the browser draws them ({share} in a
// step's text).
const GLYPHS = {
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H6.5a1.5 1.5 0 0 0-1.5 1.5v7a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-2"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  dots: '<circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  kebab: '<circle cx="12" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
  menu: '<path d="M5 7h14M5 12h14M5 17h14"/>',
  // (Safari's page menu, at the left of its address field on a newer iOS 26: a piece and two lines.)
  page: '<rect x="4" y="4.5" width="7" height="5" rx="1.2" fill="currentColor" stroke="none"/><path d="M4 14h15M4 19h11"/>'
};
const glyph = (name, cls = 'q-glyph') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[name]}</svg>`;
// What each way says: a picture of where the first tap is (`spot` on a
// phone, the `tap` button drawn there), the button the page offers itself
// (`act`), a line saying why (`lede`) and the steps.
export function installSteps({ way, app, v26 } = {}, name = 'Orbit', en = false) {
  const open = en ? `Open ${name} from its new icon on your home screen.` : `從主畫面的新圖示打開 ${name}。`;
  const addSheet = v26
    ? en
      ? 'Leave “Open as Web App” on, then tap “Add”.'
      : '「打開為網頁 App」保持開啟，再點「加入」。'
    : en
      ? 'Tap “Add” at the top right.'
      : '點右上角的「加入」。';
  const pickAdd = en ? 'Scroll down and tap “Add to Home Screen” {add}. Not there? Tap “View More” first.' : '往下滑，點「加入主畫面」{add}。沒看到就先點「檢視更多」。';
  const where = en ? (app ? `You’re in ${app}’s own browser, which can’t add apps.` : 'You’re in another app’s browser, which can’t add apps.') : app ? `你在 ${app} 的內建瀏覽器裡，這裡不能加入主畫面。` : '你在其他 App 的內建瀏覽器裡，這裡不能加入主畫面。';
  switch (way) {
    case 'ios-safari':
      return { spot: 'bottom', tap: 'share', steps: en ? ['Tap Share {share} in the middle of the bar at the bottom.', pickAdd, addSheet, open] : ['點下方工具列中間的分享鍵 {share}。', pickAdd, addSheet, open] };
    // (Newer iOS 26: the page menu {page} at the address field's left, no ⋯ beside it, Jay 11-15; the first 26 had ⋯ at its right.)
    case 'ios-safari-26':
      return { spot: 'bottom-left', tap: 'page', steps: en ? ['Tap {page} at the left of the address bar (or {dots} at its right), then “Share” {share}.', pickAdd, addSheet, open] : ['點網址列左邊的 {page}（或右邊的 {dots}），再點「分享」{share}。', pickAdd, addSheet, open] };
    case 'ipad-safari':
      return { spot: 'top-right', tap: 'share', steps: en ? ['Tap Share {share} at the top right.', pickAdd, addSheet, open] : ['點右上角的分享鍵 {share}。', pickAdd, addSheet, open] };
    case 'ios-chrome':
      return { spot: 'top-right', tap: 'share', steps: en ? ['Tap Share {share} at the right of the address bar.', pickAdd, addSheet, open] : ['點網址列右邊的分享鍵 {share}。', pickAdd, addSheet, open] };
    case 'ios-other':
      return {
        act: 'copy',
        lede: en ? 'This browser can’t add apps to the home screen. Use Safari.' : '這個瀏覽器不能加入主畫面，請改用 Safari。',
        steps: en
          ? ['Tap “Copy the link” above.', 'Open Safari and paste the link into the address bar.', 'Safari then shows the steps to add it.']
          : ['點上面的「複製連結」。', '打開 Safari，把連結貼到網址列。', 'Safari 會接著告訴你怎麼加入主畫面。']
      };
    case 'line':
      return {
        act: 'browser',
        lede: where,
        steps: en
          ? ['Tap “Open in browser” above.', 'Nothing happened? Tap {dots} or {share} in LINE and choose to open it in your browser.', 'The browser then shows the steps to add it.']
          : ['點上面的「用瀏覽器打開」。', '沒有反應的話，點 LINE 畫面上的 {dots} 或 {share}，選「用瀏覽器開啟」。', '瀏覽器會接著告訴你怎麼加入主畫面。']
      };
    case 'inapp-ios':
      return {
        spot: 'top-right',
        tap: 'dots',
        act: 'copy',
        lede: where,
        steps: en
          ? ['Tap {dots} at the top right (or {share} at the bottom).', 'Choose “Open in Safari” (or “Open in browser”).', 'Can’t find it? Tap “Copy the link” above and paste it into Safari.', 'Safari then shows the steps to add it.']
          : ['點右上角的 {dots}（或下方的 {share}）。', '選「在 Safari 中開啟」或「用瀏覽器開啟」。', '找不到的話，點上面的「複製連結」，貼到 Safari。', 'Safari 會接著告訴你怎麼加入主畫面。']
      };
    case 'inapp-android':
      return {
        act: 'chrome',
        lede: where,
        steps: en
          ? ['Tap “Open in Chrome” above.', 'Nothing happened? Tap {kebab} at the top right and choose “Open in browser”.', 'Chrome then shows the steps to add it.']
          : ['點上面的「用 Chrome 打開」。', '沒有反應的話，點右上角的 {kebab}，選「用瀏覽器開啟」。', 'Chrome 會接著告訴你怎麼加入主畫面。']
      };
    case 'samsung':
      return {
        spot: 'bottom-right',
        tap: 'menu',
        steps: en ? ['Tap {menu} at the bottom right.', 'Tap “Add page to”, then “Home screen”.', 'Tap “Add”.', open] : ['點右下角的 {menu}。', '點「新增頁面至」，再點「主螢幕」。', '點「新增」。', open]
      };
    case 'android-other':
      return {
        act: 'chrome',
        lede: en ? 'Chrome adds it best.' : '用 Chrome 加入最穩定。',
        steps: en
          ? ['Tap “Open in Chrome” above.', 'Chrome then shows the steps to add it.', 'No Chrome? Find “Add to Home screen” or “Install” in this browser’s menu {kebab}.']
          : ['點上面的「用 Chrome 打開」。', 'Chrome 會接著告訴你怎麼加入主畫面。', '沒有 Chrome 的話，在這個瀏覽器的選單 {kebab} 找「加到主畫面」或「安裝」。']
      };
    default:
      return {
        spot: 'top-right',
        tap: 'kebab',
        steps: en
          ? ['Tap {kebab} at the top right of Chrome.', 'Tap “Install app” or “Add to Home screen” {add}.', 'Choose “Install”, not “Create shortcut”.', open]
          : ['點 Chrome 右上角的 {kebab}。', '點「安裝應用程式」或「加到主畫面」{add}。', '選「安裝」，不要選「建立捷徑」。', open]
      };
  }
}
// A step's text with its buttons drawn in.
const stepItem = text =>
  node('li', {
    html: text
      .replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
      // (kept on one line with the character before and the stop after it)
      .replace(/(\S?)\s?\{(\w+)\}([。，、）.,)]?)/g, (_, a, g, z) => `<span class="q-keep">${a}<span class="q-key">${glyph(g)}</span>${z}</span>`)
  });
// Where the first tap is: a phone, its browser bar at the top or the
// bottom, and the button there, ringed.
function tapPicture(spot, tap) {
  const top = spot === 'top-right';
  const x = spot === 'bottom' ? 60 : spot === 'bottom-left' ? 30 : 92;
  const y = top ? 36 : 176;
  const bar = top ? '<rect x="18" y="24" width="84" height="24" rx="8" class="q-tap-bar"/>' : '<rect x="18" y="164" width="84" height="24" rx="8" class="q-tap-bar"/>';
  const lines = [64, 82, 100, 118, 136].map((ly, i) => `<rect x="28" y="${top ? ly : ly - 34}" width="${[64, 48, 58, 40, 52][i]}" height="7" rx="3.5" class="q-tap-line"/>`).join('');
  return node('figure', {
    class: 'q-tap',
    'aria-hidden': 'true',
    html: `<svg viewBox="0 0 120 210" width="120" height="210"><rect x="8" y="4" width="104" height="202" rx="22" class="q-tap-phone"/>${bar}${lines}<circle cx="${x}" cy="${y}" r="17" class="q-tap-ring"/><g transform="translate(${x - 11} ${y - 11}) scale(0.9167)" class="q-tap-key">${GLYPHS[tap]}</g></svg>`
  });
}
export function installGate(app, lang = detectLang(), as = null) {
  if (!isPhoneOrTablet()) return false;
  if (isStandalone()) {
    // (Orbit's own window holds every app: none asks to be opened from its own icon.)
    if (!isIOS() || as || inSuite()) return false;
    const home = windowApp(app);
    return home === app ? false : insideGate(app, home, lang);
  }
  if (installCovered) return true;
  installCovered = true;
  // A separate app's link in a phone's browser (Jay 2026-11-14): it's added
  // as a one-app Orbit now (its own name and icon, setup to change them),
  // never on its own. Apps already on a home screen on their own still open
  // as they always did (isStandalone, above).
  if (!as && APPS[app] && typeof location !== 'undefined') {
    location.replace(startOf(encodeSetup({ apps: [app], id: newId() })));
    return true;
  }
  // Installed from this page (Chrome moves the tab into the app's window
  // without loading it again): start for real.
  globalThis.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', e => e.matches && location.reload());
  const en = lang === 'en';
  const name = as?.name || appName(app);
  const how = installWay();
  const { spot, tap, act, lede, steps } = installSteps(how, name, en);
  const url = location.href.split('#')[0];
  let action = null;
  if (act === 'copy') action = copyButton(url, en);
  // LINE opens a link in the phone's browser when it asks to; Android
  // hands an intent:// link to Chrome (or the link to any browser).
  else if (act === 'browser') action = node('a', { class: 'q-btn primary block', href: `${url}${url.includes('?') ? '&' : '?'}openExternalBrowser=1`, text: en ? 'Open in browser' : '用瀏覽器打開' });
  else if (act === 'chrome') action = node('a', { class: 'q-btn primary block', href: `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`, text: en ? 'Open in Chrome' : '用 Chrome 打開' });
  // Chrome on Android offers its own install: one tap when it's ready.
  else if (!isIOS())
    action = installButton = node('button', {
      class: 'q-btn primary block',
      type: 'button',
      hidden: !installPrompt,
      text: en ? `Install ${name}` : `安裝 ${name}`,
      onclick: async () => {
        const ask = installPrompt;
        if (!ask) return;
        installPrompt = null;
        installButton.hidden = true;
        ask.prompt();
        try {
          await ask.userChoice;
        } catch {}
      }
    });
  // Chrome's "Add to home screen" asks Install or Create shortcut; a
  // shortcut opens in the browser, so it lands on this page again.
  const already = en
    ? `Already added? Open ${name} from its home-screen icon, not from a link or the browser.${how.way === 'android-chrome' || how.way === 'samsung' ? ' If the icon brings you back here, it was added as a shortcut: remove it and add it again with “Install”.' : ''}`
    : `已經加入了？請從主畫面的圖示打開 ${name}，不要從連結或瀏覽器打開。${how.way === 'android-chrome' || how.way === 'samsung' ? '圖示打開又回到這一頁，表示加成了捷徑：刪掉它，重新加入並選「安裝」。' : ''}`;
  const gate = node('dialog', { class: 'q-gate q-install', 'aria-modal': 'true', style: `--q-accent:${as?.color || APPS[app].color}` }, [
    node('div', { class: 'q-gate-box' }, [
      node('img', { class: 'q-gate-icon', src: as?.icon || './favicon.svg', alt: '', width: '72', height: '72' }),
      node('p', { class: 'q-gate-brand', text: 'ORBIT' }),
      node('h1', { class: 'q-gate-title', text: en ? `Add ${name} to your home screen` : `把 ${name} 加入主畫面` }),
      lede ? node('p', { class: 'q-gate-lede', text: lede }) : null,
      action,
      // (Orbit's own: its setup, before it's added. Optional: the steps work as they are.)
      as?.more || null,
      spot ? tapPicture(spot, tap) : null,
      node('ol', { class: 'q-steps q-install-steps' }, steps.map(stepItem)),
      node('p', { class: 'q-gate-note', text: already })
    ])
  ]);
  keepOnTop(gate);
  document.documentElement.classList.add('q-signing-in');
  document.getElementById('loading')?.setAttribute('hidden', '');
  return true;
}
function copyButton(url, en, primary = true) {
  const copy = node('button', {
    class: primary ? 'q-btn primary block' : 'q-btn',
    type: 'button',
    text: en ? 'Copy the link' : '複製連結',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = en ? 'Copied ✓' : '已複製 ✓';
      } catch {}
    }
  });
  return copy;
}

// An app opened inside another app's home-screen window (the owner,
// 2026-10-23: it ran there unguarded; iPhone only, see windowApp): open it
// from its own icon, added from Safari first; a way back to the app this
// window belongs to.
function insideGate(app, home, lang) {
  if (installCovered) return true;
  installCovered = true;
  const en = lang === 'en';
  const name = appName(app);
  const url = homeOf(app);
  const steps = en
    ? ['Tap “Copy the link”.', 'Open Safari and paste it into the address bar.', 'Tap Share {share}, then “Add to Home Screen” {add}.', `From then on, open ${name} from its own icon.`]
    : ['點「複製連結」。', '打開 Safari，把連結貼到網址列。', '點分享鍵 {share}，再點「加入主畫面」{add}。', `之後從它自己的圖示打開 ${name}。`];
  const gate = node('dialog', { class: 'q-gate q-install', 'aria-modal': 'true', style: `--q-accent:${APPS[app].color}` }, [
    node('div', { class: 'q-gate-box' }, [
      node('img', { class: 'q-gate-icon', src: './favicon.svg', alt: '', width: '72', height: '72' }),
      node('p', { class: 'q-gate-brand', text: 'ORBIT' }),
      node('h1', { class: 'q-gate-title', text: en ? `Open ${name} from its icon` : `從主畫面打開 ${name}` }),
      node('p', { class: 'q-gate-lede', text: en ? `Every Orbit app opens from its own icon, so ${name} can’t open inside ${appName(home)}.` : `每個 Orbit App 都從自己的圖示打開，${name} 不能在 ${appName(home)} 裡面開。` }),
      node('p', { class: 'q-qr-url', text: url.replace(/^https:\/\//, '') }),
      copyButton(url, en, false),
      node('ol', { class: 'q-steps q-install-steps' }, steps.map(stepItem)),
      node('a', { class: 'q-btn primary block', href: appUrl(home) }, [document.createTextNode(en ? `Back to ${APPS[home].short || appName(home)}` : `回到 ${APPS[home].short || appName(home)}`)])
    ])
  ]);
  keepOnTop(gate);
  document.documentElement.classList.add('q-signing-in');
  document.getElementById('loading')?.setAttribute('hidden', '');
  return true;
}

// Gone with phones-only (2026-10-31: every app runs on every screen). Kept
// as a no-op only for an installed Class from before then, which still
// imports it: a missing export would stop that page before it could update.
export const phoneOnlyGate = () => false;

// Keeps every open Orbit page on the latest deploy, at once, whatever the
// person is doing (the owner's rule: an update never waits for a sheet to
// close or a relaunch). version.json is read as soon as the kit loads (this
// module starts the watch itself from the page's build-version, before the
// app's own start has finished), every `every` ms, whenever the page comes
// back into view, gets focus or comes online, and as soon as any other open
// Orbit page has found an update (a BroadcastChannel). A newer deploy is put
// in place straight away: the place on the page kept (rememberPlace), the new
// page loaded (cached files kept: each file's address is its content's, so
// only what changed downloads again). A reload that came back on the
// old page (GitHub's CDN a moment behind the deploy) is tried again a few
// seconds later, not left for the next launch.
// The kit, loaded from one place for every app (kit/loader.html), has its
// own version. kitLatest() notes the newest one for the next page load
// and each file's hash (orbit.kit and orbit.kitFiles, which the loader
// reads) and says whether this page runs an older one: 'kit:<version>', or
// null when it's current. The first version seen on a device is only noted:
// that page already runs the latest (or the hashes its deploy baked in).
const KIT = () => globalThis.ORBIT_KIT;
async function kitLatest() {
  const kit = KIT();
  if (!kit?.base) return null;
  try {
    // (Asked of the server every time, as the watch's own: a 304 when nothing changed.)
    const res = await fetch(`${kit.base}version.json`, { cache: 'no-cache' });
    const got = res.ok ? await res.json() : null;
    const latest = got?.version;
    if (!latest) return null;
    if (readStore('orbit.kit') !== latest) writeStore('orbit.kit', latest);
    const files = got.files ? JSON.stringify({ version: latest, files: got.files }) : null;
    if (files && readStore('orbit.kitFiles') !== files) writeStore('orbit.kitFiles', files);
    if (latest === kit.version) return null;
    if (!kit.version || kit.noted === false) {
      kit.version = latest;
      kit.noted = true;
      return null;
    }
    return `kit:${latest}`;
  } catch {
    return null;
  }
}

// Whether a newer version's files are all on the phone, so the page can be
// swapped for it (watchUpdates): each fetched through the service worker,
// which checks it against its hash and keeps it. Swapping first left the new
// page to fetch them itself: right after a deploy GitHub's CDN can still
// answer with the old files for a while, so the new page got refused files
// and sat on its loading screen (or opened half-styled) until the app was
// closed and opened again. Now the page in use just runs on until the update
// is all there, and the swap opens it from the phone at once. Only what the
// page loaded is asked: the kit's files at their new hashes (orbit.kitFiles,
// just noted by kitLatest), and a new deploy's page with every file it names
// (unchanged ones are an instant answer from the service worker).
async function updateReady(latest) {
  if (typeof fetch === 'undefined') return true;
  try {
    const urls = new Set();
    const kit = KIT();
    const noted = JSON.parse(readStore('orbit.kitFiles') || 'null')?.files;
    if (kit?.base && noted) {
      const base = new URL(kit.base, location.href).href;
      const used = new Set(['boot.js', 'orbit.css']);
      for (const r of performance.getEntriesByType?.('resource') || []) if (r.name.startsWith(base)) used.add(r.name.slice(base.length).split('?')[0]);
      for (const name of used) if (noted[name]) urls.add(`${base}${name}?v=${noted[name]}`);
    }
    if (!latest.startsWith('kit:')) {
      const res = await fetch(location.pathname, { cache: 'no-cache', credentials: 'same-origin' });
      const page = res.ok ? await res.text() : '';
      // (The CDN still on the old page: not yet.)
      if (/<meta name="build-version" content="([^"]*)"/.exec(page)?.[1] !== latest) return false;
      for (const m of page.matchAll(/(?:src|href)="(\.[^"]+\?v=[0-9a-f]{12})"/g)) urls.add(new URL(m[1], location.href).href);
    }
    // (No service worker in charge, the first opening or a browser without one: checked here.)
    const checked = Boolean(navigator.serviceWorker?.controller);
    const sure = async (u, r) => {
      if (!r.ok) return false;
      const want = new URL(u).searchParams.get('v');
      if (checked || !/^[0-9a-f]{12}$/.test(want) || !crypto?.subtle) return true;
      const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()));
      return [...d.slice(0, 6)].map(b => b.toString(16).padStart(2, '0')).join('') === want;
    };
    const got = await Promise.all([...urls].map(u => fetch(u, { credentials: 'same-origin', cache: checked ? 'default' : 'no-cache' }).then(r => sure(u, r), () => false)));
    return got.every(Boolean);
  } catch {
    return false;
  }
}

// Whether the app may lift its loading screen: once boot.js's first update
// check has answered, true; false when that check is reloading the page onto
// a newer deploy (the app then shows nothing, so a person never sees the old
// screen swapped out). Waited for 0.8 s at most: version.json is a round
// trip on every opening (1-2 s on a phone's link, up to 7 s on a bad one,
// with the kept app ready long before); one later than that is the watch's.
export async function updateChecked(max = 800) {
  const boot = globalThis.__bootCheck;
  if (!boot?.then) return true;
  const r = await Promise.race([boot.catch(() => 'watch'), new Promise(done => setTimeout(() => done('late'), max))]);
  return r !== 'boot';
}

// Sound playing (an app's <audio> or <video>, on the page or not): an update waits for it to stop,
// never cutting the music off (Beats in the background, back on the screen). Each element is noted as it
// plays; the music paused or ended, the next check updates.
const media = new Set();
if (typeof HTMLMediaElement !== 'undefined') {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    media.add(this);
    return play.apply(this, args);
  };
}
export function sounding() {
  for (const m of media) if (m.paused || m.ended) media.delete(m);
  if (media.size) return true;
  try {
    return globalThis.navigator?.mediaSession?.playbackState === 'playing';
  } catch {
    return false;
  }
}

// Away this long, coming back to the app is an opening: a newer version on the phone is shown then.
const AWAY_MS = 5 * 60_000;
// Back from that long away, a newer version found in the first seconds, before
// the person touches anything, is still the opening: shown then too (the page
// asks only once it's back, so one deployed while it was away was found just
// after, and the old version stayed until the next time away, 2026-11-12).
const BACK_MS = 4_000;
let watching = null;
// (Every minute while the app is on screen: every 15 s, an app left open asked for 2 files 480 times
// an hour, 12-22. An update found still downloads behind the screen long before AWAY_MS, and each
// opening, return and focus looks at once anyway.)
export function watchUpdates({ current, key, every = 60_000 } = {}) {
  if (!current || current === 'dev' || typeof document === 'undefined') return;
  // Started already (by the kit itself, or an earlier call): one watch a page.
  if (watching) return;
  watching = { current, key };
  let checking = false;
  let retry = 0;
  let notReady = 0;
  // A version whose files are all on the phone, waiting for the person to
  // look away; when the page last went out of sight (null: in sight since).
  let ready = null;
  let awaySince = null;
  // (Back after AWAY_MS: when, until the person touches the page.)
  let backAt = 0;
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) globalThis.addEventListener?.(type, () => (backAt = 0), { capture: true, passive: true });
  const channel = globalThis.BroadcastChannel ? new BroadcastChannel('orbit-updates') : null;
  async function apply(latest) {
    // (Music playing: not now. The check every few seconds, or the next opening, updates once it stops.)
    if (sounding()) return;
    // (Out of sight: never. All the apps share one site, so one app finding
    // a new kit told every other app, and Beats playing in the background
    // reloaded and stopped (2026-10-21). Coming back on screen checks at once.)
    if (document.visibilityState === 'hidden') return;
    // The same deploy tried again at most 6 times in the session, 5 s apart.
    const flag = `${key || 'orbit'}.reloadedTo`;
    const [was, tries = 0, at = 0] = String(sessionStorage.getItem(flag) || '').split('|');
    const n = was === latest ? Number(tries) || 0 : 0;
    if (n >= 6) return;
    const wait = n ? 5_000 - (Date.now() - Number(at)) : 0;
    if (wait > 0) {
      clearTimeout(retry);
      retry = setTimeout(() => check(true), wait + 50);
      return;
    }
    // (All on the phone already: waiting for the person to look away.)
    if (ready === latest) return void (swapNow() && swap(latest, n));
    // The new version's files on the phone first; until they are, this page
    // runs on and looks again (each look a little later, up to half a minute).
    if (!(await updateReady(latest))) {
      clearTimeout(retry);
      retry = setTimeout(() => check(true), (notReady = Math.min(30_000, notReady ? notReady * 2 : 5_000)));
      return;
    }
    notReady = 0;
    // On the phone: shown when the person isn't looking at this page, never
    // swapped in front of them (Jay 2026-11-06). The next opening has it
    // anyway (the service worker keeps the new page, and every file it
    // names is kept now); a page left open swaps as the person comes back
    // to it after AWAY_MS (to them, the app opening again).
    ready = latest;
    if (!swapNow()) return;
    swap(latest, n);
  }
  function swapNow() {
    const opening = (awaySince != null && Date.now() - awaySince >= AWAY_MS) || (backAt && Date.now() - backAt < BACK_MS);
    return document.visibilityState !== 'hidden' && Boolean(opening) && !sounding();
  }
  async function swap(latest, n) {
    const flag = `${key || 'orbit'}.reloadedTo`;
    sessionStorage.setItem(flag, `${latest}|${n + 1}|${Date.now()}`);
    rememberPlace();
    // (Leaving: what the page still had on the way fails as the page goes, and says nothing of the network.)
    globalThis.__bootUpdating = true;
    // (Shown as the app opening: the cover up while the new page comes from the phone.)
    const box = document.getElementById('loading');
    if (box) {
      box.classList.remove('q-lift');
      box.hidden = false;
    }
    // Only the kit changed: the same page again, its loader now on the new
    // kit (the app's own files are still current).
    if (latest.startsWith('kit:')) {
      try {
        sessionStorage.setItem('orbit.updating', JSON.stringify({ how: 'watch-kit', at: Date.now(), path: location.pathname }));
      } catch {}
      return location.reload();
    }
    // (The files kept on the phone stay: every one is kept under its own
    // hash, so the new page asks only for the ones that changed. They were
    // all dropped here, and every update downloaded the whole app again.)
    // (Its service worker checked for a newer one first, a second at most: a
    // connection left hanging held the swap, and the app with it.)
    const reg = await Promise.race([navigator.serviceWorker?.getRegistration?.(location.pathname), new Promise(done => setTimeout(done, 1000))]).catch(() => null);
    await Promise.race([reg?.update?.(), new Promise(done => setTimeout(done, 1000))]).catch(() => {});
    try {
      sessionStorage.setItem('orbit.updating', JSON.stringify({ how: 'watch', at: Date.now(), path: location.pathname }));
    } catch {}
    location.replace(`${location.pathname}?v=${encodeURIComponent(latest)}${location.hash}`);
  }
  // An opening asks once: boot.js has just asked (window.__bootChecked), and
  // the page's first check, its pageshow and its focus come within seconds.
  let lastAt = globalThis.__bootChecked || 0;
  // (The newer version this page has told the others of: each one told once. Every look that found
  // it told them again, and each page told looked at once and told back: two of Orbit's frames
  // asked for version.json six times a second, from a kit deploy until the one in sight swapped
  // (12-22, tools/speed.mjs keep).)
  let told = null;
  async function check(force = false) {
    if (checking || (!force && Date.now() - lastAt < 3000)) return;
    checking = true;
    lastAt = Date.now();
    try {
      // (Checked with the server each time, never a copy the browser kept,
      // and answered "not changed" (a 304, no body) when it's the same: each
      // check downloaded both files whole, the kit's every hash among them,
      // about 1 KB every 15 s while an app was open, 270 KB an hour.)
      const [res, kitNew] = await Promise.all([fetch('./version.json', { cache: 'no-cache' }), kitLatest()]);
      const appNew = res.ok ? (await res.json())?.version : null;
      const latest = appNew && appNew !== current ? appNew : kitNew;
      if (!latest) return;
      if (latest !== told) {
        told = latest;
        channel?.postMessage({ update: key || location.pathname });
      }
      await apply(latest);
    } catch {
    } finally {
      checking = false;
    }
  }
  // boot.js's first look: a newer deploy it found with the app already on screen
  // (or a version it couldn't read) is looked for again at once.
  // (A newer one found as the app opens is downloaded once its first screen
  // is up: before, it shared a slow link with what that screen reads.)
  const boot = globalThis.__bootCheck;
  const settled = () =>
    new Promise(done => {
      const box = document.getElementById('loading');
      const t0 = Date.now();
      const look = () => (!box || box.hidden || Date.now() - t0 > 20_000 ? setTimeout(done, 2000) : setTimeout(look, 250));
      look();
    });
  if (boot?.then) boot.then(r => r !== 'boot' && r !== 'none' && settled().then(() => check(true)), () => settled().then(() => check(true)));
  else check();
  // (Told by another page: looked for by a page in sight only. One out of sight never swaps, and
  // looks as soon as it's back.)
  channel?.addEventListener('message', () => document.visibilityState !== 'hidden' && check(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      awaySince = Date.now();
      return;
    }
    // Back after a while with a newer version on the phone: it opens now.
    if (ready && swapNow()) {
      const [was, tries = 0] = String(sessionStorage.getItem(`${key || 'orbit'}.reloadedTo`) || '').split('|');
      return void swap(ready, was === ready ? Number(tries) || 0 : 0);
    }
    backAt = awaySince != null && Date.now() - awaySince >= AWAY_MS ? Date.now() : 0;
    awaySince = null;
    check(Boolean(backAt));
  });
  globalThis.addEventListener?.('focus', () => check());
  globalThis.addEventListener?.('online', () => check(true));
  globalThis.addEventListener?.('pageshow', () => check());
  // A part of the app that didn't load (a screen's module the CDN answered with another version): a newer deploy looked for at once.
  globalThis.addEventListener?.('unhandledrejection', e => /import|module/i.test(String(e?.reason?.message || e?.reason || '')) && check(true));
  // (Not while the app is out of sight: coming back asks at once.)
  setInterval(() => document.visibilityState !== 'hidden' && check(), every);
}
// Every app's page starts the watch as the kit loads: its build-version, the
// same one it passes to watchUpdates later (that call then finds it running).
if (typeof document !== 'undefined' && typeof location !== 'undefined') {
  const current = document.querySelector('meta[name="build-version"]')?.content;
  if (current) watchUpdates({ current, key: `orbit.page:${location.pathname}` });
  // Back from an update's reload: the scroll put back once the app lifts its loading screen, in every app.
  const box = document.getElementById('loading');
  // How long the new page took to show, noted in the 除錯紀錄 (an opening
  // stuck after an update is told apart from a slow connection by this).
  let updating = null;
  try {
    updating = JSON.parse(sessionStorage.getItem('orbit.updating') || 'null');
    sessionStorage.removeItem('orbit.updating');
  } catch {}
  if (box && updating?.path === location.pathname && Date.now() - updating.at < 120_000 && typeof MutationObserver !== 'undefined') {
    const t0 = updating.at;
    const shown = () => {
      if (!box.hidden || box.classList.contains('q-boot-hold')) return false;
      rec('update', { how: updating.how, ms: Date.now() - t0, page: Math.round(performance.now()), sw: Boolean(navigator.serviceWorker?.controller) });
      return true;
    };
    const look = new MutationObserver(() => shown() && look.disconnect());
    look.observe(box, { attributes: true, attributeFilter: ['hidden', 'class'] });
  }
  let placed = false;
  try {
    placed = Boolean(sessionStorage.getItem('orbit.place'));
  } catch {}
  if (box && placed && typeof MutationObserver !== 'undefined') {
    const seen = new MutationObserver(() => {
      if (!box.hidden) return;
      seen.disconnect();
      restorePlace();
    });
    seen.observe(box, { attributes: true, attributeFilter: ['hidden'] });
  }
}

// Strips that scroll sideways (chips, tabs, dates) keep their place when
// the app redraws them: a redraw replaces the strip with a new one at the
// start, which threw the person back to the first chip after every tap. The
// kit notes where each strip was scrolled (by the nearest element with an
// id, its class and its place among its likes) by the item first in view
// (its text, and how far into view), and after any redraw puts a fresh
// strip back at that same item, unless the app placed it itself. A strip
// redrawn with other items (a sport's season days in place of the month,
// another league's rounds) has no such item and is left where the app put
// it: a pixel offset carried over landed months away. A newly chosen
// chip (aria-pressed / aria-selected / .active / .on) is brought into view,
// the one the person scrolled away from never pulled back. Every app,
// every strip, nothing to call.
function keepStrips() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || globalThis.__orbitStrips) return;
  globalThis.__orbitStrips = true;
  const kept = new Map();
  const host = el => el.parentElement?.closest('[id]') || document.body;
  const classOf = el => (typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(c => !/^(is-|on$|active$|open$|stuck$)/.test(c)).sort().join('.') : '');
  // Its likes found by the browser's own class match (a tag alone was every
  // div in the page, its classes split and sorted, on every redraw: 30–50 ms
  // a tap on a Mac, more on a phone), then the exact classes compared.
  const likes = (h, tag, cls) => [...h.querySelectorAll(cls ? `${tag}.${cls.split('.').map(c => CSS.escape(c)).join('.')}` : tag)].filter(x => classOf(x) === cls);
  // (Worked out once for a strip: a scroll asks for it at every frame.)
  const sigs = new WeakMap();
  const signature = el => {
    if (sigs.has(el)) return sigs.get(el);
    const h = host(el);
    const cls = classOf(el);
    const index = likes(h, el.tagName, cls).indexOf(el);
    const sig = { key: `${h.id || 'body'}|${el.tagName}|${cls}|${index}`, hostId: h.id || '', tag: el.tagName, cls, index };
    sigs.set(el, sig);
    return sig;
  };
  const sideways = el => el instanceof Element && el.scrollWidth > el.clientWidth + 2;
  const note = el => {
    if (!sideways(el)) return;
    const sig = signature(el);
    // The chip chosen then too: the same one still chosen after a redraw is
    // never pulled back into view (the person scrolled away from it).
    kept.set(sig.key, { ...sig, ...anchorOf(el), pick: el.querySelector(chosen)?.textContent ?? null, el });
  };
  // The item first in view: its text and how far it sits from the strip's left edge.
  const anchorOf = el => {
    const box = el.getBoundingClientRect();
    const item = [...el.children].find(c => c.getBoundingClientRect().right > box.left + 1);
    return item ? { text: item.textContent, at: item.getBoundingClientRect().left - box.left } : { text: null, at: 0 };
  };
  document.addEventListener('scroll', e => note(e.target), true);
  // A tap on a chip counts as where the strip was, even never scrolled.
  document.addEventListener('pointerdown', e => {
    for (let el = e.target instanceof Element ? e.target : null; el && el !== document.body; el = el.parentElement) if (sideways(el)) return note(el);
  }, true);
  const chosen = '[aria-pressed="true"], [aria-selected="true"], [aria-current="true"], [aria-current="page"], .active, .on, .selected';
  let queued = false;
  const restore = () => {
    queued = false;
    // (Every strip measured first, then every one scrolled: a measure after a
    // scroll lays the page out again, which was most of a league switch's
    // freeze in Sports on a phone.)
    const moves = [];
    for (const k of kept.values()) {
      // The strip still in the page: not redrawn, nothing to do (and nothing measured).
      if (k.el?.isConnected) continue;
      const h = k.hostId ? document.getElementById(k.hostId) : document.body;
      if (!h) continue;
      const el = likes(h, k.tag, k.cls)[k.index];
      if (!el || el.__orbitKept === k || !sideways(el)) continue;
      el.__orbitKept = k;
      k.el = el;
      if (el.scrollLeft !== 0) continue;
      const item = k.text == null ? null : [...el.children].find(c => c.textContent === k.text);
      if (!item) continue;
      const b = el.getBoundingClientRect();
      let by = item.getBoundingClientRect().left - b.left - k.at;
      const pick = el.querySelector(chosen);
      if (pick && pick.textContent !== k.pick) {
        // (Where the newly chosen chip lands after that scroll.)
        const a = pick.getBoundingClientRect();
        const left = a.left - by;
        const right = a.right - by;
        if (left < b.left || right > b.right) by += left < b.left ? left - b.left - 12 : right - b.right + 12;
      }
      moves.push([el, by]);
    }
    for (const [el, by] of moves) el.scrollLeft += by;
  };
  // Right after the redraw (before it's painted), so the strip never shows at its start.
  new MutationObserver(() => {
    if (queued || !kept.size) return;
    queued = true;
    restore();
  }).observe(document.documentElement, { childList: true, subtree: true });
}
keepStrips();

// A field takes the keys where it shows (Jay 2026-11-11: "I often need to
// click on a typing field then close it then open it again to have a
// perfect focus"). iOS places its caret, and slides the screen to show the
// field, from where the field is the moment it's focused, and doesn't follow
// it as it moves after (a movement is drawn, not laid out). A sheet slides up
// for 0.42 s, and its field was focused on the way (the apps focus it a frame
// or 50 ms after opening): still low on the screen or under it, so iOS slid
// the screen for a field it took to be under the keys, the caret stayed where
// the field had been, and only a second try was right. So a field about to
// take the keys, by a tap or by the code, first lands what carries it: any
// movement still running on it or a box around it (a sheet's slide, a
// card's pop, a sheet's detent) ends at once. (Fading is no movement: left.)
// The other half is the apps': iOS raises the keys only for a focus made in
// the tap itself, so a sheet opened to be typed in focuses its field at once,
// never a frame or a timer later (that left a field marked as typed in with
// no keys, and a tap on it often brought none either).
const MOVES = /^(transform|translate|scale|rotate|top|bottom|left|right|inset|margin|height|max-height|width)/;
export const typingField = el =>
  Boolean(el && el.nodeType === 1 && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) && !/^(checkbox|radio|range|button|submit|reset|color|file|hidden|image)$/.test(el.type) && !el.readOnly && !el.disabled);
// (What moves: a keyframe or a transition that changes where the box is; never one without end.)
export const moving = a => {
  if (a?.playState !== 'running' || a.effect?.getComputedTiming?.().endTime === Infinity) return false;
  if (a.transitionProperty) return MOVES.test(a.transitionProperty.replace(/^-webkit-/, ''));
  const frames = a.effect?.getKeyframes?.() || [];
  return frames.some(f => Object.keys(f).some(k => MOVES.test(k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`))));
};
export function landField(el) {
  for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
    for (const a of p.getAnimations?.() || []) {
      if (!moving(a)) continue;
      try {
        a.finish();
      } catch {}
    }
  }
}
function landBeforeTyping() {
  if (typeof document === 'undefined' || typeof HTMLElement === 'undefined' || globalThis.__orbitLand) return;
  globalThis.__orbitLand = true;
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) {
    if (typingField(this)) landField(this);
    return focus.apply(this, a);
  };
  // (A finger on a field in a sheet still sliding: landed before the tap focuses it.)
  document.addEventListener('pointerdown', e => typingField(e.target) && landField(e.target), true);
  document.addEventListener('focusin', e => typingField(e.target) && landField(e.target), true);
}
landBeforeTyping();

// The on-screen keyboard, in every app, nothing to call. iOS lays the
// keyboard over the page without shrinking it, then slides the whole screen
// up to show the field: a sheet's foot and its fields went under the keys,
// a search at the top was pushed off the screen. The kit follows the visible
// part of the screen (visualViewport) and writes it as CSS variables on
// <html>: --q-kb (how much the keys cover at the foot), --q-vvh (the height
// still seen); .q-kb while the keys are up. orbit.css keeps an open sheet to
// its field (its hero and .q-kb-hide parts wait behind the keys) and runs it
// under the keys with its button right above them (proven on an iPhone
// 2026-10-23), hides the tab bar, and
// anything marked .q-kb-dock (a bar that belongs on top of the keys) sits
// there, as does a bar fixed at the foot holding the field (.q-kb-docked).
// A focused field is brought into view inside its own scroller, and the
// screen's slide put back when it only hid the top. A home-screen app on a
// newer iOS shrinks the page instead (innerHeight drops with the keys, the
// visible part no smaller than it): the keys are seen by the page's height
// against its height before typing, at the same width, so the tab bar still
// waits behind them and the composer still rides on them (--q-kb stays the
// part the keys cover, 0 there, since the page's foot is already on them).
function watchKeyboard() {
  const vv = globalThis.visualViewport;
  if (typeof document === 'undefined' || !vv || globalThis.__orbitKeyboard) return;
  globalThis.__orbitKeyboard = true;
  const root = document.documentElement;
  let frame = 0;
  // Held in Orbit's window (kit suite.mjs): the frame keeps its size while the
  // keys are up (shrunk to the room above them, it was wider than tall and an
  // app drew its phone-on-its-side layout, Money's 記一筆 in half its width:
  // Jay 11-15), and its own visible part never changes; how far the keys
  // reach up the frame is read from Orbit's window instead: the frame's foot
  // less the foot of what Orbit's window shows.
  const hostFrame = () => {
    try {
      return globalThis.frameElement && globalThis.top !== globalThis && globalThis.top.location.origin === location.origin && globalThis.top.visualViewport ? globalThis.frameElement : null;
    } catch {
      return null;
    }
  };
  const inFrame = () => Boolean(hostFrame());
  const keysCover = () => {
    const f = hostFrame();
    const tv = globalThis.top.visualViewport;
    return Math.max(0, Math.round(f.getBoundingClientRect().bottom - (tv.offsetTop + tv.height)));
  };
  const keysNow = () => (inFrame() ? keysCover() : Math.max(0, Math.round(globalThis.innerHeight - vv.height)));
  // The page's height before any typing, at this width (an iPhone turned resets it).
  let full = 0, fullW = 0;
  const typing = () => {
    const el = document.activeElement;
    return Boolean(el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) && !/^(checkbox|radio|range|button|submit|color|file)$/.test(el.type));
  };
  const apply = () => {
    frame = 0;
    const now = typing();
    if (fullW !== globalThis.innerWidth) ((fullW = globalThis.innerWidth), (full = 0));
    full = now ? Math.max(full, globalThis.innerHeight) : globalThis.innerHeight;
    const shrunk = full ? full - globalThis.innerHeight : 0;
    // The keys' own height, and what they cover at the foot once iOS's slide
    // (vv.offsetTop) is put back, as lift() does. (Less the slide, read
    // mid-slide and held, a sheet stayed 126px low with its button under the
    // keys: Jay 2026-10-23, 選擇玩法.) In Orbit's frame, how far the keys
    // reach up the frame, read from Orbit's window (keysCover).
    const keys = keysNow();
    const up = (keys > 80 || shrunk > 80) && now;
    // Held while the same field is typed in: iOS's slide moves as the page
    // answers it, and a sheet lifted by each new reading moved, iOS slid
    // again, and the screen flickered (Jay 2026-10-21, an iPad on its side:
    // the sign-in and Play's stake). Read again for another field, or keys
    // that really changed height (more than 60px).
    const el = document.activeElement;
    if (!up) held = null;
    else if (!held || held.el !== el || Math.abs(held.keys - keys) > 60) held = { el, keys, vvh: Math.round(inFrame() ? globalThis.innerHeight - keys : vv.height), lift: true, backs: 0 };
    else if (inFrame() && Math.abs(held.keys - keys) > 2) {
      // In Orbit's frame the keys are followed to the pixel: the frame never
      // moves for them, so nothing here makes iOS slide again. (Held, keys
      // that changed by less than 60 px, the emoji keys, the suggestions row,
      // another language's, left the sheet's field that far off them, or
      // under them: Jay 11-17, "it still leaves a gap sometimes".)
      // (And the field brought above them again: taller keys left a sheet's field under its foot.)
      Object.assign(held, { keys, vvh: Math.round(globalThis.innerHeight - keys), foot: null, settles: 0, lift: true });
    }
    if (held && held.foot == null) held.foot = keysFoot();
    root.style.setProperty('--q-kb', `${held ? held.keys : 0}px`);
    root.style.setProperty('--q-kb-foot', `${held ? held.foot : 0}px`);
    root.style.setProperty('--q-vvh', `${held ? held.vvh : Math.round(vv.height)}px`);
    root.classList.toggle('q-kb', up);
    // The keys gone, the foot left behind: iOS 26 can keep the frame that
    // fixed bars sit in where the keys had it (the page's height still
    // shrunk, or the visible part still slid down: WebKit 297779), and the
    // tab bar and what floats on it hang mid-screen over the page while it
    // scrolls under and past them (Jay 2026-10-29, Transit 我的: the trip
    // bar and the tabs over 釘選). --q-foot-gap is how far that frame's foot
    // is above the screen's; orbit.css moves the foot's bars down by it.
    // (Only right after the keys were up, and only what the visible part
    // shows: measured against the whole screen, an installed app whose page
    // starts under the status bar read that bar as a gap, and coming back to
    // the app the tab bar was pushed off the foot, Jay 2026-10-29.)
    if (up) keysWere = true;
    const gap = up || !keysWere ? 0 : footGap();
    if (!up && !gap) keysWere = false;
    if (gap && !wasGap) unstick();
    wasGap = gap > 0;
    root.style.setProperty('--q-foot-gap', `${gap}px`);
    root.classList.toggle('q-foot-stuck', gap > 0);
    for (const d of document.querySelectorAll('.q-kb-docked')) if (!up || !d.contains(document.activeElement)) d.classList.remove('q-kb-docked');
    // (Lifted once per field and keys, never on the scrolls and resizes it causes itself.)
    if (held?.lift) {
      held.lift = false;
      lift(el, held.keys);
    } else if (held && vv.offsetTop > 1 && held.backs < 3 && el.closest?.('dialog[open]')) {
      // (A slide iOS makes later, under a sheet's field: put back too, a few times at most, never a tug of war.)
      held.backs++;
      unslide();
    }
  };
  // (How far the keys' top is above the page's own foot: iOS's slide of the page (offsetTop) counted, so a bar fixed at the foot lands on the keys, never above them or under.)
  const keysFoot = () => (inFrame() ? keysCover() : Math.max(0, Math.round(globalThis.innerHeight - vv.height - vv.offsetTop)));
  const unslide = () => globalThis.scrollTo?.(globalThis.scrollX, Math.max(0, globalThis.scrollY - vv.offsetTop));
  // (The screen's foot: what the visible part reaches.)
  const footGap = () => {
    const gap = Math.round(vv.offsetTop + vv.height - globalThis.innerHeight);
    // (A few px is rounding; more than half the screen is not this.)
    return gap > 8 && gap < globalThis.innerHeight ? gap : 0;
  };
  // (Asked once as it starts: a scroll to where the page already is makes iOS lay its frame out again, and the gap often closes by itself.)
  const unstick = () => setTimeout(() => (globalThis.scrollTo?.(globalThis.scrollX, globalThis.scrollY), soon()), 0);
  let wasGap = false, keysWere = false;
  let held = null;
  // The field in what's left above the keys. One in a bar fixed at the
  // foot (a composer, a stake bar) rides on the keys with its bar; any
  // other is scrolled into view inside its own scroller (a sheet, a list,
  // the page) by just enough, measured against the visible part, since
  // the browser's own scrollIntoView doesn't know the keys are there. Then
  // the screen's slide is put back: iOS slid it up to show the field,
  // pushing the top off the edge, and the field now shows without it.
  const scroller = el => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if (/auto|scroll/.test(o) && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return document.scrollingElement || root;
  };
  const lift = (el, kb) => {
    if (!el?.getBoundingClientRect) return;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      // (A sheet is never such a bar: core.css runs it under the keys.)
      if (p.matches('dialog[open]')) break;
      const cs = getComputedStyle(p);
      // (A bar at the foot: fixed, its lower edge in the screen's lower part, not a full-height panel.)
      const pr = cs.position === 'fixed' && p.getBoundingClientRect();
      if (pr && pr.bottom > globalThis.innerHeight * 0.6 && pr.height < globalThis.innerHeight * 0.5) return void p.classList.add('q-kb-docked');
      if (cs.position === 'fixed') break;
    }
    // (In a sheet the slide goes first: core.css fits the sheet above the
    // keys, so the slide only pushed its top off the screen, 170px of it
    // on 新增注單's stake.)
    if (vv.offsetTop > 0 && el.closest('dialog[open]')) unslide();
    const top = vv.offsetTop + 8;
    let bottom = globalThis.innerHeight - kb - 12;
    // (A sheet's own bar at its foot, buy/sell or place, stays up over its content: the field goes above it too.)
    const foot = el.closest('dialog')?.querySelector('.q-sheet-foot');
    const fr = foot && !foot.contains(el) && foot.getBoundingClientRect();
    if (fr?.height && fr.top < bottom + 12) bottom = Math.min(bottom, fr.top - 8);
    const r = el.getBoundingClientRect();
    const by = r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : r.top < top ? r.top - top : 0;
    if (by) scroller(el).scrollBy?.({ top: by });
    if (vv.offsetTop > 0) {
      const after = el.getBoundingClientRect();
      if (after.top >= 0 && after.bottom <= globalThis.innerHeight - kb) unslide();
    }
  };
  // Once the keys have settled (nothing moved for a moment): what they
  // cover read again, and the field checked against what's seen. The first
  // reading can come while the keys are still rising (held a little short,
  // a sheet's button left under them), and iOS's own slide can land the
  // field elsewhere than the lift left it: put right, twice at most per
  // field, and nothing at all when it's already in view (most times).
  let settleTimer = 0;
  const settle = () => {
    const el = document.activeElement;
    if (!held || held.el !== el || !typing() || held.settles >= 2) return;
    held.settles = (held.settles || 0) + 1;
    const keys = keysNow();
    const vvh = Math.round(inFrame() ? globalThis.innerHeight - keys : vv.height);
    if (Math.abs(keys - held.keys) > 8 || Math.abs(vvh - held.vvh) > 8) {
      held.keys = keys;
      held.vvh = vvh;
      root.style.setProperty('--q-kb', `${keys}px`);
      root.style.setProperty('--q-vvh', `${held.vvh}px`);
    }
    held.foot = keysFoot();
    root.style.setProperty('--q-kb-foot', `${held.foot}px`);
    if (root.querySelector('.q-kb-docked')?.contains(el)) return;
    const r = el.getBoundingClientRect?.();
    const seen = inFrame() ? [0, globalThis.innerHeight - held.keys] : [vv.offsetTop, vv.offsetTop + vv.height];
    if (r && r.height && (r.bottom > seen[1] - 4 || r.top < seen[0])) lift(el, held.keys);
  };
  const soon = () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 220);
    return (frame ||= requestAnimationFrame(apply));
  };
  vv.addEventListener('resize', soon);
  vv.addEventListener('scroll', soon);
  // (In Orbit's frame the keys move Orbit's window, not this one.)
  if (inFrame()) for (const k of ['resize', 'scroll']) globalThis.top.visualViewport.addEventListener(k, soon);
  globalThis.addEventListener?.('resize', soon);
  document.addEventListener('focusin', () => setTimeout(soon, 60));
  document.addEventListener('focusout', () => setTimeout(soon, 60));
  // (Back in the app: measured again.)
  document.addEventListener('visibilitychange', () => document.hidden || soon());
  globalThis.addEventListener?.('pageshow', soon);
  apply();
}
watchKeyboard();

// The loading screen lifts onto a finished screen, pictures included, in
// every app: when the app hides #loading with logos, faces or covers on the
// first screen still on their way, the kit keeps it up until they're in
// (at most 1.5 s more, counting ones drawn while it waits), so they don't
// pop in one by one after it lifted.
// Only the first lift, and never after "Open anyway" (boot.js) or offline.
function liftOnPictures() {
  const box = typeof document === 'undefined' ? null : document.getElementById('loading');
  if (!box || box.hidden || typeof MutationObserver === 'undefined') return;
  let done = false;
  const seen = new MutationObserver(() => {
    if (done || !box.hidden) return;
    done = true;
    seen.disconnect();
    if (box.dataset.now || globalThis.navigator?.onLine === false) return;
    const h = globalThis.innerHeight || 800;
    // (Each on-screen picture still coming, counted once; those added during the hold count too. One further along a rail is lazy: it loads as it scrolls in.)
    const pending = new Set();
    const look = () => {
      // (Dark logos swapped now, not a frame later: the white lion is what's waited for.)
      darkLogos();
      for (const img of document.images) {
        if (pending.has(img) || img.complete || img.closest('#loading, [hidden]')) continue;
        const r = img.getBoundingClientRect();
        if (r.width > 0 && r.bottom > 0 && r.top < h && r.right > 0 && r.left < (globalThis.innerWidth || 400)) {
          pending.add(img);
          const settle = () => (pending.delete(img), pending.size || queueMicrotask(lookAgain));
          img.addEventListener('load', settle, { once: true });
          img.addEventListener('error', settle, { once: true });
        }
      }
    };
    look();
    if (!pending.size) return;
    // (Back up before the next paint: the screen never shows half-drawn in between.)
    box.removeAttribute('hidden');
    let lifted = false;
    const lift = () => {
      if (lifted) return;
      lifted = true;
      added.disconnect();
      clearTimeout(cap);
      box.setAttribute('hidden', '');
    };
    // (The last picture in: one more look before lifting, for any added since.)
    function lookAgain() {
      if (lifted) return;
      look();
      if (!pending.size) lift();
    }
    // (Looked at once a frame, however many changes: each look measures every picture.)
    let queued = false;
    const added = new MutationObserver(() => {
      if (lifted || queued) return;
      queued = true;
      requestAnimationFrame(() => ((queued = false), lifted || look()));
    });
    added.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    const cap = setTimeout(lift, 1500);
  });
  seen.observe(box, { attributes: true, attributeFilter: ['hidden'] });
}
liftOnPictures();

// Names that must stay on one line (a long law, a team, a fund, a large
// title, English's longer words): any .q-fit, and the kit's own one-line
// names (a row's title, a large title, a stock's or a team's name), are
// shrunk just enough to fit their box (down to 72%) before any ellipsis,
// redone as the page changes or turns. Nothing to call.
let fontLoads = 0;
const FIT = '.q-fit, .q-fit-wrap, .q-ritem-title, .q-nav-title, .q-seg > button, .q-stock-id b, .q-match-side b, .q-league strong';
export function fitNames(root = document) {
  // (Every box read first, then every size set: one layout, not one a name.)
  const todo = [];
  for (const el of root.querySelectorAll?.(FIT) || []) {
    // (A hidden tab's names wait for it to be shown: measuring them would lay it out.)
    if (el.closest('[hidden]')) continue;
    const w = el.clientWidth;
    if (!w) continue;
    // (A choice set in bold is wider: its own key.)
    // (The fonts loaded since counts too: a name measured in the fallback font is measured again.)
    const key = `${w}|${el.textContent}|${el.getAttribute('aria-pressed') || el.getAttribute('aria-selected') || ''}|${fontLoads}`;
    if (el.dataset.qFitKey === key) continue;
    // (.q-fit-wrap: a sentence more than a name, measured on one line, wrapped only when shrinking can't fit it.)
    const wraps = el.matches('.q-fit-wrap, .q-match-side b');
    if (wraps) el.classList.remove('q-wrapped');
    const cs = getComputedStyle(el);
    if (!wraps && !el.classList.contains('q-fit') && cs.whiteSpace !== 'nowrap') continue;
    // (Its own size noted once, whatever rule set it; the shrink is inline, so no rule outranks it.)
    const base = Number(el.dataset.qFit) || parseFloat(cs.fontSize);
    const was = parseFloat(el.style.fontSize) / base || 1;
    // (The text against the room inside the padding: only the text scales.)
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    // (The box to the fraction of a pixel, less a pixel and a half: clientWidth and scrollWidth are rounded, and a text 0.1 px over its box is cut.)
    const room = el.getBoundingClientRect().width - pad;
    const text = (el.scrollWidth - pad) / was;
    // (A box as wide as its own text (a flex item, an inline block) says nothing about the room: measured
    // against itself it lost 1.5 px a pass, every redraw, down to 72%: "wheat" smaller than the other options.
    // Snug: left as it is.)
    const k = Math.abs(room - text * was) < 1 ? was : Math.min(1, (room - 1.5) / text);
    todo.push([el, key, base, was, wraps && k < 0.72 ? 'wrap' : Math.max(0.72, k)]);
  }
  // (.q-fit-same: the names in it one size, the one the longest that fits at 72% fits at; a name too
  // long for 72% wraps at it, never all made small for it. 奪冠機率's six clubs at 320, Jay 12-14:
  // 巴塞隆納 made small beside 皇家馬德里 wrapped at full size.)
  const groups = new Map();
  for (const t of todo) {
    const g = t[0].closest('.q-fit-same');
    if (g) groups.set(g, [...(groups.get(g) || []), t]);
  }
  // (`data-fit-min`: its own floor, higher than 72%: names wrapped near their size, not made small.)
  // (A name with no word to wrap at (no space, no zero-width space: 巴塞隆納; <wbr> won't do, Chrome
  // breaks at it even on one line) takes the floor down to its own
  // size rather than be split mid-word (巴塞 / 隆納); one longer than 72% can fit still wraps.)
  const whole = t => !/[\s\u200b]/.test(t[0].textContent.trim());
  for (const [g, list] of groups) {
    const min = Math.min(1, Math.max(0.72, Number(g.dataset.fitMin) || 0.72), ...list.filter(whole).map(t => (t[4] === 'wrap' ? 1 : t[4])));
    const fits = list.filter(t => t[4] !== 'wrap' && t[4] >= min);
    const k = Math.max(min, Math.min(1, ...fits.map(t => t[4])));
    for (const t of list) t[4] = fits.includes(t) || t[4] >= k ? k : { wrap: k };
  }
  for (const [el, key, base, was, k] of todo) {
    el.dataset.qFit = String(base);
    el.dataset.qFitKey = key;
    if (k === 'wrap' || k?.wrap) {
      el.classList.add('q-wrapped');
      el.style.fontSize = k?.wrap < 1 ? `${(base * k.wrap).toFixed(2)}px` : '';
      continue;
    }
    if (Math.abs(k - was) > 0.01) el.style.fontSize = k === 1 ? '' : `${(base * k).toFixed(2)}px`;
  }
}
// A grid of like tiles (.q-rows-full) never ends on a part row (Jay
// 2026-11-03: "no more uneven grid anywhere"): as many tiles as fit a row
// stay one row, widened to fill it (.q-rows-snug: at most to twice their size); past that, fewer columns where they divide the tiles evenly
// (no fewer than 60% of what fits), else the tiles past the last full row
// are left out (.q-cut): a grid lists its most telling first. A grid whose
// every tile must stay (.q-rows-keep: choices, a category or a station to
// pick) is never cut: it takes the columns that leave its last row fullest,
// and that row's tiles widen to fill it where they divide it evenly. A grid
// of tools or places (.q-rows-even, the kit's tileGrid) keeps every tile and
// every row full: as few rows as fit, their sizes as even as can be, the
// fuller first, each tile a span of one grid (seven on an iPad: four, then
// three a little wider; eight at three across: 3, 3, 2, the last two each half
// the row: Money's tools, Jay's iPad 2026-11-11); a tile alone in its row lies
// on its side (.q-alone), as a lone tile does.
// Redone with the names (a turned phone, a tile more).
export function fullRows(root = document) {
  for (const grid of root.querySelectorAll?.('.q-rows-full') || []) {
    if (grid.closest('[hidden]')) continue;
    const kids = [...grid.children];
    const key = `${grid.clientWidth}|${kids.length}`;
    if (!grid.clientWidth || grid.dataset.qRows === key) continue;
    grid.dataset.qRows = key;
    for (const k of kids) k.classList.remove('q-cut');
    for (const k of kids) if (k.classList.contains('q-span')) (k.classList.remove('q-span', 'q-alone'), (k.style.gridColumn = ''));
    grid.style.gridTemplateColumns = '';
    const n = kids.length;
    const fit = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    if (!n || fit < 2 || n % fit === 0) continue;
    if (n < fit) {
      // (Things to pick, and pictures (.q-rows-snug), widen at most to twice their size: a lone
      // 立委 fills a phone's row, never a computer's; a lone song to come in Beats stood a cover
      // the page's width, Jay's iPad 2026-11-11. A row of figures still fills its card.)
      if ((grid.classList.contains('q-rows-keep') || grid.classList.contains('q-rows-snug')) && fit > n * 2) continue;
      grid.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      continue;
    }
    let cols = 0;
    const least = Math.max(2, Math.ceil(fit * 0.6));
    for (let c = fit - 1; c >= least; c--) if (n % c === 0) (cols ||= c);
    if (!cols && grid.classList.contains('q-rows-even')) {
      const rows = Math.ceil(n / fit);
      const sizes = Array.from({ length: rows }, (_, r) => Math.floor(n / rows) + (r < n % rows ? 1 : 0));
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const tracks = sizes.reduce((a, b) => (a * b) / gcd(a, b), 1);
      grid.style.gridTemplateColumns = `repeat(${tracks}, minmax(0, 1fr))`;
      let i = 0;
      for (const size of sizes) for (let j = 0; j < size; j++, i++) (kids[i].classList.add('q-span'), kids[i].classList.toggle('q-alone', size === 1), (kids[i].style.gridColumn = `span ${tracks / size}`));
      continue;
    }
    if (!cols && grid.classList.contains('q-rows-keep')) {
      cols = fit;
      for (let c = fit - 1; c >= least; c--) if (n % c > n % cols) cols = c;
      // (Still a part row: its tiles widen to fill it, at most to twice their size: a lone 7th of two a row the whole row.)
      const r = n % cols;
      if (cols % r === 0 && cols / r <= 2) for (const k of kids.slice(n - r)) (k.classList.add('q-span'), (k.style.gridColumn = `span ${cols / r}`));
      if (cols === fit) continue;
    }
    if (cols) grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    else for (const k of kids.slice(n - (n % fit))) k.classList.add('q-cut');
  }
}
// A wrapped row of pills (.q-balance) never leaves one alone on its last
// line: the row is narrowed just enough that the last line takes two or
// more, as text-wrap: balance does for words (Law's quick questions came
// out 4 + 1). Redone with the names.
export function balanceRows(root = document) {
  for (const el of root.querySelectorAll?.('.q-balance') || []) {
    if (el.closest('[hidden]')) continue;
    const full = el.parentElement?.clientWidth || 0;
    const key = `${full}|${el.childElementCount}|${el.textContent.length}`;
    if (!full || el.dataset.qBal === key) continue;
    el.dataset.qBal = key;
    el.style.maxWidth = '';
    const rows = () => {
      const tops = [...el.children].filter(k => k.offsetWidth).map(k => k.offsetTop);
      const n = new Map();
      for (const t of tops) n.set(t, (n.get(t) || 0) + 1);
      return [...n].sort((x, y) => x[0] - y[0]).map(([, c]) => c);
    };
    const was = rows();
    if (was.length < 2 || was.at(-1) > 1) continue;
    // (The widest that leaves the last line two or more, as many lines as before.)
    let lo = full * 0.5;
    let hi = el.offsetWidth;
    let best = 0;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      el.style.maxWidth = `${Math.round(mid)}px`;
      const now = rows();
      if (now.length > was.length) lo = mid;
      else if (now.at(-1) > 1) ((best = mid), (lo = mid));
      else hi = mid;
    }
    el.style.maxWidth = best ? `${Math.round(best)}px` : '';
  }
}
function watchNames() {
  // (Its own mark: Orbit's window keeps its fit for the keys at __orbitFit (suite.mjs host), and with the
  // window holding an app before this file is in, that was taken for this watch already started.)
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || globalThis.__orbitNames) return;
  globalThis.__orbitNames = true;
  let frame = 0;
  const soon = () => (frame ||= requestAnimationFrame(() => ((frame = 0), fitNames(), balanceRows(), fullRows())));
  const start = () => {
    // (A tab or sheet shown again counts too: a name drawn while hidden had no box to fit.)
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open', 'aria-selected', 'aria-pressed'] });
    globalThis.addEventListener('resize', soon);
    document.fonts?.addEventListener?.('loadingdone', () => (fontLoads++, soon()));
    soon();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
watchNames();

// Logos on a dark screen, in every app: an ESPN team or league logo drawn
// on a dark tile is swapped for ESPN's own dark-screen version (500-dark:
// the white lion, the light wordmark) and back when the screen goes light,
// so no app needs a white plate behind its logos (Jay 2026-10-21: "hate the
// white in dark mode"). A logo still on a light plate keeps its own; one
// with no dark version (Falkirk) goes back at once, and is remembered.
const ESPN_LOGO = /^https:\/\/a\.espncdn\.com\/(?:i\/|combiner\/i\?img=\/i\/)(?:teamlogos|leaguelogos)\/(?!countries\/)[\w/-]*\/500\//;
// (The Premier League's purple lion, the kit's or an app's copy: its white one beside it.)
const EPL_LION = /\/img\/epl\.png(\?.*)?$/;
const noDark = new Set();
const darkIn = new Set();
const darkNow = () => {
  const de = document.documentElement;
  return de.dataset.theme === 'dark' || (de.dataset.theme !== 'light' && Boolean(globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches));
};
export function darkLogos(root = document) {
  const dark = darkNow();
  swapLogos(root, dark);
  if (typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') toneLogos(root, dark);
}
function swapLogos(root, dark) {
  const plateLight = img => {
    for (let p = img.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
      const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(p).backgroundColor);
      if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) continue;
      return Math.min(m[1], m[2], m[3]) > 200;
    }
    return false;
  };
  // (ESPN's, and the kit's own purple lion wherever an app draws it: matchCard, liveStrip, a chip.)
  for (const img of root.querySelectorAll?.('img[src*="espncdn.com"], img[src*="/img/epl.png"], img[data-q-light]') || []) {
    const light = img.dataset.qLight;
    if (dark && !light) {
      const src = img.getAttribute('src') || '';
      // (A <picture> with a dark source picks its own.)
      const to = ESPN_LOGO.test(src) ? src.replace('/500/', '/500-dark/') : EPL_LION.test(src) ? src.replace(EPL_LION, '/img/epl-dark.png$1') : '';
      if (!to || noDark.has(src) || img.closest('[hidden], picture:has(source)') || plateLight(img)) continue;
      img.dataset.qLight = src;
      // (One already shown once comes straight from the cache: not held back as a lazy one.)
      if (darkIn.has(to)) img.loading = 'eager';
      img.setAttribute('src', to);
    } else if (!dark && light) {
      delete img.dataset.qLight;
      img.setAttribute('src', light);
    }
  }
}
// A logo's own tone on a dark screen, read from its pixels once (the hosts
// answer CORS): a dark mark in one colour with no light parts (歐冠's star
// ball, Ligue 1's grey) is drawn white (data-q-tone="mono"); a dark one in
// colours is drawn brighter, its own colours lifted ("color"); one with a few
// light parts but mostly lost against the dark tile (a dark blue wordmark
// with a grey swoosh, the Warriors' navy disc) is lifted too ("lift"); any
// other stays as it is. Never a light plate behind it (Jay: no white in dark
// mode). Remembered by address.
// (A colour's relative luminance, and the dark logo tile's: --q-grouped-3, #2c2c2e.)
const rel = (...c) => c.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const TILE_L = rel(44 / 255, 44 / 255, 46 / 255);
// (Not cdn.nba.com: it answers no CORS, so every read failed (the panel's 外部來源 counted
// them as 聯盟官網 broken, 11-11), and its marks come in a dark-screen version of their own.)
const LOGO_HOST = /^https:\/\/(a\.espncdn\.com|r2\.thesportsdb\.com|www\.thesportsdb\.com)\//;
const tones = new Map();
const toneOf = async url => {
  if (tones.has(url)) return tones.get(url);
  const job = (async () => {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return '';
      const bmp = await createImageBitmap(await res.blob());
      const n = 48;
      const c = new OffscreenCanvas(n, n);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0, n, n);
      const px = g.getImageData(0, 0, n, n).data;
      let count = 0;
      let lum = 0;
      let sat = 0;
      let light = 0;
      // (Against the dark logo tile, by contrast ratio: lost under 1.7, weak under 3, strong from 4.5;
      // edge: a pixel on the mark's outline, which is what the eye finds it by. Near-black parts
      // aren't counted lost or weak: lifting can't bring them out.)
      let lost = 0;
      let weak = 0;
      let strong = 0;
      let edge = 0;
      let edgeLost = 0;
      const solid = i => i >= 0 && i < px.length && px[i + 3] >= 140;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 140) continue;
        const [r, gr, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
        const max = Math.max(r, gr, b);
        const min = Math.min(r, gr, b);
        count++;
        const l = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
        lum += l;
        if (l > 0.55) light++;
        sat += max ? (max - min) / max : 0;
        const ratio = (Math.max(rel(r, gr, b), TILE_L) + 0.05) / (Math.min(rel(r, gr, b), TILE_L) + 0.05);
        const liftable = max > 0.2;
        if (ratio < 1.7 && liftable) lost++;
        if (ratio < 3 && liftable) weak++;
        if (ratio >= 4.5) strong++;
        const x = (i / 4) % n;
        if (x === 0 || x === n - 1 || !solid(i - 4) || !solid(i + 4) || !solid(i - n * 4) || !solid(i + n * 4)) {
          edge++;
          if (ratio < 1.7 && liftable) edgeLost++;
        }
      }
      // (A picture with a solid background, a photo: nothing to do.)
      if (!count || count > n * n * 0.92) return '';
      lum /= count;
      sat /= count;
      // (A logo with light parts of its own, a white outline, a cream crest, isn't whitened:
      // the Spurs' became a blank blob. Lifted only when most of it, outline and all, is lost
      // on the tile, or almost none of it stands out: a dark blue wordmark beside a grey swoosh.)
      if (lum >= 0.33 || light / count > 0.06) return (lost / count >= 0.45 && edgeLost / Math.max(edge, 1) >= 0.75) || (weak / count >= 0.7 && strong / count < 0.1) ? 'lift' : '';
      return sat < 0.25 ? 'mono' : 'color';
    } catch {
      return '';
    }
  })();
  tones.set(url, job);
  return job;
};
const toneLogos = (root, dark) => {
  for (const img of root.querySelectorAll?.('img') || []) {
    const src = img.currentSrc || img.getAttribute('src') || '';
    // (A logo host's, or any picture in a logo's tile: an app's own, Sports' lion.)
    // (A hidden tab's keep theirs, read when shown: nothing to lay out now.)
    if (dark && img.closest('[hidden]')) continue;
    if (!dark || !src || !(LOGO_HOST.test(src) || (img.closest('.q-logo, .league-badge, .logo') && new URL(src, location.href).origin === location.origin))) {
      delete img.dataset.qTone;
      delete img.dataset.qToneOf;
      continue;
    }
    // (Read once it's in, from the cache: never a second download beside the picture's own.)
    if (img.dataset.qToneOf === src || !img.complete) continue;
    img.dataset.qToneOf = src;
    toneOf(src).then(t => {
      if (img.dataset.qToneOf !== src) return;
      if (t) img.dataset.qTone = t;
      else delete img.dataset.qTone;
    });
  }
};
// (Called by ui.mjs wireLogos before any fallback: the dark version failed, the ordinary one instead.)
export function darkLogoFailed(img) {
  const light = img.dataset?.qLight;
  if (!light || !/\/500-dark\/|epl-dark\.png/.test(img.getAttribute('src') || '')) return false;
  noDark.add(light);
  delete img.dataset.qLight;
  // (Told to the logo fallbacks, which see this same error: not theirs.)
  img.dataset.qDarkFailed = '1';
  setTimeout(() => delete img.dataset.qDarkFailed, 0);
  img.setAttribute('src', light);
  return true;
}
function watchDarkLogos() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || globalThis.__orbitDarkLogos) return;
  globalThis.__orbitDarkLogos = true;
  let frame = 0;
  const soon = () => (frame ||= requestAnimationFrame(() => ((frame = 0), darkLogos())));
  const start = () => {
    // (A logo just added swapped at once, before it's laid out: a lazy one only ever fetches the dark version.)
    const added = records => {
      const dark = darkNow();
      if (dark) for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) swapLogos(n.tagName === 'IMG' ? n.parentElement || n : n, dark);
      soon();
    };
    new MutationObserver(added).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'hidden'] });
    new MutationObserver(soon).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', soon);
    // (One that fails before wireLogos runs: the ordinary one.)
    document.addEventListener('error', e => e.target?.tagName === 'IMG' && darkLogoFailed(e.target), true);
    // (A <picture> settles on its source when it loads: its tone read then.)
    document.addEventListener(
      'load',
      e => {
        if (e.target?.tagName !== 'IMG') return;
        if (e.target.dataset.qLight) darkIn.add(e.target.getAttribute('src'));
        if (e.target.dataset.qToneOf !== e.target.currentSrc) soon();
      },
      true
    );
    soon();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
watchDarkLogos();

// Where the person was (the scroll), kept across a reload for an update and
// put back by restorePlace() once the app has painted.
const PLACE_KEY = 'orbit.place';
export function rememberPlace() {
  try {
    sessionStorage.setItem(PLACE_KEY, JSON.stringify({ path: location.pathname, hash: location.hash, y: Math.round(globalThis.scrollY || 0), t: Date.now() }));
  } catch {}
}
export function restorePlace() {
  try {
    const p = JSON.parse(sessionStorage.getItem(PLACE_KEY) || 'null');
    sessionStorage.removeItem(PLACE_KEY);
    if (p && p.path === location.pathname && p.hash === location.hash && Date.now() - p.t < 60_000 && p.y > 0) requestAnimationFrame(() => globalThis.scrollTo(0, p.y));
  } catch {}
}

// How tall the strip along the screen's foot is where a swipe up leaves the
// app (the home indicator's safe area, at least 34 px on an iPhone without a
// home button, plus a finger's slack): a touch landing in it may be that swipe.
function homeStrip() {
  const root = typeof document !== 'undefined' && document.documentElement;
  const css = root && globalThis.getComputedStyle ? parseFloat(getComputedStyle(root).getPropertyValue('--q-safe-bottom')) || 0 : 0;
  return Math.max(css, 20) + 12;
}

// The fixed tab bar keeps clear of the iPhone's home indicator even when iOS
// reports no safe area after a resume (the largest inset seen is a floor).
const SAFE_KEY = 'orbit.safeBottom';
function steadyTabBar() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !window.getComputedStyle) return;
  const root = document.documentElement;
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom)';
  let seen = { p: 0, l: 0 };
  try {
    seen = { ...seen, ...JSON.parse(localStorage.getItem(SAFE_KEY) || '{}') };
  } catch {}
  const fix = () => {
    if (!document.body) return;
    if (!probe.isConnected) document.body.append(probe);
    const side = window.innerWidth > window.innerHeight ? 'l' : 'p';
    const inset = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    if (inset > (seen[side] || 0) && inset < 80) {
      seen[side] = inset;
      try {
        localStorage.setItem(SAFE_KEY, JSON.stringify(seen));
      } catch {}
    }
    // (Written only when it changes: each write had the whole page's styles worked out again.)
    const v = `${isStandalone() ? seen[side] || 0 : 0}px`;
    if (root.style.getPropertyValue('--q-safe-bottom') !== v) root.style.setProperty('--q-safe-bottom', v);
  };
  // (One series at a time: a start's DOMContentLoaded and pageshow each began one, 12 looks for 6, 12-22.)
  let later = [];
  const settle = () => {
    fix();
    requestAnimationFrame(fix);
    later.forEach(clearTimeout);
    later = [120, 400, 1000, 2000].map(ms => setTimeout(fix, ms));
  };
  for (const ev of ['resize', 'orientationchange', 'pageshow', 'focus']) window.addEventListener(ev, settle);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && settle());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', settle, { once: true });
  else settle();
}
steadyTabBar();

// ---- The connection: off, slow, or fine, said once for every app ----------------------------
//
// Every request the page makes beyond its own files is watched (the kit's
// and the app's own: Weather's forecast, Transit's buses). An answer of any
// kind means the network is there; a request that reached nothing, or the
// phone saying it's offline, means it isn't; one still waiting after 5 s
// with nothing answered meanwhile means it's slow. While it's off or slow a
// glass capsule over the tab bar says so (沒有網路連線, 網路連線很慢) and the
// app goes on with what the phone kept (every read answers its saved copy
// when the network fails); a tap tries again. Back on, the capsule goes
// and the app's own refresh runs (topActions' refresh) once.
// netState() 'online' | 'offline' | 'slow'.
const NET_SLOW_MS = 5000;
// The proxy's AI routes (Gemini at work for 5 to 30 s): their wait says nothing of the network.
const AI_ROUTES = /\/(law-chat|law-ask|gemini|nl-edit)(\?|$)/;
export const slowByNature = url => {
  try {
    const u = new URL(url, globalThis.location?.href);
    return isApi(u.href) && AI_ROUTES.test(u.pathname + (u.search ? '?' : ''));
  } catch {
    return false;
  }
};
const net = { state: 'online', waiting: new Map(), lastOk: Date.now(), probing: 0, fails: 0, refresh: null, timer: 0, id: 0, only: null, reached: false, hadReached: false };
export const netState = () => net.state;
function setNet(next) {
  if (next === net.state) return;
  const was = net.state;
  net.state = next;
  rec('net', { next, was });
  paintNet();
  // Back on: the app's refresh; an online-only app that opened with no connection (its first screen never read) opens again.
  if (next === 'offline') net.hadReached = net.reached;
  if (next === 'online' && was === 'offline') setTimeout(() => (net.only && !net.hadReached ? location.reload() : net.refresh?.()), 0);
  clearInterval(net.timer);
  // While it's off or slow: judged each second, and the network tried every 10 s.
  if (next !== 'online') {
    let n = 0;
    net.timer = setInterval(() => (judgeNet(), ++n % 10 === 0 && probeNet()), 1000);
  }
}
// The rule: the phone says it's offline, or twice nothing was reached since
// the last answer (a phone on Wi-Fi without internet says it's online): off.
// Slow only on evidence about the connection itself: a request waiting over
// 5 s with nothing answered meanwhile is first put to the probe (a tiny file
// from GitHub Pages); only when that too is still waiting after 3 s is it
// slow. A slow Worker, ESPN or AI answer on a fast connection said 網路連線很慢
// (the owner on 300 Mbps, 2026-10-21): now the probe answers at once and the
// app just waits for that one answer (noted in 除錯紀錄 as 'slow', by address).
const PROBE_SLOW_MS = 3000;
// Away this long: coming back refreshes the app (watchNet).
const RESUME_AFTER_MS = 60_000;
export function netVerdict({ onLine = true, fails = 0, waitingSince = [], lastOk = 0, probing = 0, now = Date.now() } = {}) {
  if (onLine === false || fails >= 2) return 'offline';
  const waiting = waitingSince.some(t => now - t > NET_SLOW_MS) && now - lastOk > NET_SLOW_MS;
  return waiting && probing && now - probing > PROBE_SLOW_MS ? 'slow' : 'online';
}
function judgeNet() {
  const now = Date.now();
  const waits = [...net.waiting.values()];
  // Something has waited long with nothing answered: the probe asked (and judged again once it's had its 3 s).
  if (!net.probing && waits.some(t => now - t > NET_SLOW_MS) && now - net.lastOk > NET_SLOW_MS) {
    probeNet();
    setTimeout(judgeNet, PROBE_SLOW_MS + 50);
  }
  setNet(netVerdict({ onLine: globalThis.navigator?.onLine, fails: net.fails, waitingSince: waits, lastOk: net.lastOk, probing: net.probing, now }));
}
// One small ask that never comes from a copy: the kit's version.
function probeNet() {
  const base = globalThis.ORBIT_KIT?.base;
  if (!base || net.probing) return;
  net.probing = Date.now();
  globalThis
    .fetch(`${base}version.json?net=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    .catch(() => {})
    .finally(() => {
      net.probing = 0;
      judgeNet();
    });
}
function paintNet() {
  if (typeof document === 'undefined') return;
  paintCover();
  let box = document.querySelector('.q-net');
  if (net.state === 'online') {
    if (box && !box.classList.contains('out')) {
      box.classList.add('out');
      setTimeout(() => box.classList.contains('out') && box.remove(), 320);
    }
    document.documentElement.classList.remove('q-net-on');
    return;
  }
  const zh = detectLang() !== 'en';
  // (Off in an online-only app: its cover says it, not the capsule too.)
  if (net.only && net.state === 'offline') {
    box?.remove();
    document.documentElement.classList.remove('q-net-on');
    return;
  }
  if (!box) {
    box = node('button', { class: 'q-net', type: 'button', role: 'status', 'aria-live': 'polite' });
    box.addEventListener('click', () => {
      haptic();
      net.fails = 0;
      probeNet();
      net.refresh?.();
    });
    document.body.append(box);
  }
  box.classList.remove('out');
  box.dataset.state = net.state;
  box.innerHTML = `${icon(net.state)}<span></span>`;
  box.querySelector('span').textContent = net.state === 'offline' ? (zh ? '沒有網路連線' : 'No internet connection') : zh ? '網路連線很慢' : 'Slow internet connection';
  document.documentElement.classList.add('q-net-on');
}
// An app whose every screen is live (Securities' prices and trades,
// Transit's buses, Sports' scores): with no connection it isn't shown
// on what the phone kept (an hour-old price or bus reads as now), but
// covered: its mark, 沒有網路連線, why, and 重試. A slow connection never
// covers it (the capsule says so; the answers come). Apps that are useful on
// what they kept (Words, Weather, Class) don't call this and lock only what
// needs the network. `why`: one short line, { zh, en }.
export function onlineOnly(why = {}) {
  net.only = { why: (detectLang() === 'en' ? why.en : why.zh) || '' };
  // (The capsule too: one drawn before the app said so goes.)
  paintNet();
}
function paintCover() {
  if (typeof document === 'undefined' || !document.body) return;
  let cover = document.querySelector('.q-offline');
  if (!net.only || net.state !== 'offline') {
    cover?.remove();
    return;
  }
  if (cover) return;
  const zh = detectLang() !== 'en';
  const boot = document.getElementById('loading');
  const logo = boot?.getAttribute('data-logo') || './favicon.svg';
  const title = boot?.getAttribute('data-title') || document.title;
  cover = node('div', { class: 'q-offline', role: 'alert' }, [
    node('img', { class: 'q-offline-logo', src: logo, alt: '', width: 64, height: 64 }),
    node('p', { class: 'q-offline-app', text: title }),
    node('h2', { class: 'q-offline-title', text: zh ? '沒有網路連線' : 'No internet connection' }),
    net.only.why ? node('p', { class: 'q-offline-why', text: net.only.why }) : null
  ]);
  const again = node('button', { class: 'q-btn primary q-offline-again', type: 'button', text: zh ? '重試' : 'Try again' });
  again.addEventListener('click', () => {
    haptic();
    again.disabled = true;
    net.fails = 0;
    probeNet();
    setTimeout(() => ((again.disabled = false), judgeNet()), 1500);
  });
  cover.append(again);
  document.body.append(cover);
}
function watchNet() {
  if (typeof window === 'undefined' || window.__orbitNet || typeof window.fetch !== 'function') return;
  window.__orbitNet = true;
  const real = window.fetch.bind(window);
  const own = url => {
    try {
      const u = new URL(url, location.href);
      // The page's own files (its service worker keeps them) aren't the connection; the probe is,
      // and so is the proxy under the page's own address (orbit.<domain>/api/…, every call on the
      // site since the proxy moved there: none counted, so Wi-Fi without internet never said
      // 沒有網路連線, nor a slow one 網路連線很慢, 2026-11-12).
      return u.origin === location.origin && !u.searchParams.has('net') && !isApi(u.href);
    } catch {
      return true;
    }
  };
  // The family's own: the proxy, the page's site (the kit's probe), the kit's.
  const ours = url => {
    try {
      const u = new URL(url, location.href);
      return u.origin === location.origin || isApi(u.href) || (globalThis.ORBIT_KIT?.base && u.href.startsWith(new URL(globalThis.ORBIT_KIT.base, location.href).href));
    } catch {
      return true;
    }
  };
  let probedAt = 0;
  const probeSoon = () => Date.now() - probedAt > 5000 && ((probedAt = Date.now()), probeNet());
  // Requests that fail as the page goes (an update's reload) or that were
  // under way while the phone put the app away (iOS cuts them: "Load
  // failed" on coming back) say nothing of the network: an update showed
  // 沒有網路連線 over the app, and so did every return to it. Those ask the
  // probe instead.
  let leaving = false;
  let shownAt = 0;
  let hiddenAt = 0;
  // Back after a while away (or out of the browser's back-forward cache):
  // what failed meanwhile forgotten, and the app's own refresh run once, so
  // a screen that broke while the phone slept comes back by itself instead
  // of only after the app was closed and opened again.
  //
  // A page whose own code failed since it opened (an error nothing caught: a
  // screen half drawn, a timer stopped) starts again instead, in place (the
  // place kept, nothing downloaded again), at most once in 30 minutes, never
  // over music: what only a full restart of the app fixed before.
  let broken = 0;
  addEventListener('error', e => {
    if (e?.filename && String(e.filename).startsWith(location.origin)) broken += 1;
  });
  addEventListener('unhandledrejection', e => {
    const r = e?.reason;
    if (r instanceof Error && !['AbortError', 'TimeoutError'].includes(r.name) && !/load failed|failed to fetch|networkerror|network|offline/i.test(`${r.message} ${r.code || ''}`)) broken += 1;
  });
  const reboot = () => {
    if (!broken || sounding()) return false;
    try {
      const key = `orbit.reboot:${location.pathname}`;
      if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 30 * 60_000) return false;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      return false;
    }
    rec('reboot', { errors: broken });
    rememberPlace();
    globalThis.__bootUpdating = true;
    location.reload();
    return true;
  };
  const resume = () => {
    if (reboot()) return;
    net.fails = 0;
    judgeNet();
    setTimeout(() => net.refresh?.(), 400);
  };
  addEventListener('pagehide', () => (leaving = true));
  addEventListener('pageshow', event => {
    leaving = false;
    if (event.persisted) resume();
  });
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return void (hiddenAt = Date.now());
    shownAt = Date.now();
    if (hiddenAt && shownAt - hiddenAt > RESUME_AFTER_MS) resume();
  });
  // Which request was slow, for 除錯紀錄 (its site and path, never its query).
  // With the Worker's own time (Server-Timing), the rest being the way there and back.
  const noteSlow = (url, at, error, res) => {
    const ms = Date.now() - at;
    if (ms < NET_SLOW_MS) return;
    const server = Number(/(?:^|,)\s*w;dur=(\d+)/.exec(res?.headers?.get?.('Server-Timing') || '')?.[1]) || undefined;
    let where = '';
    try {
      const u = new URL(url, location.href);
      where = u.host + u.pathname;
    } catch {}
    rec('slow', { where, ms, server, failed: error ? error.name || 'error' : undefined, net: net.state });
  };
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    // Open somewhere else: nothing from this copy reaches our Worker but the Pass's own.
    if (quietNow && pausable(url)) return Promise.reject(pausedError());
    if (own(url)) return real(input, init);
    const k = ++net.id;
    const at = Date.now();
    // (An AI's answer takes its time: never read as a slow connection; its failure still counts.)
    if (!slowByNature(url)) net.waiting.set(k, Date.now());
    if (net.state === 'online') setTimeout(judgeNet, NET_SLOW_MS + 50);
    return real(input, init).then(
      res => {
        net.waiting.delete(k);
        noteSlow(url, at, null, res);
        net.lastOk = Date.now();
        net.reached = true;
        net.fails = 0;
        judgeNet();
        return res;
      },
      error => {
        net.waiting.delete(k);
        noteSlow(url, at, error);
        // Given up on by the app (a sheet closed): says nothing of the network. A time limit run out: slow at best.
        // Another site's refusal reads the same as no network (TheSportsDB's 429 has no CORS header: the
        // browser calls it a failed request, and two put an online-only app behind 沒有網路連線, 2026-10-17):
        // only the family's own (the proxy, the kit's probe) count; another's asks the probe instead.
        if (leaving || globalThis.__bootUpdating) throw error;
        const cut = document.visibilityState === 'hidden' || at <= shownAt + 1000;
        if (error?.name !== 'AbortError' && error?.name !== 'TimeoutError') ours(url) && !cut ? (net.fails += 1) : probeSoon();
        judgeNet();
        throw error;
      }
    );
  };
  addEventListener('offline', judgeNet);
  addEventListener('online', () => {
    net.fails = 0;
    probeNet();
    judgeNet();
  });
  // (Judged once the module has run: its icons are defined further on.)
  setTimeout(judgeNet, 0);
}
watchNet();

// The app's own files kept for opening without a connection: its service
// worker registered, and told every file the page has loaded (the first
// opening's too, before the worker was in charge; again when the app goes
// to the background, for what it loaded later), so it opens offline next
// time. Every app calls this in place of registering its own.
export function keepOffline(path = './sw.js') {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !globalThis.isSecureContext) return;
  // (The page itself only when it didn't come through the worker, which
  // keeps every page it answers: after an update's reload, its address under
  // ?v= was downloaded again here each time.)
  const page = navigator.serviceWorker.controller ? [] : [location.href.split('#')[0]];
  const tell = reg => {
    // (Not from a page leaving for its update: its files are the old
    // version's, and the worker downloaded each again over the new one's it
    // had just kept. kit/sw.js leaves those alone too.)
    if (globalThis.__bootUpdating) return;
    // (The app's own files only: never its reads through /api/, which the worker would download again for nothing.)
    const urls = [...page, ...performance.getEntriesByType('resource').map(e => e.name)].filter(u => u.startsWith(location.origin) && !u.startsWith(`${location.origin}/api/`) && !/version\.json/.test(u));
    reg?.active?.postMessage({ type: 'cache', urls });
  };
  navigator.serviceWorker
    // (The worker itself always from the network: an update never waits on a browser's copy of sw.js.)
    .register(path, { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(reg => {
      tell(reg);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && tell(reg));
    })
    .catch(() => {});
}

// ---- The app frame: the tab bar and the top-right, the same in every app -------------------
//
// Every app's header is the same markup (index.html):
//   <header class="q-appbar"><div class="q-appbar-inner">
//     <div class="q-brand">logo, <h1 id="title">, <p id="status" class="q-status"></div>
//     <nav id="tabs" class="q-tabbar"></nav> <div id="top-actions" class="q-actions"></div>
//   </div></header>
// On a phone the tabs sit at the bottom and the header is only the status
// line and the buttons; on a wider screen it's one sticky bar.

// One drawing per idea, shared by every app (24×24, stroked).
export const ICONS = {
  home: '<path d="M3.5 10.6 12 4l8.5 6.6"/><path d="M5.5 9.3V20h13V9.3"/><path d="M10 20v-5.4h4V20"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  live: '<circle cx="12" cy="12" r="2.3"/><path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  balls: '<circle cx="8" cy="8" r="4"/><circle cx="16.5" cy="16" r="4"/><circle cx="17" cy="7" r="2.4"/><circle cx="7.2" cy="17" r="2.4"/>',
  ticket: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5V9a3 3 0 0 0 0 6v2.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5V15a3 3 0 0 0 0-6z"/><path d="M9.5 9h5M9.5 12h5M9.5 15h3"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.8-6.3"/><path d="M3.5 4.5v4.3h4.3"/><path d="M12 7.5V12l3 2"/>',
  chart: '<path d="M4 20h16"/><path d="M5 16l4.2-5 3.6 3 6.2-8"/><circle cx="19" cy="6" r="1.4"/>',
  wallet: '<rect x="3.5" y="6.5" width="17" height="13.5" rx="3"/><path d="M8 6.5V5.3A1.8 1.8 0 0 1 9.8 3.5h4.4A1.8 1.8 0 0 1 16 5.3v1.2"/><path d="M3.5 12h17"/>',
  exchange: '<path d="M4 8.5h14l-3.2-3.2"/><path d="M20 15.5H6l3.2 3.2"/>',
  book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v14.5H7.5A2.5 2.5 0 0 0 5 20z"/><path d="M5 20a1.5 1.5 0 0 0 1.5 1.5H19v-4"/><path d="M9.5 7.5h6M9.5 11h4"/>',
  pass: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.2c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M14.5 10h3.5M14.5 13.5h2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.2"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  offline: '<path d="M2.5 8.8a14 14 0 0 1 4-2.6M9.6 5.2A14 14 0 0 1 21.5 8.8M5.6 12.3a9 9 0 0 1 3.7-2.1M14.7 10.3a9 9 0 0 1 3.7 2M8.9 15.7a4.5 4.5 0 0 1 6.2 0"/><circle cx="12" cy="19" r=".6"/><path d="M3.5 3.5l17 17"/>',
  slow: '<path d="M2.5 8.8a14 14 0 0 1 19 0" opacity=".3"/><path d="M5.6 12.3a9 9 0 0 1 12.8 0" opacity=".3"/><path d="M8.9 15.7a4.5 4.5 0 0 1 6.2 0"/><circle cx="12" cy="19" r=".6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.4a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 3.9"/><circle cx="12" cy="17.2" r=".5"/>',
  refresh: '<path d="M19.5 11.5a7.5 7.5 0 1 0-2.2 5.4"/><path d="M19.5 4.5v7h-7"/>'
};
const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || name}</svg>`;
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// tabBar({ tabs: [{ id, label, icon }], onSelect }) draws the tab bar in #tabs
// and returns { select, badge, label, hide, current }.
//   onSelect(id, { again }): the app shows that tab (its own rendering), and
//     calls select(id) for the bar, the panels (#panel-<id>) and the address.
//   Tapping the tab that's already open scrolls it back to the top; tapped
//   again at the top, onSelect(id, { again: true }) (a tab may reset itself).
//   Each tab keeps its place: switching back returns to where it was
//   (select(id, { top: true }) starts it at the top instead).
//   hash(id): the address for a tab ('#<id>' by default; null leaves it).
// action: { icon, label, onTap, id? } — the app's one main thing to do (Money's
// 記一筆, Law's 問法律), a round button of its own beside the bar, as iOS 26
// sets search apart: always a thumb away, never one tab among the others.
// With an id it's a screen of its own: select(id) lights it (aria-pressed)
// and no tab.
// The tab pill's slide (orbit.css .q-tabbar::before, --q-dur-snappy).
const SLIDE_MS = 340;
export function tabBar({ tabs, onSelect, onShow = null, hash = id => `#${id}`, nav = document.getElementById('tabs'), label: ariaLabel = '', action = null } = {}) {
  const buttons = new Map();
  let downOn = null;
  const places = {};
  const visited = new Set();
  let current = null;
  let actBtn = null;
  nav.classList.add('q-tabbar');
  nav.setAttribute('role', 'tablist');
  if (ariaLabel) nav.setAttribute('aria-label', ariaLabel);
  nav.style.setProperty('--q-tabs', String(tabs.length));
  // (The page knows it too: the rail's account sits under the tabs, orbit.css.)
  document.documentElement.style.setProperty('--q-tabs', String(tabs.length));
  // (A computer's side bar is headed by the app's mark and name: orbit.css html.q-desk.)
  const appId = document.documentElement?.dataset?.app;
  const name = BRANDS[appId]?.name || document.getElementById?.('title')?.textContent?.trim() || '';
  if (name) nav.style.setProperty('--q-desk-name', JSON.stringify(name));
  if (BRANDS[appId]) nav.style.setProperty('--q-desk-mark', `url("data:image/svg+xml,${encodeURIComponent(appIcon(appId, { crisp: true }))}")`);
  const again = id => {
    if ((globalThis.scrollY || 0) > 4) globalThis.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    else onSelect(id, { again: true });
  };
  for (const tab of tabs) {
    const b = node('button', { class: 'q-tab', id: `tab-${tab.id}`, type: 'button', role: 'tab', 'data-tab': tab.id, 'aria-controls': `panel-${tab.id}`, 'aria-selected': 'false', tabindex: '-1' });
    b.innerHTML = `<span class="q-tab-icon">${icon(tab.icon)}<b class="q-tab-badge" hidden></b></span><span class="q-tab-label"></span>`;
    b.querySelector('.q-tab-label').textContent = tab.label;
    // (Chosen as the finger lands, as iOS's tab bar does, not ~0.1 s later as
    // it lifts; the click that follows is then the same choice, not a second tap.)
    // (Not when a finger lands in the strip along the screen's foot where a
    // swipe up leaves the app: the bar's lower edge sits in it, as iOS's own
    // does. There the tab waits for the finger to lift (the click); a swipe
    // home takes the touch away first (pointercancel), so it never picks a
    // tab, as iOS's own tab bar, Jay 2026-11-05.)
    b.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || tab.id === current || b.hidden) return;
      if (e.pointerType !== 'mouse' && e.clientY > (globalThis.innerHeight || 0) - homeStrip()) return;
      downOn = { id: tab.id, t: Date.now() };
      haptic();
      choose(tab.id);
    });
    b.addEventListener('click', () => {
      const landed = downOn?.id === tab.id && Date.now() - downOn.t < 1500;
      downOn = null;
      if (landed) return;
      haptic();
      tab.id === current ? again(tab.id) : choose(tab.id);
    });
    buttons.set(tab.id, b);
  }
  nav.replaceChildren(...buttons.values());
  if (action) {
    nav.classList.add('q-tabbar-act');
    // (An AI action's bar stretches over the room it leaves when no Orbit AI is on the account.)
    if (action.ai) nav.classList.add('q-tabbar-ai');
    // (action.ai: an Orbit AI tab, gone with no Orbit AI on the account: aiLock.)
    const act = node('button', { class: 'q-tab-action', type: 'button', 'aria-label': action.label, ...(action.ai ? { 'data-ai-tap': '' } : {}) });
    // (A drawn icon as it is; a name from the bar's own set, + by default.)
    act.innerHTML = /^<svg/.test(action.icon || '') ? action.icon : icon(ICONS[action.icon] ? action.icon : '<path d="M12 5v14M5 12h14"/>');
    act.addEventListener('click', () => (haptic(), action.onTap?.()));
    if (action.id) act.setAttribute('aria-pressed', 'false');
    nav.after(act);
    actBtn = act;
  }
  // The chosen tab's pill (the bar's ::before) slides to it on a spring:
  // its place and width as CSS variables, set without a slide the first time.
  // (Each tab's place, read when the bar is laid out, never on a tap: a read
  // then laid the whole page out first, 30–120 ms on a mid-range phone.)
  const at = new Map();
  const pill = (still = false, id = current) => {
    const b = buttons.get(id);
    if (!b || b.hidden) return;
    if (still || !at.has(id)) for (const [tid, x] of buttons) at.set(tid, { x: x.offsetLeft, y: x.offsetTop, w: x.offsetWidth, h: x.offsetHeight });
    const p = at.get(id);
    if (!p.w) return at.clear();
    if (still) nav.style.setProperty('transition', 'none');
    nav.style.setProperty('--q-tab-x', `${p.x}px`);
    nav.style.setProperty('--q-tab-w', `${p.w}px`);
    // (Down the side rail: its place from the top.)
    nav.style.setProperty('--q-tab-y', `${p.y}px`);
    nav.style.setProperty('--q-tab-h', `${p.h}px`);
    if (still) requestAnimationFrame(() => requestAnimationFrame(() => nav.style.removeProperty('transition')));
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => pill(true)).observe(nav);
  // (The bar stays whole while scrolling. It used to draw in to its icons on
  // a scroll down; Jay 2026-10-30 had it looked at again and it went: it saved
  // 10 px, hid the labels the icons need, laid the bar out again on every
  // frame of a scroll, and an app's own jumps (a law's article, a field
  // brought above the keys) folded it by mistake.)
  // A tab answers the moment it's touched (Jay 2026-11-01: "smoothness and
  // speed"): it lights and its pill slides in this frame, and the app draws
  // the tab only after that has been painted. Drawing a tab takes 0.1–1 s on
  // a mid-range phone (measured), and for that long the bar used to stay
  // where it was, as if the tap hadn't landed. The page keeps showing the
  // old tab until the new one is drawn, as iOS does.
  const lit = id => {
    for (const [tid, b] of buttons) {
      const on = tid === id;
      if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
      if (b.tabIndex !== (on ? 0 : -1)) b.tabIndex = on ? 0 : -1;
    }
    pill(false, id);
  };
  let pending = 0;
  let mend = 0;
  let glide = 0;
  // A tab already drawn once is shown at once, as it was left (its panel kept
  // drawn, .q-tabpanel), and the app draws it again only once the pill has
  // landed (Jay 2026-11-05: "switching tab animation look different or lag
  // especially when that tab has more content"). Drawn in the pill's way, a
  // tab's 0.1–0.5 s of drawing (轉播, 賽事 on a mid-range phone, measured)
  // held the slide still and then jumped it to its end: in Chromium the
  // slide doesn't start until the main thread is free, and in Safari a
  // spring's linear() curve is run by the page, not the screen. A tab never
  // drawn has nothing to show and is drawn at once, as before.
  // (`early` is the tab shown ahead of the app; `prior` the one it replaced.)
  let early = null;
  let prior = null;
  const show = (id, from) => {
    if (from != null && from !== id) places[from] = globalThis.scrollY || 0;
    for (const tid of buttons.keys()) {
      const panel = document.getElementById(`panel-${tid}`);
      if (panel && panel.hidden !== (tid !== id)) panel.hidden = tid !== id;
    }
    current = id;
    try {
      const h = hash(id);
      if (h != null && location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search);
    } catch {}
    // (An app's own frame for the tab, a class on the page, set now so its
    // place can be scrolled to: Transit's map tab holds the page to one screen.)
    try {
      onShow?.(id);
    } catch {}
    globalThis.scrollTo?.(0, places[id] || 0);
    want = places[id] || 0;
  };
  // (The place it was left at, as asked when shown early: a page that can't
  // scroll that far yet, the tab it left still laid out (Transit's map holds
  // the page to one screen), is taken there once the app has drawn the tab.)
  let want = 0;
  const choose = id => {
    usageTab(id);
    lit(id);
    cancelAnimationFrame(pending);
    clearTimeout(mend);
    clearTimeout(glide);
    const was = early ? prior : current;
    const ready = id !== current && visited.has(id) && was != null && !reducedMotion() && document.getElementById(`panel-${id}`);
    if (ready) {
      prior = was;
      early = id;
      show(id, current);
    } else early = prior = null;
    const ask = () => {
      onSelect(id, { again: false });
      // (An app that didn't open it after all, a gate or a refusal: the bar
      // goes back to what's open.)
      mend = setTimeout(() => {
        if (early === id) {
          const back = prior;
          early = prior = null;
          if (back != null) show(back, id), lit(back);
        } else if (current !== id && current != null) lit(current);
      }, 1500);
    };
    // (After the pill's slide, 0.34 s, or after the next paint: a frame, then a task after it.)
    if (ready) glide = setTimeout(() => requestAnimationFrame(() => setTimeout(ask, 0)), SLIDE_MS);
    else pending = requestAnimationFrame(() => setTimeout(ask, 0));
  };
  nav.addEventListener('keydown', event => {
    const shown = [...buttons].filter(([, b]) => !b.hidden).map(([id]) => id);
    const i = shown.indexOf(current);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step || i < 0) return;
    event.preventDefault();
    const next = shown[(i + step + shown.length) % shown.length];
    choose(next);
    buttons.get(next)?.focus();
  });
  const api = {
    get current() {
      return current;
    },
    select(id, { top = false } = {}) {
      // (Shown already, ahead of the app: its place was put back then.)
      // (The app's redraw of the tab it still thinks is open, in the moment
      // before it's asked for the new one: it stays as the person chose.)
      if (early != null && id === prior && id !== early) return;
      const shownEarly = early === id;
      if (shownEarly) {
        early = prior = null;
        if (top) globalThis.scrollTo?.(0, 0);
        else if (want && (globalThis.scrollY || 0) < want - 1) {
          const y = want;
          globalThis.scrollTo?.(0, y);
          requestAnimationFrame(() => (globalThis.scrollY || 0) < y - 1 && globalThis.scrollTo(0, y));
        }
        want = 0;
      }
      const changed = current !== id;
      const first = current == null;
      if (changed && !first) places[current] = globalThis.scrollY || 0;
      current = id;
      // (The action's own screen: it's lit, and no tab is, the pill hidden.)
      if (action?.id) actBtn?.setAttribute('aria-pressed', String(id === action.id));
      nav.classList.toggle('q-tab-none', !buttons.has(id));
      // (The same tab again, as an app's redraw asks: nothing written, the pill left.)
      if (changed) requestAnimationFrame(() => pill(first));
      for (const [tid, b] of buttons) {
        const on = tid === id;
        if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
        if (b.tabIndex !== (on ? 0 : -1)) b.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(`panel-${tid}`);
        // (.q-tabpanel: hidden without dropping its drawing, orbit.css, so its
        // pictures are there at once when it's chosen again, never redrawn blank.)
        if (panel && !panel.classList.contains('q-tabpanel')) panel.classList.add('q-tabpanel');
        if (panel && panel.hidden !== !on) panel.hidden = !on;
        // A tab the person chose fades in the first time, as iOS 26's do (never
        // the first one: the page opens still); after that it's simply there:
        // a fade on every tap faded its logos in again each time (Jay
        // 2026-10-20: "images flashes every time I switch tab"). Opacity only:
        // a transform would make the panel hold its fixed children for the moment.
        // (Started by the Web Animations API where there is one: the class taken
        // off and put back needed a layout of the whole panel first, before the
        // app had even drawn it, on every tab tap.)
        const firstVisit = on && changed && !visited.has(tid);
        if (on) visited.add(tid);
        if (on && panel && firstVisit && !first && !reducedMotion()) {
          if (typeof panel.animate === 'function') panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
          else {
            panel.classList.remove('q-panel-in');
            void panel.offsetWidth;
            panel.classList.add('q-panel-in');
            panel.addEventListener('animationend', () => panel.classList.remove('q-panel-in'), { once: true });
          }
        }
      }
      // Only a change of tab moves the address (the first paint leaves it:
      // the app reads it to start).
      try {
        const h = changed && !first ? hash(id) : null;
        if (h != null && location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search);
      } catch {}
      if (changed && !first) {
        // After the app has drawn the tab (it does so right after select).
        const y = top ? 0 : places[id] || 0;
        globalThis.scrollTo?.(0, y);
        if (y) requestAnimationFrame(() => globalThis.scrollTo(0, y));
      }
    },
    // A count (a number or short text) on a tab's icon; 0/''/null hides it.
    // tone: 'bad' (red, default), 'warn', 'accent'; dot: a dot without text.
    badge(id, value, { tone = 'bad', dot = false } = {}) {
      const b = buttons.get(id)?.querySelector('.q-tab-badge');
      if (!b) return;
      const show = dot ? Boolean(value) : value != null && value !== '' && value !== 0 && value !== false;
      b.hidden = !show;
      b.textContent = show && !dot ? String(value) : '';
      b.className = `q-tab-badge${dot ? ' dot' : ''}${tone !== 'bad' ? ` ${tone}` : ''}`;
    },
    label(id, text) {
      const l = buttons.get(id)?.querySelector('.q-tab-label');
      if (l && l.textContent !== text) l.textContent = text;
    },
    hide(id, hidden = true) {
      const b = buttons.get(id);
      // (Already so: nothing to move.)
      if (!b || b.hidden === Boolean(hidden)) return;
      b.hidden = Boolean(hidden);
      const n = String([...buttons.values()].filter(x => !x.hidden).length);
      nav.style.setProperty('--q-tabs', n);
      document.documentElement.style.setProperty('--q-tabs', n);
      requestAnimationFrame(() => pill(true));
    }
  };
  return api;
}

// topActions(s, { help, refresh, extra }): the top-right of every app, in
// #top-actions: the account, and nothing else but what the app asks for.
//   refresh(): reloads the app's data (it may return a promise). On a touch
//     screen that is pull-to-refresh, the page dragged down from its top (the
//     kit's pullToRefresh), and no button; on a computer the button stays
//     (id="refresh", it spins while it's disabled). Either way `refresh`
//     in the result has a `disabled` an app sets while it loads: on a phone
//     it holds off a pull, on a computer it spins the button.
//   help(): only for an app with a help of its own: it keeps its 說明 button.
//     Without it there's none: 說明 is a tab of the Orbit Pass sheet (the
//     account button), opening on this app's guide.
// Returns { help, refresh } (the buttons, or null, or refresh's stand-in).
let stopPull = null;
// The top of every app's page on a touch screen is a pull to refresh (Jay
// 11-15: "I should not be able to scroll the top row … in theory should be a
// refresh trigger not just let me pull it all the way"): dragged down from
// the top, the page bounces as it always does (natively, never moved by hand),
// never the whole app, and let go past the mark it refreshes. An app that
// gave topActions a refresh runs it; any other is told as when it's back on
// the screen (a visibilitychange, which every app answers by reading again
// what's stale) and an orbit-refresh event.
const refreshAny = () => {
  globalThis.dispatchEvent?.(new Event('orbit-refresh'));
  document.dispatchEvent(new Event('visibilitychange'));
};
function pullAnyway() {
  if (typeof document === 'undefined' || stopPull || !globalThis.matchMedia?.('(pointer: coarse)').matches) return;
  stopPull = pullToRefresh(refreshAny);
}
pullAnyway();
export function topActions(s, { help = null, refresh = null, extra = null, into = document.getElementById('top-actions') } = {}) {
  const en = s.lang === 'en';
  let helpBtn = null;
  if (help) {
    helpBtn = node('button', { class: 'q-icon-btn', id: 'help-button', type: 'button', 'aria-label': en ? 'Help' : '說明', title: en ? 'Help' : '說明' });
    helpBtn.innerHTML = icon('help');
    helpBtn.addEventListener('click', () => help());
  }
  let refreshBtn = null;
  // (Also what runs when the connection comes back.)
  if (refresh) net.refresh = refresh;
  stopPull?.();
  stopPull = null;
  const pull = Boolean(refresh && globalThis.matchMedia?.('(pointer: coarse)').matches);
  // The button is always made (apps look up #refresh and set .disabled while
  // they load); on a phone it's hidden and the page pulls down instead,
  // held off while it's disabled.
  const refreshButton = refresh ? node('button', { class: 'q-icon-btn q-refresh', id: 'refresh', type: 'button', 'aria-label': en ? 'Refresh' : '重新整理', title: en ? 'Refresh' : '重新整理' }) : null;
  if (refreshButton) {
    refreshButton.innerHTML = icon('refresh');
    refreshButton.addEventListener('click', () => refresh());
    refreshBtn = refreshButton;
  }
  // (On a phone it waits hidden outside the bar, which it would otherwise widen.)
  document.getElementById?.('refresh')?.remove();
  if (pull) {
    refreshButton.hidden = true;
    refreshButton.style.display = 'none';
    document.body?.append(refreshButton);
  }
  if (pull) stopPull = pullToRefresh(() => refresh(), { disabled: () => refreshButton.disabled });
  else pullAnyway();
  into.classList.add('q-actions');
  into.replaceChildren(...[helpBtn, pull ? null : refreshButton, accountButton(s, { extra })].filter(Boolean));
  return { help: helpBtn, refresh: refreshBtn };
}

// Big numbers never wrap: they shrink (to 60% at most) to fit their box.
// (All reset, then all measured, then all set: one layout, not one a
// number. Widths are fractional: whole pixels rounded a 64.4px number into
// a 64px box, which then showed 11,7… instead of shrinking. Text doesn't
// narrow exactly with its size, −NT$1,052 at 13.2px still 75.9px in a 75px
// box, so each one shrunk is checked again and stepped down until it fits.)
// Securities' own copy was this; `node.__fit` is the text it
// was last fitted for (watchFit).
const textWidth = node => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().width;
};
export function fitNumbers(nodes) {
  const list = [...nodes];
  for (const node of list) {
    node.style.fontSize = '';
    node.__fit = node.textContent;
  }
  const sizes = list.map(node => {
    const box = node.getBoundingClientRect().width;
    const need = textWidth(node);
    if (!box || need <= box) return null;
    const full = parseFloat(getComputedStyle(node).fontSize);
    return Math.max(full * 0.6, Math.floor(((full * (box - 0.5)) / need) * 10) / 10);
  });
  list.forEach((node, i) => sizes[i] && (node.style.fontSize = `${sizes[i]}px`));
  list.forEach((node, i) => {
    if (!sizes[i]) return;
    const floor = sizes[i] * 0.85;
    for (let size = sizes[i]; size > floor && textWidth(node) > node.getBoundingClientRect().width - 0.5; ) node.style.fontSize = `${(size -= 0.4)}px`;
  });
}
// Keeps every `selector` number fitted: when its text changes (only those
// new or changed since they were last fitted: every one on every redraw was
// most of a tap's time), when its box resizes, and once the fonts load (a
// number fitted before its font came widens while its box doesn't move).
// `roots`: where to watch for redraws (the page by default).
export function watchFit(selector, { roots = null } = {}) {
  if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function' || typeof document === 'undefined') return () => {};
  const resized = new ResizeObserver(entries => fitNumbers(entries.map(e => e.target)));
  const seen = new WeakSet();
  const watch = new MutationObserver(() => {
    const nodes = [...document.querySelectorAll(selector)].filter(node => node.__fit !== node.textContent);
    for (const node of nodes) if (!seen.has(node)) (seen.add(node), resized.observe(node));
    if (nodes.length) fitNumbers(nodes);
  });
  for (const root of roots || [document.body]) if (root) watch.observe(root, { childList: true, subtree: true, characterData: true });
  const fonts = () => fitNumbers(document.querySelectorAll(selector));
  document.fonts?.addEventListener?.('loadingdone', fonts);
  return () => {
    watch.disconnect();
    resized.disconnect();
    document.fonts?.removeEventListener?.('loadingdone', fonts);
  };
}

// ---- 測試工具: the tester's tools (testtools.mjs), for the owner or a developer -----------------
//
// Hidden until unlocked on this device: seven taps on the Orbit Pass's
// 一般 heading within a few seconds, then a yes. Then a 測試工具 row under
// it: a moved clock, a place, the network off or slow, test notices, the
// app's own switches (globalThis.ORBIT_TEST_TOOLS). boot.js puts the clock,
// the place and the network in place before the app starts; a pill on the
// page says what's on. Loaded only when used.
const TESTER_KEY = 'orbit.tester';
export const testerOn = () => Boolean(readJson(TESTER_KEY, null)?.on);
const testerKit = () => import('./testtools.mjs');
export const openTester = s => testerKit().then(m => m.openTester(s || dataSession));
function testerHead(s, text, close) {
  let taps = [];
  return node('h3', {
    class: 'q-sheet-h',
    text,
    onclick: async () => {
      const now = performance.now();
      taps = [...taps.filter(t => now - t < 4000), now];
      if (taps.length < 7) return;
      taps = [];
      const m = await testerKit();
      if (await m.unlock(s)) {
        close();
        m.openTester(s);
      }
    }
  });
}
if (typeof window !== 'undefined' && globalThis.ORBIT_TEST?.on) {
  const pill = () => testerKit().then(m => m.pill(() => openTester())).catch(() => {});
  document.body ? setTimeout(pill, 600) : document.addEventListener('DOMContentLoaded', () => setTimeout(pill, 600));
}

// ---- 除錯紀錄: what an app did, for its maker to replay ---------------------------------------
//
// Each app notes what it worked something out from (rec(kind, data): Orbit
// Transit a trip's plans and the bikes round them, before they're ranked).
// The last of each kind is always kept, in memory only, so 複製 right after
// something looks wrong has it, with nothing switched on first. With 記錄
// on (Orbit Pass → 除錯紀錄; it stays on until switched off), every one is
// kept on this device, with the app's errors and the screens opened, up to
// about 2 MB, oldest gone first. Nothing leaves the device unless copied or
// shared, or sent by 傳給 Orbit (only what went wrong), and never the pass,
// a token or a key (left out by name).
const REC_KEY = 'orbit.rec';
const REC_ON = 'orbit.recOn';
const REC_MAX = 2_000_000;
// What 傳給 Orbit sends: what went wrong, never which screens were opened.
const REC_SEND = new Set(['error', 'slow', 'proxy-fail', 'net', 'update', 'reboot']);
const recLast = new Map();
const secret = /^(pass|passcode|token|secret|auth|authorization|password|apikey|api_key)$/i;
const recClean = x => JSON.parse(JSON.stringify(x ?? null, (k, v) => (secret.test(k) ? undefined : v)));
export const recOn = () => {
  try {
    return localStorage.getItem(REC_ON) === '1';
  } catch {
    return false;
  }
};
function recSaved() {
  try {
    return JSON.parse(localStorage.getItem(REC_KEY) || '[]');
  } catch {
    return [];
  }
}
const recRead = () => [...recSaved(), ...recPending];
// Written a second after the last entry, all at once: rewriting up to 2 MB at
// every entry (a burst of failed reads) would freeze the page.
let recPending = [];
let recTimer = 0;
function recPush(entry) {
  recPending.push(entry);
  if (!recTimer) recTimer = setTimeout(recFlush, 1000);
}
function recFlush() {
  recTimer = 0;
  if (!recPending.length) return;
  const list = recSaved();
  list.push(...recPending.splice(0));
  let text = JSON.stringify(list);
  while (text.length > REC_MAX && list.length > 1) {
    list.splice(0, Math.max(1, Math.ceil(list.length / 10)));
    text = JSON.stringify(list);
  }
  try {
    localStorage.setItem(REC_KEY, text);
  } catch {}
}
export function rec(kind, data) {
  let clean;
  try {
    clean = recClean(data);
  } catch {
    return;
  }
  const entry = { at: Date.now(), kind, data: clean };
  recLast.set(kind, entry);
  if (recOn()) recPush(entry);
}
export function setRecOn(on) {
  try {
    if (on) localStorage.setItem(REC_ON, '1');
    else localStorage.removeItem(REC_ON);
  } catch {}
  recMark();
}
export const recClear = () => {
  recLast.clear();
  recPending = [];
  try {
    localStorage.removeItem(REC_KEY);
  } catch {}
};
// How the frame is laid out right now (Jay 11-15: an iPad in Orbit's window
// kept the rail's room but drew no tabs, account or switcher, and no tool
// here shows it): the page's marks, its size and what the screen says, the
// tab bar's and the actions' boxes and how they're drawn, Orbit's frame's.
function layoutNow() {
  if (typeof document === 'undefined') return null;
  const box = sel => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const c = getComputedStyle(e);
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), d: c.display, v: c.visibility, o: c.opacity, t: c.transform === 'none' ? '' : c.transform, p: c.position, z: c.zIndex };
  };
  let frame = null;
  try {
    const f = globalThis.frameElement;
    if (f) {
      const r = f.getBoundingClientRect();
      frame = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), v: getComputedStyle(f).visibility, top: `${globalThis.top.innerWidth}x${globalThis.top.innerHeight}` };
    }
  } catch {}
  const mq = q => Boolean(globalThis.matchMedia?.(q).matches);
  // What is on top where the tab bar's first tab is, in this page and in Orbit's window.
  const name = e => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}` : '');
  let onTop = null;
  try {
    const t = document.querySelector('.q-tabbar .q-tab')?.getBoundingClientRect();
    if (t) {
      const x = t.left + t.width / 2, y = t.top + t.height / 2;
      const f = globalThis.frameElement?.getBoundingClientRect();
      const up = f ? globalThis.top.document.elementFromPoint(f.left + x, f.top + y) : null;
      onTop = { here: name(document.elementFromPoint(x, y)), orbit: f ? name(up) : '', orbitStyle: up && up !== globalThis.frameElement ? (c => `${c.position} z${c.zIndex} bg ${c.backgroundColor} pe ${c.pointerEvents} op ${c.opacity}`)(getComputedStyle(up)) : '' };
    }
  } catch {}
  return {
    onTop,
    cls: document.documentElement.className,
    vv: globalThis.visualViewport ? `${Math.round(visualViewport.width)}x${Math.round(visualViewport.height)}+${Math.round(visualViewport.offsetTop)}` : '',
    pointer: mq('(pointer: coarse)') ? 'coarse' : mq('(pointer: fine)') ? 'fine' : '',
    hover: mq('(hover: hover)'),
    fit: screenNow,
    tabbar: box('.q-tabbar'),
    actions: box('#top-actions'),
    appbar: box('.q-appbar'),
    scroll: [Math.round(document.body?.scrollTop || 0), Math.round(document.documentElement.scrollTop || 0)],
    frame
  };
}
// Everything to send: where and what, the last of each kind, and the log.
// What floats over the page now, here and in Orbit's window (Jay 11-24: an
// empty graphite panel over Sports' 賽事 on his iPad, nothing to say what it
// was): each fixed, sticky or top-layer box of some size that's seen, its tag,
// classes, place and colour; never its words. In the 除錯紀錄 when it's
// copied, and as it's recorded each time the app is shown again or turned.
export function layersNow() {
  const out = [];
  const look = (doc, where) => {
    if (!doc?.body) return;
    for (const el of doc.body.querySelectorAll('*')) {
      if (out.length >= 24) return;
      const cs = doc.defaultView.getComputedStyle(el);
      const top = el.matches?.('dialog[open], :popover-open');
      if (!top && cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 40 || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      out.push({ in: where, tag: el.tagName.toLowerCase(), cls: String(el.className?.baseVal ?? el.className ?? '').split(/\s+/).slice(0, 4).join('.'), at: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`, bg: cs.backgroundColor, ...(top ? { top: true } : {}), ...(el.childElementCount ? {} : { empty: true }) });
    }
  };
  try {
    look(document, 'app');
    if (globalThis.top !== globalThis) look(globalThis.top.document, 'orbit');
  } catch {}
  return out;
}
export function recDump(app = dataSession?.app || '') {
  const log = recRead();
  return JSON.stringify(
    {
      app,
      at: new Date().toISOString(),
      kit: globalThis.ORBIT_KIT?.version || '',
      page: typeof location !== 'undefined' ? location.pathname + location.hash : '',
      ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      installed: typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches,
      // (The screen, the window and iOS as the phone can tell them: usage.mjs deviceNow.)
      ...deviceNow(),
      layout: layoutNow(),
      layers: layersNow(),
      last: Object.fromEntries([...recLast].filter(([, e]) => !log.some(x => x.at === e.at && x.kind === e.kind))),
      log
    },
    null,
    1
  );
}
// While recording: the app's errors, and which screen (#hash) it was on.
function recMark() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('q-recording', recOn());
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', e => errSeen({ message: e.message, at: `${e.filename || ''}:${e.lineno || 0}:${e.colno || 0}`, stack: String(e.error?.stack || '').slice(0, 1500) }, e.filename));
  window.addEventListener('unhandledrejection', e => errSeen({ message: String(e.reason?.message || e.reason), stack: String(e.reason?.stack || '').slice(0, 1500) }));
  window.addEventListener('hashchange', () => recOn() && rec('screen', { hash: location.hash }));
  // A notice tapped while the app is open (sw.js notificationclick): to where it points, here.
  globalThis.navigator?.serviceWorker?.addEventListener?.('message', e => {
    if (e.data?.type !== 'orbit-notice') return;
    // (Another app's notice: taken only in Orbit's window, where every app opens in place.)
    if (e.data.other && !inSuite()) return;
    e.ports?.[0]?.postMessage('ok');
    goNotice(e.data.url);
  });
  if (document.documentElement) recMark();
}
// ---- An app's errors, gathered by themselves (Jay 12-07: "automatically detect bug and error and
// send to server as a list I can view in admin panel") ----
// Every uncaught error is kept in memory (the last ERR_KEEP, for 聯絡 Orbit's 除錯資料) and in the
// 除錯紀錄 while it records; each kind once a page, ERR_SEND at most, goes to the proxy a few seconds
// after (/eco { op: 'errors' }: Orbit-Core app-errors.js, which groups and counts them for the admin
// panel), never a network failure, another site's script or a browser extension's, nor from a page
// on this computer or under a test browser. No account, no address: the error, the page, the kit.
const ERR_KEEP = 20;
const ERR_SEND = 8;
const errRing = [];
const errSent = new Set();
let errQueue = [];
let errTimer = 0;
export const errNoise = (d, file = '') =>
  !String(d?.message || '').trim() ||
  /^Script error\.?$|ResizeObserver loop|AbortError|aborted|^(TypeError: )?(Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?|Network request failed)$/i.test(String(d.message)) ||
  /(chrome|moz|safari(-web)?)-extension:|webkit-masked-url:/i.test(`${d.at || ''} ${d.stack || ''}`) ||
  (Boolean(file) && typeof location !== 'undefined' && (() => {
    try {
      return new URL(file, location.href).origin !== location.origin;
    } catch {
      return false;
    }
  })());
function errSeen(d, file = '') {
  const entry = { at: Date.now(), kind: 'error', data: d };
  errRing.push(entry);
  if (errRing.length > ERR_KEEP) errRing.shift();
  if (recOn()) rec('error', d);
  else recLast.set('error', entry);
  if (errNoise(d, file) || typeof location === 'undefined' || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(location.hostname) || globalThis.navigator?.webdriver) return;
  const key = `${d.message}|${String(d.stack || d.at || '').split('\n')[1] || d.at || ''}`;
  if (errSent.has(key) || errSent.size >= ERR_SEND) return;
  errSent.add(key);
  errQueue.push({ message: d.message, where: d.at || '', stack: d.stack || '', page: location.pathname + location.hash });
  clearTimeout(errTimer);
  errTimer = setTimeout(errFlush, 4000);
}
function errFlush() {
  const errors = errQueue.splice(0);
  if (!errors.length) return;
  const app = dataSession?.app || (globalThis.__DEMO ? 'showcase' : location.pathname.split('/')[1] || 'home');
  // (Plain text: no preflight from a page off the proxy's own host.)
  fetch(`${API}/eco`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ op: 'errors', app: String(app).slice(0, 12), kit: globalThis.ORBIT_KIT?.version || '', ua: navigator.userAgent.slice(0, 200), demo: Boolean(globalThis.__DEMO), errors }) }).catch(() => {});
}
// What 聯絡 Orbit attaches: what went wrong lately (the errors kept in memory and the 除錯紀錄's), the
// device and the page, as 傳給 Orbit sends (only REC_SEND's kinds).
export function contactLog(app = dataSession?.app || '') {
  const d = JSON.parse(recDump(app));
  const log = d.log || [];
  const recent = errRing.filter(e => !log.some(x => x.at === e.at && x.kind === e.kind));
  d.log = [...recent, ...log].filter(e => REC_SEND.has(e.kind)).sort((a, b) => a.at - b.at).slice(-300);
  d.last = Object.fromEntries(Object.entries(d.last || {}).filter(([k]) => REC_SEND.has(k)));
  delete d.layout;
  delete d.layers;
  return d;
}

// ---- 聯絡 Orbit (contact.mjs): the Pass sheet's row, the account's dot, the one tip ----
// Jay's answers not read: the wallet says how many and when the last came (Orbit-Core inbox.js,
// eco.js publicWallet); read here once the sheet has listed them, until the wallet catches up.
const CONTACT_READ = 'orbit.contactRead';
const contactPaints = new Set();
export function contactUnread(s) {
  const c = s?.wallet?.contact;
  if (!c?.unread) return 0;
  return (c.at || 1) > Number(readStore(CONTACT_READ) || 0) ? c.unread : 0;
}
export function openContactSheet(s) {
  return import('./contact.mjs').then(m =>
    m.openContact(s, {
      log: () => contactLog(s.app),
      seen: () => {
        writeStore(CONTACT_READ, String(Date.now()));
        contactPaints.forEach(f => f());
      },
      sent: () => askReplyNotices(s)
    })
  );
}
// After a message to Jay goes out (Jay 12-09: "ask user if they wanna turn it on when they
// send a thing (but they can dismiss it to not show again)"): when his answers wouldn't come
// as a notice here (notices off, not allowed on this device, or 聯絡 Orbit's kind off), the
// kit's ask offers that one kind. 開啟 turns on only it: with notices off till now, every
// app's own stay off (an app's own switch, NOTICE_KINDS), so nothing else starts arriving.
// 不用了 is for good on this device; blocked in the phone's settings, it isn't asked.
const REPLY_ASK = 'orbit.contact.noticeAsk';
export function replyNoticesWanted(prefs = notifyPrefs(), permission = globalThis.Notification?.permission) {
  if (!permission || permission === 'denied') return false;
  return !(prefs.on === true && permission === 'granted' && !prefs.off.includes('pass:all') && !prefs.off.includes('pass:reply'));
}
// What 開啟 leaves the prefs as: on, 聯絡 Orbit's on, and, when notices were off, each app's off.
export function replyNoticesOn(prefs, apps = Object.keys(NOTICE_KINDS).filter(a => a !== 'pass')) {
  const off = prefs.off.filter(k => k !== 'pass:all' && k !== 'pass:reply');
  if (prefs.on !== true) for (const a of apps) if (!off.includes(`${a}:all`)) off.push(`${a}:all`);
  return { ...prefs, on: true, off };
}
async function askReplyNotices(s) {
  if (globalThis.__DEMO || !s?.pass || !('Notification' in globalThis) || readStore(REPLY_ASK)) return;
  if (!replyNoticesWanted()) return;
  const en = s.lang === 'en';
  const was = notifyPrefs().on === true;
  const yes = await ask({
    lang: s.lang,
    icon: 'bell',
    tint: 'var(--q-red)',
    title: en ? 'Get a notice when Jay replies?' : 'Jay 回覆時通知你？',
    body: was ? (en ? 'Turns on replies from Orbit on this device.' : '在這台裝置開啟「Orbit 的回覆」通知。') : en ? 'Only this kind of notice: other apps’ notices stay off. Change it any time in Orbit Pass › Notices.' : '只開這一種通知，其他 App 的通知不會因此打開。隨時可以在 Orbit Pass 的通知裡改。',
    ok: en ? 'Turn on' : '開啟',
    cancel: en ? 'No thanks' : '不用了'
  });
  if (!yes) return void writeStore(REPLY_ASK, String(Date.now()));
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission().catch(() => 'denied');
  if (p !== 'granted') return void toast(en ? 'Allow notifications in system settings.' : '請到系統設定允許通知。');
  savePrefs(replyNoticesOn(notifyPrefs()), s);
  enablePush(s, true);
  toast(en ? 'You’ll get a notice when Jay replies' : 'Jay 回覆時會通知你');
}
// The door to this Pass for the AI apps a person uses (Jay 12-18: "開放給大家，放在Orbit Pass的選項",
// "開放接給所有外部來源"): Claude or any app that takes an MCP connector. How to add it, the
// address to paste (mcp.js), and how to cut it off. Approving it is on site/app/mcp/.
// (One address in every build, mcp.<domain>, the proxy's.)
export const MCP_CONNECTOR = MCP;
function connectorRow(s) {
  if (globalThis.__DEMO) return null;
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  return cell({ icon: icons.spark, tint: 'var(--q-orange)', title: T('接到 AI 助理', 'Connect an AI assistant'), sub: T('Claude 或其他支援 MCP 的 App', 'Claude or another app that takes MCP'), chevron: true, onClick: () => openConnector(s) });
}
function openConnector(s) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  // Drawn as the Pass's own rows (Jay 12-18: "很醜"): a short line, three numbered rows in one
  // group, the address on one line in the second with 複製 beside it, a short line under.
  // The first row names no one app's menus (Jay 12-18: "Cut the Claude thing cause any
  // could"): any app that takes MCP keeps its custom connectors in its own settings.
  const copy = node('button', {
    class: 'q-cell-act',
    type: 'button',
    text: T('複製', 'Copy'),
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(MCP_CONNECTOR);
        copy.textContent = T('已複製', 'Copied');
      } catch {}
    }
  });
  const step = (n, title, sub, end) =>
    node('div', { class: 'q-cell' }, [node('span', { class: 'q-cell-icon q-mcp-n', style: '--q-cell-tint:var(--q-gray)', text: String(n) }), node('span', { class: 'q-cell-text' }, [node('span', { text: title }), sub]), end].filter(Boolean));
  sheet({
    title: T('接到 AI 助理', 'Connect an AI assistant'),
    body: [
      node('p', { class: 'q-sheet-note', text: T('AI 可以讀取、修改你的 Orbit 資料，每次修改都能復原。', 'The AI can read and change your Orbit data; every change can be undone.') }),
      node('h3', { class: 'q-sheet-h', text: T('怎麼接', 'How') }),
      node('div', { class: 'q-rows q-pass-group' }, [
        step(1, T('新增自訂連接器', 'Add a custom connector'), node('small', { text: T('在 AI App 的連接器設定裡', 'In your AI app’s connector settings') })),
        step(2, T('貼上網址', 'Paste the address'), node('small', { class: 'q-mcp-url', text: MCP_CONNECTOR }), copy),
        step(3, T('登入，按「允許」', 'Sign in, tap Allow'), node('small', { text: T('先確認 App 名稱和網址', 'Check the app’s name and address first') }))
      ]),
      node('h3', { class: 'q-sheet-h', text: T('可以問什麼', 'What to ask') }),
      node('div', { class: 'q-rows q-pass-group' }, [
        ...[
          [icons.calendar, 'var(--q-red)', T('我今天有什麼事？', 'What’s my day like?')],
          [icons.pin, 'var(--q-blue)', T('怎麼從台北車站去淡水？', 'How do I get to Tamsui from Taipei?')],
          [icons.tv, 'var(--q-green)', T('今晚有什麼比賽？在哪台？', 'What’s on tonight, and where?')],
          [icons.chat, 'var(--q-orange)', T('午餐 85 元，記一筆', 'Lunch was NT$85: log it')]
        ].map(([icon, tint, title]) => cell({ icon, tint, title })),
        cell({ icon: icons.book, tint: 'var(--q-gray)', title: T('每個 App 可以問的', 'What to ask each app'), chevron: true, onClick: () => openLink(MCP_CONNECTOR) })
      ]),
      node('p', { class: 'q-sheet-note', text: T('只接你信任的 App，讀走的資料由它保管。要中斷：在那個 App 移除，或選「登出其他所有裝置」。', 'Connect only apps you trust: what they read, they keep. To cut one off, remove it there or choose Sign out other devices.') })
    ],
    closeLabel: T('關閉', 'Close')
  });
}
function contactRow(s, act) {
  const en = s.lang === 'en';
  // (A showcase demo has no Pass of its own to write from: the mail address, then.)
  if (globalThis.__DEMO) return act('chat', 'var(--q-blue)', en ? 'Contact Orbit' : '聯絡 Orbit', () => (location.href = `mailto:${HELLO}`), { sub: HELLO });
  const n = contactUnread(s);
  const row = act('chat', 'var(--q-blue)', en ? 'Contact Orbit' : '聯絡 Orbit', () => openContactSheet(s), { sub: n ? (en ? 'Jay replied' : 'Jay 回覆你了') : en ? 'Report a problem or share an idea' : '回報問題、提建議' });
  if (n) row.classList.add('q-contact-new');
  return row;
}
let contactTold = false;
function contactOffer(s) {
  const tryNow = () => {
    if (contactTold || !contactUnread(s) || !kindOn('pass', 'reply') || covered()) return;
    const en = s.lang === 'en';
    if (
      quietTip({
        accent: '#0a84ff',
        mark: node('span', { class: 'q-tip-mark', html: icons.chat || '' }),
        label: en ? 'Contact Orbit' : '聯絡 Orbit',
        title: en ? 'Jay replied' : 'Jay 回覆你了',
        line: en ? 'Your message to Orbit has an answer.' : '你傳給 Orbit 的訊息有回覆了。',
        go: en ? 'Read' : '查看',
        onGo: () => openContactSheet(s)
      })
    )
      contactTold = true;
  };
  tryNow();
  s.on?.('wallet', () => setTimeout(tryNow, 1500));
}

function recRows(s, note) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  const sub = node('small');
  // (Its buttons only while recording: off, the row is one line.)
  const acts = node('div', { class: 'q-rec-acts' });
  const paint = () => {
    sub.textContent = recOn() ? T(`記錄中・${recRead().length} 筆`, `Recording · ${recRead().length}`) : T('關閉', 'Off');
    acts.hidden = !recOn();
  };
  paint();
  const send = async how => {
    const text = recDump(s.app);
    if (how === 'share' && navigator.share) {
      const file = new File([text], `${s.app}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    }
    await navigator.clipboard.writeText(text);
    note.textContent = T(`已複製（${Math.round(text.length / 1024)} KB）`, `Copied (${Math.round(text.length / 1024)} KB)`);
  };
  const btn = (label, fn) => node('button', { class: 'q-chip', type: 'button', text: label, onclick: () => fn().catch(() => (note.textContent = T('沒辦法複製', 'Couldn’t copy'))) });
  acts.replaceChildren(
    ...[
      // (傳給 Orbit: only what went wrong, on this tap, into Orbit's mailbox as a 問題回報 (inbox.js
      // contactOp, Jay 12-09: the weekly AI review is gone); an answer comes back in 聯絡 Orbit.)
      s.op
        ? node('button', {
            class: 'q-chip',
            type: 'button',
            text: T('傳給 Orbit', 'Send to Orbit'),
            onclick: async () => {
              const d = JSON.parse(recDump(s.app));
              d.log = (d.log || []).filter(e => REC_SEND.has(e.kind)).slice(-300);
              d.last = Object.fromEntries(Object.entries(d.last || {}).filter(([k]) => REC_SEND.has(k)));
              if (!d.log.length && !Object.keys(d.last).length) return void (note.textContent = T('沒有錯誤可以傳', 'No errors to send'));
              note.textContent = T('傳送中…', 'Sending…');
              try {
                await s.op('contact', { do: 'send', kind: 'bug', app: s.app, lang: s.lang, text: T('（從除錯紀錄傳來）', '(Sent from the debug log)'), log: d });
                note.textContent = T('已傳給 Orbit，謝謝', 'Sent to Orbit, thanks');
              } catch {
                note.textContent = T('沒傳出去，等一下再試', 'Not sent; try again soon');
              }
            }
          })
        : null,
      btn(T('複製紀錄', 'Copy'), () => send('copy')),
      btn(T('分享檔案', 'Share file'), () => send('share')),
      btn(T('清除', 'Clear'), async () => {
        recClear();
        paint();
        note.textContent = T('已清除', 'Cleared');
      })
    ].filter(Boolean)
  );
  return node('div', { class: 'q-rec' }, [
    node('div', { class: 'q-cell' }, [
      // (The kit's icon, as Safari's row above: the 🐞 emoji was the sheet's only one, 11-12.)
      node('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-gray)', html: icons.history }),
      node('span', { class: 'q-cell-text' }, [node('span', { text: T('除錯紀錄', 'Debug log') }), sub]),
      toggle(recOn(), T('記錄操作過程', 'Record what the app does'), on => {
        setRecOn(on);
        paint();
      })
    ]),
    acts
  ]);
}

// ---- 中場休息: how long the break has left, the same in every app ----------------------------
// When a half ended, to the second: the latest play on the wall clock in
// ESPN's game summary (soccer's 'halftime' key event, basketball's End
// Period: checked live 2026-10-17). The break's
// length is the league's rule; past it, the countdown goes and 中場休息
// stays alone. Kept on the phone for the rest of the break, so reopening
// the app doesn't ask again. Every countdown shown ticks from one beat,
// never a redraw (an element with halftimeAttrs).
const HALFTIME_MIN = { soccer: 15, basketball: 15 };
const HALFTIME_KEY = 'orbit.halftime';
export const halftimeMinutes = (sport, league = '') => HALFTIME_MIN[sport] ?? null;
export function halftimeStartOf(summary) {
  const ball = soccerStopOf(summary);
  if (ball !== undefined) return ball;
  const plays = [...(summary?.plays || []), ...(summary?.keyEvents || [])];
  const at = plays.map(p => Date.parse(p?.wallclock || '')).filter(Number.isFinite);
  return at.length ? Math.max(...at) : null;
}
// Soccer: the whistle that ended the period now over. ESPN's own
// 'halftime' (or end of regular time) key event when it has one; some
// feeds have none (the Scottish Premiership's lists only goals, cards and
// subs: Falkirk v Celtic, 2026-11-01, 中場休息 with no countdown, the
// break timed from the 38' goal and long over). Then: the period's kick-off
// from its plays (a play's wall clock less its game clock), plus the minute
// the clock stopped on (45'+3' is the 48th minute: 47 played). undefined
// for a summary that isn't soccer's; null when nothing dates the period.
const BALL_BASE = [0, 0, 2700, 5400, 6300];
export function soccerStopOf(summary) {
  const status = summary?.header?.competitions?.[0]?.status || {};
  const shown = /^(\d+)'(?:\+(\d+)')?$/.exec(String(status.displayClock || '').trim());
  if (!shown) return undefined;
  const period = Number(status.period) || 1;
  const plays = [...(summary?.keyEvents || []), ...(summary?.commentary || []).map(c => c?.play).filter(Boolean)].filter(p => (p?.period?.number ?? period) === period && Number.isFinite(Date.parse(p?.wallclock || '')));
  const stops = plays.filter(p => /half-?time|^end-(regular|extra)/i.test(p?.type?.type || '')).map(p => Date.parse(p.wallclock));
  if (stops.length) return Math.max(...stops);
  const base = BALL_BASE[period] ?? 0;
  const kicks = plays
    .filter(p => Number.isFinite(p?.clock?.value) && p.clock.value >= base)
    .map(p => Date.parse(p.wallclock) - (p.clock.value - base) * 1000)
    .sort((a, b) => a - b);
  if (!kicks.length) return null;
  const kick = kicks[Math.floor(kicks.length / 2)];
  const played = (Number(shown[1]) + Number(shown[2] || 0) - 1) * 60 - base;
  return Math.max(kick + played * 1000, ...plays.map(p => Date.parse(p.wallclock)));
}
// "12:34" left at `now`; '' once the break's length is up.
export function halftimeClock(end, now = Date.now()) {
  const s = Math.ceil((end - now) / 1000);
  return end && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
}
const halftimeEnds = (() => {
  try {
    const kept = JSON.parse(localStorage.getItem(HALFTIME_KEY) || '{}');
    // A break long over is forgotten.
    return new Map(Object.entries(kept).filter(([, end]) => end > Date.now() - 3_600_000));
  } catch {
    return new Map();
  }
})();
const halftimeAsked = new Map();
export const halftimeEnd = key => halftimeEnds.get(String(key)) ?? null;
// A game at half-time: its break's end found once (read: () => ESPN's
// summary of it), then ticking. A summary not yet at the break (a cached
// copy from before the whistle) is asked again 20 s later.
export function watchHalftime(key, { sport, league = '', read }) {
  const minutes = halftimeMinutes(sport, league);
  return minutes ? watchBreak(key, { seconds: minutes * 60, read, test: /HALFTIME|^HT$|^half/i }) : null;
}

// ---- Every break, timeouts too: the same countdown -------------------------------------------
// A game stopped by its rules: half-time, a period or quarter over, the
// break between innings, a timeout (a team's, the officials' TV one). Its length is the league's rule; its start the
// stopping play's clock on the wall in ESPN's summary. (No countdown for a
// stop with no set length: an injury, a review, a rain delay.)
//   basketball  NBA: 2:10 between quarters and before overtime; a period's
//               first two timeouts are its mandatory ones, 3:00 to play
//               again (Rule 5's 2:45 and the walk back: Pistons at Heat's
//               six, 2026-10-23; 3:15 on national TV), any more 1:15.
//   soccer      half-time 15 min, 5 before extra time, 1 at its half.
//   baseball    MLB: the inning break and a pitching change 2:15 (3:10 in the play-offs).
const BREAK_SECONDS = {
  basketball: { half: 900, period: 130, timeout: 75 },
  soccer: { half: 900, extra: 300, etHalf: 60 },
  baseball: { inning: 135, pitching: 135 }
};
const BREAK_POST = { baseball: { inning: 190, pitching: 190 } };
// The break a game is in now, from its status ({ name: ESPN's code, period,
// short }) and the last play ({ lastType, lastId, half }), or null.
// `post`: a play-off game. { kind, seconds, test, play } (test: what the
// summary's status says during it; play: the stopping play's id).
export function breakOf({ sport, league = '', status = {}, live = {}, post = false }) {
  if (status.state && status.state !== 'in') return null;
  if (status.delayed) return null;
  const len = { ...BREAK_SECONDS[sport], ...(post ? BREAK_POST[sport] : null) };
  const code = `${status.name || ''}`;
  const pick = (kind, test, play = '') => (len[kind] ? { kind, seconds: len[kind], test, play } : null);
  if (/HALFTIME_ET|HALF_TIME_ET/.test(code)) return pick('etHalf', /HALF/i);
  if (/HALFTIME/.test(code)) return pick('half', /HALFTIME|^HT$|^half/i);
  if (sport === 'soccer' && /END_OF_REGULATION|END_REGULATION|END_OF_REGULAR/.test(code)) return pick('extra', /END/i);
  if (/END_PERIOD|END_OF_PERIOD/.test(code) || (sport !== 'baseball' && /^end of/i.test(status.short || ''))) {
    if (sport !== 'baseball') return pick('period', /END/i);
  }
  if (sport === 'baseball' && (live.half === 'mid' || live.half === 'end')) return pick('inning', /^(mid|end)/i);
  const last = `${live.lastType || ''}`;
  if (sport === 'baseball' && /pitching change/i.test(last)) return pick('pitching', /./, live.lastId);
  if (/timeout/i.test(last) && !/end (of )?timeout/i.test(last)) {
    const b = pick('timeout', /./, live.lastId);
    return b && league === 'nba' ? { ...b, mandatory: { first: 2, local: 180, national: 195 } } : b;
  }
  return null;
}
// The break's countdown: its end found once (read: () => ESPN's summary of
// the game), then ticking with the half-time ones (the same beat, the same
// halftimeAttrs on what shows it). `play`: the stopping play's id (its own
// clock, not the latest); `test`: the summary's status says the break (a
// copy from before it isn't taken, and is asked again 20 s later).
// `mandatory`: { first, local, national }: a period's first timeouts run
// longer (the NBA's TV ones), national TV longer still (the summary says
// which, and which timeout of its period this is).
const isTimeout = p => /timeout/i.test(p?.type?.text || '') && !/end (of )?timeout/i.test(p?.type?.text || '');
function breakSeconds(summary, own, seconds, mandatory) {
  if (!mandatory || !own) return seconds;
  const plays = summary?.plays || [];
  const at = plays.indexOf(own);
  const n = plays.slice(0, at + 1).filter(p => isTimeout(p) && p?.period?.number === own?.period?.number).length;
  if (!n || n > mandatory.first) return seconds;
  // National on TV or streamed (Prime Video's Rockets at Spurs, 2026-10-23: its timeouts ran 3:15 and more, counted as local's 3:00).
  const national = (summary?.header?.competitions?.[0]?.broadcasts || []).some(b => b?.isNational);
  return national ? mandatory.national : mandatory.local;
}
export function watchBreak(key, { seconds, read, test = /./, play = '', mandatory = null }) {
  key = String(key);
  // The beat on first, whatever's known: a break's end kept from before (the
  // app opened again mid-break) never started it, and its countdown moved
  // only when the list was drawn again, every few seconds.
  halftimeBeat();
  if (!seconds || halftimeEnds.has(key) || Date.now() - (halftimeAsked.get(key) || 0) < 20_000) return halftimeEnd(key);
  halftimeAsked.set(key, Date.now());
  // Not found yet (the summary a step behind the list: a half ended on a
  // review still read "End of 2nd Quarter"): asked again 20 s on by itself
  // while the break is on screen, up to 5 minutes. (It waited for the list
  // to be drawn again, and a half-time's list, nothing moving, never was:
  // Rockets at Spurs, 2026-10-23, 中場休息 with no countdown.)
  const again = n => {
    if (halftimeEnds.has(key) || n >= 15 || typeof document === 'undefined' || !document.querySelector(`[data-halftime="${CSS.escape(key)}"]`)) return;
    setTimeout(() => {
      halftimeAsked.set(key, Date.now());
      ask(n + 1);
    }, 20_000);
  };
  const ask = n =>
    Promise.resolve()
      .then(read)
      .then(summary => {
        const status = summary?.header?.competitions?.[0]?.status?.type || {};
        const own = play ? [...(summary?.plays || []), ...(summary?.drives?.current?.plays || []), ...(summary?.drives?.previous || []).flatMap(d => d?.plays || [])].find(p => String(p?.id) === String(play)) : null;
        // Never after now: a game's feed can stamp its plays minutes ahead (Clippers at Lakers, 2026-10-23: 2:37), a 暫停 5:54.
        const stamped = own ? Date.parse(own.wallclock || '') : play ? null : halftimeStartOf(summary);
        const start = stamped && Math.min(stamped, Date.now());
        if (!Number.isFinite(start) || !start || (!play && !test.test(`${status.name || ''} ${status.shortDetail || ''}`.trim()) && !test.test(status.shortDetail || ''))) return again(n);
        halftimeEnds.set(key, start + breakSeconds(summary, own, seconds, mandatory) * 1000);
        try {
          localStorage.setItem(HALFTIME_KEY, JSON.stringify(Object.fromEntries(halftimeEnds)));
        } catch {}
        halftimeBeat();
      })
      .catch(() => again(n));
  ask(0);
  halftimeBeat();
  return null;
}
// What an element showing a game's break carries for the beat: its key and
// the words before the countdown ('中場休息', or '' for the countdown alone).
export const halftimeAttrs = (key, label = '') => ({ 'data-halftime': String(key), 'data-halftime-label': label });
let halftimeTimer = 0;
function halftimeBeat() {
  if (halftimeTimer || typeof document === 'undefined') return;
  const tick = () => {
    const shown = document.querySelectorAll('[data-halftime]');
    for (const node of shown) {
      const text = [node.dataset.halftimeLabel, halftimeClock(halftimeEnd(node.dataset.halftime))].filter(Boolean).join(' ');
      if (node.textContent !== text) node.textContent = text;
    }
  };
  // A quarter of a second: each second's change shown as it comes (a 1 s
  // timer drifts against the break's own second, steps uneven); only text
  // that changed is written.
  tick();
  halftimeTimer = setInterval(tick, 250);
}

// ---- A live number that changed: a small spring pop -------------------------------------------
//
// Any element with data-q-live="<key>" (a score, a price, a balance) pops
// once when its text changes, wherever the app's redraw put it (the key
// carries it across a node replaced by a redraw). Never in the first
// seconds after opening (the page opens still), nor while hidden, nor with
// less movement asked. The app only marks its numbers.
export const LIVE_QUIET_MS = 6000;
const liveSeen = new Map();
export function liveChanged(key, text, now = globalThis.performance?.now?.() ?? Date.now()) {
  const before = liveSeen.get(key);
  liveSeen.set(key, text);
  // (A number for a number: '…' or '–' becoming one is it arriving, not changing.)
  return before != null && before !== text && /\d/.test(before) && /\d/.test(text) && now > LIVE_QUIET_MS;
}
function watchLive() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || document.__orbitLive) return;
  document.__orbitLive = true;
  const pop = el => {
    if (reducedMotion() || document.hidden) return;
    el.classList.remove('q-bump');
    void el.offsetWidth;
    el.classList.add('q-bump');
    el.addEventListener('animationend', () => el.classList.remove('q-bump'), { once: true });
  };
  const check = el => {
    const key = el.dataset.qLive;
    if (key && liveChanged(key, el.textContent.trim())) pop(el);
  };
  const scan = () => document.querySelectorAll('[data-q-live]').forEach(el => liveSeen.set(el.dataset.qLive, el.textContent.trim()));
  new MutationObserver(list => {
    const found = new Set();
    for (const m of list) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const own = t?.closest?.('[data-q-live]');
      if (own) found.add(own);
      for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches('[data-q-live]') ? [n] : n.querySelectorAll('[data-q-live]')).forEach(x => found.add(x));
    }
    found.forEach(check);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  scan();
}
watchLive();

// Orbit's window: its switcher, back and forward (last, once everything above is defined).
if (typeof document !== 'undefined' && inSuite()) {
  import('./suite.mjs')
    .then(m => m.start())
    .catch(() => {});
} else if (typeof document !== 'undefined' && globalThis.top === globalThis && !globalThis.navigator?.webdriver) {
  // (A window that isn't Orbit's: into it, suite.mjs intoOrbit.)
  import('./suite.mjs')
    .then(m => m.intoOrbit({ standalone: isStandalone(), phone: isPhoneOrTablet() }))
    .catch(() => {});
}
