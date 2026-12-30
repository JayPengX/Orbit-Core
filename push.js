// ---- push.js ----
// Orbit's notices while an app is closed (Web Push), routed by worker.js.
//
// A phone (an iPhone above all) stops a home-screen app as soon as it's in
// the background, so an app can't tell anyone anything itself once it's
// closed. Instead each app hands the Worker its coming notices ahead of time
// and the Worker sends them when they're due, through the browser's push
// service, to the device's service worker (which shows them):
//
//   GET  /push/key                     the Worker's public VAPID key
//   POST /push/subscribe?qt=<session>  { sub: PushSubscription JSON, lang }
//   POST /push/schedule?qt=<session>   { items: [notice…] } (replaces the app's list)
//   POST /push/prefs?qt=<session>      { on, off: ['stock:alert', …] } the pass's
//                                      notice switches (kit notifyPrefs): a kind
//                                      turned off (or notices off) in any app is
//                                      dropped from every app's list when due
//   POST /push/forget?qt=<session>     { endpoints: [...] } this device signed out
//                                      (kit s.signOut): it is sent nothing more
//   scheduled (cron, every 5 minutes)  sends what's due
//
// A notice: { at: ms, title, body, tag, url, kind } and, for news that isn't known
// ahead, a check the Worker makes at `at` (and again every 15 minutes until
// it has the answer, or 8 hours have passed, or `until`):
//   check: { espn: 'football/nfl', event: '401…' }            a game's final score,
//          asked every run (each 2 minutes), and told as soon as the score
//          says it's over (overNow), not when ESPN gets round to 'post'
//   check: { tsdb: '2618131', day: '2026-10-21', names }  a CPBL game's final
//          (ESPN doesn't carry CPBL; TheSportsDB's day list, the one Orbit
//          Sports reads CPBL from, through the Taiwan relay when TheSportsDB
//          turns the proxy away: asia-baseball.js cpblDay), asked every run like ESPN's
//   check: { yahoo: '2330.TW', op: 'above'|'below', price }  a price reached
//   check: { weather: { lat, lon, kind: 'brief'|'rain', stops? } }   Orbit Weather's
//          morning brief (with `stops`, [{ lat, lon, name, from, to }]: about
//          the day's 我的行程), or a rain alert when the next 2 hours turn wet
//          (weather.js weatherCheck)
//   check: { bus: { path, route, dir, min } }  Orbit Transit's 到站提醒: the bus
//          (RouteUID, direction) is `min` minutes from the stop, by TDX's live
//          estimates at that stop (`path`, the app's own TDX ask, through the
//          shared cache); asked again every run (each 2 minutes), not each 15
//   check: { off: { city, route, dir, stop, before, by, plate } }  Orbit Transit's
//          按下車鈴: your own bus (`plate`, when known; else the first one) nearly at
//          the stop you get off at (StopUID; `before`: the few before it), by the
//          live rows the app itself reads (etaRows); the clock (`by`, when it was to
//          be at the stop before) only when there's no live word of it (offCheck).
//          Asked every minute from its `at` on (OFF_LIVE_KEY)
//   check: { news: { site, grade, since, name } }  Orbit Class's 學校公告: what the
//          school posted since `since` that's this student's (class-news.js
//          newsCheck), asked each hour 07:00–22:00 and kept watching after a
//          notice (from what it told), till `until`
//
// Stored in D1 (`push_kv`, pushStore below; KV, RATE_LIMIT_KV, before
// 2026-11-10 and where there's no D1): `push:<account>:<app>` the device's
// subscription and list (its next notice's time in the key's metadata, `due`:
// one list of the keys finds what's due, and no one key every phone rewrites
// loses another's time), `push:prefs:<account>` the switches,
// `push:vapid` the Worker's own key pair (made on first use).
//
// Every device of the person, one home-screen app on each (Jay 11-15: "if
// there is only one app Orbit send it there"): a list's `subs` are its
// devices (an iPhone, an iPad, a computer: `dev`, the kit's deviceName, else
// read off the User-Agent), at most MAX_DEVICES, newest first. On one device
// an Orbit that holds the app outranks the app's own home-screen copy (a
// separate app's subscribe is skipped while that Orbit's is alive, and the
// Orbit's replaces it), so a notice shows once a device, never twice; a
// computer's never takes the phone's away (it did: one device an app, the
// last to subscribe, and a phone's Orbit outranked the computer's).
//
// Only while signed in: a device is sent an account's notices only while that
// account is signed in on it. Signed out there (/push/forget), signed out by
// the Pass (登出其他所有裝置, a new pass, the admin's 登出: keepDevices), or
// signed in as someone else (subscribe: the endpoint leaves every other
// account), it is off the lists. It stayed on them: a phone signed out, lost
// or handed on went on showing the account's notices, and one signed in as
// someone else showed both people's.
//
// The message is encrypted for the device (RFC 8291, aes128gcm) and signed
// for the push service (RFC 8292, VAPID): WebCrypto only, no library.

import { isOpen, sessionEnd } from './kit/stock-markets.mjs';
import { quoteFromMeta } from './kit/stock-quotes.mjs';
import { price as fmtPrice, pct } from './kit/format.mjs';
import { weatherCheck } from './weather.js';
import { etaRows, tdxGet, tdxRequest } from './transit.js';
import { bodyText } from './http.js';
import { BRANDS } from './kit/brand.mjs';
import { decodeSetup } from './kit/orbit-mine.mjs';
import { DOMAIN } from './kit/domain.mjs';
import { LEAGUES, parseStatus, overByRule, finalWords } from './kit/sports-espn.mjs';
import { cpblDay } from './asia-baseball.js';
import { newsCheck, schoolSite } from './class-news.js';

const enc = new TextEncoder();
const b64u = bytes => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), c => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
// HKDF (RFC 5869) with SHA-256, one block of output at most (all push needs).
const hkdf = async (salt, ikm, info, length) => (await hmac(await hmac(salt, ikm), concat(info, new Uint8Array([1])))).slice(0, length);

// ---- The Worker's VAPID key pair ------------------------------------------------

let vapid = null;
export async function vapidKeys(env) {
  if (vapid) return vapid;
  const kv = env.RATE_LIMIT_KV;
  let stored = kv ? await kv.get('push:vapid', 'json') : null;
  if (!stored) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    stored = { jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) };
    if (kv) await kv.put('push:vapid', JSON.stringify(stored));
  }
  vapid = { pub: stored.pub, key: await crypto.subtle.importKey('jwk', stored.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  return vapid;
}

async function vapidHeader(env, endpoint) {
  const { pub, key } = await vapidKeys(env);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: `mailto:hello@${DOMAIN}` })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}

// ---- Encrypting a message for a device (RFC 8291) ------------------------------

export async function encryptPush(sub, text, { salt = crypto.getRandomValues(new Uint8Array(16)), pair = null } = {}) {
  const uaPublic = unb64u(sub.keys.p256dh);
  const auth = unb64u(sub.keys.auth);
  const local = pair || (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const ua = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, local.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

// The push services a browser subscribes with (Apple, Google's FCM, Mozilla,
// Windows), https only: any other endpoint would have this Worker send its
// signed requests wherever a client asked.
const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com$/];
export function pushEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2000) return false;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.username && !url.password && (url.port === '' || url.port === '443') && PUSH_HOSTS.some(h => h.test(url.hostname));
}

// Each call out (a push service, ESPN, Yahoo) given up after this: one
// that hangs mustn't hold up every notice after it in the cron's run.
const UPSTREAM_MS = 8000;

// Sends one message; 'gone' when the device has unsubscribed (404/410), or
// its endpoint isn't a push service's (a record saved before that check).
export async function sendPush(env, sub, message) {
  if (!pushEndpoint(sub?.endpoint)) return 'gone';
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidHeader(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(message.ttl ?? 14400), Urgency: 'high' },
    body: await encryptPush(sub, JSON.stringify(message)),
    signal: AbortSignal.timeout(UPSTREAM_MS)
  });
  if (res.status === 404 || res.status === 410) return 'gone';
  return res.ok ? 'sent' : `failed ${res.status} ${(await res.text().catch(() => '')).slice(0, 120)}`.trim();
}

// ---- The lists ------------------------------------------------------------------

const APP_KEYS = new Set(Object.keys(BRANDS));
const MAX_ITEMS = 60;
const HOLD_MS = 8 * 3_600_000;
const CHECK_EVERY = 15 * 60_000;
// A bus comes in minutes: every run (the cron's 2 minutes).
const BUS_EVERY = 60_000;
// A game's final too (the owner: told the moment it ends): its `at` left
// where it is, so it's due at every run and the list isn't written again.
// Runs are 2 minutes apart: told up to a minute early rather than late.
const BUS_EARLY = 60;
const cleanText = (x, n) => String(x ?? '').slice(0, n);
const okUrl = u => (typeof u === 'string' && /^https:\/\/orbit\.jaypengx\.com\//.test(u) ? u : '');

export function cleanItems(items, now = Date.now()) {
  return (Array.isArray(items) ? items : [])
    .filter(x => x && Number.isFinite(x.at) && (x.at > now - 10 * 60_000 || (x.check && x.until > now)) && x.at < now + 40 * 86_400_000 && (x.title || x.check))
    .slice(0, MAX_ITEMS)
    .map(x => {
      const item = { at: Math.round(x.at), title: cleanText(x.title, 120), body: cleanText(x.body, 240), tag: cleanText(x.tag, 80), url: okUrl(x.url) };
      if (typeof x.kind === 'string' && /^[a-z]{1,16}$/.test(x.kind)) item.kind = x.kind;
      if (Number.isFinite(x.until) && x.until > x.at && x.until < now + 40 * 86_400_000) item.until = Math.round(x.until);
      // The person's quiet hours (by their clock, `tz` minutes east of UTC): a notice due in them waits till they end.
      const q = x.quiet;
      const hour = n => Number.isInteger(n) && n >= 0 && n < 24;
      if (q && hour(q.from) && hour(q.to) && q.from !== q.to && Number.isInteger(q.tz) && Math.abs(q.tz) <= 14 * 60) item.quiet = { from: q.from, to: q.to, tz: q.tz };
      const c = x.check;
      if (c?.espn && /^[a-z-]+\/[a-z0-9.-]+$/.test(c.espn) && /^\d+$/.test(String(c.event))) {
        item.check = { espn: c.espn, event: String(c.event) };
        // The names the app shows (the Worker adds the score and who won).
        if (Array.isArray(c.names) && c.names.length === 2) item.check.names = c.names.map(n => cleanText(n, 40));
        // A race (racing's weekend event, one of its sessions, read from that day's board).
        if (/^racing\//.test(c.espn) && ['Race', 'SR'].includes(c.session) && /^\d{8}$/.test(String(c.day))) {
          item.check = { espn: c.espn, event: String(c.event), session: c.session, day: String(c.day) };
          // The drivers as the app names them, by surname ({ Antonelli: '安東內利' }).
          const zh = Object.entries(c.zh && typeof c.zh === 'object' ? c.zh : {}).filter(([k, v]) => /^[A-Za-z' -]{2,24}$/.test(k) && typeof v === 'string' && v.length <= 12).slice(0, 40);
          if (zh.length) item.check.zh = Object.fromEntries(zh);
        }
      }
      if (/^\d{4,10}$/.test(String(c?.tsdb)) && /^\d{4}-\d{2}-\d{2}$/.test(String(c.day))) {
        item.check = { tsdb: String(c.tsdb), day: String(c.day) };
        if (Array.isArray(c.names) && c.names.length === 2) item.check.names = c.names.map(n => cleanText(n, 40));
      }
      const w = c?.weather;
      const spot = p => ({ lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 });
      const ok = p => p && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
      if (ok(w) && ['brief', 'rain'].includes(w.kind)) {
        item.check = { weather: { ...spot(w), kind: w.kind } };
        // The brief about 我的行程: the day's places in order (weather.js routeBrief).
        const stops = w.kind === 'brief' && Array.isArray(w.stops) ? w.stops.slice(0, 8).filter(s => ok(s) && Number.isFinite(s.from) && Number.isFinite(s.to) && s.to > s.from && s.to - s.from <= 24 * 3_600_000) : [];
        if (stops.length > 1) item.check.weather.stops = stops.map(s => ({ ...spot(s), name: cleanText(s.name, 20), from: Math.round(s.from), to: Math.round(s.to) }));
      }
      const b = c?.bus;
      if (b && typeof b.path === 'string' && /^advanced\/v2\/Bus\/EstimatedTimeOfArrival\/[^?]*\/PassThrough\/Station\//.test(b.path) && tdxRequest(b.path) && /^[A-Z]{3}[\w-]{1,20}$/.test(String(b.route)) && [0, 1, 2].includes(Number(b.dir)) && Number(b.min) >= 1 && Number(b.min) <= 30)
        item.check = { bus: { path: b.path, route: String(b.route), dir: Number(b.dir), min: Number(b.min) } };
      const o = c?.off;
      const uid = u => /^[A-Z]{3}[\w-]{1,24}$/.test(String(u));
      if (o && /^[A-Z][A-Za-z]{2,20}$/.test(String(o.city)) && uid(o.route) && uid(o.stop) && [0, 1, 2].includes(Number(o.dir)) && Number.isFinite(o.by)) item.check = { off: { city: String(o.city), route: String(o.route), dir: Number(o.dir), stop: String(o.stop), before: (Array.isArray(o.before) ? o.before : []).filter(uid).slice(-6).map(String), by: Math.round(o.by), plate: /^[A-Z0-9-]{4,10}$/.test(o.plate || '') ? o.plate : '' } };
      // Orbit Class's 學校公告: the school's site, the student's grade, what they've seen up to (ms), the school's short name.
      const n = c?.news;
      if (n && schoolSite(n.site) && /^(|[123]|j[123])$/.test(String(n.grade ?? '')) && Number.isFinite(n.since) && n.since >= 0) item.check = { news: { site: schoolSite(n.site), grade: String(n.grade || ''), since: Math.round(n.since), name: cleanText(n.name, 20) } };
      if (c?.yahoo && /^[\w.^=-]{1,20}$/.test(c.yahoo) && ['above', 'below'].includes(c.op) && Number.isFinite(c.price)) item.check = { yahoo: c.yahoo, op: c.op, price: c.price, ...(item.kind === 'alert' ? { since: item.at } : {}) };
      return item;
    })
    .filter(x => x.title || x.check)
    .sort((a, b) => a.at - b.at);
}

// Quiet hours (Sports' 安靜時段, Jay 11-26: a followed team's final at 03:00 waits for the morning
// unless they let follows through): whether `now` is in them, and when they end.
export function inQuiet(q, now = Date.now()) {
  if (!q) return false;
  const h = new Date(now + q.tz * 60_000).getUTCHours();
  return q.from < q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to;
}
export function quietEnds(q, now = Date.now()) {
  const local = new Date(now + q.tz * 60_000);
  let end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), q.to) - q.tz * 60_000;
  if (end <= now) end += 86_400_000;
  return end;
}

// A notice of news that happens once: told once (by its tag), for 2 days.
const TOLD_MS = 2 * 86_400_000;
const onceOnly = x => Boolean(x.tag && (x.check?.espn || x.check?.tsdb || x.check?.yahoo));
// What a sent notice is remembered by: news by its tag alone; anything else
// by its tag and time (a game's start, a class at 10:00), so an app sending
// its list again in the minutes after a start (its item still on it, not
// yet run) has it sent once, and a tomorrow with the same tag still is.
// A checked item is moved on at each run (`at` now + 2 minutes) and an app
// sends its first `at` again: it's known by when it lapses (`until`), else
// when it was first due, never by the moved `at` (or it's told twice).
// A bell to press (check.off): by the ride and its stop alone, for 90 minutes, whatever
// time the app now gives it (each new estimate was a new notice: the bell rang
// several times a ride; Jay 12-26). The same ride tomorrow rings again.
export const toldKey = x => (onceOnly(x) ? x.tag : x.check?.off ? `off:${x.check.off.route}:${x.check.off.dir}:${x.check.off.stop}` : `${x.tag}@${x.until || x.firstAt || x.at}`);
const BELL_AGAIN = 90 * 60_000;
export const wasTold = (told, x, now = Date.now()) => {
  const at = x.tag && told?.[toldKey(x)];
  return Boolean(at) && (!x.check?.off || now - at < BELL_AGAIN);
};
const recordKey = (account, app) => `push:${account}:${app}`;
const prefsKey = account => `push:prefs:${account}`;
export function cleanPrefs(body) {
  const off = (Array.isArray(body?.off) ? body.off : []).filter(k => typeof k === 'string' && /^[a-z]{1,16}:[a-z]{1,16}$/.test(k)).slice(0, 64);
  return { on: body?.on !== false, off: [...new Set(off)] };
}
// Whether the pass's switches let this notice through (all do without any).
// `<app>:all` in the switches is the whole app off (Orbit's per-app switch): turning Sports off never touches Weather.
export const wanted = (prefs, app, item) => !prefs || (prefs.on !== false && !prefs.off?.includes(`${app}:all`) && !(item.kind && prefs.off?.includes(`${app}:${item.kind}`)));
// Every push says which app it is from and carries that app's own tag, so one
// app's notices never replace another's (an Orbit's one phone endpoint is
// shared by all its apps). In an Orbit (`via`) of several apps the title starts with the app's
// name too, and `o` (which Orbit) lets a tap open the app in that Orbit.
export function decorate(app, record, message) {
  const out = { ...message, app };
  const short = BRANDS[app]?.short;
  if (out.tag && !String(out.tag).startsWith(`${app}:`)) out.tag = `${app}:${out.tag}`;
  // (`record`: the device's subscription, its `via` and `o`.)
  if (record?.via === 'orbit') {
    // (An Orbit of one app is that app: the phone names it under the title, "from Weather", and
    // "Weather・我的行程 今天天氣 from Weather" said it twice, Jay 12-20.)
    const one = decodeSetup(record.o)?.apps.length === 1;
    if (short && !one && !String(out.title || '').includes(short)) out.title = `${short}・${out.title || ''}`.replace(/・$/, '');
    if (record.o) out.o = record.o;
  }
  return out;
}
// An Orbit's subscription outranks a separate app's on the same device while it's alive.
const ORBIT_FRESH_MS = 35 * 86_400_000;
const MAX_DEVICES = 5;
const DEVICES = new Set(['iPhone', 'iPad', 'Android', 'ChromeOS', 'Windows', 'Mac', 'Linux']);
// The device a subscription is on: the page's own name for it (an iPad says
// it's a Mac in its User-Agent), else the User-Agent's.
export function deviceOf(dev, ua = '') {
  if (DEVICES.has(dev)) return dev;
  ua = String(ua || '');
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Linux';
  return '';
}
// A list's devices: { endpoint, keys, dev, t, via?, o? }; one kept before
// devices (`sub`, `via`, `o` on the list) read as one of no known kind.
export const subsOf = record =>
  Array.isArray(record?.subs) ? record.subs : record?.sub ? [{ endpoint: record.sub.endpoint, keys: record.sub.keys, dev: '', t: record.kept || 0, ...(record.via === 'orbit' ? { via: 'orbit', o: record.o || '' } : {}) }] : [];
const setSubs = (record, subs) => {
  delete record.sub;
  delete record.via;
  delete record.o;
  record.subs = subs;
};
const serviceOf = endpoint => {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return '';
  }
};
// The same device: the same kind; one of no known kind (kept before devices
// were named) by its push service, and replaced at that device's next daily
// subscribe.
const sameDevice = (a, b) => (a.dev && b.dev ? a.dev === b.dev : serviceOf(a.endpoint) === serviceOf(b.endpoint));
// A list kept with when its next notice is due (none: no device or nothing on it).
const dueOf = record => (subsOf(record).length && record.items?.length ? record.items[0].at : 0);
// D1 with KV's few calls (get, put with a ttl and `due`, delete, the due
// lists): KV's Free plan takes 1,000 writes and 1,000 lists a day, and the
// notices' cron listed every 2 minutes (720 a day). KV's lists are copied
// in once (`_moved`). Without D1 (tests, a local run): KV itself.
const PUSH_TABLE = 'CREATE TABLE IF NOT EXISTS push_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, due INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL DEFAULT 0)';
const pushReady = new WeakSet(); // the D1 bindings set up (table made, KV moved in)
export function pushStore(env) {
  const db = env.STORE;
  const kv = env.RATE_LIMIT_KV;
  if (!db?.prepare) return kv || null;
  const ready = async () => {
    if (pushReady.has(db)) return;
    await db.prepare(PUSH_TABLE).run();
    if (!(await db.prepare("SELECT 1 AS x FROM push_kv WHERE key = '_moved'").first()) && kv?.list) {
      let cursor;
      for (let i = 0; i < 20; i++) {
        const page = await kv.list({ prefix: 'push:', cursor });
        for (const k of page.keys) {
          if (k.name === 'push:due') continue;
          const v = await kv.get(k.name);
          if (v != null) await put(k.name, v, { expires: k.expiration ? k.expiration * 1000 : 0, due: k.metadata?.due || 0 }, true);
        }
        if (page.list_complete || !page.cursor) break;
        cursor = page.cursor;
      }
      await db.prepare("INSERT OR IGNORE INTO push_kv (key, value) VALUES ('_moved', '1')").run();
    }
    pushReady.add(db);
  };
  const put = async (key, value, { expires = 0, due = 0 } = {}, raw = false) => {
    if (!raw) await ready();
    await db.prepare('INSERT INTO push_kv (key, value, due, expires) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key) DO UPDATE SET value = ?2, due = ?3, expires = ?4').bind(key, String(value), Number(due) || 0, Number(expires) || 0).run();
  };
  return {
    async get(key, type) {
      await ready();
      const row = await db.prepare('SELECT value, expires FROM push_kv WHERE key = ?1').bind(key).first();
      if (!row || (row.expires && row.expires < Date.now())) return null;
      return type === 'json' ? JSON.parse(row.value) : row.value;
    },
    async put(key, value, o = {}) {
      await put(key, value, { expires: o.expirationTtl ? Date.now() + o.expirationTtl * 1000 : 0, due: o.metadata?.due || 0 });
    },
    async delete(key) {
      await ready();
      await db.prepare('DELETE FROM push_kv WHERE key = ?1').bind(key).run();
    },
    // (The lists that hold `text`, a device's endpoint: one read.)
    async find(text) {
      await ready();
      const { results } = await db.prepare("SELECT key, value FROM push_kv WHERE substr(key, 1, 5) = 'push:' AND instr(value, ?1) > 0").bind(String(text)).all();
      return (results || []).map(r => ({ name: r.key, value: r.value }));
    },
    // (Only lists with a notice due, all dueLists reads; `all` with a
    // `prefix`: every key under it, what the admin page reads.)
    async list(o = {}) {
      await ready();
      const now = Date.now();
      await db.prepare('DELETE FROM push_kv WHERE expires > 0 AND expires < ?1').bind(now).run();
      if (o.all) {
        const { results: rows } = await db.prepare('SELECT key, due FROM push_kv WHERE substr(key, 1, length(?1)) = ?1').bind(String(o.prefix || 'push:')).all();
        return { keys: (rows || []).map(r => ({ name: r.key, metadata: { due: r.due } })), list_complete: true };
      }
      const { results } = await db.prepare("SELECT key, due FROM push_kv WHERE due > 0 AND key LIKE 'push:%'").all();
      return { keys: (results || []).map(r => ({ name: r.key, metadata: { due: r.due } })), list_complete: true };
    }
  };
}
const putRecord = (kv, key, record) => kv.put(key, JSON.stringify(record), { expirationTtl: 60 * 86_400, metadata: { due: dueOf(record) } });
// A list with only these devices left on it (none: the list goes; a device that signs in again gives its own anew).
async function leave(kv, name, record, left) {
  if (!left.length) return kv.delete(name);
  setSubs(record, left);
  await putRecord(kv, name, record);
}
const cleanEndpoints = list => [...new Set((Array.isArray(list) ? list : []).filter(e => typeof e === 'string' && e.length <= 2000))].slice(0, 40);
// An account's lists with only the devices `stays(sub)` says: → how many devices went.
async function pruneDevices(kv, account, stays) {
  let went = 0;
  for (const k of (await kv.list({ prefix: `push:${account}:`, all: true })).keys || []) {
    const record = await kv.get(k.name, 'json').catch(() => null);
    const subs = subsOf(record);
    const left = subs.filter(stays);
    if (left.length === subs.length) continue;
    went += subs.length - left.length;
    await leave(kv, k.name, record, left);
  }
  return went;
}
// Every device but these signed out by the Pass (eco.js: 登出其他所有裝置 and a new pass, `keep` the asking
// device's own endpoints; the admin's 登出 and 重設, none): the others are sent nothing more.
export async function keepDevices(env, account, keep) {
  const kv = pushStore(env);
  if (!kv?.list || !account) return 0;
  const mine = new Set(cleanEndpoints(keep));
  return pruneDevices(kv, account, x => mine.has(x.endpoint));
}
// A device is one account's at a time: signed in as someone else, its endpoint leaves every other account's lists.
async function unclaim(kv, endpoint, account) {
  if (!kv.find) return;
  for (const { name, value } of await kv.find(endpoint)) {
    if (name.startsWith(`push:${account}:`)) continue;
    let record = null;
    try {
      record = JSON.parse(value);
    } catch {}
    const subs = subsOf(record);
    const left = subs.filter(x => x.endpoint !== endpoint);
    if (left.length !== subs.length) await leave(kv, name, record, left);
  }
}
// An account's lists and switches under the id it has now (a new pass, eco.js
// ecoRotate): left under the old id they were still sent, and the app's next
// opening made the same list again under the new one, so each notice came twice.
export async function movePushes(env, from, to) {
  const kv = pushStore(env);
  if (!kv?.list || !from || !to || from === to) return 0;
  let moved = 0;
  for (const k of (await kv.list({ prefix: `push:${from}:`, all: true })).keys || []) {
    const app = k.name.slice(k.name.lastIndexOf(':') + 1);
    const record = await kv.get(k.name, 'json').catch(() => null);
    // (One already there, the app opened on the new pass meanwhile, stands.)
    if (record && !(await kv.get(recordKey(to, app)))) {
      await putRecord(kv, recordKey(to, app), record);
      moved++;
    }
    await kv.delete(k.name);
  }
  const prefs = await kv.get(prefsKey(from));
  if (prefs != null) {
    if ((await kv.get(prefsKey(to))) == null) await kv.put(prefsKey(to), prefs, { expirationTtl: 400 * 86_400 });
    await kv.delete(prefsKey(from));
  }
  return moved;
}
// An account gone (eco.js deleteAccount): its lists and switches with it, or
// its phone went on being sent what was waiting.
export async function forgetPushes(env, account) {
  const kv = pushStore(env);
  if (!kv?.list || !account) return 0;
  const keys = ((await kv.list({ prefix: `push:${account}:`, all: true })).keys || []).map(k => k.name);
  for (const name of keys) await kv.delete(name);
  await kv.delete(prefsKey(account));
  return keys.length;
}
// Each list and its due time, from the keys' metadata (`push:prefs:` and the Worker's own skipped).
export async function dueLists(kv) {
  const out = [];
  let cursor;
  for (let i = 0; i < 20; i++) {
    const page = await kv.list({ prefix: 'push:', cursor });
    for (const k of page.keys) if (k.metadata?.due) out.push([k.name, k.metadata.due]);
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return out;
}
export async function handlePush(request, env, headers, session, path) {
  const kv = pushStore(env);
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
  if (path === '/push/key') return reply({ key: (await vapidKeys(env)).pub });
  if (!kv) return reply({ error: { message: 'Push isn’t set up here.' } }, 503);
  if (request.method !== 'POST') return reply({ error: { message: 'POST only' } }, 405);
  if (!session?.d || !APP_KEYS.has(session.a)) return reply({ error: { code: 'ORBIT_PASS_REQUIRED', message: 'Sign in with a Orbit Pass.' } }, 401);
  const body = await bodyText(request, 1_000_000).then(JSON.parse).catch(() => null);
  if (path === '/push/prefs') {
    const prefs = cleanPrefs(body);
    // (Unchanged switches aren't written again: every KV write counts against the month's million.)
    if ((await kv.get(prefsKey(session.d))) !== JSON.stringify(prefs)) await kv.put(prefsKey(session.d), JSON.stringify(prefs), { expirationTtl: 400 * 86_400 });
    return reply({ ok: true, ...prefs });
  }
  if (path === '/push/forget') {
    const gone = new Set(cleanEndpoints(body?.endpoints));
    return reply({ ok: true, n: gone.size ? await pruneDevices(kv, session.d, x => !gone.has(x.endpoint)) : 0 });
  }
  const key = recordKey(session.d, session.a);
  const record = (await kv.get(key, 'json')) || { items: [] };
  const was = JSON.stringify(record);
  if (path === '/push/subscribe') {
    const sub = body?.sub;
    if (!pushEndpoint(sub?.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return reply({ error: { message: 'Bad subscription' } }, 400);
    const via = body.via === 'orbit';
    const apps = (Array.isArray(body.apps) ? body.apps : []).filter(a => typeof a === 'string' && BRANDS[a]);
    // An app that isn't in the Orbit's list sends nothing to it.
    if (via && !apps.includes(session.a)) return reply({ error: { message: 'Not in this Orbit' } }, 403);
    const now = Date.now();
    const o = via && typeof body.o === 'string' && /^[\w-]{1,300}$/.test(body.o) ? body.o : '';
    const had = subsOf(record);
    const same = had.find(x => x.endpoint === sub.endpoint);
    // (Its time kept a week: the daily subscribe rewrites nothing.)
    const mine = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, dev: deviceOf(body.dev, request.headers.get('User-Agent')), t: same?.t && now - same.t < 7 * 86_400_000 ? same.t : now, ...(via ? { via: 'orbit', o } : {}) };
    const others = had.filter(x => x.endpoint !== sub.endpoint);
    // (New to this account's list: whoever was signed in on this device before is sent nothing more on it.)
    if (!same) await unclaim(kv, sub.endpoint, session.d);
    // One notice a device, not two: a separate app's subscribe doesn't take the app from that device's live Orbit.
    if (!via && others.some(x => x.via === 'orbit' && sameDevice(x, mine) && now - (x.t || 0) < ORBIT_FRESH_MS)) return reply({ ok: true, skipped: 'orbit', n: record.items?.length || 0 });
    setSubs(record, [mine, ...others.filter(x => !sameDevice(x, mine))].slice(0, MAX_DEVICES));
    record.lang = body.lang === 'en' ? 'en' : 'zh';
    if (via) {
      // The Orbit's apps changed: the ones it dropped stop on this device (same Orbit, same endpoint).
      for (const k of (await kv.list({ prefix: `push:${session.d}:`, all: true })).keys || []) {
        const other = k.name.slice(k.name.lastIndexOf(':') + 1);
        if (k.name === key || apps.includes(other) || !BRANDS[other]) continue;
        const rec = await kv.get(k.name, 'json').catch(() => null);
        const subs = subsOf(rec);
        const left = subs.filter(x => !(x.via === 'orbit' && (x.o || '') === o && x.endpoint === sub.endpoint));
        if (left.length !== subs.length) await leave(kv, k.name, rec, left);
      }
    }
  } else if (path === '/push/schedule') {
    // News that happens once (a game's final score, a price reached) and was
    // told already isn't taken again: an app whose copy of the game is behind
    // ('on' still) would have it sent at every open.
    const told = record.told || {};
    const next = cleanItems(body?.items)
      .filter(x => !wasTold(told, x))
      // A school watched already: what the Worker told since stays told (the phone's copy of the list
      // may be older than the last notice), and its hour keeps its pace (an open doesn't put it off).
      .map(x => {
        const was = x.check?.news && (record.items || []).find(y => y.check?.news?.site === x.check.news.site);
        return was ? { ...x, at: Math.min(x.at, was.at), check: { news: { ...x.check.news, since: Math.max(x.check.news.since, was.check.news.since) } } } : x;
      });
    // (A notice due a minute and more ago, never sent, that this list leaves out: logged as dropped, noticeLog.)
    const now = Date.now();
    for (const x of record.items || []) if (x.tag && !x.check && x.at < now - 60_000 && !told[toldKey(x)] && !next.some(y => y.tag === x.tag)) noticeLog(record, { tag: x.tag, kind: x.kind || '', due: x.at, dropped: now });
    record.items = next;
  } else return reply({ error: { message: 'Not found' } }, 404);
  // Each open sends the app's list again; written only when it changed (or
  // once a month, so the 60-day expiry never takes a quiet one), its due
  // time with it.
  const now = Date.now();
  if (JSON.stringify(record) !== was || !(now - (record.kept || 0) < 30 * 86_400_000)) {
    record.kept = now;
    await putRecord(kv, key, record);
  }
  return reply({ ok: true, n: record.items.length });
}

// ---- Each notice's timing (Jay 2026-11-24: a final sent 16 minutes after the
// game, and a start that never came; nothing said why) ----
// The last 20 notices of a list, as they went: due (when it was due, or for a
// check when it was first asked), at (sent), r (the push service's answer),
// runs and since (this Runner's runs that looked at it before it went, and the
// first: a check asked every 2 minutes that went late with few runs means the
// Runner stopped or started over; with many, the source was slow), or dropped
// (a newer list from the phone left it out, due and never sent). Read by
// /ops?check=notices (pushLate), which the free plans' watch hands the alert mail.
const looked = new Map();
const LOG_MAX = 20;
export function noticeLog(record, entry) {
  record.log = [...(record.log || []), entry].slice(-LOG_MAX);
}
// Every list's notices more than `late` past due, or dropped, since `since`: [{ app, tag, kind, due, look, ended, at|dropped, runs }].
export const LATE_MS = 5 * 60_000;
// (A notice waiting on what really happens (a game's end) is late from the last run that looked
// and found it not yet so, not from its guessed time: an MLS game that kicked off 45 minutes
// behind ended at 13:24, its final went at 13:26, and the watch mailed it '42 min late', 11-25.)
// A checked one looked at again 15 minutes on is late from when that look was due (`look`), not the
// look before: Weather's rain notices, each sent at the first look that saw rain, were mailed late
// nearly every day, 12-06 to 12-10; and `last` is only what this Worker copy saw.
// A game's final is late from when the game really ended (`ended`, its last play's clock on ESPN), when known:
// the runs' looks are kept in memory, and the Runner's copy that sent it may be the first to look (Jay 12-13:
// two MLS conference finals and an NBA game mailed 26 to 51 minutes late, each sent a minute after its last play).
const lateBy = x => x.at - Math.max(x.look ?? x.due, x.last ?? 0, x.ended ?? 0);
// When a game ended by ESPN's summary: its last play's wall clock (plays, key events, commentary); 0 when none.
export function endedAt(summary) {
  const plays = [...(summary?.plays || []), ...(summary?.keyEvents || []), ...(summary?.commentary || []).map(c => c?.play || c)];
  return plays.reduce((m, p) => Math.max(m, Date.parse(p?.wallclock || '') || 0), 0);
}
export async function pushLate(env, { since = Date.now() - 24 * 3_600_000, late = LATE_MS } = {}) {
  const kv = pushStore(env);
  if (!kv?.list) return [];
  const out = [];
  for (const k of (await kv.list({ prefix: 'push:', all: true })).keys || []) {
    if (k.name.startsWith('push:prefs:') || k.name.split(':').length !== 3) continue;
    const rec = await kv.get(k.name, 'json').catch(() => null);
    for (const x of rec?.log || []) if ((x.dropped || x.at) >= since && (x.dropped || lateBy(x) > late)) out.push({ app: k.name.slice(k.name.lastIndexOf(':') + 1), ...x, ...(x.dropped ? {} : { by: lateBy(x) }) });
  }
  return out.sort((a, b) => (a.dropped || a.at) - (b.dropped || b.at));
}

// ---- Checks: news the Worker finds out itself --------------------------------

// The bell, from the live rows of your route at the stop you get off at and
// the few before it (Jay 12-26: sent by a time set ahead, it rang with 5
// stops to go). How many stops off: the ones your own bus still has a live
// time at, walked back from yours. Told when it's heading for the stop before
// yours or yours itself, or would be there before the next look (a minute on;
// a city's 即將進站, 60, has no time in it: by the stops then). The bus ahead of
// yours there: not yet. No live word at all once it was to be there: told as
// a guess, never not at all; other buses but not yours (its GPS off): 10 minutes on.
const OFF_LOST = 10 * 60_000;
export function offCheck(rows, off, lang, now = Date.now()) {
  const en = lang === 'en';
  const at = new Map();
  let live = false;
  let named = false;
  for (const r of rows) {
    if (r.RouteUID !== off.route || Number(r.Direction) !== off.dir || Number(r.StopStatus || 0) !== 0) continue;
    const made = Date.parse(r.DataTime || '');
    if (Number.isFinite(made) && now - made > 300_000) continue;
    const age = Number.isFinite(made) ? Math.max(0, (now - made) / 1000) : 0;
    for (const x of Array.isArray(r.Estimates) && r.Estimates.length ? r.Estimates : [r]) {
      if (x.EstimateTime == null || !Number.isFinite(Number(x.EstimateTime))) continue;
      const plate = String(x.PlateNumb || (r.Estimates?.length > 1 ? '' : r.PlateNumb) || '').replace(/^-1$/, '');
      live ||= r.StopUID === off.stop;
      named ||= Boolean(off.plate && plate);
      at.set(r.StopUID, [...(at.get(r.StopUID) || []), { plate, sec: Math.max(0, Number(x.EstimateTime) - age), word: Number(x.EstimateTime) === 60 }]);
    }
  }
  const mine = uid => (at.get(uid) || []).filter(x => !named || x.plate === off.plate).sort((a, b) => a.sec - b.sec)[0];
  const you = mine(off.stop);
  if (!you) {
    if (now < off.by + (live || named ? OFF_LOST : 0)) return null;
    return { result: en ? 'Should be close: check where you are, and get ready to press the bell' : '應該快到了，看一下到哪站，準備按下車鈴' };
  }
  let n = 1;
  let last = you.sec;
  for (const uid of [...off.before].reverse()) {
    const x = mine(uid);
    if (!x || x.sec > last + 20) break;
    last = x.sec;
    n++;
  }
  const est = you.word ? Math.max(you.sec, (n - 1) * 30) : you.sec;
  if (you.sec > 180 || (n > 2 && est > 110)) return null;
  return { result: n === 1 ? (en ? 'Next stop. Press the bell' : '下一站就到，按下車鈴') : en ? `${n} stops to go. Get ready to press the bell` : `再 ${n} 站到，準備按下車鈴` };
}
// A minute's look, not two, while someone's bell is near (worker.js: the odd minutes).
export const OFF_LIVE_KEY = 'notices:off';
const offLive = async (env, now) => {
  const kv = env.RATE_LIMIT_KV;
  if (!kv) return;
  const till = Number(await kv.get(OFF_LIVE_KEY).catch(() => 0)) || 0;
  if (till < now + 3 * 60_000) await kv.put(OFF_LIVE_KEY, String(now + 8 * 60_000), { expirationTtl: 600 }).catch(() => {});
};
export const offWatched = async (env, now = Date.now()) => Number(await env.RATE_LIMIT_KV?.get(OFF_LIVE_KEY).catch(() => 0)) > now;

export async function runCheck(check, lang, env, { now = Date.now(), newsCap = async () => 0 } = {}) {
  if (check.news) return newsCheck(env, check.news, { cap: await newsCap(), lang: lang === 'en' ? 'en' : 'zh' });
  if (check.weather) return weatherCheck(env, check.weather, { lang: lang === 'en' ? 'en' : 'zh' });
  if (check.off) {
    const got = await etaRows(env, new URLSearchParams({ city: check.off.city, stops: [...check.off.before, check.off.stop].join(',') })).catch(() => null);
    return offCheck(got?.status === 200 && Array.isArray(got.body) ? got.body : [], check.off, lang, now);
  }
  if (check.bus) {
    const got = await tdxGet(env, check.bus.path);
    // (A copy kept while TDX fails says where the bus was minutes ago: never told from, the alert kept for a fresh one.)
    if (got.status !== 200 || got.state === 'stale') return null;
    const j = JSON.parse(got.body);
    // TDX's v2 answers are a list, or an object holding it (the app's rows()).
    const rows = Array.isArray(j) ? j : (j && typeof j === 'object' && Object.values(j).find(Array.isArray)) || [];
    const secs = rows
      .filter(r => r.RouteUID === check.bus.route && Number(r.Direction) === check.bus.dir && Number(r.StopStatus || 0) === 0 && r.EstimateTime != null)
      // (From when TDX made the estimate, its DataTime, not from now: an
      // estimate about a minute old said a bus a minute further off.)
      .map(r => {
        const made = Date.parse(r.DataTime || '');
        const age = Number.isFinite(made) ? Math.max(0, (Date.now() - made) / 1000) : 0;
        // (An estimate over 5 minutes old is no news of the bus now.)
        return age > 300 ? NaN : Math.max(0, Number(r.EstimateTime) - age);
      })
      .filter(Number.isFinite);
    if (!secs.length) return null;
    const sec = Math.min(...secs);
    if (sec > check.bus.min * 60 + BUS_EARLY) return null;
    const m = Math.round(sec / 60);
    const result = m <= 1 ? (lang === 'en' ? 'arriving now' : '進站中') : lang === 'en' ? `${m} min away` : `約 ${m} 分鐘到站`;
    return { body: result, result };
  }
  if (check.espn && check.session) {
    // A race: ESPN has no summary for a weekend; its day's board has each session and its order.
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${check.espn}/scoreboard?dates=${check.day}`, { signal: AbortSignal.timeout(UPSTREAM_MS) });
    if (!res.ok) return null;
    const ev = (await res.json())?.events?.find(e => String(e.id) === check.event);
    const comp = ev?.competitions?.find(c => c?.type?.abbreviation === check.session);
    if (comp?.status?.type?.state !== 'post') return null;
    // Each driver as the app names them (by surname, accents aside), else ESPN's short name.
    const plain = t => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    const named = a => {
      const full = plain(a?.displayName || a?.shortName);
      const hit = lang !== 'en' && Object.entries(check.zh || {}).find(([k]) => new RegExp(`\\b${k}\\b`, 'i').test(full));
      return hit ? hit[1] : a?.shortName || a?.displayName || '';
    };
    const top = [...(comp.competitors || [])].sort((x, y) => (x.order ?? 99) - (y.order ?? 99)).slice(0, 3).map(c => named(c?.athlete)).filter(Boolean);
    if (!top.length) return null;
    const result = lang === 'en' ? `${top[0]} wins${top.length > 1 ? ` · podium: ${top.join(', ')}` : ''}` : `${top[0]}${/[\u4e00-\u9fff]$/.test(top[0]) ? '' : ' '}奪冠${top.length > 1 ? ` · 頒獎台：${top.join('、')}` : ''}`;
    return { body: result, result };
  }
  if (check.espn) {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${check.espn}/summary?event=${check.event}`, { signal: AbortSignal.timeout(UPSTREAM_MS) });
    if (!res.ok) return null;
    const summary = await res.json();
    const comp = summary?.header?.competitions?.[0];
    const early = overNow(comp, check.espn);
    if (comp?.status?.type?.state !== 'post' && !early) return null;
    const side = h => comp.competitors?.find(c => c.homeAway === h);
    const name = c => c?.team?.shortDisplayName || c?.team?.name || c?.team?.displayName || c?.athlete?.shortName || '';
    const [a, h] = [side('away'), side('home')];
    const [na, nh] = check.names || [name(a), name(h)];
    const T = (zh, en) => (lang === 'en' ? en : zh);
    const type = comp.status.type;
    const end = endedAt(summary) ? { ended: endedAt(summary) } : {};
    // Called off: no score, just what happened.
    if (!type.completed && !early) {
      const result = /postpon|delay|suspend/i.test(type.name || '') ? T('延賽', 'Postponed') : /cancel/i.test(type.name || '') ? T('比賽取消', 'Canceled') : T('比賽結束', 'Final');
      return { body: result, result, ...end };
    }
    // Who won in the title, the score in the body (kit finalWords, the app's own notice's words).
    const shoot = [a?.shootoutScore, h?.shootoutScore].every(x => Number.isFinite(Number(x)) && x !== null && x !== undefined) ? { away: a.shootoutScore, home: h.shootoutScore } : null;
    const words = finalWords({ away: { name: na, score: a?.score }, home: { name: nh, score: h?.score }, winner: a?.winner ? 'away' : h?.winner ? 'home' : null, shootout: shoot }, lang);
    if (!words) return { body: T('比賽結束', 'Final'), result: T('比賽結束', 'Final'), ...end };
    return { title: words.title, body: words.result, result: words.result, ...end };
  }
  if (check.tsdb) {
    const T = (zh, en) => (lang === 'en' ? en : zh);
    const e = (await cpblDay(check.day, env?.RELAY)).events.find(x => String(x.idEvent) === check.tsdb);
    const status = String(e?.strStatus || '').toUpperCase();
    if (/^(POST|PPD)/.test(status)) return { body: T('延賽', 'Postponed'), result: T('延賽', 'Postponed') };
    if (/^(CANC|ABD)/.test(status)) return { body: T('比賽取消', 'Canceled'), result: T('比賽取消', 'Canceled') };
    if (!/^(FT|AOT|AET)/.test(status)) return null;
    // (A side held scoreless is left empty.)
    const [as, hs] = [Number(e.intAwayScore) || 0, Number(e.intHomeScore) || 0];
    const [na, nh] = check.names || [e.strAwayTeam, e.strHomeTeam];
    const words = finalWords({ away: { name: na, score: as }, home: { name: nh, score: hs } }, lang);
    return { title: words.title, body: words.result, result: words.result };
  }
  if (check.yahoo) {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(check.yahoo)}?range=1d&interval=5m`, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }, signal: AbortSignal.timeout(UPSTREAM_MS) });
    if (!res.ok) return null;
    const chart = (await res.json())?.chart?.result?.[0];
    const quote = chart?.meta && quoteFromMeta({ symbol: check.yahoo, ...chart.meta });
    if (!isOpen(quote, now)) return null;
    const start = quote.session?.start ?? now - 86400000;
    const since = Math.max(start, check.since || 0);
    const price = chart?.meta?.regularMarketPrice;
    const above = check.op === 'above';
    const crossed = value => Number.isFinite(value) && (above ? value >= check.price : value <= check.price);
    const ttl = Math.max(0, Math.min(120, Math.floor(((sessionEnd(quote) ?? now + 120000) - now) / 1000)));
    // (The app's words around it: '現價 {result}'.)
    const result = `${fmtPrice(price, quote.currency)}${quote.prev > 0 ? `${lang === 'en' ? ', ' : '，'}${lang === 'en' ? 'today ' : '今天 '}${pct(price / quote.prev - 1)}` : ''}`;
    if (crossed(price) && quote.marketTime >= since) return { price, ttl, result };
    // A brief crossing may be gone at the next poll. Only use candles
    // starting after activation. Orders retain their live quote semantics.
    if (check.since) {
      const bars = chart?.indicators?.quote?.[0]?.[above ? 'high' : 'low'];
      if (chart?.timestamp?.some((t, i) => t * 1000 >= since && t * 1000 <= now && crossed(bars?.[i]))) return { price: check.price, ttl, result };
    }
    return null;
  }
  return null;
}

// A game ESPN still has 'in' that its score says is over: it keeps one
// for minutes at "End of 4th" or "Mid 9th" before its 'post' (the owner's
// rule: never wait on a stale feed). The kit's rule (overByRule), the one
// the app uses: only what the rules settle exactly.
const LEAGUE_OF = Object.fromEntries(Object.entries(LEAGUES).filter(([, l]) => l.espn).map(([k, l]) => [l.espn, k]));
export function overNow(comp, espn) {
  const league = LEAGUE_OF[espn];
  if (!league || comp?.status?.type?.state !== 'in') return false;
  const side = h => comp.competitors?.find(c => c.homeAway === h);
  return overByRule(parseStatus(comp.status), side('away'), side('home'), league).state === 'post';
}

// "{place}" in the app's title, for a notice about wherever the phone is: the place its check found, with a
// space where the words need one and never two ("{place} today" was "信義區  today" on an English phone, and
// "Rain soon in {place}" ended in a space, 11-18). Nowhere found (the phone abroad): the word leading to it
// goes too, "Rain soon in {place}" is "Rain soon" and "{place} today" is "Today".
export function placedTitle(title, place = '') {
  const t = String(title || '');
  if (!t.includes('{place}')) return t;
  const tidy = s => s.replace(/\s{2,}/g, ' ').trim();
  if (place) return tidy(t.replace('{place}', ` ${place} `));
  const rest = tidy(t.replace(/(?:\s(?:at|in))?\s*\{place\}/, ' '));
  return t.trimStart().startsWith('{place}') ? rest.replace(/^[a-z]/, c => c.toUpperCase()) : rest;
}

// What's due, sent: each list's notices up to now (a check that has no
// answer yet waits 15 minutes more), and the lists' next times.
// (A school's announcements are watched, not answered once: asked each hour, kept after a notice with what was told.)
const NEWS_EVERY = 3_600_000;
export async function sendDue(env, now = Date.now(), { newsCap } = {}) {
  const kv = pushStore(env);
  if (!kv?.list) return { sent: 0 };
  let sent = 0;
  let near = false;
  const prefsOf = {};
  // One ask a run for the same check (a game many follow is asked once).
  const asked = new Map();
  const ask = (check, lang) => {
    const k = `${lang}|${JSON.stringify(check)}`;
    if (!asked.has(k)) asked.set(k, runCheck(check, lang, env, { newsCap, now }).catch(() => null));
    return asked.get(k);
  };
  for (const [key, next] of await dueLists(kv)) {
    if (next > now + 60_000) continue;
    const record = await kv.get(key, 'json');
    // (Each device, the ones gone dropped as they answer.)
    let subs = subsOf(record);
    if (!subs.length) continue;
    const was = JSON.stringify(record);
    const keep = [];
    let gone = false;
    // push:<account>:<app>
    const [account, app] = [key.slice(5, key.lastIndexOf(':')), key.slice(key.lastIndexOf(':') + 1)];
    if (!(account in prefsOf)) prefsOf[account] = await kv.get(prefsKey(account), 'json').catch(() => null);
    const prefs = prefsOf[account];
    for (const item of record.items) {
      // Switched off (in any app, on any device): never sent.
      if (!wanted(prefs, app, item)) continue;
      if (item.check?.off && wasTold(record.told, item, now)) continue;
      if (item.at > now + 60_000 || gone) {
        keep.push(item);
        continue;
      }
      // In the person's quiet hours: held, and its time to lapse moved past them (a final found at 03:00 told at 07:00).
      if (inQuiet(item.quiet, now)) {
        keep.push(item.until ? { ...item, until: Math.max(item.until, quietEnds(item.quiet, now) + 3_600_000) } : item);
        continue;
      }
      let message = { title: item.title, body: item.body, tag: item.tag, url: item.url };
      let found = null;
      if (item.check) {
        found = await ask(item.check, record.lang);
        if (!found) {
          if (item.check.off) near = true;
          const k = `${key}|${item.tag}`;
          looked.set(k, { n: (looked.get(k)?.n || 0) + 1, first: looked.get(k)?.first || now, last: now });
          if (now < (item.until || item.firstAt || item.at) + (item.until ? 0 : HOLD_MS)) keep.push({ ...item, firstAt: item.firstAt || item.at, at: item.check.espn || item.check.tsdb ? item.at : now + (item.check.bus || item.check.off ? BUS_EVERY : item.check.news ? NEWS_EVERY : item.check.yahoo ? 5 * 60_000 : CHECK_EVERY) });
          continue;
        }
        // (A check's title can hold the app's own: "{title}" keeps "家 今天天氣".)
        const own = placedTitle(item.title, found.place);
        message = { ...message, title: found.title ? found.title.replace('{title}', own) : own, body: (item.body || found.body || '').replace('{result}', found.result || ''), tag: found.tag || item.tag };
      }
      if (item.check?.yahoo) message.ttl = found.ttl;
      const answers = await Promise.all(subs.map(x => sendPush(env, x, decorate(app, x, message)).catch(e => `failed ${e?.message || e}`)));
      const r = answers.includes('sent') ? 'sent' : answers.find(a => a !== 'gone') || 'gone';
      record.last = { at: now, r };
      // (When it was due, when it went, and how many of this Runner's runs looked at it meanwhile: noticeLog.)
      const seen = looked.get(`${key}|${item.tag}`);
      looked.delete(`${key}|${item.tag}`);
      noticeLog(record, { tag: item.tag || '', kind: item.kind || '', due: item.firstAt || item.at, look: item.at, at: now, r, ...(seen ? { runs: seen.n, since: seen.first, last: seen.last } : {}), ...(found?.ended ? { ended: found.ended } : {}) });
      if (r === 'sent' && item.tag) record.told = { ...Object.fromEntries(Object.entries(record.told || {}).filter(([, at]) => at > now - TOLD_MS)), [toldKey(item)]: now };
      if (answers.includes('gone')) {
        subs = subs.filter((_, i) => answers[i] !== 'gone');
        setSubs(record, subs);
      }
      if (!subs.length) gone = true;
      if (r === 'sent') sent++;
      // A school still watched: an hour on, from what was told (told or not, never dropped).
      if (item.check?.news) keep.push({ ...item, at: now + NEWS_EVERY, check: { news: { ...item.check.news, since: r === 'sent' ? found.since : item.check.news.since } } });
      // The push service faltered (its own error, too many at once, no answer in time): tried again at the next
      // two runs, not lost. (What it refuses outright, a 4xx, it would refuse again.)
      else if (/^failed (429|5\d\d|\D)/.test(r) && subs.length && (item.tries || 0) < 2) keep.push({ ...item, tries: (item.tries || 0) + 1 });
    }
    if (gone) await kv.delete(key);
    else {
      record.items = keep.sort((a, b) => a.at - b.at);
      // (A game not over yet changes nothing: not written again each run.)
      if (JSON.stringify(record) !== was) {
        // (The app sent a new list while this run looked: that one kept, with what was told now;
        // the older one put back over it had lost its new times, and a bell told rang again.)
        const fresh = await kv.get(key, 'json');
        const newer = fresh && JSON.stringify(fresh) !== was && JSON.stringify(fresh.items) !== JSON.stringify(JSON.parse(was).items);
        if (newer) {
          const told = { ...fresh.told, ...record.told };
          Object.assign(record, { items: (fresh.items || []).filter(x => !wasTold(told, x, now)), told, kept: fresh.kept });
        }
        await putRecord(kv, key, record);
      }
    }
  }
  if (near) await offLive(env, now);
  return { sent };
}

// News the Worker learns itself, told at once to the account's device for
// `app` (the owner's bill alerts, ops.js): `make(lang)` the message. Nothing kept
// (KV's writes are few), unless the device has unsubscribed. `group`: whose switch
// it answers to (kit notice-kinds.mjs), the app's unless it's no app's own (聯絡
// Orbit's 'pass': Jay's answers come to the app it was written from, Sports off or not).
export async function notifyNow(env, account, app, kind, make, group = app) {
  const kv = pushStore(env);
  if (!kv) return 'off';
  const key = recordKey(account, app);
  const record = await kv.get(key, 'json');
  const subs = subsOf(record);
  if (!subs.length) return 'none';
  const prefs = await kv.get(prefsKey(account), 'json').catch(() => null);
  if (!wanted(prefs, group, { kind })) return 'off';
  const answers = await Promise.all(subs.map(x => sendPush(env, x, decorate(app, x, make(record.lang))).catch(e => `failed ${e?.message || e}`)));
  if (answers.includes('gone')) {
    await leave(kv, key, record, subs.filter((_, i) => answers[i] !== 'gone'));
  }
  // (One told of its own accord is kept on: a monthly plan runs for years with the app never opened, and the
  // list was dropped 60 days after its last opening.)
  else if (answers.includes('sent')) await putRecord(kv, key, record);
  return answers.includes('sent') ? 'sent' : answers.find(a => a !== 'gone') || 'gone';
}
