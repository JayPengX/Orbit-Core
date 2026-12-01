// ---- eco.js ----
// /eco: the Orbit Pass, one account for every Orbit app (Orbit
// Securities, with Orbit Sports, Orbit Words, Orbit Class and the rest
// beside them). Practice money only.
//
// The pass is a 10-character code, stored only as its SHA-256 (the
// account's document id), and typed only to sign in. Signing in gives the
// device a refresh token and the app a short session token; everything else
// is done with the session. Devices never keep the pass itself. Behind it:
//
//   - the wallet (collection `eco-wallets`): the shared NT$ money pool and
//     what the apps share with each other, as JSON this Worker merges itself
//     (mergeWallet):
//       entries   money in or out of the pool, each with a fixed id, so the
//                 same entry sent twice counts once
//       snap      each app's latest figures, newest wins per app (Securities'
//                 own cash and holdings)
//       settings  newest wins per key (affinities, looks,
//                 notice switches)
//       apps      when each app was first and last opened
//       inbox     other passes' app data a merge brought in, per app
//       live      each app's live session: { [app]: { sid, t } }. Every app
//                 runs at once; one app runs in one place (a device, or
//                 Safari beside the home-screen app) at a time
//       sec       the token generation (bumped to sign every device out);
//                 `fresh`: a pass someone handed over, not yet replaced
//                 (freshPass below); `level`: what the pass may spend
//                 (levelOf below)
//   - each app's own data (ECO_APPS[app].collection), under the same id;
//   - inbox documents (`eco-inbox`), device codes (`eco-pairs`) and Orbit
//     Class share keys (`eco-shares`).
//
// With a session token (`qt`):
//   GET    /eco?qt=T[&app=A][&inbox=1][&w=W][&since=U]   the wallet, app A's
//            data; `active` says whether this session is app A's live
//            one, and while it is a fresh `token` comes back. The wallet the
//            device holds (`w`, its walletTime) isn't sent again (`same`); nor
//            is A's data when it's still the one of `since` (its updateTime):
//            { unchanged: true, updateTime } in place of `payload`
//   PATCH  /eco?qt=T[&app=A]  { payload?, wallet? }   only while live
//   DELETE /eco?qt=T[&app=A][&inbox=ID]   the account (or one app's data)
//   POST   /eco { op: 'create-start', addr, app, lang? }  a code to that address
//   POST   /eco { op: 'create', addr, code, app }     a new 基本 pass with it, signed in
//   POST   /eco { op: 'login', passcode, app }        sign in on this device
//   POST   /eco { op: 'refresh', refresh, app, claim?, data?, inbox?, w?, since? }
//   POST   /eco { op: 'pair-create', qt }             a device code (10 min)
//   POST   /eco { op: 'pair-redeem', code, app }      sign in with it
//   POST   /eco { op: 'handoff', qt }                 sign-in for a link
//   POST   /eco { op: 'redeem', handoff, app }        …redeemed by the app
//   POST   /eco { op: 'signout-all', qt }             every other device out
//   POST   /eco { op: 'rotate', qt }                  a new pass, same account
//   POST   /eco { op: 'merge', qt, sources: [{ passcode }] }  other passes in
//   POST   /eco { op: 'share-create', qt }            an Orbit share key
//   POST   /eco { op: 'share-redeem', qt, key }       a copy of that schedule
//   POST   /eco { op: 'admin', token, action }        the store's clean-up
//   POST   /eco { op: 'passkey-…' }                    passkeys (passkey.js)
//   POST   /eco { op: 'mail-…' }                       the recovery email (pass-mail.js)
//   POST   /eco { op: 'now', qt, set?, family? }       what's under way, the family's notebook (below)

import { cleanReport, REC_PREFIX } from './rec-weekly.js';
import { retire } from './money.js';
import { storeReady, stamp } from './doc-store.js';
import { tokenSecret, signToken, readToken, seal, unseal, sessionLimited, SESSION_MS, REFRESH_MS, HANDOFF_MS } from './orbit-token.js';
import { admit, seenNow, limitOf, fullBody, doorShut } from './door.js';
import { handleAdmin, readDev } from './eco-admin.js';
import { passkeyBegin, passkeyLogin, passkeyAddBegin, passkeyAdd, passkeyRemove, passkeyProve, passkeySummary, pointPasskeys, dropIndex, passkeyIds } from './passkey.js';
import { mailBegin, mailConfirm, mailRemove, mailRecoverBegin, mailRecover, signupMailBegin, signupMailProve, mailSummary, mailOf, pointMail, dropMailIndex, mailReady, claimMail } from './pass-mail.js';
import { privacyDo } from './privacy-mail.js';
import { PAY_WEEK, weekStart, mondayId, reliefCheck, reliefEntry } from './kit/pay.mjs';
import { aiLeft } from './ai-allow.js';

export const ECO_PASSCODE_LENGTH = 10;
export const ECO_PASSCODE_PATTERN = /^[2-9A-HJ-NP-Z]{10}$/;
export const WALLET_COLLECTION = 'eco-wallets';
export const INBOX_COLLECTION = 'eco-inbox';
export const SHARE_COLLECTION = 'eco-shares';
export const PAIR_COLLECTION = 'eco-pairs';
export const SHARE_MS = 24 * 3_600_000;
export const PAIR_MS = 10 * 60_000;
const CODE8 = /^[2-9A-HJ-NP-Z]{8}$/;

// Each app's data collection.
//   stock  Orbit Securities
//   match  Orbit Sports, a related add-on: follows and services, and every league's 推薦 of each day (a season's: up to ~400 KB locked)
//   vocab  Orbit Words, a related add-on: word progress
//   orbit  Orbit Class, a related add-on: its class schedule
//   weather  Orbit Weather, a related add-on: its pinned places and settings
//   transit  Orbit Transit, a related add-on: its bus groups, places and settings
//   beats  Orbit Beats, a related add-on: its settings and each kit's tempo and roles
//   law    Orbit Law, a related add-on: its followed laws, marks and settings
//   money  Orbit Money, a related add-on: its accounts, entries, budgets and settings (the person's own records, never Orbit's money)
//   news   Orbit News, a related add-on: which outlets were read, a day at a time, and its settings
export const ECO_APPS = {
  stock: { collection: 'stock-study-accounts', maxPayload: 1_000_000 },
  vocab: { collection: 'vocab-progress-sync', maxPayload: 600_000 },
  match: { collection: 'match-find-settings', maxPayload: 600_000 },
  orbit: { collection: 'orbit-class', maxPayload: 200_000 },
  weather: { collection: 'orbit-weather', maxPayload: 50_000 },
  transit: { collection: 'orbit-transit', maxPayload: 200_000 },
  beats: { collection: 'orbit-beats', maxPayload: 200_000 },
  law: { collection: 'orbit-law', maxPayload: 100_000 },
  money: { collection: 'orbit-money', maxPayload: 1_000_000 },
  news: { collection: 'orbit-news', maxPayload: 50_000 }
};
// Who can write entries: Securities, the one app that moves money, and this
// Worker itself ('eco': pay, relief, merges). An app can't write 'eco' entries; the related
// add-ons (Orbit Sports, Hub, Orbit Class) write none.
const ENTRY_APPS = new Set(['stock']);

// (D1 holds a row of up to 2 MB.)
export const WALLET_MAX_LENGTH = 1_800_000;
const MAX_ENTRIES_PER_WRITE = 1000;
const MAX_AMOUNT = 1_000_000_000;
const MAX_MERGE_SOURCES = 12;

// Per IP an hour, for the calls that take a code (KV counters); calls with a
// session are counted per session and app in memory (TOKEN_LIMIT a minute).
// (admin: the owner's panel, whose token is 32+ random characters; its tools
// call several times a view.)
export const ECO_LIMITS = { create: 20, login: 30, merge: 20, share: 30, admin: 600, passkey: 120, mail: 10 };
export const TOKEN_LIMIT = 90;

export function emptyWallet(now = Date.now()) {
  return { v: 1, created: now, entries: [], snap: {}, settings: {}, apps: {}, inbox: {} };
}

// ---- One pool, one weekly pay ---------------------------------------------------
//
// The Worker pays everyone's income into the pool: one fixed pay each Taiwan
// week (from Monday 00:00), on the first sign-in or refresh that week; a week
// nobody opened an app is paid the next time (back pay), as
// `eco:wpay:<Monday>`. A new pass (v2) gets its opening money here too.
// Securities shows all of it (its 資金 tab); the Pass shows no money.
//
// The economy: NT$200,000 to open and a
// fixed NT$10,000 a week, the same for every account whatever it holds, like
// a salary.
// Money beyond that is relief for someone with nothing (急難紓困, kit/pay.mjs);
// the only borrowing is 融資 in Securities. The house's cut, the broker's
// costs, interest and penalties are the sinks.
export const PAY = { start: 200_000, week: PAY_WEEK };
// An overdraft (the pool below zero) costs OVERDRAFT_RATE a month, charged
// on the month's first read on what was owed then, as `eco:od:<month>`:
// cheaper to sell something (or borrow on margin in Securities) than to sit
// on it.
export const OVERDRAFT_RATE = 0.01;
const finiteOr0 = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
// (Securities' holdings at what was paid for them, the Worker's count: a
// figure a phone sends can't raise a rank.)
export const worthOf = wallet => poolBalance(wallet) + finiteOr0(wallet?.snap?.stock?.held);
const TPE = 8 * 3_600_000;
const WEEK = 7 * 86_400_000;
export const taipeiMonth = t => new Date(t + TPE).toISOString().slice(0, 7);
export { weekStart };

// The pay entries due now that the wallet doesn't have yet.
export function paydayEntries(wallet, now) {
  const have = new Set((wallet.entries || []).map(e => e.id));
  const out = [];
  if (wallet.v2 && !have.has('eco:start')) out.push({ id: 'eco:start', t: now, app: 'eco', kind: 'start', amount: PAY.start });
  const month = taipeiMonth(now);
  // This month's overdraft interest, on what's owed before the pay.
  const owed = -(poolBalance(wallet) + out.reduce((sum, e) => sum + e.amount, 0));
  if (owed >= 100 && !have.has(`eco:od:${month}`)) out.push({ id: `eco:od:${month}`, t: now, app: 'eco', kind: 'od', amount: -Math.round(owed * OVERDRAFT_RATE) });
  const created = Number.isFinite(wallet.created) ? Math.min(wallet.created, now) : now;
  // Each week's pay from the week the pass was made, back pay too.
  for (let w = weekStart(created), n = 0; w <= now && n < 520; w += WEEK, n++) {
    const id = `eco:wpay:${mondayId(w)}`;
    if (!have.has(id)) out.push({ id, t: now, app: 'eco', kind: 'pay', amount: PAY.week });
  }
  // Level rewards for wealth levels reached (after the pay that may reach one).
  out.push(...rankEntries({ ...wallet, entries: [...(wallet.entries || []), ...out] }, now));
  return out;
}

// ---- 財富等級: wealth levels and their one-time rewards -----------------------------
//
// What the account is worth (the pool and Securities' holdings) puts it on a level; the first time it reaches one, the
// economy pays that level's reward once (`eco:rank:<id>`, kind 'rank'). Falling
// back keeps what was paid; reaching a level again pays nothing. The same
// table as the kit's WEALTH_RANKS. A new pass starts at 起步; the first level
// is NT$100,000 of real gains away (about ten weeks' pay saved).
export const RANKS = [
  { id: 'start', min: 0, reward: 0 },
  { id: 'thrifty', min: 300_000, reward: 30_000 },
  { id: 'solid', min: 500_000, reward: 50_000 },
  { id: 'welloff', min: 1_000_000, reward: 100_000 },
  { id: 'affluent', min: 3_000_000, reward: 250_000 },
  { id: 'tenmil', min: 10_000_000, reward: 600_000 },
  { id: 'hundredmil', min: 100_000_000, reward: 3_000_000 }
];
export function rankEntries(wallet, now) {
  const have = new Set((wallet?.entries || []).map(e => e.id));
  const worth = worthOf(wallet);
  return RANKS.filter(r => r.reward > 0 && worth >= r.min && !have.has(`eco:rank:${r.id}`)).map(r => ({ id: `eco:rank:${r.id}`, t: now, app: 'eco', kind: 'rank', amount: r.reward, note: r.id }));
}

export { WEEK };

const isObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
// (Full-width letters and digits, ＡＢ２３, are the same code: a phone on an older kit sends them as typed.)
const cleanCode = v =>
  String(v || '')
    .normalize('NFKC')
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, '');

// One entry as stored: anything malformed is dropped, not stored.
export function cleanEntry(e, { allowEco = false } = {}) {
  if (!isObj(e)) return null;
  const id = str(e.id, 96);
  const t = finite(e.t);
  const amount = finite(e.amount);
  const app = str(e.app, 12);
  if (!id || t == null || amount == null || Math.abs(amount) > MAX_AMOUNT) return null;
  if (!(ENTRY_APPS.has(app) || (allowEco && app === 'eco'))) return null;
  // The Worker's own ids (pay, relief) are its alone.
  if (!allowEco && id.startsWith('eco:')) return null;
  const out = { id, t: Math.round(t), app, kind: str(e.kind, 24) || 'other', amount: Math.round(amount * 100) / 100 };
  const note = str(e.note, 80);
  if (note) out.note = note;
  return out;
}

// A newest-wins map (snap, settings): every value an object with `t`.
function cleanStamped(map, maxKeys, maxValue) {
  const out = {};
  if (!isObj(map)) return out;
  for (const [k, v] of Object.entries(map).slice(0, maxKeys)) {
    if (k.length > 96 || !isObj(v) || finite(v.t) == null) continue;
    // (A value locked on the phone, { t, e: 'e1:…' } (kit vault.mjs sealParts): packed and
    // base64'd it takes more room than it did open.)
    if (JSON.stringify(v).length > (isSealed(v.e) ? maxValue * 2 + 200 : maxValue)) continue;
    out[k] = v;
  }
  return out;
}

// The lock-down (the owner, 2026-10-12): no app adds money to the pool; this
// Worker does.
// An app's entries are what it spends (0 or less). (Securities' record from
// before it: stock-check.js.)
export const LOCK_SINCE = Date.parse('2026-10-12T09:00:00Z');
export const appEntries = entries => entries.filter(e => e.amount <= 0);

// An app's figures (snap): its own key only. Securities' cash, holdings'
// cost and opening money are the Worker's (stock-check.js `stock`, from the
// save that came with them), never a phone's; without a checked save they
// stay as they were.
const WORKER_FIGURES = new Set(['cash', 'held', 'opened']);
const phoneFigures = own => Object.fromEntries(Object.entries(own || {}).filter(([k]) => !WORKER_FIGURES.has(k)));
export function appSnap(snap, app, wallet, stock, now = Date.now()) {
  const own = snap?.[app];
  if (app !== 'stock') return own ? { [app]: phoneFigures(own) } : {};
  const had = wallet?.snap?.stock || {};
  const kept = { cash: had.cash ?? 0, held: had.held ?? 0, ...(had.opened != null ? { opened: had.opened } : {}) };
  if (stock) return { stock: { ...had, ...phoneFigures(own), cash: stock.cash, held: stock.held, ...(stock.opened != null ? { opened: stock.opened } : {}), t: Math.max(now, own?.t || 0, (had.t || 0) + 1) } };
  return own ? { stock: { ...phoneFigures(own), ...kept } } : {};
}
// An app's new entries dated by this Worker (a phone's clock can't put an
// entry before the lock-down); one already in the wallet keeps its own.
export const stamped = (entries, wallet, now) => {
  const have = new Set((wallet?.entries || []).map(e => e.id));
  return entries.map(e => (have.has(e.id) ? e : { ...e, t: now }));
};

// Settings and figures (newest wins) dated no later than this Worker's now:
// a phone clock set ahead stamped them in the future, and then every later
// change, from any device, lost to them (the server's time wins).
const clampTimes = (map, now) => {
  if (!isObj(map) || !Object.values(map).some(v => v?.t > now)) return map;
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v?.t > now ? { ...v, t: now } : v]));
};
export function atMostNow(w, now) {
  const [snap, settings] = [clampTimes(w?.snap, now), clampTimes(w?.settings, now)];
  return !w || (snap === w.snap && settings === w.settings) ? w : { ...w, snap, settings };
}

// What a client may send to change the wallet.
export function cleanPatch(patch) {
  if (!isObj(patch)) return { entries: [], snap: {}, settings: {} };
  return {
    entries: (Array.isArray(patch.entries) ? patch.entries.slice(0, MAX_ENTRIES_PER_WRITE) : []).map(e => cleanEntry(e)).filter(Boolean),
    snap: cleanStamped(patch.snap, 8, 4000),
    settings: cleanStamped(patch.settings, 32, 4000)
  };
}

const newest = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (!out[k] || v.t >= out[k].t) out[k] = v;
  return out;
};

// Two wallets (or a wallet and a patch) as one: entries by id (the first
// copy kept, since an entry never changes), the rest newest-wins.
export function mergeWallet(a, b) {
  const base = a || emptyWallet();
  if (!b) return base;
  const entries = new Map(base.entries.map(e => [e.id, e]));
  for (const e of b.entries || []) if (!entries.has(e.id)) entries.set(e.id, e);
  const inbox = { ...(base.inbox || {}) };
  for (const [app, ids] of Object.entries(b.inbox || {})) inbox[app] = [...new Set([...(inbox[app] || []), ...ids])];
  const created = Math.min(base.created ?? Infinity, b.created ?? Infinity);
  return {
    v: 1,
    created: created === Infinity ? Date.now() : created,
    entries: [...entries.values()].sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : 1)),
    snap: newest(base.snap, b.snap),
    settings: newest(base.settings, b.settings),
    apps: { ...(base.apps || {}), ...(b.apps || {}) },
    inbox,
    // The Worker's own fields: a patch never carries them.
    ...(base.v2 || b.v2 ? { v2: base.v2 || b.v2 } : {}),
    ...(base.live ? { live: base.live } : {}),
    ...(base.sec ? { sec: base.sec } : {}),
    ...(base.passkeys ? { passkeys: base.passkeys } : {}),
    ...(base.mail ? { mail: base.mail } : {}),
    // (The data's vault: dropped here, every save after the sweep took it, and the
    // next sweep made another; the data sealed under the first opened with nothing, Jay 11-15.)
    ...(base.vault ? { vault: base.vault } : {}),
    ...(base.merged ? { merged: base.merged } : {}),
    // (A giveaway's account: when it was claimed; the giveaway, gift.js, is gone since 11-14.)
    ...(base.gift ? { gift: base.gift } : {})
  };
}

// The pool's NT$ right now: every entry plus each app's shared cash figure.
export function poolBalance(wallet) {
  const entries = (wallet?.entries || []).reduce((sum, e) => sum + e.amount, 0);
  // (Only Securities' cash counts: the Worker's own figure, stock-check.js.)
  const snaps = finite(wallet?.snap?.stock?.cash) ?? 0;
  return Math.round((entries + snaps) * 100) / 100;
}

export function parseWallet(text) {
  try {
    const w = JSON.parse(text);
    if (isObj(w) && w.v === 1 && Array.isArray(w.entries)) return { ...emptyWallet(w.created), ...w };
  } catch {}
  return null;
}

// How often a save of an app's data alone notes the app's last use in the wallet.
const TOUCH_EVERY_MS = 10 * 60_000;
function touchApp(wallet, app, now) {
  if (!ECO_APPS[app]) return wallet;
  const had = wallet.apps?.[app];
  return { ...wallet, apps: { ...(wallet.apps || {}), [app]: { first: had?.first ?? now, last: now } } };
}

// What clients see of the wallet: not the Worker's own bookkeeping, and of
// its passkeys only what the Pass sheet lists (never a key), its recovery
// email masked.
export function publicWallet(w) {
  if (!w) return w;
  const { sec, passkeys, mail, vault, ...rest } = w;
  // (A vault held, vaultHeld: said, so a device holding its key proves it, kit giveKey.)
  return { ...rest, ...(passkeys ? { passkeys: passkeySummary(w) } : {}), ...(mail ? { mail: mailSummary(w) } : {}), ...(vault ? { vault: { ...publicVault(vault), ...(sec?.held ? { held: true } : {}) } } : {}) };
}

// The live session of each app (an app opened somewhere else takes only its
// own over: Sports open beside Securities changes nothing for either).
const lives = wallet => (wallet?.live && !wallet.live.sid ? wallet.live : {});
const isActive = (wallet, claims) => lives(wallet)[claims.a]?.sid === claims.s;
export const gen = wallet => wallet?.sec?.gen || 0;
const liveOf = (wallet, app) => (lives(wallet)[app] ? { app, t: lives(wallet)[app].t } : null);
const goLive = (w, app, sid, now) => ({ ...w, live: { ...lives(w), [app]: { sid, t: now } } });

// ---- One account, many places: what's under way, the family's notebook (eco-now) ----
//
// Jay 2026-11-13: a trip started in Orbit wasn't in the Transit app (each
// home-screen app keeps its own storage on an iPhone). What a person is in
// the middle of is the account's, not one screen's. Two kinds of shelf, one
// document each in `eco-now`:
//   <account>_<app>     what that app is in the middle of, by key (Transit's
//                       nav, rental, alerts; Class's flight). Written only by
//                       the app's live session (one place runs it at a time);
//                       the place that becomes live gets it with its claim and
//                       goes on from where it was
//   <account>_family    the family's notebook (kit family.mjs): what the apps
//                       tell each other, written by any of the account's
//                       sessions, so separate home-screen apps hear each other
//                       as the apps inside Orbit do
// A shelf is { [key]: { v, at } }: per key the newer `at` wins (never past the
// Worker's now); `v: null` is an end, kept a day so an older copy elsewhere
// can't bring it back. No history (it's what's under way, not data to put
// back) and no KV: a few D1 writes a trip.
//   POST /eco { op: 'now', qt, set?: { key: { v, at } }, family?: { … } }
//        → { nowTime?, familyTime?, moved? }   (moved: not live, `set` refused)
// Every session reply for an app (sign-in, refresh, read with data) carries
// `now` / `family` with `nowTime` / `familyTime` unless the device holds that
// version already (`ns` / `fs`).
export const NOW_COLLECTION = 'eco-now';
export const SHELF_MAX = 200_000;
export const SHELF_KEYS = 64;
const ENDED_KEEP = 24 * 3_600_000;
const SHELF_KEY = /^[a-z][a-z0-9._-]{0,40}$/i;
export const FAMILY_SHELF = 'family';
export const shelfId = (docId, name) => `${docId}_${name}`;
// A shelf as sent: only well-formed entries ({ v, at }, at a positive time), or null for none.
export function cleanShelf(x) {
  if (!isObj(x)) return null;
  const out = {};
  for (const [k, e] of Object.entries(x).slice(0, SHELF_KEYS)) {
    if (!SHELF_KEY.test(k) || !isObj(e) || !(Number(e.at) > 0) || e.v === undefined) continue;
    out[k] = { v: e.v, at: Math.round(Number(e.at)) };
  }
  return Object.keys(out).length ? out : null;
}
export function mergeShelf(stored, patch, now) {
  const out = { ...(isObj(stored) ? stored : {}) };
  for (const [k, e] of Object.entries(patch || {})) {
    // (A phone clock set ahead never wins over every later change.)
    const at = Math.min(e.at, now);
    if (out[k] && out[k].at >= at) continue;
    out[k] = { v: e.v, at };
  }
  for (const [k, e] of Object.entries(out)) if (!isObj(e) || (e.v === null && now - e.at > ENDED_KEEP)) delete out[k];
  return out;
}
const parseShelf = doc => {
  if (!doc?.exists) return {};
  try {
    const v = JSON.parse(doc.payload);
    return isObj(v) ? v : {};
  } catch {
    return {};
  }
};
// The app's shelf and the family's for a reply, each unless the device holds that version (`ns`, `fs`).
async function readShelves(env, deps, docId, app, { ns, fs } = {}) {
  const [a, f] = await Promise.all([deps.fsGet(env, NOW_COLLECTION, shelfId(docId, app)), deps.fsGet(env, NOW_COLLECTION, shelfId(docId, FAMILY_SHELF))]);
  const out = {};
  // (A version held: its time, '' for none yet; nothing held: no `ns`/`fs` at all.)
  if (!(typeof ns === 'string' && ns === a.updateTime)) Object.assign(out, { now: parseShelf(a), nowTime: a.updateTime || '' });
  if (!(typeof fs === 'string' && fs === f.updateTime)) Object.assign(out, { family: parseShelf(f), familyTime: f.updateTime || '' });
  return out;
}
// A patch merged into a shelf, over the version read (read again when another got in between).
async function putShelf(env, deps, id, patch, now) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const doc = await deps.fsGet(env, NOW_COLLECTION, id);
    const had = parseShelf(doc);
    const next = mergeShelf(had, patch, now);
    const text = JSON.stringify(next);
    if (doc.exists && text === JSON.stringify(had)) return { time: doc.updateTime };
    if (text.length > SHELF_MAX) return { tooBig: true };
    try {
      return { time: (await deps.fsWrite(env, NOW_COLLECTION, id, text, doc.exists ? { updateTime: doc.updateTime } : { exists: false })).updateTime };
    } catch (error) {
      if (!error.precondition) throw error;
    }
  }
  return { lost: true };
}
async function ecoNow(ctx) {
  const { env, deps, headers, request, body, secret } = ctx;
  const now = deps.now();
  const c = await readToken(secret, body.qt, 'ses', now);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`now:${c.a}:${c.s}`, limitOf(c, 30), 60_000, now)) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const set = ECO_APPS[c.a] ? cleanShelf(body.set) : null;
  const family = cleanShelf(body.family);
  if (!set && !family) return deps.errorJson('ECO_NOW_EMPTY', 400, headers, request);
  const doc = await deps.fsGet(env, WALLET_COLLECTION, c.d);
  const wallet = doc.exists ? parseWallet(doc.payload) : null;
  if (!wallet || gen(wallet) !== c.g) return deps.errorJson('ECO_SIGNED_OUT', 401, headers, request);
  const out = {};
  if (set) {
    // Only the place that runs the app now: one opened since has taken it over.
    if (!isActive(wallet, c)) Object.assign(out, { moved: true, live: liveOf(wallet, c.a) });
    else {
      const r = await putShelf(env, deps, shelfId(c.d, c.a), set, now);
      if (r.tooBig) return deps.errorJson('ECO_NOW_TOO_BIG', 413, headers, request);
      if (r.time) out.nowTime = r.time;
    }
  }
  if (family) {
    const r = await putShelf(env, deps, shelfId(c.d, FAMILY_SHELF), family, now);
    if (r.tooBig) return deps.errorJson('ECO_NOW_TOO_BIG', 413, headers, request);
    if (r.time) out.familyTime = r.time;
  }
  return deps.json(out, 200, headers);
}

// ---- Handler ---------------------------------------------------------------
//
// deps: the Worker's own plumbing, passed in so this file stays testable:
// { json, errorJson, upstreamFailed, readJsonBody, INVALID_BODY,
//   rateLimitResponse, fsGet(env, collection, id), fsWrite(env, collection,
//   id, payload, precondition), fsDelete(env, collection, id), fsList?,
//   fsCollections?, sha256Hex, generateCode(length), now() }.
//   fsWrite's precondition is { updateTime } or { exists: false }, and a
//   failed one throws an error with `precondition: true`.

const OPS = {
  create: ecoCreate,
  'create-start': ecoCreateStart,
  login: ecoLogin,
  refresh: ecoRefresh,
  'pair-create': pairCreate,
  'pair-redeem': pairRedeem,
  handoff: ecoHandoff,
  redeem: ecoRedeem,
  'signout-all': ecoSignOutAll,
  rotate: ecoRotate,
  merge: ecoMerge,
  'share-create': shareCreate,
  'share-redeem': shareRedeem,
  relief: ecoRelief,
  past: ecoPast,
  now: ecoNow,
  bug: ecoBug,
  // A data request's confirm page (privacy-mail.js: the link privacy@ mailed back).
  privacy: ctx => privacyDo(ctx),
  admin: ctx => handleAdmin(ctx),
  'passkey-begin': passkeyBegin,
  'passkey-login': passkeyLogin,
  'passkey-add-begin': passkeyAddBegin,
  'passkey-add': passkeyAdd,
  'passkey-remove': passkeyRemove,
  'passkey-prove': passkeyProve,
  'mail-begin': mailBegin,
  'mail-confirm': mailConfirm,
  'mail-remove': mailRemove,
  'mail-recover-begin': mailRecoverBegin,
  'mail-recover': mailRecover,
  vault: ecoVault,
  'vault-key': ecoVaultKey,
  'vault-escrow': ecoVaultEscrow
};

export async function handleEcoRequest(request, env, headers, ip, deps, waitUntil = null) {
  const { json, errorJson, upstreamFailed } = deps;
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(request.method)) return errorJson('SYNC_METHOD_NOT_ALLOWED', 405, headers, request);
  if (!storeReady(env)) return errorJson('MISSING_STORE', 500, headers, request);

  const url = new URL(request.url);
  const app = url.searchParams.get('app') || '';
  if (app && !ECO_APPS[app]) return errorJson('ECO_UNKNOWN_APP', 400, headers, request);
  const secret = await tokenSecret(env);

  try {
    // A save and an inbox item dropped also come as a POST (`op: 'write'`,
    // `op: 'drop-inbox'`, the session in the body): a POST of plain text is
    // one request, where a PATCH or DELETE is two (the browser asks first).
    let method = request.method;
    let body = null;
    if (method === 'POST' || method === 'PATCH') {
      body = await deps.readJsonBody(request);
      if (body === deps.INVALID_BODY || !isObj(body)) return errorJson('INVALID_JSON', 400, headers, request);
    }
    if (method === 'POST') {
      if (body.op === 'write') method = 'PATCH';
      else if (body.op === 'drop-inbox') method = 'DELETE';
      else {
        const run = OPS[body.op];
        if (!run) return errorJson('ECO_UNKNOWN_OP', 400, headers, request);
        return await run({ request, env, headers, ip, deps, body, app: app || str(body.app, 12) || '', secret, waitUntil });
      }
    }

    // Everything else needs a session.
    const claims = await readToken(secret, (method !== request.method && str(body.qt, 4096)) || url.searchParams.get('qt'), 'ses', deps.now());
    if (!claims) return errorJson('ECO_TOKEN_INVALID', 401, headers, request);
    if (sessionLimited(`${app}:${claims.s}`, limitOf(claims, TOKEN_LIMIT), 60_000, deps.now())) return errorJson('RATE_LIMITED', 429, headers, request);
    const docId = claims.d;

    if (method === 'GET') {
      const walletDoc = await deps.fsGet(env, WALLET_COLLECTION, docId);
      let wallet = walletDoc.exists ? parseWallet(walletDoc.payload) : null;
      if (!wallet || claims.g !== gen(wallet)) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
      let walletTime = walletDoc.updateTime;
      const out = { exists: true, active: isActive(wallet, claims), live: liveOf(wallet, claims.a) };
      if (out.active) {
        if (paydayEntries(wallet, deps.now()).length) {
          const paid = await updateWallet(env, deps, docId, w => mergeWallet(w, { entries: paydayEntries(w, deps.now()) }));
          if (paid) ({ wallet, updateTime: walletTime } = paid);
        }
        out.token = await sessionToken(secret, { ...claims, p: priorityPass(wallet) }, deps.now());
        seenNow(env, { id: docId, pri: priorityPass(wallet), waitUntil });
      }
      Object.assign(out, { wallet: publicWallet(wallet), walletTime, pool: poolBalance(wallet), updateTime: '', payload: '' });
      sameWallet(out, url.searchParams.get('w'));
      if (app) {
        Object.assign(out, await appData(env, deps, app, docId, url.searchParams.get('since')));
        if (url.searchParams.get('inbox') === '1') out.inbox = await readInbox(env, deps, wallet, app);
        if (out.active && app === claims.a) Object.assign(out, await readShelves(env, deps, docId, app, { ns: url.searchParams.get('ns'), fs: url.searchParams.get('fs') }));
      }
      return json(out, 200, headers);
    }

    if (method === 'PATCH') {
      // An app writes its own data only (the kit's write names its own app):
      // a session of one app can't save another's (Securities' money, Class's
      // schedule) or its figures.
      if (app && app !== claims.a) return errorJson('ECO_UNKNOWN_APP', 403, headers, request);
      const hasPayload = body.payload !== undefined;
      if (hasPayload && !(app && typeof body.payload === 'string' && body.payload && body.payload.length <= ECO_APPS[app].maxPayload)) {
        return errorJson('MISSING_PAYLOAD', 400, headers, request);
      }
      // The app's data as stored now: a save that would break it is refused
      // (`savable`), and so is one made over a version its device never read
      // (`base`: the updateTime the device last read or wrote; pass-sync.mjs
      // sends it and merges first).
      const coll = hasPayload && ECO_APPS[app].collection;
      const stored = hasPayload ? await deps.fsGet(env, coll, docId) : null;
      if (hasPayload && !savable(stored, body.payload)) return errorJson('ECO_PAYLOAD_INVALID', 400, headers, request);
      if (hasPayload && overSealed(stored, body.payload)) return errorJson('ECO_PAYLOAD_LOCKED', 409, headers, request);
      const base = hasPayload ? str(body.base, 64) : '';
      if (base && base !== stored.updateTime) return json({ error: { code: 'ECO_DATA_CHANGED', message: 'ECO_DATA_CHANGED' }, updateTime: stored.updateTime }, 409, headers);
      const now = deps.now();
      let refused = null;
      // Securities' save: its money counted by the Worker (stock-check.js).
      const stock = app === 'stock' && hasPayload && deps.checkStock ? await deps.checkStock(env, docId, body.payload, (await deps.fsGet(env, WALLET_COLLECTION, docId).then(d => (d.exists ? parseWallet(d.payload) : null)))).catch(() => null) : null;
      const result = await updateWallet(
        env,
        deps,
        docId,
        w => {
          refused = null;
          if (claims.g !== gen(w)) return (refused = 'ECO_SIGNED_OUT'), w;
          // Only the app's live session writes: the same app opened somewhere
          // else since must not be overwritten by this one.
          if (!isActive(w, claims)) return (refused = 'ECO_SESSION_MOVED'), w;
          const patch = atMostNow(cleanPatch(body.wallet), now);
          w = atMostNow(w, now);
          // A save of the app's data alone (nothing for the wallet, no
          // payday due, the app's last use noted within 10 minutes): the
          // wallet isn't rewritten (it was, whole, at every save: Words saves
          // at each answer).
          if (!patch.entries.length && !Object.keys(patch.snap).length && !Object.keys(patch.settings).length && !stock && now - (w.apps?.[app]?.last || 0) < TOUCH_EVERY_MS && !paydayEntries(w, now).length) return w;
          const merged = mergeWallet(w, { ...patch, entries: stamped(appEntries(patch.entries), w, now), snap: appSnap(patch.snap, app, w, stock, now) });
          return touchApp(mergeWallet(merged, { entries: paydayEntries(merged, now) }), app, now);
        },
        { skipIf: () => refused }
      );
      if (!result) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
      if (refused) return json({ error: { code: refused, message: refused }, live: liveOf(result.wallet, claims.a) }, refused === 'ECO_SIGNED_OUT' ? 401 : 409, headers);
      const out = { wallet: publicWallet(result.wallet), walletTime: result.updateTime, pool: poolBalance(result.wallet), token: await sessionToken(secret, { ...claims, p: priorityPass(result.wallet) }, now) };
      seenNow(env, { id: docId, pri: priorityPass(result.wallet), waitUntil });
      // (A save that left the wallet as the device holds it: not sent back.)
      if (body.w && body.w === result.updateTime) {
        delete out.wallet;
        out.same = true;
      }
      if (hasPayload) {
        // Over the version read above only. Another write between (or, from a
        // kit that says what it last saw, `seen`, a version it never saw):
        // a `base` save is refused; any other goes on, the version it
        // replaces kept whatever its age (doc-store.js history).
        const over = typeof body.seen === 'string' && body.seen !== stored.updateTime ? { why: 'overwrite' } : undefined;
        try {
          out.updateTime = (await deps.fsWrite(env, coll, docId, body.payload, stored.exists ? { updateTime: stored.updateTime } : { exists: false }, over)).updateTime;
        } catch (error) {
          if (!error.precondition) throw error;
          if (base) return json({ error: { code: 'ECO_DATA_CHANGED', message: 'ECO_DATA_CHANGED' } }, 409, headers);
          out.updateTime = (await deps.fsWrite(env, coll, docId, body.payload, null, { why: 'overwrite' })).updateTime;
        }
      }
      return json(out, 200, headers);
    }

    // DELETE
    const w = await deps.fsGet(env, WALLET_COLLECTION, docId);
    const wallet = w.exists ? parseWallet(w.payload) : null;
    if (!wallet || claims.g !== gen(wallet)) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
    const inboxId = method !== request.method ? str(body.inbox, 200) : url.searchParams.get('inbox');
    // (Dropping an inbox item never falls through to deleting the app's data or the account.)
    if (method !== request.method && !inboxId) return errorJson('ECO_INBOX_MISSING', 400, headers, request);
    if (inboxId) {
      if (!app) return errorJson('ECO_UNKNOWN_APP', 400, headers, request);
      const result = await updateWallet(env, deps, docId, x => ({ ...x, inbox: { ...x.inbox, [app]: (x.inbox?.[app] || []).filter(id => id !== inboxId) } }));
      if (result && inboxId.startsWith(`${docId}-`)) await deps.fsDelete(env, INBOX_COLLECTION, inboxId);
      return json({ deleted: true }, 200, headers);
    }
    // (The account, or an app's data, gone: the owner only, PROOF_MS. Nothing of Orbit's asks it with a session:
    // privacy@'s link deletes an account.)
    if (!(await proven({ env, deps, headers, request, ip, body }, claims))) return proofNeeded({ deps, headers });
    if (app) {
      await deps.fsDelete(env, ECO_APPS[app].collection, docId);
      return json({ deleted: true }, 200, headers);
    }
    await deleteAccount(env, deps, docId, { retire: true });
    return json({ deleted: true }, 200, headers);
  } catch (error) {
    return upstreamFailed(error, headers);
  }
}

// A save that keeps the app's data readable: data stored as JSON (an object
// or a list) is never replaced by anything else. (Only the new one is parsed.)
const asJson = text => {
  try {
    const v = JSON.parse(text);
    return v !== null && typeof v === 'object';
  } catch {
    return false;
  }
};
// (JSON is what parses as JSON: Class's schedule is `[ORBIT]…[/ORBIT]`, which
// starts with `[` and isn't JSON. Taken for JSON, every save of a Class
// schedule after the first was refused, ECO_PAYLOAD_INVALID, 2026-11-03.)
export const savable = (stored, payload) => !stored?.exists || !/^\s*[[{]/.test(stored.payload) || !asJson(stored.payload) || asJson(payload) || isSealed(payload);
// An app's data locked on the phone (kit vault.mjs): only its owner's devices read it.
export const isSealed = payload => typeof payload === 'string' && payload.startsWith('e1:');
// (An open copy over a locked one: a device that couldn't read the data would write its empty state over it.)
export const overSealed = (stored, payload) => Boolean(stored?.exists && isSealed(stored.payload) && !isSealed(payload));

// (Read side by side, not one after another: up to 12 round trips to D1.)
async function readInbox(env, deps, wallet, app) {
  const ids = (wallet.inbox?.[app] || []).slice(0, 12);
  const items = await Promise.all(ids.map(id => deps.fsGet(env, INBOX_COLLECTION, id)));
  return ids.map((id, i) => items[i].exists && { id, payload: items[i].payload }).filter(Boolean);
}

// (A session on a fresh pass is of its own kind, 'new': every route that
// reads a session ('ses') turns it away by itself; only `rotate`, which
// replaces the pass, takes it.)
// (`p`: a priority pass, door.js: no per-session limits, never turned away.)
// (`pt`: when this device last proved the account its own, PROOF_MS.)
const sessionToken = (secret, c, now) => signToken(secret, { k: c.f ? 'new' : 'ses', d: c.d, a: c.a, s: c.s, g: c.g, e: now + SESSION_MS, ...(c.p ? { p: 1 } : {}), ...(c.pt ? { pt: c.pt } : {}) });
export const priorityPass = w => Boolean(w?.sec?.priority);

// ---- Levels: what a pass may spend (Jay 2026-11-14) -------------------------------
//
// 'free' (基本): a pass someone made for themselves (`create`; the old
// giveaway's): every app, but no Orbit AI unless an allowance gives it
// (ai-allow.js). 'full' (完整): a pass the owner issued in the admin panel, or set
// there by hand: Orbit AI too. Kept in the wallet's `sec`, which only this
// Worker writes (a patch, a merge or a restore from a phone never carries
// it); anything without it is 'free'. Read from the account itself at each
// AI ask (ai-allow.js aiMay), never from the phone or a token, so a change in
// the panel holds at once and nothing a phone sends can lift it.
export const LEVELS = ['free', 'full'];
export const levelOf = w => (w?.sec?.level === 'full' ? 'full' : 'free');
const higher = (a, b) => (a === 'full' || b === 'full' ? 'full' : 'free');
// Levels began 2026-11-14 with every account then standing made 'full' (they
// were all the owner's, handed out one by one) except the giveaway's: one
// pass of SQL (worker.js /ops?check=levels, build.yml job `levels`), each a
// new version so a write that read the old one reads again. Again it changes
// nothing (only accounts with no level are touched). `dry`: the count alone.
export async function stampLevels(env, { dry = false } = {}) {
  if (!env.STORE?.prepare) return { error: 'no store' };
  const which = "coll = ?1 AND json_extract(payload, '$.sec.level') IS NULL AND json_extract(payload, '$.gift') IS NULL";
  const row = await env.STORE.prepare(`SELECT COUNT(*) AS n FROM docs WHERE ${which}`).bind(WALLET_COLLECTION).first();
  const gifts = await env.STORE.prepare("SELECT COUNT(*) AS n FROM docs WHERE coll = ?1 AND json_extract(payload, '$.sec.level') IS NULL AND json_extract(payload, '$.gift') IS NOT NULL").bind(WALLET_COLLECTION).first();
  if (dry) return { full: Number(row?.n) || 0, giveawayFree: Number(gifts?.n) || 0, dry: true };
  const res = await env.STORE.prepare(`UPDATE docs SET payload = json_set(payload, '$.sec', json_set(COALESCE(json_extract(payload, '$.sec'), '{}'), '$.level', 'full')), updated = ?2 WHERE ${which}`)
    .bind(WALLET_COLLECTION, stamp())
    .run();
  return { full: res?.meta?.changes ?? 0, giveawayFree: Number(gifts?.n) || 0 };
}
// Through the door (door.js) before a session is handed out: { ok: true },
// or the 503 to send with the place in line.
// (`seat`, `from`: door.js ask's: never turned away; the seat of the id the account had before.)
async function doorFor(ctx, id, wallet, { seat = false, from = '' } = {}) {
  const out = await admit(ctx.env, { id, pri: priorityPass(wallet), waitUntil: ctx.waitUntil, seat, from });
  return out.ok ? null : ctx.deps.json(fullBody(out), 503, ctx.headers);
}

// ---- A fresh pass: replaced before anything else -------------------------------------
//
// A pass the owner issued (eco-admin.js `issue`) was seen by someone else on
// its way (a list, a message): its first sign-in must replace it before any
// app opens (Jay 2026-11-03). Marked `sec.fresh` when issued; passes issued
// before that are known by never having been used (no app opened, no money,
// no passkey, never signed out). The mark goes only with the pass itself:
// `rotate` makes the account's new one; a passkey is offered after (the
// kit's freshGate). A pass shown to its own maker (`create`) is never fresh.
export const unusedPass = w => !gen(w) && !w.entries?.length && !Object.keys(w.apps || {}).length && !w.passkeys?.keys?.length && !w.mail && !w.merged;
export const freshPass = w => Boolean(w?.sec?.fresh);
const markFresh = w => (freshPass(w) || !unusedPass(w) ? w : { ...w, sec: { ...(w.sec || {}), fresh: true } });
const refreshToken = (secret, c, now) => signToken(secret, { k: 'ref', d: c.d, s: c.s, g: c.g, e: now + REFRESH_MS, ...(c.pt ? { pt: c.pt } : {}) });

// ---- Proof: what only the account's owner may change ---------------------------------
//
// A new pass, a passkey added or taken off, the recovery email set, changed or removed, the
// account or an app's data deleted: each stays with the account (a passkey and the email even
// through 更換通行碼), so each needs the owner, not just a signed-in device (the security audit,
// 2026-12-01: a session's token, 20 minutes in a stranger's hands, could make the pass theirs and
// lock the owner out for good). Proof is a sign-in by a credential within PROOF_MS (the pass, a
// passkey, a code mailed: the token's `pt`, carried by its device's refreshes), or the pass typed
// with the ask, or a passkey used for it (passkey.js passkeyProve). Else ECO_PROOF_NEEDED, and the
// kit asks (Face ID on a passkey of the account, else the pass), then asks again.
export const PROOF_MS = 15 * 60_000;
export async function proven(ctx, c) {
  if (c?.pt && ctx.deps.now() - c.pt < PROOF_MS) return true;
  const code = cleanCode(ctx.body?.passcode);
  if (!ECO_PASSCODE_PATTERN.test(code)) return false;
  // (A pass tried counts as a sign-in's try: ECO_LIMITS.login an hour an address.)
  if (await limited(ctx, 'login')) return false;
  return (await passAccount(ctx.env, ctx.deps, code)) === c.d;
}
// The session `c` and its device's refresh given again with `change` (passkey.js passkeyProve: the proof's time).
export async function reissue(ctx, c, change) {
  const next = { ...c, ...change };
  const now = ctx.deps.now();
  return { token: await sessionToken(ctx.secret, next, now), refresh: await refreshToken(ctx.secret, next, now) };
}
export const proofNeeded = ctx => ctx.deps.json({ error: { code: 'ECO_PROOF_NEEDED', message: 'ECO_PROOF_NEEDED' } }, 403, ctx.headers);

// ---- Sessions -------------------------------------------------------------------

// A new device session on account `docId` for `app`, made app's live one: the
// reply every way of signing in shares (a refresh token for the device, a
// session for the app, the wallet and the app's data). `fresh`: this session
// takes only `rotate` though the pass isn't fresh (signed in by the recovery
// email: the lost pass is replaced first, pass-mail.js).
// `seat`: let in by something spent that can't be asked for again (a mailed
// code, a device code), as a pass made or renamed by this very request
// (`passcode`) is: seated whatever the room (door.js ask). `from`: the id the
// account had until now (rotate), whose seat this is.
// `proof`: when the account was last proven by this sign-in's way in (PROOF_MS): now for a credential
// (the pass, a passkey, a mailed code), the proof carried for a device code or a link of the account's own.
export async function signIn(ctx, docId, { passcode = null, fresh = false, seat = false, from = '', proof = 0 } = {}) {
  const { env, headers, deps, secret, body, app } = ctx;
  if (!ECO_APPS[app]) return deps.errorJson('ECO_UNKNOWN_APP', 400, headers, ctx.request);
  const now = deps.now();
  const sid = deps.generateCode(12);
  // The door before anything is written: someone turned away took the app's
  // live seat from the device using it (which then said 已在別處開啟) for a
  // session that was never handed out.
  const had = await deps.fsGet(env, WALLET_COLLECTION, docId);
  const before = had.exists ? parseWallet(had.payload) : null;
  if (!before) return null;
  const turned = await doorFor(ctx, docId, before, { seat: Boolean(passcode || seat), from });
  if (turned) return turned;
  // (A pass shown here to its maker is theirs alone; any other first sign-in
  // on a pass never used marks it fresh before the app's use is noted.)
  const result = await updateWallet(env, deps, docId, w => goLive(touchApp(mergeWallet(passcode ? w : markFresh(w), { entries: paydayEntries(w, now) }), app, now), app, sid, now));
  if (!result) return null;
  const c = { d: docId, s: sid, a: app, g: gen(result.wallet), f: fresh || freshPass(result.wallet), p: priorityPass(result.wallet), pt: proof || (passcode ? now : 0) };
  const out = await sessionReply(env, deps, secret, result, c, now, { app: c.f ? '' : app, inbox: !c.f && body.inbox, shelves: {} });
  out.refresh = await refreshToken(secret, c, now);
  if (passcode) out.passcode = passcode;
  if (c.f) out.fresh = true;
  if (fresh) out.recovered = true;
  return deps.json(out, 200, headers);
}

// App `app`'s data for the account: { payload, updateTime } ('' for none),
// or { unchanged: true, updateTime } when it's still the one the device
// holds (`since`, the updateTime it came with).
async function appData(env, deps, app, docId, since = '') {
  const doc = await deps.fsGet(env, ECO_APPS[app].collection, docId);
  if (!doc.exists) return { payload: '', updateTime: '' };
  if (since && since === doc.updateTime) return { unchanged: true, payload: undefined, updateTime: doc.updateTime };
  return { payload: doc.payload, updateTime: doc.updateTime };
}

// The wallet the device already holds (`w`, its walletTime): not sent again.
function sameWallet(out, w) {
  if (!w || !out.walletTime || w !== out.walletTime) return out;
  delete out.wallet;
  out.same = true;
  return out;
}

async function sessionReply(env, deps, secret, result, c, now, { app, inbox = false, since = '', shelves = null } = {}) {
  const out = {
    token: await sessionToken(secret, c, now),
    active: true,
    wallet: publicWallet(result.wallet),
    walletTime: result.updateTime,
    pool: poolBalance(result.wallet),
    level: levelOf(result.wallet),
    // (Orbit AI left, ai-allow.js: { n, per, left, until } or null for none.)
    ai: await aiLeft(env, deps, c.d, result.wallet),
    payload: '',
    updateTime: ''
  };
  if (app) {
    Object.assign(out, await appData(env, deps, app, c.d, since));
    if (inbox) out.inbox = await readInbox(env, deps, result.wallet, app);
  }
  // (What's under way and the family's notebook: the place now live goes on from where they are.)
  if (shelves && !c.f && ECO_APPS[c.a]) Object.assign(out, await readShelves(env, deps, c.d, c.a, shelves));
  return out;
}

async function limited(ctx, feature) {
  return ctx.deps.rateLimitResponse(ctx.env, ctx.ip, `eco:${feature}`, ECO_LIMITS[feature], ctx.headers, ctx.request);
}

// Anyone can make a pass for themselves from an app's sign-in screen (Jay
// 2026-11-14), at the 'free' level: nothing it does costs money. As many a
// Taiwan day as the admin panel's 設定 › Orbit Pass says, everyone together
// (`passNewDay`, 0 closes it; counted in D1, so it holds on every Worker),
// and ECO_LIMITS.create an hour from one network.
// A new 基本 pass needs a verified email, one account to an address (Jay
// 11-14): 'create-start' mails the address a code, 'create' takes it back.
async function createOpen(ctx) {
  const { env, deps, headers, request, app } = ctx;
  if (!ECO_APPS[app]) return deps.errorJson('ECO_UNKNOWN_APP', 400, headers, request);
  const most = (await readDev(env, deps).catch(() => null))?.passNewDay ?? 0;
  if (!(most > 0) || !mailReady(env)) return deps.errorJson('ECO_CREATE_CLOSED', 403, headers, request);
  // (Full: said now, before a code is mailed or spent. Once the pass is made it is handed over whatever the room.)
  if (await doorShut(env)) return deps.json(fullBody(), 503, headers);
  return { most };
}
async function ecoCreateStart(ctx) {
  const open = await createOpen(ctx);
  return open.most ? signupMailBegin(ctx) : open;
}
async function ecoCreate(ctx) {
  const { env, deps, headers, request, secret } = ctx;
  const hit = await limited(ctx, 'create');
  if (hit) return hit;
  const open = await createOpen(ctx);
  if (!open.most) return open;
  const proved = await signupMailProve(ctx);
  if (proved.refused) return proved.refused;
  if (deps.dayCount && (await deps.dayCount(env, 'pass-new')) > open.most) return deps.errorJson('ECO_CREATE_FULL', 429, headers, request);
  const now = deps.now();
  const { passcode, docId } = await newPasscode(env, deps);
  // (The address claimed before the wallet is written: two sign-ups with one address, one gets it.)
  if (!(await claimMail(env, deps, secret, proved.addr, docId))) return deps.errorJson('ECO_MAIL_TAKEN', 409, headers, request);
  try {
    await updateWallet(env, deps, docId, w => ({ ...w, v2: now, sec: { level: 'free' }, mail: proved.mail }), { create: true });
  } catch (e) {
    await dropMailIndex(env, deps, secret, docId, proved.addr).catch(() => {});
    throw e;
  }
  await pointMail(env, deps, secret, docId, { mail: proved.mail });
  return signIn(ctx, docId, { passcode });
}

// Sign in with the pass.
async function ecoLogin(ctx) {
  const { env, deps, headers, request, body } = ctx;
  const hit = await limited(ctx, 'login');
  if (hit) return hit;
  const passcode = cleanCode(body.passcode);
  if (!ECO_PASSCODE_PATTERN.test(passcode)) return deps.errorJson('INVALID_PASSCODE', 400, headers, request);
  const found = await passAccountOf(env, deps, passcode);
  // (An old kind of id moves to its new kind now, upgradeId; the device signed in there, seated: its sign-in is spent.)
  const docId = found.old ? await upgradeId(ctx, found.id, found.key) : found.id;
  const res = docId && (await signIn(ctx, docId, { proof: deps.now(), ...(docId !== found.id ? { seat: true, from: found.id } : {}) }));
  return res || deps.errorJson('SYNC_PASSCODE_NOT_FOUND', 404, headers, request);
}

// A device's refresh token for a session in `app`. With `claim` this device
// becomes the app's live one (other apps untouched); without, a session comes back only if it already
// is (else { active: false, live }). The refresh token is renewed each time.
async function ecoRefresh(ctx) {
  const { env, headers, deps, body, secret, app, request } = ctx;
  const { json, errorJson } = deps;
  const now = deps.now();
  const c = await readToken(secret, body.refresh, 'ref', now);
  if (!c) return errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (!ECO_APPS[app]) return errorJson('ECO_UNKNOWN_APP', 400, headers, request);
  const doc = await deps.fsGet(env, WALLET_COLLECTION, c.d);
  const wallet = doc.exists ? parseWallet(doc.payload) : null;
  if (!wallet || gen(wallet) !== c.g) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
  if (sessionLimited(`r:${c.s}`, limitOf({ p: priorityPass(wallet) }, 30), 60_000, now)) return errorJson('RATE_LIMITED', 429, headers, request);
  const claims = { d: c.d, s: c.s, a: app, g: c.g, f: freshPass(wallet), p: priorityPass(wallet), pt: c.pt };
  const live = isActive(wallet, claims);
  const w = str(body.w, 100);
  if (!live && !body.claim) return json(sameWallet({ active: false, live: liveOf(wallet, app), wallet: publicWallet(wallet), walletTime: doc.updateTime, pool: poolBalance(wallet), level: levelOf(wallet) }, w), 200, headers);
  const turned = await doorFor(ctx, c.d, wallet);
  if (turned) return turned;
  let result = { wallet, updateTime: doc.updateTime };
  if (!live || paydayEntries(wallet, now).length) {
    result = await updateWallet(env, deps, c.d, w => goLive(touchApp(mergeWallet(w, { entries: paydayEntries(w, now) }), app, now), app, c.s, now));
    // (Gone between the read and the write, a new pass or a delete on another device: signed out, never a 502.)
    if (!result) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
  }
  const out = sameWallet(await sessionReply(env, deps, secret, result, claims, now, { app: body.data && !claims.f ? app : '', inbox: !claims.f && body.inbox, since: str(body.since, 100), shelves: { ns: str(body.ns, 100), fs: str(body.fs, 100) } }), w);
  out.refresh = await refreshToken(secret, claims, now);
  if (claims.f) out.fresh = true;
  // Taken back from the same app open somewhere else meanwhile: this copy
  // may be behind (the kit tells the app, 'active').
  if (!live && lives(wallet)[app]) out.took = true;
  return json(out, 200, headers);
}

// (`fresh`: a session on a fresh pass counts too: only for replacing it.)
async function sessionFor(ctx, { fresh = false } = {}) {
  const now = ctx.deps.now();
  return (await readToken(ctx.secret, ctx.body.qt, 'ses', now)) || (fresh ? readToken(ctx.secret, ctx.body.qt, 'new', now) : null);
}
// A session whose account still stands at the same generation.
async function liveSession(ctx, opts) {
  const c = await sessionFor(ctx, opts);
  if (!c) return null;
  const doc = await ctx.deps.fsGet(ctx.env, WALLET_COLLECTION, c.d);
  const wallet = doc.exists ? parseWallet(doc.payload) : null;
  return wallet && gen(wallet) === c.g ? c : null;
}

// The Worker's one way to change the wallet for an op: paid up first, then
// `change(paid)` gives the entries to add (or a refusal code). Only the app's
// live session can do it.
async function walletOp(ctx, limitKey, change) {
  const { env, deps, headers, request, body, secret } = ctx;
  const now = deps.now();
  const c = await readToken(secret, body.qt, 'ses', now);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`${limitKey}:${c.s}`, limitOf(c, 10), 60_000, now)) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  let refused = null;
  let extra = {};
  const result = await updateWallet(
    env,
    deps,
    c.d,
    w => {
      refused = null;
      if (gen(w) !== c.g) return (refused = 'ECO_SIGNED_OUT'), w;
      if (!isActive(w, c)) return (refused = 'ECO_SESSION_MOVED'), w;
      const paid = mergeWallet(w, { entries: paydayEntries(w, now) });
      const r = change(paid, now);
      extra = r.extra || {};
      if (r.refused) return (refused = r.refused), w;
      const done = mergeWallet(paid, { entries: r.entries });
      // What the op paid can reach a level: its reward with it.
      return mergeWallet(done, { entries: rankEntries(done, now) });
    },
    { skipIf: () => refused }
  );
  if (!result) return deps.errorJson('ECO_SIGNED_OUT', 401, headers, request);
  if (refused) return deps.json({ error: { code: refused, message: refused, ...extra }, live: liveOf(result.wallet, c.a) }, refused === 'ECO_SIGNED_OUT' ? 401 : 409, headers);
  return deps.json({ wallet: publicWallet(result.wallet), walletTime: result.updateTime, pool: poolBalance(result.wallet), ...extra }, 200, headers);
}

// 急難紓困: { op: 'relief', qt } pays RELIEF.amount to an account with
// nothing (cash and stocks at cost under RELIEF.under), on the
// kit's conditions (kit/pay.mjs reliefCheck).
async function ecoRelief(ctx) {
  return walletOp(ctx, 'relief', (w, now) => {
    const worth = poolBalance(w) + finiteOr0(w?.snap?.stock?.held);
    const check = reliefCheck(w, worth, now);
    if (!check.ok) return { refused: 'ECO_RELIEF_REFUSED', extra: { why: check.why, ...(check.until ? { until: check.until } : {}) } };
    return { entries: [reliefEntry(now)] };
  });
}

// A device code: 8 characters, good for PAIR_MS and once, to sign in on
// another device without typing the pass.
// An app's own data as it stood before (doc-store.js kept versions, 30 days):
// the list ({ updated, at }, newest first), or with `updated` that version's
// payload. Only the app's own data of the session's own account, read only;
// an app uses it to put back what a change of its own lost (Money's three
// meals, 2026-11-01).
async function ecoPast(ctx) {
  const { env, deps, headers, request, body, app } = ctx;
  if (!ECO_APPS[app] || !deps.store?.versions) return deps.errorJson('ECO_UNKNOWN_APP', 400, headers, request);
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (c.a !== app) return deps.errorJson('ECO_UNKNOWN_APP', 403, headers, request);
  if (sessionLimited(`past:${c.s}`, 20, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const coll = ECO_APPS[app].collection;
  const updated = str(body.updated, 64);
  if (!updated) return deps.json({ versions: (await deps.store.versions(env, c.d, coll)).slice(0, 100).map(v => ({ updated: v.updated, at: v.at })) }, 200, headers);
  const payload = await deps.store.version(env, coll, c.d, updated);
  if (payload == null) return deps.errorJson('ECO_NOT_FOUND', 404, headers, request);
  return deps.json({ updated, payload }, 200, headers);
}

async function pairCreate(ctx) {
  const { env, deps, headers, request } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`p:${c.s}`, 10, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const code = deps.generateCode(8);
  const exp = deps.now() + PAIR_MS;
  await deps.fsWrite(env, PAIR_COLLECTION, code, JSON.stringify({ d: c.d, g: c.g, exp, ...(c.pt ? { pt: c.pt } : {}) }));
  return deps.json({ code, exp }, 200, headers);
}

async function pairRedeem(ctx) {
  const { env, deps, headers, request, body } = ctx;
  const hit = await limited(ctx, 'login');
  if (hit) return hit;
  const code = cleanCode(body.code);
  if (!CODE8.test(code)) return deps.errorJson('ECO_PAIR_NOT_FOUND', 404, headers, request);
  const doc = await deps.fsGet(env, PAIR_COLLECTION, code);
  let pair = null;
  try {
    pair = doc.exists ? JSON.parse(doc.payload) : null;
  } catch {}
  if (doc.exists) await deps.fsDelete(env, PAIR_COLLECTION, code);
  if (!pair || !(pair.exp > deps.now())) return deps.errorJson('ECO_PAIR_NOT_FOUND', 404, headers, request);
  const w = await deps.fsGet(env, WALLET_COLLECTION, pair.d);
  if (!w.exists || gen(parseWallet(w.payload)) !== pair.g) return deps.errorJson('ECO_PAIR_NOT_FOUND', 404, headers, request);
  // A code the owner made in the admin panel (找回帳戶, eco-admin.js `device-code`: someone who lost their
  // pass, as they say) signs in to the account, never to its data: the account's key held (vaultHeld)
  // until its owner proves it theirs, and its pass replaced first, as a recovery email's sign-in.
  if (pair.adm) await updateWallet(env, deps, pair.d, w => ({ ...w, sec: { ...(w.sec || {}), held: deps.now() } }));
  // (The code is spent: never turned away at the door.)
  const res = await signIn(ctx, pair.d, { seat: true, fresh: Boolean(pair.adm), proof: pair.adm ? 0 : Number(pair.pt) || 0 });
  return res || deps.errorJson('ECO_PAIR_NOT_FOUND', 404, headers, request);
}

// Signed in on a link to another app (home-screen apps don't share storage):
// sealed, good for HANDOFF_MS, and never the pass.
async function ecoHandoff(ctx) {
  const { deps, headers, request, secret } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`h:${c.s}`, 10, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  return deps.json({ handoff: await seal(secret, { d: c.d, g: c.g, e: deps.now() + HANDOFF_MS, ...(c.pt ? { pt: c.pt } : {}) }) }, 200, headers);
}

async function ecoRedeem(ctx) {
  const { env, deps, headers, request, body, secret } = ctx;
  const data = await unseal(secret, body.handoff);
  // (Only a handoff: a passkey's sealed challenge, which has a kind, is none.)
  if (!data || data.k || !(data.e > deps.now()) || typeof data.d !== 'string') return deps.errorJson('ECO_HANDOFF_EXPIRED', 410, headers, request);
  const w = await deps.fsGet(env, WALLET_COLLECTION, data.d);
  if (!w.exists || gen(parseWallet(w.payload)) !== data.g) return deps.errorJson('ECO_HANDOFF_EXPIRED', 410, headers, request);
  const res = await signIn(ctx, data.d, { proof: Number(data.pt) || 0 });
  return res || deps.errorJson('ECO_HANDOFF_EXPIRED', 410, headers, request);
}

// Every other device signed out: every token issued so far stops working,
// and this device comes back signed in afresh.
async function ecoSignOutAll(ctx) {
  const { env, headers, deps, request } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`so:${c.s}`, 5, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  await updateWallet(env, deps, c.d, w => (gen(w) !== c.g ? w : { ...w, sec: { ...(w.sec || {}), gen: gen(w) + 1 }, live: null }));
  // (The devices signed out are sent no more of its notices: only this one's, `keep`, its own push endpoints. A kit
  // from before 11-17 sends none: left as they were.)
  if (Array.isArray(ctx.body.keep)) await deps.keepDevices?.(env, c.d, ctx.body.keep).catch(() => {});
  // (Its own sign-in is spent by now: never turned away at the door, or this device was signed out with the rest.)
  const res = await signIn({ ...ctx, app: c.a }, c.d, { seat: true, proof: c.pt || 0 });
  return res || deps.errorJson('ECO_SIGNED_OUT', 401, headers, request);
}

// 傳給 Orbit (the Pass sheet's 除錯紀錄): this phone's report of what went
// wrong, sent on its person's tap, kept in R2's private/bugs/ for the
// owner's weekly report (rec-weekly.js); 3 an hour a session.
async function ecoBug(ctx) {
  const { env, headers, deps, request, body } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`bug:${c.s}`, 3, 3_600_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  if (!env.DATA) return deps.errorJson('MISSING_STORE', 500, headers, request);
  const now = deps.now();
  const report = cleanReport(body.report, now);
  if (!report) return deps.errorJson('INVALID_JSON', 400, headers, request);
  const day = new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
  await env.DATA.put(`${REC_PREFIX}${day}/${String(c.d).slice(0, 8)}-${now}.json`, JSON.stringify(report), { httpMetadata: { contentType: 'application/json' } });
  return deps.json({ ok: true }, 200, headers);
}

// A new pass for the same account (the old one leaked, say): everything
// moves to the new pass, the old one stops working, every other device is
// signed out, and this one comes back signed in with the new pass.
//
// The new pass is shown once, in this answer, so the answer must not be
// losable: a rotate asked twice (the kit sends a call again when the first
// had no answer in 5 s; a reply lost in a tunnel and the button tapped again)
// found the account gone the second time, the device was signed out, and the
// new pass was never seen by anyone. So:
//   - the new pass is worked out from the session that asks (rotatedPass),
//     never drawn: asked again, it is the same pass;
//   - every step can be done again (a copy never over one made already), so
//     a second ask goes on from wherever the first stopped, beside it if it
//     still runs;
//   - done already: answered again with the same pass, while the session's
//     token would still have run (20 minutes) and nobody signed the new
//     account's devices out since.
// The work goes on though the phone hangs up (waitUntil).
const PASS_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
async function rotatedPass(env, deps, secret, c) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  // (As good as drawn: 50 bits of an HMAC nobody without the token secret can work out, over an id, a generation and a session id used once.)
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`orbit-rotate:v1:${c.d}:${c.g}:${c.s}`)));
  const passcode = Array.from(mac.slice(0, ECO_PASSCODE_LENGTH), b => PASS_ALPHABET[b & 31]).join('');
  return { passcode, docId: (await passKey(env, passcode)) || (await deps.sha256Hex(passcode)) };
}
// A document copied to its place under the new pass, never over one already there.
async function copyOnce(env, deps, collection, from, to) {
  const d = await deps.fsGet(env, collection, from);
  if (!d.exists) return false;
  try {
    await deps.fsWrite(env, collection, to, d.payload, { exists: false });
  } catch (error) {
    if (!error.precondition) throw error;
  }
  return true;
}
// Everything under account `from` moved to `to` (a new pass, ecoRotate; an old kind of id given
// its new kind as its pass signs in, upgradeId): each step can be done again, a copy never over
// one already made. `wallet`: the account as taken (claimAccount). `mark`: who moves it (`sec.rot`
// on the copy: nothing is pointed at `to`, or deleted, unless the copy there is this move's own).
// `keepFresh`: the same pass goes on (an upgrade), so a pass still to be replaced stays so.
async function moveAccount(ctx, { from, to, wallet, mark, keepFresh = false }) {
  const { env, deps, secret } = ctx;
  for (const { collection } of Object.values(ECO_APPS)) await copyOnce(env, deps, collection, from, to);
  // (What's under way and the family's notebook: eco-now.)
  for (const name of [...Object.keys(ECO_APPS), FAMILY_SHELF]) await copyOnce(env, deps, NOW_COLLECTION, shelfId(from, name), shelfId(to, name));
  const inbox = {};
  for (const [app, ids] of Object.entries(wallet.inbox || {}))
    for (const id of ids) {
      // (Named after the one it copies: asked again, the same copy.)
      const next = `${to}-${app}-${String(id).slice(-8)}`;
      if (await copyOnce(env, deps, INBOX_COLLECTION, id, next)) (inbox[app] ||= []).push(next);
    }
  // (Everything the owner set goes along: its level, priority and Orbit AI allowance. Only `fresh` (a new
  // pass is no handed-over one), and the marks of this taking, stay behind.)
  // (`rot`: whose move made it: only that ask is answered with its pass again.)
  const { fresh, taken, by, rot, ...kept } = wallet.sec || {};
  try {
    await deps.fsWrite(env, WALLET_COLLECTION, to, JSON.stringify({ ...wallet, inbox, sec: { ...kept, ...(keepFresh && fresh ? { fresh } : {}), gen: gen(wallet), rot: mark }, live: null }), { exists: false });
  } catch (error) {
    if (!error.precondition) throw error;
  }
  // (Never anyone else's account: nothing is pointed at it, or deleted, unless it is this move's own.)
  const made = await deps.fsGet(env, WALLET_COLLECTION, to);
  if ((made.exists ? parseWallet(made.payload) : null)?.sec?.rot !== mark) throw new Error('move: the new id is taken');
  // (The passkeys and the recovery email come along: they sign in to the new id.)
  await pointPasskeys(env, deps, to, wallet);
  await pointMail(env, deps, secret, to, wallet);
  // What this Worker keeps under the account's id (worker.js moveRecords: Securities' order book and checked
  // events, its notices, its Orbit AI count, its kept versions) is the new id's from now on.
  await deps.moveRecords?.(env, from, to, deps.now(), { whole: true });
  // (Every other device is signed out: only this one, `keep`, is sent its notices, as signout-all's.)
  if (Array.isArray(ctx.body?.keep)) await deps.keepDevices?.(env, to, ctx.body.keep).catch(() => {});
  await deleteAccount(env, deps, from);
  // (After the old id's documents went, each kept as it goes: those too.)
  await deps.moveKept?.(env, from, to);
}
async function ecoRotate(ctx) {
  const { env, headers, deps, request, secret } = ctx;
  const c = await sessionFor(ctx, { fresh: true });
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`rot:${c.s}`, 5, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  // (The owner only, PROOF_MS; a fresh session, a pass handed over or a recovery email's, is for this alone.)
  if (c.k !== 'new' && !(await proven(ctx, c))) return proofNeeded(ctx);
  const { passcode, docId } = await rotatedPass(env, deps, secret, c);
  const read = async () => {
    const d = await deps.fsGet(env, WALLET_COLLECTION, c.d);
    return d.exists ? parseWallet(d.payload) : null;
  };
  let held = await read();
  // Taken first (every device out): two rotates at once make one new pass,
  // never two each holding the money.
  const mine = Boolean(held && gen(held) === c.g);
  let wallet = mine ? await claimAccount(env, deps, c.d, c.g, c.s) : null;
  if (!wallet) {
    // (Another ask took it a moment before: this session's own, or another device's.)
    if (mine) held = await read();
    // Taken by this very ask before (it stopped part way, or still runs): gone on with.
    if (held && gen(held) === c.g + 1 && held.sec?.by === c.s) wallet = held;
    else {
      // Done by this very ask before: the same pass again.
      const made = held ? null : await deps.fsGet(env, WALLET_COLLECTION, docId);
      const next = made?.exists ? parseWallet(made.payload) : null;
      if (!next || next.sec?.rot !== c.s || gen(next) !== c.g + 1) return deps.errorJson(mine ? 'ECO_SIGNED_OUT' : 'ECO_TOKEN_INVALID', 401, headers, request);
      return signIn({ ...ctx, app: c.a }, docId, { passcode });
    }
  }
  const work = (async () => {
    await moveAccount(ctx, { from: c.d, to: docId, wallet, mark: c.s });
    return signIn({ ...ctx, app: c.a }, docId, { passcode, from: c.d });
  })();
  ctx.waitUntil?.(work.catch(() => {}));
  return work;
}

// ---- The vault: the data key, locked by the pass (kit vault.mjs) ----------------------
//
// { op: 'vault', qt, passcode, vault, fresh? }. Kept in the wallet as it
// comes: only the pass opens it, and the Worker never sees the pass's key or
// the data key. Set only with the account's own pass (a stolen session can't
// lock the owner out with a pass of its own, and a mistyped pass is never
// what locks it). A vault already there is replaced only by itself locked
// again (a new pass: the same id) or, `fresh`, by a new one when the old
// can't be opened any more (a lost pass): what it locked is then gone.
const B64U = /^[A-Za-z0-9_-]+$/;
// (What a device sees of it: the recovery copy stays with the Worker.)
export const publicVault = v => (v ? { ...v, escrow: v.escrow ? true : undefined } : v);
export function cleanVault(v) {
  if (!v || v.v !== 1) return null;
  const ok = (x, min, max) => typeof x === 'string' && B64U.test(x) && x.length >= min && x.length <= max;
  if (!ok(v.id, 8, 24) || !ok(v.salt, 16, 32) || !ok(v.iv, 12, 24) || !ok(v.pass, 40, 80)) return null;
  if (!Number.isInteger(v.rounds) || v.rounds < 100_000 || v.rounds > 5_000_000) return null;
  return { v: 1, id: v.id, rounds: v.rounds, salt: v.salt, iv: v.iv, pass: v.pass };
}
// The account's data key's one copy on the Worker (Jay 11-15: email recovery
// "seamless … no data locked or missing", every account sealed, the data
// "still not readable server side"): sealed by a key made from
// ECO_TOKEN_SECRET (HKDF; a Worker secret, never in the database), so the
// database, its backups and the admin page can't open it. Handed only to a
// signed-in device of the account (`vault-key`), which then opens its data.
const te8 = t => new TextEncoder().encode(t);
// (Never with no secret: a key made from nothing is anyone's, and every copy sealed by it with it.)
async function escrowKey(env) {
  if (!env?.ECO_TOKEN_SECRET) throw new Error('vault: no ECO_TOKEN_SECRET');
  const base = await crypto.subtle.importKey('raw', te8(env.ECO_TOKEN_SECRET), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te8('orbit-vault'), info: te8('orbit-vault-escrow-v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0));
async function escrowOf(env, raw) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64u(iv), key: b64u(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await escrowKey(env), unb64u(raw))) };
}
// ---- Every account sealed (Jay 11-15: "it should apply now to everyone
// including existing data") -------------------------------------------------
// The Worker makes an account's data key where it has none (kept only as the
// recovery copy, sealed by ECO_TOKEN_SECRET) and seals each app's data in
// place (all but Securities': it reads that one), in kit vault.mjs's form:
// e1:<vault id>:<nonce>:<gzip, AES-GCM>. A signed-in device takes the key
// with `vault-key`. Run on its own by the cron (sealSweep), a few accounts a
// run, and for an account the moment it is read or written (sealAccount).
const SEAL_PLAIN = new Set(['stock']);
async function keyOfVault(env, vault) {
  if (!vault?.escrow) return null;
  try {
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(vault.escrow.iv) }, await escrowKey(env), unb64u(vault.escrow.key));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  } catch {
    return null;
  }
}
// Locked text opened with the account's vault (its recovery copy): for the
// owner's own data request only (privacy-mail.js exportOf, a verified ask).
// → the text, or null (another vault's, or not opened).
export async function openText(env, vault, text) {
  if (!vault?.escrow || !isSealed(text)) return null;
  const [, id, iv, data] = text.split(':');
  if (id !== vault.id) return null;
  try {
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(vault.escrow.iv) }, await escrowKey(env), unb64u(vault.escrow.key));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, key, unb64u(data)));
    return new TextDecoder().decode(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch {
    return null;
  }
}
export async function sealText(key, id, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = new Uint8Array(await new Response(new Blob([new TextEncoder().encode(payload)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return `e1:${id}:${b64u(iv)}:${b64u(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed))}`;
}
// → the account's { id, key } (made if it has no vault), or null (a vault from a
// phone without the recovery copy: sealed by the phones only).
export async function vaultOfAccount(env, deps, docId) {
  let made = null;
  const result = await updateWallet(env, deps, docId, w => {
    if (w.vault) return w;
    const raw = crypto.getRandomValues(new Uint8Array(32));
    made = { raw, id: b64u(crypto.getRandomValues(new Uint8Array(9))) };
    return w;
  });
  const wallet = result?.wallet;
  if (!wallet) return null;
  if (wallet.vault) return { id: wallet.vault.id, key: await keyOfVault(env, wallet.vault) };
  if (!made) return null;
  const escrow = await escrowOf(env, b64u(made.raw));
  let id = made.id;
  await updateWallet(env, deps, docId, w => (w.vault ? ((id = w.vault.id), w) : { ...w, vault: { v: 1, id, escrow } }));
  const after = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, docId)).payload);
  return after?.vault ? { id: after.vault.id, key: await keyOfVault(env, after.vault) } : null;
}
// Data sealed under a vault the wallet no longer names (Jay 11-15: the
// wallet's vault replaced after the sweep sealed, every device opening
// nothing): opened with that vault's recovery copy as a kept version of the
// wallet holds it (`old`: { id: vault }), sealed again under the wallet's own.
// Nothing written unless `go`. → [{ app, from, to, size, done | why }].
export async function rekeyAccount(env, deps, docId, old, go = false) {
  const w = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, docId)).payload);
  const now = w?.vault;
  const to = now?.escrow ? await keyOfVault(env, now) : null;
  const out = [];
  for (const [app, { collection }] of Object.entries(ECO_APPS)) {
    const doc = await deps.fsGet(env, collection, docId).catch(() => null);
    if (!doc?.exists || !isSealed(doc.payload)) continue;
    const [, id, iv, data] = doc.payload.split(':');
    if (id === now?.id) continue;
    const row = { app, from: id, to: now?.id || null, size: doc.payload.length };
    out.push(row);
    const v = old[id];
    if (!v?.escrow) {
      row.why = 'no kept copy of that vault';
      continue;
    }
    if (!to) {
      row.why = 'the wallet has no vault to seal under';
      continue;
    }
    try {
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(v.escrow.iv) }, await escrowKey(env), unb64u(v.escrow.key));
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      const packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, key, unb64u(data)));
      const plain = new TextDecoder().decode(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      row.plain = plain.length;
      if (go) {
        await deps.fsWrite(env, collection, docId, await sealText(to, now.id, plain), { updateTime: doc.updateTime }, { why: 'rekey' });
        row.done = true;
      }
    } catch (e) {
      row.why = `not opened: ${String(e?.message || e).slice(0, 80)}`;
    }
  }
  return out;
}
// Data sealed under a vault that's gone for good (no kept copy of its key):
// its last open version put back (`plainOf(collection)`, from doc-store's
// history), when nothing was saved after it was sealed; the sweep seals it
// again under the wallet's own vault. Nothing written unless `go`.
export async function restorePlain(env, deps, docId, plainOf, go = false) {
  const w = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, docId)).payload);
  const out = [];
  for (const [app, { collection }] of Object.entries(ECO_APPS)) {
    const doc = await deps.fsGet(env, collection, docId).catch(() => null);
    if (!doc?.exists || !isSealed(doc.payload)) continue;
    const id = doc.payload.split(':')[1];
    if (w?.vault && id === w.vault.id) continue;
    const kept = await plainOf(collection);
    const row = { app, from: id, size: doc.payload.length, sealedAt: doc.updateTime, kept: kept ? { at: kept.at, size: kept.payload.length } : null };
    out.push(row);
    if (!kept) {
      row.why = 'no open version kept';
      continue;
    }
    if (go) {
      await deps.fsWrite(env, collection, docId, kept.payload, { updateTime: doc.updateTime }, { why: 'restore' });
      row.done = true;
    }
  }
  if (go && out.some(r => r.done)) await updateWallet(env, deps, docId, x => (x.vault?.sealed ? { ...x, vault: { ...x.vault, sealed: null } } : x));
  return out;
}
// The wallet's own parts locked as the phones lock them (kit vault.mjs
// sealParts, the same e1: form): every setting's value, and each app's
// figures but those money.js counts with (SNAP_OPEN). For a wallet written
// open (an older kit, a device without the key).
const SNAP_OPEN = new Set(['t', 'cash', 'held', 'opened', 'pl', 'gov']);
const openSetting = v => isObj(v) && 'value' in v && !isSealed(v.e);
const openSnap = v => isObj(v) && !isSealed(v.e) && Object.keys(v).some(k => !SNAP_OPEN.has(k));
export const walletOpenParts = w => Object.values(w?.settings || {}).some(openSetting) || Object.values(w?.snap || {}).some(openSnap);
// (From a day after the kits that open them went out: a phone on an older kit reads a locked
// setting as unset.)
export const PARTS_FROM = Date.parse('2026-11-15T10:00:00Z');
export async function sealWalletParts(env, deps, docId, key, id) {
  if (deps.now() < PARTS_FROM) return 0;
  const w = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, docId)).payload);
  if (!w || !walletOpenParts(w)) return 0;
  const settings = {};
  for (const [k, v] of Object.entries(w.settings || {})) if (openSetting(v)) settings[k] = { t: v.t, e: await sealText(key, id, JSON.stringify(v.value ?? null)) };
  const snap = {};
  for (const [app, v] of Object.entries(w.snap || {}))
    if (openSnap(v)) {
      const shut = Object.fromEntries(Object.entries(v).filter(([k]) => !SNAP_OPEN.has(k)));
      snap[app] = { ...Object.fromEntries(Object.entries(v).filter(([k]) => SNAP_OPEN.has(k))), e: await sealText(key, id, JSON.stringify(shut)) };
    }
  // (Only over what was read: a part changed meanwhile, newer, stays and is locked next time.)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await updateWallet(env, deps, docId, x => ({
    ...x,
    settings: Object.fromEntries(Object.entries(x.settings || {}).map(([k, v]) => [k, settings[k] && same(v, w.settings[k]) ? settings[k] : v])),
    snap: Object.fromEntries(Object.entries(x.snap || {}).map(([k, v]) => [k, snap[k] && same(v, w.snap[k]) ? snap[k] : v]))
  }));
  return Object.keys(settings).length + Object.keys(snap).length;
}
// Each app's data of the account sealed, where it isn't yet. → how many.
export async function sealAccount(env, deps, docId) {
  // (Never a new vault over data already sealed under one: that data would open
  // with nothing, Jay 11-15. Left as it is, for rekeyAccount.)
  const had = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, docId)).payload);
  if (!had?.vault) {
    for (const [app, { collection }] of Object.entries(ECO_APPS)) {
      if (SEAL_PLAIN.has(app)) continue;
      if (isSealed((await deps.fsGet(env, collection, docId).catch(() => null))?.payload)) return 0;
    }
  }
  const v = await vaultOfAccount(env, deps, docId);
  if (!v?.key) return 0;
  let n = await sealWalletParts(env, deps, docId, v.key, v.id).catch(() => 0);
  for (const [app, { collection }] of Object.entries(ECO_APPS)) {
    if (SEAL_PLAIN.has(app)) continue;
    const doc = await deps.fsGet(env, collection, docId);
    if (!doc.exists || !doc.payload || isSealed(doc.payload)) continue;
    // (Only over the copy read: a device's save meanwhile wins, and is sealed next time.)
    await deps.fsWrite(env, collection, docId, await sealText(v.key, v.id, doc.payload), { updateTime: doc.updateTime }).then(() => n++, () => null);
  }
  return n;
}
// The cron's: up to `most` accounts with no vault yet, or with data left open.
export async function sealSweep(env, deps, most = 25) {
  if (!env.ECO_TOKEN_SECRET || !deps.fsList) return { sealed: 0 };
  const wallets = await deps.fsList(env, WALLET_COLLECTION, 2000);
  let accounts = 0, docs = 0;
  for (const w of wallets) {
    if (accounts >= most) break;
    const wallet = parseWallet(w.payload);
    if (!wallet || (wallet.vault && wallet.vault.sealed && !(deps.now() >= PARTS_FROM && walletOpenParts(wallet)))) continue;
    accounts++;
    docs += await sealAccount(env, deps, w.id);
    if (wallet.vault?.escrow || !wallet.vault) await updateWallet(env, deps, w.id, x => (x.vault && !x.vault.sealed ? { ...x, vault: { ...x.vault, sealed: deps.now() } } : x));
  }
  return { accounts, docs };
}
async function ecoVaultKey(ctx) {
  const { env, headers, deps, request } = ctx;
  const c = await liveSession(ctx, { fresh: true });
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`vkey:${c.s}`, 6, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  // (Any signed-in device of the account, a recovery email's too: the data is
  // sealed from the database and anyone reading it, not from its owner's devices.)
  const w = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, c.d)).payload);
  // (Held, vaultHeld: an admin panel's device code signed in, and the account's data stays its owner's.)
  if (w?.sec?.held) return deps.errorJson('ECO_VAULT_HELD', 403, headers, request);
  const out = w?.vault?.escrow ? { id: w.vault.id, escrow: w.vault.escrow } : null;
  if (!out) return deps.errorJson('ECO_VAULT_NO_RECOVERY', 403, headers, request);
  try {
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(out.escrow.iv) }, await escrowKey(env), unb64u(out.escrow.key));
    return deps.json({ id: out.id, key: b64u(raw) }, 200, headers);
  } catch {
    return deps.errorJson('ECO_VAULT_NO_RECOVERY', 403, headers, request);
  }
}
// { op: 'vault-escrow', qt, key }: a vault made by a phone before the Worker
// kept its copy (Jay 11-15: the Pass asked to read your own data "should never
// exist"): a signed-in device that holds the key gives it, nothing typed. Taken
// only if it opens the account's sealed data (AES-GCM: a wrong key can't).
async function ecoVaultEscrow(ctx) {
  const { env, headers, deps, body, request } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`vesc:${c.s}`, 6, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  if (typeof body.key !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.key)) return deps.errorJson('ECO_VAULT_INVALID', 400, headers, request);
  const w = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, c.d)).payload);
  const v = w?.vault;
  if (!v) return deps.errorJson('ECO_VAULT_INVALID', 400, headers, request);
  // (Held, vaultHeld: lifted by the key itself, which must open something the account locked with it.)
  if (w.sec?.held) {
    if (!(await opensAny(env, deps, c.d, v.id, body.key, w))) return deps.errorJson('ECO_VAULT_INVALID', 403, headers, request);
    const escrow = v.escrow ? null : await escrowOf(env, body.key);
    const result = await updateWallet(env, deps, c.d, x => {
      const { held, ...sec } = x.sec || {};
      return { ...x, sec, ...(escrow && x.vault?.id === v.id && !x.vault.escrow ? { vault: { ...x.vault, escrow } } : {}) };
    });
    return deps.json({ ok: true, vault: publicWallet(result?.wallet)?.vault || publicVault(v) }, 200, headers);
  }
  if (v.escrow) return deps.json({ ok: true, vault: publicVault(v) }, 200, headers);
  if (!(await opensSealed(env, deps, c.d, v.id, body.key))) return deps.errorJson('ECO_VAULT_INVALID', 403, headers, request);
  const escrow = await escrowOf(env, body.key);
  const result = await updateWallet(env, deps, c.d, x => (x.vault?.id === v.id && !x.vault.escrow ? { ...x, vault: { ...x.vault, escrow } } : x));
  return deps.json({ ok: true, vault: publicVault(result?.wallet?.vault) }, 200, headers);
}
// Does `raw` open one of the account's app data sealed under vault `id`? (None sealed: nothing to protect, yes.)
async function opensSealed(env, deps, docId, id, raw) {
  const key = await crypto.subtle.importKey('raw', unb64u(raw), 'AES-GCM', false, ['decrypt']);
  let any = false;
  for (const [app, { collection }] of Object.entries(ECO_APPS)) {
    if (SEAL_PLAIN.has(app)) continue;
    const doc = await deps.fsGet(env, collection, docId).catch(() => null);
    const parts = doc?.exists && typeof doc.payload === 'string' && isSealed(doc.payload) ? doc.payload.split(':') : null;
    if (!parts || parts[1] !== id) continue;
    any = true;
    try {
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(parts[2]) }, key, unb64u(parts[3]));
      return true;
    } catch {
      return false;
    }
  }
  return !any;
}
// The account's key held (an admin panel's device code signed in): what lifts it is its owner's proof,
// the recovery email (pass-mail.js mailRecover, releaseHold) or a device holding the key, which opens
// something the account locked with it (opensAny); never the pass a device code's session made itself.
// (The security audit, 2026-12-01: a device code handed a stranger who said the pass was lost the
// account's key with it, so its data; docs/PRIVACY.md.)
export const vaultHeld = w => Boolean(w?.sec?.held);
export async function releaseHold(env, deps, docId) {
  await updateWallet(env, deps, docId, w => {
    if (!w.sec?.held) return w;
    const { held, ...sec } = w.sec;
    return { ...w, sec };
  });
}
// Does `raw` open something the account locked under vault `id` (an app's data, a wallet part)? Nothing
// locked: no.
async function opensAny(env, deps, docId, id, raw, wallet) {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return false;
  let key;
  try {
    key = await crypto.subtle.importKey('raw', unb64u(raw), 'AES-GCM', false, ['decrypt']);
  } catch {
    return false;
  }
  const texts = [];
  for (const [app, { collection }] of Object.entries(ECO_APPS)) {
    if (SEAL_PLAIN.has(app)) continue;
    const doc = await deps.fsGet(env, collection, docId).catch(() => null);
    if (doc?.exists && isSealed(doc.payload)) texts.push(doc.payload);
    if (texts.length) break;
  }
  for (const v of [...Object.values(wallet?.settings || {}), ...Object.values(wallet?.snap || {})]) if (isSealed(v?.e)) texts.push(v.e);
  for (const t of texts.filter(t => t.split(':')[1] === id).slice(0, 3)) {
    const [, , iv, data] = t.split(':');
    try {
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, key, unb64u(data));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
async function ecoVault(ctx) {
  const { env, headers, deps, body, request } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`vault:${c.s}`, 12, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const vault = cleanVault(body.vault);
  if (!vault) return deps.errorJson('ECO_VAULT_INVALID', 400, headers, request);
  const passcode = cleanCode(body.passcode);
  const mine = ECO_PASSCODE_PATTERN.test(passcode) && (await passAccount(env, deps, passcode)) === c.d;
  if (!mine) return deps.errorJson('INVALID_PASSCODE', 403, headers, request);
  // (The data key as the phone gives it, for the recovery copy alone: 32 bytes.)
  const escrow = env.ECO_TOKEN_SECRET && typeof body.key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.key) ? await escrowOf(env, body.key) : null;
  let clash = null;
  const result = await updateWallet(env, deps, c.d, w => {
    clash = w.vault && w.vault.id !== vault.id && !body.fresh ? w.vault : null;
    const kept = w.vault?.id === vault.id ? w.vault.escrow : null;
    const sealed = w.vault?.id === vault.id ? w.vault.sealed : undefined;
    return clash ? w : { ...w, vault: { ...vault, ...(escrow || kept ? { escrow: escrow || kept } : {}), ...(sealed ? { sealed } : {}) } };
  });
  if (clash) return deps.json({ error: { code: 'ECO_VAULT_EXISTS', message: 'ECO_VAULT_EXISTS' }, vault: publicVault(clash) }, 409, headers);
  return deps.json({ ok: true, vault: publicVault(result?.wallet?.vault || vault) }, 200, headers);
}

// ---- Orbit Class: a schedule others can copy --------------------------------------
//
// The schedule belongs to the pass that made it: only that pass edits it.
// Its owner makes a key (8 characters, a day); another pass that enters it
// gets its own copy of the schedule as it is then.

async function shareCreate(ctx) {
  const { env, headers, deps, request, body = {} } = ctx;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`sh:${c.s}`, 10, 60_000, deps.now())) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const doc = await deps.fsGet(env, ECO_APPS.orbit.collection, c.d);
  if (!doc.exists) return deps.errorJson('ECO_NOTHING_TO_SHARE', 404, headers, request);
  const key = deps.generateCode(8);
  const exp = deps.now() + SHARE_MS;
  // (A timetable locked on the phone (kit vault.mjs) is shared as the copy the phone sends, open on purpose.)
  const copy = typeof body.payload === 'string' && body.payload.length <= ECO_APPS.orbit.maxPayload && !isSealed(body.payload) ? body.payload : '';
  if (!copy && isSealed(doc.payload)) return deps.errorJson('ECO_NOTHING_TO_SHARE', 404, headers, request);
  await deps.fsWrite(env, SHARE_COLLECTION, key, JSON.stringify({ owner: c.d, exp, ...(copy ? { payload: copy } : {}) }));
  return deps.json({ key, exp }, 200, headers);
}

async function shareRedeem(ctx) {
  const { env, headers, deps, body, request } = ctx;
  const hit = await limited(ctx, 'share');
  if (hit) return hit;
  const c = await liveSession(ctx);
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  const key = cleanCode(body.key);
  if (!CODE8.test(key)) return deps.errorJson('ECO_SHARE_NOT_FOUND', 404, headers, request);
  const doc = await deps.fsGet(env, SHARE_COLLECTION, key);
  let share = null;
  try {
    share = doc.exists ? JSON.parse(doc.payload) : null;
  } catch {}
  if (!share?.owner || !(share.exp > deps.now())) return deps.errorJson('ECO_SHARE_NOT_FOUND', 404, headers, request);
  if (share.payload) return deps.json({ payload: share.payload, own: share.owner === c.d }, 200, headers);
  const schedule = await deps.fsGet(env, ECO_APPS.orbit.collection, share.owner);
  if (!schedule.exists || isSealed(schedule.payload)) return deps.errorJson('ECO_SHARE_NOT_FOUND', 404, headers, request);
  return deps.json({ payload: schedule.payload, own: share.owner === c.d }, 200, headers);
}

// ---- Storage ------------------------------------------------------------------------

// An account taken by this request alone, for a rotate or a merge: its
// generation moved on (every token of it stops) over the version read. The
// wallet as taken, or null when another request took it first.
// (`taken`: when, so a second merge that reads it just after can't take it
// again at the generation it now has.)
// (`by`: the session that took it, for a rotate: asked again by that session, it goes on, ecoRotate.)
const TAKEN_MS = 60_000;
async function claimAccount(env, deps, docId, g, by = '') {
  let took = false;
  const now = deps.now();
  const result = await updateWallet(env, deps, docId, w => {
    took = gen(w) === g && !(w.sec?.taken > now - TAKEN_MS);
    if (!took) return w;
    const { by: _, ...sec } = w.sec || {};
    return { ...w, sec: { ...sec, gen: g + 1, taken: now, ...(by ? { by } : {}) }, live: null };
  });
  return took && result ? result.wallet : null;
}

// Read, change and write the wallet, again if another write got in between
// (Firestore's updateTime precondition). null if there's no such account.
export async function updateWallet(env, deps, docId, change, { create = false, skipIf = () => false } = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await deps.fsGet(env, WALLET_COLLECTION, docId);
    const current = doc.exists ? parseWallet(doc.payload) : null;
    if (!current && !create) return null;
    let next = change(current || emptyWallet(deps.now()));
    // Nothing to write (refused, or no change).
    if (current && (skipIf() || next === current)) return { wallet: current, updateTime: doc.updateTime };
    const text = JSON.stringify(next);
    if (text.length > WALLET_MAX_LENGTH) throw new Error('wallet too big');
    // Never a wallet that wouldn't read back (a change that lost its entries).
    if (!parseWallet(text)) throw new Error('wallet invalid');
    try {
      const written = await deps.fsWrite(env, WALLET_COLLECTION, docId, text, doc.exists ? { updateTime: doc.updateTime } : { exists: false });
      return { wallet: next, updateTime: written.updateTime };
    } catch (error) {
      if (!error.precondition) throw error;
    }
  }
  throw new Error('wallet busy, try again');
}

// `retire`: deleted for good (not moved to another pass by a merge or a new
// passcode), so its money goes back to the system's books (money.js).
export async function deleteAccount(env, deps, docId, { retire: gone = false } = {}) {
  const doc = await deps.fsGet(env, WALLET_COLLECTION, docId);
  const wallet = doc.exists ? parseWallet(doc.payload) : null;
  if (gone && wallet) await retire(env, deps, wallet).catch(() => {});
  for (const ids of Object.values(wallet?.inbox || {})) for (const id of ids) await deps.fsDelete(env, INBOX_COLLECTION, id);
  for (const { collection } of Object.values(ECO_APPS)) await deps.fsDelete(env, collection, docId);
  for (const name of [...Object.keys(ECO_APPS), FAMILY_SHELF]) await deps.fsDelete(env, NOW_COLLECTION, shelfId(docId, name));
  await dropIndex(env, deps, docId, passkeyIds(wallet));
  await dropMailIndex(env, deps, await tokenSecret(env), docId, mailOf(wallet));
  // Its notices and their switches (worker.js dropRecords) go with it: left behind, a deleted account's phone
  // went on being sent them, and a pass changed had each one twice.
  await deps.dropRecords?.(env, docId).catch(() => {});
  await deps.fsDelete(env, WALLET_COLLECTION, docId);
}

// ---- The pass's id ----------------------------------------------------------------
//
// An account's id is worked out from its pass, so a pass alone finds it.
// Since 2026-10-27 (Jay: "10 digits are easy to steal") it is PBKDF2-SHA256
// of the pass, 100,000 rounds, salted with a pepper made from
// ECO_TOKEN_SECRET: the database (or an account number read off a
// screenshot) without that secret gives nothing to guess against, and with
// it each guess costs 100,000 hashes. ECO_TOKEN_SECRET must therefore never
// change: the passes made since would no longer find their accounts (the
// admin page's 找回帳戶 still would).
//
// Passes made before keep their id, the pass's plain SHA-256 (the
// cheapest to guess against a stolen copy): they move to the new kind when
// their owner picks 更換通行碼. (Moving every account's id at once would sign
// every device out and move every record, for a database nobody but the
// owner can read.)
export const PASS_ROUNDS = 100_000;
const peppers = new Map();
export async function passKey(env, passcode) {
  const secret = env.ECO_TOKEN_SECRET;
  if (!secret) return '';
  if (!peppers.has(secret)) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    peppers.set(secret, new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('orbit-pass:v1'))));
  }
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: peppers.get(secret), iterations: PASS_ROUNDS }, base, 256));
  return Array.from(bits, b => b.toString(16).padStart(2, '0')).join('');
}
// The account a pass opens ('' for none): the new kind of id, else the old.
export async function passAccount(env, deps, passcode) {
  return (await passAccountOf(env, deps, passcode)).id;
}
// …and whether it is still under the old kind (`old`, with `key` the new one it moves to: upgradeId).
// (An upgrade stopped part way, the new one made and the old still there: the old, to go on with it.)
async function passAccountOf(env, deps, passcode) {
  const key = await passKey(env, passcode);
  const old = await deps.sha256Hex(passcode);
  const wallet = async id => {
    const d = await deps.fsGet(env, WALLET_COLLECTION, id);
    return d.exists ? parseWallet(d.payload) || {} : null;
  };
  if (key && (await wallet(key))) return (await wallet(old))?.sec?.by === UPGRADE ? { id: old, old: true, key } : { id: key };
  return (await wallet(old)) ? { id: old, old: Boolean(key), key } : { id: '' };
}

// An account still under the old kind of id (the pass's plain SHA-256, from before 2026-10-27): a copy
// of the database alone was enough to try every pass against it (50 bits: about a day on one GPU) and,
// with the pass found, open its locked data. As its pass signs in it moves to the new kind (passKey:
// peppered by a Worker secret, slow), with everything it holds (moveAccount, as a new pass's); its
// other devices sign in again once (the security audit, 2026-12-01). → the id to sign in to: the new
// one, or the old one again when the move can't be made now.
const UPGRADE = 'up';
async function upgradeId(ctx, from, to) {
  const { env, deps } = ctx;
  const read = async id => {
    const d = await deps.fsGet(env, WALLET_COLLECTION, id);
    return d.exists ? parseWallet(d.payload) : null;
  };
  const held = await read(from);
  if (!held) return (await read(to)) ? to : from;
  // (Taken by an upgrade already, stopped part way or still running: gone on with; the pass typed proves it the owner's.)
  let wallet = held.sec?.by === UPGRADE && held.sec?.taken ? held : await claimAccount(env, deps, from, gen(held), UPGRADE);
  if (!wallet) {
    const again = await read(from);
    wallet = again?.sec?.by === UPGRADE ? again : null;
  }
  if (!wallet) return from;
  await moveAccount(ctx, { from, to, wallet, mark: UPGRADE, keepFresh: true });
  return to;
}

// A pass the owner issues (admin 發 Pass, eco-admin.js issue): a new account,
// 'full' (Orbit AI), replaced at its first sign-in (freshPass).
export async function mintPass(env, deps, { full = true } = {}) {
  const now = deps.now();
  const { passcode, docId } = await newPasscode(env, deps);
  await updateWallet(env, deps, docId, w => ({ ...w, v2: now, sec: { fresh: true, level: full ? 'full' : 'free' } }), { create: true });
  return { passcode, docId };
}
export async function newPasscode(env, deps) {
  // A fresh passcode that's already taken is astronomically unlikely (32^10),
  // but checked all the same.
  for (let i = 0; i < 4; i++) {
    const passcode = deps.generateCode(ECO_PASSCODE_LENGTH);
    const docId = (await passKey(env, passcode)) || (await deps.sha256Hex(passcode));
    if (!(await deps.fsGet(env, WALLET_COLLECTION, docId)).exists) return { passcode, docId };
  }
  throw new Error('could not mint a passcode');
}

// ---- Merge: other passes into the signed-in one ----------------------------------------
//
// Each app's data goes to this pass: as its data if it has none yet,
// otherwise to its inbox, for the app to fold in with its own rules next
// time it opens. Money comes along (except what an app rebuilds from its
// own data). Then every source pass is deleted.
async function ecoMerge(ctx) {
  const { env, headers, deps, body, request } = ctx;
  const { json, errorJson } = deps;
  const hit = await limited(ctx, 'merge');
  if (hit) return hit;
  const c = await liveSession(ctx);
  if (!c) return errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  const targetId = c.d;
  const sources = Array.isArray(body.sources) ? body.sources : [];
  if (!sources.length || sources.length > MAX_MERGE_SOURCES) return errorJson('ECO_INVALID_SOURCES', 400, headers, request);
  const now = deps.now();

  // Read every source first: nothing but the sources' sign-out is written
  // until they all check out (one not found leaves the others as they were,
  // their devices signed out).
  const found = [];
  const seen = new Set([targetId]);
  for (const [i, raw] of sources.entries()) {
    const code = cleanCode(raw?.passcode);
    if (!ECO_PASSCODE_PATTERN.test(code)) return json({ error: { code: 'ECO_INVALID_SOURCE', index: i, message: 'bad passcode' } }, 400, headers);
    const docId = await passAccount(env, deps, code);
    if (!docId) return json({ error: { code: 'ECO_SOURCE_NOT_FOUND', index: i, message: 'not found' } }, 404, headers);
    if (seen.has(docId)) continue;
    seen.add(docId);
    const w = await deps.fsGet(env, WALLET_COLLECTION, docId);
    const read = w.exists ? parseWallet(w.payload) : null;
    // Taken by this merge alone (its devices signed out): a pass merged into
    // two at once brings its money to one of them, never both.
    const wallet = read && (await claimAccount(env, deps, docId, gen(read)));
    if (!wallet) return json({ error: { code: 'ECO_SOURCE_NOT_FOUND', index: i, message: 'not found' } }, 404, headers);
    const data = {};
    for (const [name, cfg] of Object.entries(ECO_APPS)) {
      const d = await deps.fsGet(env, cfg.collection, docId);
      if (d.exists) data[name] = [d.payload];
    }
    for (const [name, ids] of Object.entries(wallet.inbox || {}))
      for (const id of ids) {
        const d = await deps.fsGet(env, INBOX_COLLECTION, id);
        if (d.exists) (data[name] ||= []).push(d.payload);
      }
    found.push({ docId, wallet, data });
  }

  const inboxAdd = {};
  const moved = {};
  for (const src of found)
    for (const [app, payloads] of Object.entries(src.data))
      for (const payload of payloads) {
        moved[app] = (moved[app] || 0) + 1;
        const doc = await deps.fsGet(env, ECO_APPS[app].collection, targetId);
        if (!doc.exists) await deps.fsWrite(env, ECO_APPS[app].collection, targetId, payload);
        else {
          const id = `${targetId}-${app}-${deps.generateCode(8)}`;
          await deps.fsWrite(env, INBOX_COLLECTION, id, payload);
          (inboxAdd[app] ||= []).push(id);
        }
      }

  // Money: every entry, under its own id: Securities' deposits are checked
  // by it (`x:<id>`), and the Worker's pay is one entry a week whichever
  // pass it came through. An id this pass already has for a
  // different entry is renamed; shared cash figures whose app data didn't
  // come along, as one entry each.
  const carried = [];
  const settings = {};
  const target = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, targetId)).payload || '');
  const held = new Map((target?.entries || []).map(e => [e.id, e]));
  const same = (x, y) => x.amount === y.amount && x.t === y.t && x.app === y.app && x.kind === y.kind;
  for (const [k, src] of found.entries()) {
    const tag = `m${now.toString(36)}${k}`;
    for (const e of src.wallet.entries) {
      const had = held.get(e.id);
      const entry = !had || e.id.startsWith('eco:') || same(had, e) ? e : { ...e, id: `${tag}:${e.id}`.slice(0, 96) };
      if (!held.has(entry.id)) held.set(entry.id, entry);
      carried.push(entry);
    }
    for (const [app, s] of Object.entries(src.wallet.snap || {})) {
      // (Securities' cash is the Worker's own count; no other app's figure is money.)
      if (app !== 'stock' || !finite(s.cash) || src.data[app]) continue;
      carried.push({ id: `${tag}:snap:${app}`, t: now, app: 'eco', kind: 'merge', amount: s.cash, note: app });
    }
    for (const [key, v] of Object.entries(src.wallet.settings || {})) if (!settings[key] || v.t > settings[key].t) settings[key] = v;
  }
  const mergedApps = [...new Set(found.flatMap(s => Object.keys(s.data)))];
  // (This pass taken meanwhile, by a rotate or a merge into another: nothing
  // lands on it and the sources stay, their money where it was.)
  let ours = true;
  // The sources' passkeys sign in to this pass from now on.
  const keys = found.flatMap(src => src.wallet.passkeys?.keys || []);
  const withKeys = w => (keys.length ? { ...w, passkeys: { user: w.passkeys?.user || found.find(src => src.wallet.passkeys?.user)?.wallet.passkeys.user, keys: [...(w.passkeys?.keys || []), ...keys.filter(k => !(w.passkeys?.keys || []).some(x => x.id === k.id))] } } : w);
  // (Its level: the highest of the passes brought together, all the same person's.)
  const level = found.reduce((l, src) => higher(l, levelOf(src.wallet)), 'free');
  const withLevel = w => (higher(levelOf(w), level) === levelOf(w) ? w : { ...w, sec: { ...(w.sec || {}), level } });
  // (A source's recovery email too, where this pass has none.)
  const mail = found.map(src => src.wallet.mail).find(m => m?.addr);
  let tookMail = false;
  const withMail = w => (w.mail || !mail ? w : ((tookMail = true), { ...w, mail }));
  let result = await updateWallet(env, deps, targetId, w => ((ours = gen(w) === c.g) ? withLevel(withMail(withKeys({ ...mergeWallet(w, { entries: carried, settings, inbox: inboxAdd }), merged: { t: now, apps: mergedApps } }))) : w));
  if (!result || !ours) return errorJson('ECO_SIGNED_OUT', 401, headers, request);
  if (keys.length) await pointPasskeys(env, deps, targetId, { passkeys: { keys } });
  if (tookMail) await pointMail(env, deps, ctx.secret, targetId, result.wallet);
  // What this Worker still watches for a source (Securities' fills book) goes to this pass, then anything it paid the
  // source meanwhile comes along too (the same ids: nothing twice).
  for (const src of found) {
    await deps.moveRecords?.(env, src.docId, targetId, now);
    const late = parseWallet((await deps.fsGet(env, WALLET_COLLECTION, src.docId)).payload || '');
    const fresh = (late?.entries || []).filter(e => !held.has(e.id));
    if (fresh.length) result = await updateWallet(env, deps, targetId, w => mergeWallet(w, { entries: fresh }));
    await deleteAccount(env, deps, src.docId);
  }
  return json({ moved, wallet: publicWallet(result.wallet), walletTime: result.updateTime, pool: poolBalance(result.wallet) }, 200, headers);
}
