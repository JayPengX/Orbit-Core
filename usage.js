// ---- usage.js: how Orbit is used, as counts (Jay 2026-11-14) ----
//
// Phones send a beacon as a page is put away (kit/usage.mjs): which app,
// whether it's that device's first open today / this week / this month /
// ever (flags, never an id), the kind of device, the tabs opened, how long
// the loading screen took, what broke, steps in sign-in and setup. Nothing
// here can tell one person or device from another: no account, no device
// id, no address is kept (the address only paces beacons, in memory).
//
//   - Read by who and by what (Jay 12-30: "more filter for different study purposes"): each count is
//     kept once in all and once for each of the device's kinds it came with (SEGS: 'os:ios'), one at a
//     time, never two together: "an Android tablet, signed in" would come close to naming someone.
//     `who`: 'me', the owner's own passes (admin › 帳戶 › ⋯ › 這是我的), or 'us', everyone else.
//   - Orbit Passes, not only devices: `pday`, `pweek`, `pmonth`, `pnew`, counted here as the Pass's
//     session opens an app (countPass, eco.js), by the last use the wallet already notes: a number a
//     day, never which pass. A pass with 使用統計 off isn't counted.
//   - Kept: in the isolate's memory, then one D1 statement adds it all to
//     `usage_by` (a row a Taiwan day, app, who, seg, kind and key: a count) once the
//     oldest count is 2 minutes old, or as a beacon comes to an isolate that
//     wrote nothing in the last 2 minutes; at the end of each cron tick too.
//   - Retention (cohorts) as `ret` rows: app '*', day = the week's Monday,
//     key = the Monday of the week the device first opened Orbit.
//   - Rows go after 400 days (errors after 30): the nightly backup's slot.
//   - Read: the admin panel's 使用 (eco-admin.js `use`), on demand.

import { cleanBeacon, loadBucket, weekOf, twDayOf, NOT_AN_ERROR } from './kit/usage.mjs';

const MIN = 60_000;
const DAY = 86_400_000;
export const KEEP_DAYS = 400;
export const ERR_DAYS = 30;
const FLUSH_MS = 2 * MIN;

const pending = new Map();
let oldest = 0;
let lastFlush = 0;
let flushing = null;

// (A tab between the parts: an error's words may have any other mark.)
const bump = (day, app, who, seg, kind, key, n) => {
  if (!n) return;
  const k = [day, app, who, seg, kind, key].join('\t');
  pending.set(k, (pending.get(k) || 0) + n);
};
// What of a device the counts can be read by, one at a time.
export const SEGS = ['dev', 'os', 'where', 'signed'];

// One beacon into the counts: true when it was one.
export function takeUsage(body, now = Date.now()) {
  const b = cleanBeacon(body);
  if (!b) return false;
  const day = twDayOf(now);
  const week = weekOf(day);
  const who = b.mine ? 'me' : 'us';
  for (const seg of ['', ...SEGS.filter(d => b.dims[d]).map(d => `${d}:${b.dims[d]}`)]) {
    const add = (app, kind, key, n) => bump(day, app, who, seg, kind, key, n);
    for (const [i, app] of [b.app, '*'].entries()) {
      add(app, 'day', '', b.day[i]);
      add(app, 'week', '', b.week[i]);
      add(app, 'month', '', b.month[i]);
      add(app, 'new', '', b.fresh[i]);
    }
    add(b.app, 'open', '', b.open);
    add(b.app, 'sec', '', b.sec);
    // (The hour it was put away in, Taiwan's.)
    if (b.open) add(b.app, 'hour', new Date(now + 8 * 3_600_000).toISOString().slice(11, 13), b.open);
    if (b.load != null && b.load > 0) add(b.app, 'load', loadBucket(b.load), 1);
    for (const kind of ['tab', 'step', 'use', 'has', 'perf', 'err']) for (const [k, n] of Object.entries(kind === 'tab' ? b.tabs : b[kind])) add(b.app, kind, k, n);
  }
  // (The kind of device: once a device a day, as it opens.)
  for (const [i, app] of [b.app, '*'].entries()) if (b.day[i]) for (const [k, v] of Object.entries(b.dims)) bump(day, app, who, '', 'dim', `${k}:${v}`, 1);
  if (b.week[1] && b.coh && b.coh <= week) bump(week, '*', who, '', 'ret', b.coh, 1);
  // Where an error was: its system, tab and kit, one count each.
  for (const [k, at] of Object.entries(b.at)) for (const [d, v] of Object.entries(at)) bump(day, b.app, who, '', 'errat', `${k}\n${d}:${v}`, b.err[k]);
  if (!oldest) oldest = now;
  return true;
}

// A Pass opened an app: its first there today, this week, this month, ever, and in any app (`apps`: the
// wallet's own note of each app's last use, as it was before this opening).
export function countPass({ app, apps = {}, mine = false, now = Date.now() }) {
  const day = twDayOf(now);
  const last = { [app]: apps[app]?.last || 0, '*': Math.max(0, ...Object.values(apps).map(a => a?.last || 0)) };
  for (const [a, t] of Object.entries(last)) {
    const was = t ? twDayOf(t) : '';
    const add = kind => bump(day, a, mine ? 'me' : 'us', '', kind, '', 1);
    if (!was) add('pnew');
    if (was === day) continue;
    add('pday');
    if (!was || weekOf(was) !== weekOf(day)) add('pweek');
    if (was.slice(0, 7) !== day.slice(0, 7)) add('pmonth');
  }
  if (!oldest) oldest = now;
}

const TABLE = 'CREATE TABLE IF NOT EXISTS usage_by (day TEXT NOT NULL, app TEXT NOT NULL, who TEXT NOT NULL, seg TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, app, who, seg, kind, key))';
const ADD = `INSERT INTO usage_by (day, app, who, seg, kind, key, n)
  SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]'), json_extract(value, '$[5]'), json_extract(value, '$[6]') FROM json_each(?1) WHERE true
  ON CONFLICT (day, app, who, seg, kind, key) DO UPDATE SET n = n + excluded.n`;
const ready = new WeakSet();
async function table(db) {
  if (ready.has(db)) return;
  await db.prepare(TABLE).run();
  // (Once: the counts from before 12-30, not told apart by who or by device, brought over: who ''.)
  if (await db.prepare("SELECT 1 AS y FROM sqlite_master WHERE type = 'table' AND name = 'usage'").first())
    await db.batch([db.prepare("INSERT OR IGNORE INTO usage_by (day, app, who, seg, kind, key, n) SELECT day, app, '', '', kind, key, n FROM usage"), db.prepare('DROP TABLE usage')]);
  ready.add(db);
}

// What this isolate counted, added to D1 when due (`soon`: a beacon just
// came; `force`: now).
export function flushUsage(env, ctx = null, { now = Date.now(), force = false, soon = false } = {}) {
  if (!pending.size || !env?.STORE || flushing) return null;
  if (!force && now - oldest < FLUSH_MS && !(soon && now - lastFlush >= FLUSH_MS)) return null;
  lastFlush = now;
  const rows = [...pending].map(([k, n]) => [...k.split('\t'), n]);
  pending.clear();
  oldest = 0;
  const p = (async () => {
    await table(env.STORE);
    await env.STORE.prepare(ADD).bind(JSON.stringify(rows)).run();
  })()
    .catch(e => console.log('usage flush failed', String(e?.message || e).slice(0, 160)))
    .finally(() => (flushing = null));
  flushing = p;
  ctx?.waitUntil?.(p);
  return p;
}

// Rows past their days, gone (the nightly slot).
export async function pruneUsage(env, now = Date.now()) {
  if (!env?.STORE) return { off: true };
  await table(env.STORE);
  const r = await env.STORE.prepare("DELETE FROM usage_by WHERE day < ?1 OR (kind IN ('err', 'errat') AND day < ?2)")
    .bind(twDayOf(now - KEEP_DAYS * DAY), twDayOf(now - ERR_DAYS * DAY))
    .run();
  return { removed: r?.meta?.changes ?? 0 };
}

// The last `days` days' rows (up to 180), as { rows: [[day, app, kind, key, n]], from, to, marked }:
// everyone's, or `who`'s ('me', 'us'); all devices', or one kind's (`seg` 'os:ios': then no Passes, which
// aren't of a device). `marked`: a pass of the owner's own has been counted, so 'us' is without him.
export async function readUsage(env, { days = 35, who = '', seg = '', now = Date.now() } = {}) {
  if (!env?.STORE) return { rows: [] };
  await table(env.STORE);
  const from = twDayOf(now - Math.min(Math.max(days, 1), 180) * DAY);
  const retFrom = twDayOf(now - 12 * 7 * DAY);
  const [{ results }, me] = await Promise.all([
    env.STORE.prepare("SELECT day, app, kind, key, SUM(n) AS n FROM usage_by WHERE (day >= ?1 OR (kind = 'ret' AND day >= ?2)) AND seg = ?3 AND (?4 = '' OR who = ?4) GROUP BY day, app, kind, key").bind(from, retFrom, seg, who).all(),
    env.STORE.prepare("SELECT 1 AS y FROM usage_by WHERE who = 'me' AND day >= ?1 LIMIT 1").bind(from).first()
  ]);
  return { from, to: twDayOf(now), marked: Boolean(me), rows: (results || []).filter(r => !(r.kind === 'err' && NOT_AN_ERROR.test(r.key))).map(r => [r.day, r.app, r.kind, r.key, r.n]) };
}

// (Tests.)
export const _pending = () => pending;
export function _reset() {
  pending.clear();
  oldest = 0;
  lastFlush = 0;
  flushing = null;
}

// The errors phones counted (their signatures: no address, nothing typed) in the last `days`, most first,
// for the ops check `use-errors` and the panel's 使用 (each app's commonest).
export async function topErrors(env, { days = 7, now = Date.now(), limit = 60 } = {}) {
  if (!env.STORE) return [];
  const from = twDayOf(now - (days - 1) * DAY);
  const { results } = await env.STORE.prepare("SELECT app, key, SUM(n) AS n, MAX(day) AS last FROM usage_by WHERE kind = 'err' AND seg = '' AND day >= ?1 GROUP BY app, key ORDER BY n DESC LIMIT ?2").bind(from, limit).all();
  return (results || []).filter(r => !NOT_AN_ERROR.test(r.key));
}
