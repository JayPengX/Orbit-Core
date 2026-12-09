// Orbit AI allowances (Jay 11-14: "AI allowance should be able to be set for
// all account, existing account and limit or duration, just give me options").
// How many times a day, a month or in all an account may have Orbit AI made
// for it (a model call started for that person; an answer already kept for
// everyone is free and never counted). The Worker decides at each ask, from
// the account itself (eco.js levelOf, sec.ai), never from the phone.
//
// A rule: { n, per, until, at }
//   n      how many (null: no limit, 0: none)
//   per    'day' | 'month' (Taiwan's) | 'total' (from `at`, when it was set)
//   until  when it ends (ms; 0: never); ended, the next rule down applies
// Which rule: the account's own (sec.ai, admin 帳戶 › AI 額度) while it runs,
// else its level's (orbit-config/ai-allow, admin 設定 › Orbit AI 額度) while
// that runs, else AI_DEFAULTS. A 基本 account has none without a verified
// email (Jay 11-14: one account a person; a new account never gets it twice).
// The built-in ones (Jay 12-08: "a dynamic quota for both showcase and
// self-created passes, and full account get more quota or no limit"): a 完整
// account (a Pass Jay handed out) has no count of its own, only each feature's
// a day (perPass) and the family's day caps; a 基本 account's follows the AI
// money left (`auto`, publicDay), as the showcase's visitors' do (showcase.js).
//
// Used: D1 `ai_use` (k: '<account>|<per>:<period>', n, e: when the row may go).
import { WALLET_COLLECTION, parseWallet, levelOf, gen } from './eco.js';
import { twDay } from './law.js';
import { stamp } from './doc-store.js';
import { moneyLeft, PROVIDERS } from './ai.js';
import { callsSince } from './gemini-use.js';

export const PERS = ['day', 'month', 'total'];
export const AI_DEFAULTS = { full: { n: null, per: 'day', until: 0, at: 0 }, free: { n: null, per: 'day', until: 0, at: 0, auto: true } };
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
// In points (ai.js AI_COST: one a quick answer, POINT_USD): 60% for every 基本 account
// together, each a quarter of that, 30 to 80 (a judgment, 25, always fits once); the rest for
// the showcase's visitors (showcase.js showAi), each address a quarter, 25 to 50 (one 問法律 fits).
export const POINT_USD = 0.0007;
export const PUBLIC = { share: 1 / 14, most: 0.5, free: 0.6, mine: [30, 80], place: [25, 50] };
export function publicDay(left) {
  const usd = Number.isFinite(left) && left > 0 ? Math.min(PUBLIC.most, left * PUBLIC.share) : 0;
  const all = Math.floor(usd / POINT_USD + 1e-9);
  const free = Math.floor(all * PUBLIC.free);
  const show = all - free;
  const each = (pool, [lo, hi]) => Math.min(pool, Math.max(lo, Math.min(hi, Math.floor(pool / 4))));
  return { left: Number.isFinite(left) ? left : 0, usd, free, show, mine: each(free, PUBLIC.mine), place: each(show, PUBLIC.place) };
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

// The level rules as set in admin (each may be missing), read once a minute an isolate.
let held = { at: 0, p: null };
export const forgetAllow = () => (held = { at: 0, p: null });
export async function levelRules(env, deps, now = Date.now()) {
  if (held.p && now - held.at < 60_000) return held.p;
  const p = deps
    .fsGet(env, ...ALLOW_DOC)
    .then(d => (d?.exists ? JSON.parse(d.payload) : {}))
    .catch(() => ({}));
  held = { at: now, p };
  return p;
}
export async function setLevelRule(env, deps, level, rule) {
  const now = deps.now();
  const had = await deps.fsGet(env, ...ALLOW_DOC).catch(() => null);
  let all = {};
  try {
    all = had?.exists ? JSON.parse(had.payload) || {} : {};
  } catch {}
  if (rule) all[level] = rule;
  else delete all[level];
  await deps.fsWrite(env, ...ALLOW_DOC, JSON.stringify(all));
  held = { at: now, p: Promise.resolve(all) };
  return all;
}

// The rule an account has now: { n, per, until, at, from: 'account' | 'level' | 'default' | 'mail' }.
export function ruleOf(wallet, levels, now = Date.now()) {
  const level = levelOf(wallet);
  const own = wallet?.sec?.ai;
  if (running(own, now)) return { ...own, from: 'account' };
  if (level === 'free' && !wallet?.mail?.addr) return { n: 0, per: 'day', until: 0, at: 0, from: 'mail' };
  const set = levels?.[level];
  if (running(set, now)) return { ...set, from: 'level' };
  return { ...AI_DEFAULTS[level], from: 'default' };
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
export const forgetUse = () => memory.clear();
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

// The rule with today's count in it (`auto`: the account's share of the free AI a day, `pool` all of theirs).
async function ruleNow(env, deps, wallet, now) {
  const rule = ruleOf(wallet, await levelRules(env, deps, now), now);
  if (!rule.auto) return rule;
  const day = await publicToday(env, deps, now);
  return { ...rule, n: day.mine, pool: day.free };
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

// …and counted as the call starts: one of the account's allowance (`auto`: the ask's points,
// ai.js costOf, from its own share and then from every 基本 account's together).
// → true | 'level' | 'used' (the account's own, used up) | 'cap' (everyone's free AI, today's spent).
export async function aiSpend(env, deps, c, cost = 1) {
  if (c && OWNER_SESSIONS.has(c.d) && c.s === c.d) return true;
  const wallet = await walletOf(env, deps, c);
  if (!wallet) return 'level';
  const now = deps.now();
  const rule = await ruleNow(env, deps, wallet, now);
  if (rule.n === 0) return rule.auto ? 'used' : 'level';
  try {
    if (env.STORE?.prepare) await table(env, now);
    const { p, e } = periodOf(rule, now);
    const mine = `${c.d}|${p}`;
    if (!rule.auto) return (await takeSome(env, mine, rule.n, e)) ? true : 'used';
    if (!(await takeSome(env, mine, rule.n, e, cost))) return 'used';
    if (await takeSome(env, `free|${p}`, rule.pool, e, cost)) return true;
    await giveSome(env, mine, cost);
    return 'cap';
  } catch {
    // (The count can't be read: no call started.)
    return 'used';
  }
}

// What was taken given back: a call that made nothing (refused as it came, the day's cap, every
// model down) isn't the person's to pay for (worker.js route).
export async function aiBack(env, deps, c, cost = 1) {
  if (c && OWNER_SESSIONS.has(c.d) && c.s === c.d) return;
  const wallet = await walletOf(env, deps, c);
  if (!wallet) return;
  const now = deps.now();
  const rule = ruleOf(wallet, await levelRules(env, deps, now), now);
  if (rule.n === 0) return;
  const { p } = periodOf(rule, now);
  await giveSome(env, `${c.d}|${p}`, rule.auto ? cost : 1);
  if (rule.auto) await giveSome(env, `free|${p}`, cost);
}

// For the phone (eco.js sessionReply): what's left, plainly. null: no AI.
export async function aiLeft(env, deps, id, wallet) {
  const a = await allowanceOf(env, deps, id, wallet).catch(() => null);
  if (!a || (a.n === 0 && !a.auto)) return null;
  return { n: a.n, per: a.per, left: a.left, until: a.until || 0, ...(a.auto ? { auto: true } : {}) };
}

// Every account there is now (admin 套用到現有帳戶): its own rule set, or taken off (null).
// who: 'all' | 'full' | 'free'. → { changed }.
export async function grantAll(env, deps, who, rule) {
  if (!env.STORE?.prepare) return { error: 'no store' };
  const which = who === 'full' ? " AND json_extract(payload, '$.sec.level') = 'full'" : who === 'free' ? " AND COALESCE(json_extract(payload, '$.sec.level'), 'free') <> 'full'" : '';
  const set = rule ? "json_set(COALESCE(json_extract(payload, '$.sec'), '{}'), '$.ai', json(?3))" : "json_remove(COALESCE(json_extract(payload, '$.sec'), '{}'), '$.ai')";
  const res = await env.STORE.prepare(`UPDATE docs SET payload = json_set(payload, '$.sec', json(${set})), updated = ?2 WHERE coll = ?1${which}`)
    .bind(WALLET_COLLECTION, stamp(deps.now()), ...(rule ? [JSON.stringify(rule)] : []))
    .run();
  return { changed: res?.meta?.changes ?? 0 };
}
