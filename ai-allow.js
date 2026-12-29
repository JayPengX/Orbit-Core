// Orbit AI allowances (Jay 11-14: "AI allowance should be able to be set for
// all account, existing account and limit or duration, just give me options").
// How many points a day, a month or in all an account may spend on Orbit AI
// (a model call started for that person, at what its tokens cost, ai.js pointsOf; an
// answer already kept for everyone is free and never counted). One unit for
// every rule (Jay 12-28, one mechanism: an account's own and every account's
// counted asks till then). Only a person's own taps: shared work (News's editor,
// school notices, filings in plain words) never takes points. The Worker decides
// at each ask, from the account itself (its own rule, sec.ai), never from the phone.
//
// A rule: { n, per, until, at }
//   n      how many points (null: no limit, 0: none)
//   per    'day' | 'month' (Taiwan's) | 'total' (from `at`, when it was set)
//   until  when it ends (ms; 0: never); ended, the next rule down applies
// One kind of account (Jay 12-09: "remove account tier separation, no more full, but I can
// still set separate AI quota for certain accounts"). Which rule: the account's own (sec.ai,
// admin 帳戶 › AI 額度) while it runs, else every account's (orbit-config/ai-allow `all`,
// admin 設定 › Orbit AI 額度) while that runs, else AI_DEFAULT: the AI money left's (`auto`,
// publicDay), as the showcase's visitors' (showcase.js). Without its own, an account needs a
// verified email (Jay 11-14: one account a person; a new account never gets it twice).
//
// Used: D1 `ai_use` (k: '<account>|<per>:<period>', n, e: when the row may go).
import { WALLET_COLLECTION, parseWallet, gen } from './eco.js';
import { twDay } from './law.js';
import { stamp } from './doc-store.js';
import { moneyLeft, PROVIDERS, POINT_USD } from './ai.js';
import { callsSince } from './gemini-use.js';

export const PERS = ['day', 'month', 'total'];
export const AI_DEFAULT = { n: null, per: 'day', until: 0, at: 0, auto: true };
export const ALLOW_DOC = ['orbit-config', 'ai-allow'];
export const MAX_N = 100_000;
const DAY_MS = 86_400_000;
// The Worker's own sessions for the owner's tools (worker.js /ops as-phone,
// behind its secret): the only ones with no account behind them; no limit.
const OWNER_SESSIONS = new Set(['ops-shots']);

// A rule as typed (admin), or null when it isn't one.
export function cleanRule(r, now = Date.now()) {
  if (!r || typeof r !== 'object') return null;
  const n = r.n === null || r.n === '' || r.n === undefined ? null : Math.floor(Number(r.n));
  if (n !== null && !(n >= 0 && n <= MAX_N)) return null;
  const per = PERS.includes(r.per) ? r.per : 'day';
  const until = Number(r.until) > 0 ? Math.floor(Number(r.until)) : 0;
  // (`auto`: by the AI money left, publicDay: a day, its count today's.)
  if (r.auto === true) return { n: null, per: 'day', until, at: Number(r.at) > 0 ? Math.floor(Number(r.at)) : now, auto: true };
  return { n, per, until, at: Number(r.at) > 0 ? Math.floor(Number(r.at)) : now };
}
const running = (r, now) => Boolean(r) && !(r.until && r.until <= now);

// The free AI a day, by the money left (the admin panel's AI 錢包: each balance typed, less
// the calls since): a fourteenth of it a day, US$0.50 at most, and all of it may go (Jay 12-09:
// "allow AI credit to drain to 0, just make sure I get the alerts when it's low"; with a few
// dollars in all, 1% a day and US$2 kept back left almost nothing). mail-alerts.js mails him
// as it runs low; a top-up opens it up again.
// In points (ai.js POINT_USD, pointsOf: an ask's tokens' worth): 60% for every account
// together; the rest for the showcase's visitors (showcase.js showAi), each address a quarter of
// it, 25 to 50 (one 問法律 fits). An account has DAY_POINTS a day, never more (Jay 12-30: "100 is
// still the fixed number"), each worth the same: only the pool follows the money. It's never split into shares, so what others don't use is there for whoever asks more
// (Jay: "some high user can use up more when other aren't using it"), to their 100; spent, it's
// everyone's limit ('site').
export const DAY_POINTS = 100;
export const PUBLIC = { share: 1 / 14, most: 0.5, free: 0.6, place: [25, 50] };
export function publicDay(left) {
  const usd = Number.isFinite(left) && left > 0 ? Math.min(PUBLIC.most, left * PUBLIC.share) : 0;
  const all = Math.floor(usd / POINT_USD + 1e-9);
  const free = Math.floor(all * PUBLIC.free);
  const show = all - free;
  const [lo, hi] = PUBLIC.place;
  return { left: Number.isFinite(left) ? left : 0, usd, free, show, points: free ? DAY_POINTS : 0, place: Math.min(show, Math.max(lo, Math.min(hi, Math.floor(show / 4)))) };
}
// Today's, from the balances and the calls since (read once every 10 minutes an isolate; a
// read that fails is none for that ask only).
let money = { at: 0, p: null };
export const forgetMoney = () => (money = { at: 0, p: null });
export async function publicToday(env, deps, now = deps.now()) {
  if (money.p && now - money.at < 600_000) return money.p;
  const p = (async () => {
    const doc = await deps.fsGet(env, 'orbit-config', 'ai-money');
    const saved = doc?.exists ? JSON.parse(doc.payload) || {} : {};
    const typed = PROVIDERS.filter(k => Number(saved[k]?.usd) >= 0 && saved[k]?.at > 0);
    if (!typed.length) return publicDay(0);
    const left = moneyLeft(saved, await callsSince(env, Math.min(...typed.map(k => saved[k].at))), now);
    return publicDay(typed.reduce((a, k) => a + Math.max(0, left[k].left), 0));
  })().catch(() => {
    money = { at: 0, p: null };
    return publicDay(0);
  });
  money = { at: now, p };
  return p;
}

// Every account's rule as set in admin ({ all } or {}), read once a minute an isolate.
let held = { at: 0, p: null };
export const forgetAllow = () => (held = { at: 0, p: null });
export async function allRules(env, deps, now = Date.now()) {
  if (held.p && now - held.at < 60_000) return held.p;
  const p = deps
    .fsGet(env, ...ALLOW_DOC)
    .then(d => (d?.exists ? JSON.parse(d.payload) : {}))
    .catch(() => ({}));
  held = { at: now, p };
  return p;
}
// Every account's rule (`rule` null: back to the built-in one).
export async function setAllRule(env, deps, rule) {
  const all = rule ? { all: rule } : {};
  await deps.fsWrite(env, ...ALLOW_DOC, JSON.stringify(all));
  held = { at: deps.now(), p: Promise.resolve(all) };
  return all;
}

// The rule an account has now: { n, per, until, at, from: 'account' | 'all' | 'default' | 'mail' }.
export function ruleOf(wallet, rules, now = Date.now()) {
  const own = wallet?.sec?.ai;
  if (running(own, now)) return { ...own, from: 'account' };
  if (!wallet?.mail?.addr) return { n: 0, per: 'day', until: 0, at: 0, from: 'mail' };
  if (running(rules?.all, now)) return { ...rules.all, from: 'all' };
  return { ...AI_DEFAULT, from: 'default' };
}

// The rule's count this period: its key and when the row may go.
function periodOf(rule, now) {
  const day = twDay(now);
  if (rule.per === 'day') return { p: `day:${day}`, e: now + 2 * DAY_MS };
  if (rule.per === 'month') return { p: `month:${day.slice(0, 7)}`, e: now + 32 * DAY_MS };
  return { p: `total:${rule.at || 0}`, e: rule.until || now + 400 * DAY_MS };
}

const ready = new WeakSet();
async function table(env, now) {
  if (ready.has(env.STORE)) return;
  await env.STORE.prepare('CREATE TABLE IF NOT EXISTS ai_use (k TEXT PRIMARY KEY, n INTEGER NOT NULL, e INTEGER NOT NULL)').run();
  // (Ended periods go, once an isolate.)
  await env.STORE.prepare('DELETE FROM ai_use WHERE e < ?1').bind(now).run();
  ready.add(env.STORE);
}
const memory = new Map();
async function usedOf(env, k) {
  if (!env.STORE?.prepare) return memory.get(k) || 0;
  const row = await env.STORE.prepare('SELECT n FROM ai_use WHERE k = ?1').bind(k).first();
  return Number(row?.n) || 0;
}
// `w` more (an ask's points; 1 an ask), only while it stays within `most` (null: no limit):
// the count after, or 0 when it doesn't fit.
async function takeSome(env, k, most, e, w = 1) {
  const cap = most === null ? MAX_N * 100 : most;
  if (!(w > 0) || w > cap) return 0;
  if (!env.STORE?.prepare) {
    const n = memory.get(k) || 0;
    if (n + w > cap) return 0;
    memory.set(k, n + w);
    return n + w;
  }
  const row = await env.STORE.prepare('INSERT INTO ai_use (k, n, e) VALUES (?1, ?4, ?3) ON CONFLICT (k) DO UPDATE SET n = n + ?4, e = MAX(e, ?3) WHERE n + ?4 <= ?2 RETURNING n')
    .bind(k, cap, e, w)
    .first();
  return row ? Number(row.n) : 0;
}
// `w` more, or as many of them as still fit: how many were taken (0: none left).
async function takeUpTo(env, k, most, e, w) {
  for (let i = 0; i < 4; i++) {
    const some = most === null ? w : Math.min(w, most - (await usedOf(env, k)));
    if (some <= 0) return 0;
    if (await takeSome(env, k, most, e, some)) return some;
    // (Another ask of theirs took some meanwhile: what's left now.)
  }
  return 0;
}
async function giveSome(env, k, w = 1) {
  if (!env.STORE?.prepare) return void (memory.get(k) > 0 && memory.set(k, Math.max(0, memory.get(k) - w)));
  await env.STORE.prepare('UPDATE ai_use SET n = MAX(0, n - ?2) WHERE k = ?1').bind(k, w).run();
}

// An account's counts under the id it has now (a new pass, eco.js ecoRotate): what it used
// this day or month still counts (a new pass was a full allowance again).
export async function moveUse(env, from, to) {
  if (!from || !to || from === to) return;
  if (!env.STORE?.prepare) {
    for (const [k, n] of [...memory]) {
      if (!k.startsWith(`${from}|`)) continue;
      const next = `${to}|${k.slice(from.length + 1)}`;
      if (!memory.has(next)) memory.set(next, n);
      memory.delete(k);
    }
    return;
  }
  await table(env, Date.now());
  await env.STORE.prepare("UPDATE OR IGNORE ai_use SET k = ?2 || substr(k, length(?1) + 1) WHERE substr(k, 1, length(?1) + 1) = ?1 || '|'").bind(from, to).run();
  await env.STORE.prepare("DELETE FROM ai_use WHERE substr(k, 1, length(?1) + 1) = ?1 || '|'").bind(from).run();
}

// The account behind a session ('ses' token, already checked), signed in still.
async function walletOf(env, deps, c) {
  if (!c || typeof c.d !== 'string' || !c.d) return null;
  const doc = await deps.fsGet(env, WALLET_COLLECTION, c.d).catch(() => null);
  const wallet = doc?.exists ? parseWallet(doc.payload) : null;
  return wallet && gen(wallet) === (c.g || 0) ? wallet : null;
}

// The rule with today's count in it (`auto`: DAY_POINTS, `pool` every account's together).
async function ruleNow(env, deps, wallet, now) {
  const rule = ruleOf(wallet, await allRules(env, deps, now), now);
  if (!rule.auto) return rule;
  const day = await publicToday(env, deps, now);
  return { ...rule, n: day.points, pool: day.free };
}

// What an account has and has left: { n, per, until, from, used, left } (left: null, no limit).
export async function allowanceOf(env, deps, id, wallet, now = deps.now()) {
  const rule = await ruleNow(env, deps, wallet, now);
  if (rule.n === 0) return { ...rule, used: 0, left: 0 };
  if (env.STORE?.prepare) await table(env, now).catch(() => {});
  const used = await usedOf(env, `${id}|${periodOf(rule, now).p}`).catch(() => 0);
  return { ...rule, used, left: rule.n === null ? null : Math.max(0, rule.n - used) };
}

// May session `c` start an AI call (no count): true | 'level' (none at all) | 'used' (none left now).
// (`auto` with nothing today, the money low: used up for today, never "none at all".)
export async function aiMay(env, deps, c) {
  if (c && OWNER_SESSIONS.has(c.d) && c.s === c.d) return true;
  const wallet = await walletOf(env, deps, c);
  if (!wallet) return 'level';
  const a = await allowanceOf(env, deps, c.d, wallet);
  return a.n === 0 ? (a.auto ? 'used' : 'level') : a.left === 0 ? 'used' : true;
}

// …and held as the call starts: about what such an ask takes (ai.js holdOf), or all that's left of
// the account's when that's less (the last one is answered, never past its points), and the same
// of every account's together for `auto`. Settled by its tokens as it ends (aiSettle).
// → { … } the hold | 'level' | 'used' (the account's own, used up) | 'site' (everyone's free AI, today's spent).
export async function aiHold(env, deps, c, about = 1) {
  if (c && OWNER_SESSIONS.has(c.d) && c.s === c.d) return {};
  const wallet = await walletOf(env, deps, c);
  if (!wallet) return 'level';
  const now = deps.now();
  const rule = await ruleNow(env, deps, wallet, now);
  if (rule.n === 0) return rule.auto ? 'used' : 'level';
  try {
    if (env.STORE?.prepare) await table(env, now);
    const { p, e } = periodOf(rule, now);
    const k = `${c.d}|${p}`;
    const mine = await takeUpTo(env, k, rule.n, e, about);
    if (!mine) return 'used';
    const held = { k, most: rule.n, e, mine };
    if (!rule.auto) return held;
    const all = `free|${p}`;
    if (await takeSome(env, all, rule.pool, e, about)) return { ...held, all, pool: about };
    await giveSome(env, k, mine);
    return 'site';
  } catch {
    // (The count can't be read: no call started.)
    return 'used';
  }
}
// What an ask came to (`points`, ai.js pointsOf; 0: nothing asked, or no answer): the rest of what
// was held given back, or the difference taken, the account's own never past its points.
export async function aiSettle(env, held, points) {
  if (!held?.k) return;
  const { k, most, e, mine, all, pool } = held;
  if (points < mine) await giveSome(env, k, mine - points);
  else if (points > mine) await takeUpTo(env, k, most, e, points - mine);
  if (!all) return;
  if (points < pool) await giveSome(env, all, pool - points);
  else if (points > pool) await takeSome(env, all, null, e, points - pool);
}

// For the phone (eco.js sessionReply): what's left, plainly. null: no AI.
export async function aiLeft(env, deps, id, wallet) {
  const a = await allowanceOf(env, deps, id, wallet).catch(() => null);
  if (!a || (a.n === 0 && !a.auto)) return null;
  return { n: a.n, per: a.per, left: a.left, until: a.until || 0, ...(a.auto ? { auto: true } : {}) };
}

// Every account there is now (admin 套用到現有帳戶): its own rule set, or taken off (null). → { changed }.
export async function grantAll(env, deps, rule) {
  if (!env.STORE?.prepare) return { error: 'no store' };
  const set = rule ? "json_set(COALESCE(json_extract(payload, '$.sec'), '{}'), '$.ai', json(?3))" : "json_remove(COALESCE(json_extract(payload, '$.sec'), '{}'), '$.ai')";
  const res = await env.STORE.prepare(`UPDATE docs SET payload = json_set(payload, '$.sec', json(${set})), updated = ?2 WHERE coll = ?1`)
    .bind(WALLET_COLLECTION, stamp(deps.now()), ...(rule ? [JSON.stringify(rule)] : []))
    .run();
  return { changed: res?.meta?.changes ?? 0 };
}
