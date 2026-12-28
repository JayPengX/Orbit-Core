// ---- eco-admin.js ----
// The store's clean-up: POST /eco { op: 'admin', token, action }.
//
// Only Orbit data stays. `scan` counts what's there and what a clean would
// remove; `clean` removes it, a bounded amount per call (run it again until
// `done`):
//   - collections from before the Orbit Pass (RETIRED_COLLECTIONS), whole;
//   - each app's documents with no Orbit Pass behind them (the old per-app
//     sync accounts shared those collections);
//   - inbox documents no wallet points at, expired device codes and share
//     keys, share keys of the old follow-style shape;
//   - in every wallet, what no app writes or reads any more (tidyWallet).
//
// The token is checked against the Worker's secret ECO_ADMIN_TOKEN (by its
// SHA-256; the token itself is never in the repo). Without the secret, no one gets in.

import { doorReport, doorSet } from './door.js';
import { keptPut, keptRead } from './kept-store.js';
import { systemReport, alertAccount, tell, OPS_DOC, beats } from './ops.js';
import { publicVault, passAccount, updateWallet, deleteAccount, ECO_APPS, NOW_COLLECTION, WALLET_COLLECTION, INBOX_COLLECTION, SHARE_COLLECTION, PAIR_COLLECTION, PAIR_MS, ECO_LIMITS, parseWallet, poolBalance, gen, emptyWallet } from './eco.js';
import { sendPush, dueLists, pushStore, decorate, subsOf } from './push.js';
import { usage as transitUsage, CAPS as TRANSIT_CAPS, TDX_POINTS, TDX_BOOK, tdxPoints, tdxGuard, tdxUse, tdxPlan } from './transit.js';
import { aiUse, callsSince } from './gemini-use.js';
import { aiMoneyDoc, moneyLeft, spendOf, healthOf, PROVIDERS, MODELS, runFeature, readHistory, twDay } from './ai.js';
import { FEATURES } from './ai-features.js';
import { twDate, googleToday, GOOGLE_MONTH_CALLS } from './weather.js';
import { cleanDev, DEV } from './kit/devconfig.mjs';
import { BRANDS, capOf } from './kit/brand.mjs';
import { aiDayOut, aiDayNow } from './ai-day.js';
import { GH_OWNER, GH_REPOS } from './github-keep.js';
import { SITE } from './kit/domain.mjs';
import { sidesOf, addSides, LEDGER } from './money.js';
import { plan as capacityPlan, usersFrom } from './capacity.js';
import { STATE_KEY as GUARD_STATE } from './guard.js';
import { govOf } from './kit/gov.mjs';
import { listBackups, fromBackup } from './store-backup.js';
import { PASSKEY_COLLECTION, passkeySummary, removePasskey } from './passkey.js';
import { MAIL_COLLECTION, MAIL_CODES, mailSummary, mailIndexId } from './pass-mail.js';
import { AI_DEFAULT, cleanRule, allRules, setAllRule, allowanceOf, grantAll, forgetAllow, publicToday, forgetMoney } from './ai-allow.js';
import { tokenSecret, readToken, signToken } from './orbit-token.js';
import { readSources } from './sources.js';
import { readUsage } from './usage.js';
import { SOURCES } from './kit/sources.mjs';
import { lawFetch, DATA as LAW_DATA } from './law.js';
import { mailSettings, setMailSettings, sendMail, sentCounts, mailLog, isAddress, MAX_TO, RESEND_DAY, RESEND_MONTH } from './mail.js';
import { alertState, gather } from './mail-alerts.js';
import { alertMail } from './site/admin/mail-look.mjs';
import { boxOps, readThread, accountThreads } from './inbox.js';
import { privacyOps } from './privacy-mail.js';
import { errorOps } from './app-errors.js';

// The developer settings (kit/devconfig.mjs), one document; GET /config
// answers them to everyone (worker.js), the panel's 開發 changes them.
export const CONFIG_COLLECTION = 'orbit-config';
// Stored: the settings in use, the owner's own (`base`: what they saved;
// the same unless capacity.js slowed the live ones for more people) and
// the last adjustment (`auto`). GET /config answers only the ones in use.
async function readDevDoc(env, deps) {
  const d = await deps.fsGet(env, CONFIG_COLLECTION, 'dev').catch(() => ({ exists: false }));
  let raw = {};
  try {
    raw = d.exists ? JSON.parse(d.payload) : {};
  } catch {}
  const now = { ...cleanDev(raw), at: Number(raw.at) || 0 };
  return { now, base: raw.base ? cleanDev(raw.base) : cleanDev(raw), auto: raw.auto || null };
}
export async function readDev(env, deps) {
  return (await readDevDoc(env, deps)).now;
}
// What's needed for capacity.js: people from the wallets, the metered use.
async function capacityNow(env, deps, base, inUse = base) {
  const now = deps.now();
  const list = (await deps.fsList(env, WALLET_COLLECTION, 300)).map(w => parseWallet(w.payload)).filter(Boolean);
  const users = usersFrom(list, now, lastUsed, appsOf);
  const usage = await ADMIN_TOOLS.usage({ env, deps }).catch(() => ({}));
  // The month's real Cloudflare bill so far, as the guard last read it (guard.js).
  const guard = env.RATE_LIMIT_KV ? JSON.parse((await env.RATE_LIMIT_KV.get(GUARD_STATE).catch(() => null)) || 'null') : null;
  // The last 7 days hour by hour (the guard's /hours, kept an hour): the crons' floor apart from people's part.
  const hours = env.GUARD ? await env.GUARD.fetch('https://guard/hours').then(r => r.json()).catch(() => null) : null;
  return { ...capacityPlan({ users, base, inUse, usage, guard, hours: hours?.hours ? hours : null, now }), hours: hours && { at: hours.at, n: hours.hours?.length || 0, error: hours.error || null, off: !!hours.off }, guard: guard && { at: guard.at, armed: guard.armed, error: guard.error, stopAt: guard.stopAt, plan: guard.plan, use: guard.use, share: guard.share, projected: guard.projected, forecast: guard.forecast || null, pace: guard.pace || 0, period: guard.period, cpuWay: guard.cpuWay, partial: guard.partial, stopped: guard.stopped ? { at: guard.stopped.at, why: guard.stopped.why } : null } };
}
async function writeDev(env, deps, base, p) {
  const applied = base.autoScale && p ? cleanDev(p.applied) : base;
  const next = { ...applied, at: deps.now(), base, auto: p ? { at: p.at, scale: p.scale, over: p.over, week: p.users.week, expected: p.users.expected, on: !!base.autoScale } : null };
  await deps.fsWrite(env, CONFIG_COLLECTION, 'dev', JSON.stringify(next));
  // GET /config's minute in the cache let go here (this colo's), so the change is read at once.
  if (typeof caches !== 'undefined') await caches.default.delete(new Request('https://orbit-config.orbit/dev')).catch(() => {});
  return next;
}
// The cron's check (worker.js, every 6 hours): with 依人數自動調整 on, the
// live refreshes follow the people expected; written only when they change.
export async function capacityCron(env, deps) {
  const doc = await readDevDoc(env, deps);
  if (!doc.base.autoScale) return { off: true };
  const p = await capacityNow(env, deps, doc.base, doc.now);
  const next = cleanDev(p.applied);
  const same = Object.keys(next).every(k => next[k] === doc.now[k]);
  if (!same) await writeDev(env, deps, doc.base, p);
  return { scale: p.scale, week: p.users.week, expected: p.users.expected, changed: !same };
}

// (Play's saves, slips, tickets and Kambi watch, and Slips' saves: retired
// 2026-10-22.)
export const RETIRED_COLLECTIONS = ['orbit-schedules', 'eco-links', 'stock-study-leagues', 'odds-open', 'odds-settled', 'odds-tickets', 'kambi-results', 'odds-study-accounts', 'orbit-slip'];
// (A function: eco.js and this file import each other.)
const keep = () => new Set([WALLET_COLLECTION, INBOX_COLLECTION, SHARE_COLLECTION, PAIR_COLLECTION, CONFIG_COLLECTION, PASSKEY_COLLECTION, MAIL_COLLECTION, MAIL_CODES, NOW_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)]);
// The store's batches go 500 at a time; a call stops after this many so it
// stays inside the Worker's limits.
const PER_CALL = 1500;

// A wallet as the apps write it now:
//   - entries only of Securities (the one app that moves money) and the
//     Worker's own. Play (retired), Orbit Words (once Rewards: word
//     points, games, missions, its shop and points catalogue) and Orbit
//     Sports write none any more: theirs go, and the NT$ they moved stays in the balance as one entry,
//     `eco:rebase:hub`, so no account's money changes;
//   - none of Securities' markers for points-catalogue vouchers ('stock:xs-');
//   - a Plus month bought with points is a month like any (its 'points' note
//     goes);
//   - no settings that nothing reads (RETIRED_SETTINGS, every app's activity
//     counts `act:<app>` for the old missions, Hub's affinity `aff:vocab`),
//     (looks stay: they're free for everyone since Plus ended);
//   - no fields of older versions (`links`, an entry's `peer`).
// Returns the wallet and what went: { wallet, gone: { entries, money, settings, looks } }.
export const RETIRED_SETTINGS = ['oddsWeeklyLimit', 'orbitFollow', 'bests:vocab', 'hub:cleanup:v1', 'aff:vocab'];
const MONEY_APPS = new Set(['eco', 'stock']);
export function tidyWallet(w, now) {
  const { links, ...rest } = w;
  const gone = { entries: 0, money: 0, settings: 0, looks: 0, apps: 0 };
  const entries = [];
  for (const { peer, ...e } of rest.entries) {
    if (!MONEY_APPS.has(e.app) || e.id.startsWith('stock:xs-')) {
      gone.entries++;
      gone.money += e.amount;
      continue;
    }
    if (e.app === 'eco' && e.kind === 'plus' && e.note === 'points') delete e.note;
    entries.push(e);
  }
  gone.money = Math.round(gone.money * 100) / 100;
  if (gone.money) entries.push({ id: 'eco:rebase:hub', t: now, app: 'eco', kind: 'rebase', amount: gone.money, note: 'hub' });
  const settings = {};
  for (const [k, v] of Object.entries(rest.settings || {})) {
    if (RETIRED_SETTINGS.includes(k) || k.startsWith('act:')) gone.settings++;
    else settings[k] = v;
  }
  // Apps that are gone (Slips' `slip`, Play's): their first/last use.
  const apps = {};
  for (const [k, v] of Object.entries(rest.apps || {})) {
    if (ECO_APPS[k]) apps[k] = v;
    else gone.apps++;
  }
  return { wallet: { ...rest, entries, settings, ...(rest.apps ? { apps } : {}) }, gone };
}

// The panel's sign-in (2026-11-14): the key typed once is traded for a
// signed `adm` token good for ADMIN_SESSION_MS, and only that is kept in the
// browser. The key itself is never stored on orbit.<domain>, where every
// app's script runs; a kept token copied off a phone ends by itself, and a
// new ECO_ADMIN_TOKEN ends every one at once (each names the key it came from).
export const ADMIN_SESSION_MS = 14 * 86_400_000;
const keyTag = async (deps, key) => (await deps.sha256Hex(`adm:${key}`)).slice(0, 16);

export async function handleAdmin({ env, deps, headers, request, ip, body, secret }) {
  const limited = await deps.rateLimitResponse(env, ip, 'eco:admin', ECO_LIMITS.admin, headers, request);
  if (limited) return limited;
  // The owner's token: the Worker's secret ECO_ADMIN_TOKEN (on GitHub, deployed with the rest),
  // or the panel's `adm` token traded for it.
  const token = typeof body.token === 'string' ? body.token : '';
  if (!env.ECO_ADMIN_TOKEN || !token) return deps.errorJson('FORBIDDEN', 403, headers, request);
  secret ??= await tokenSecret(env);
  const isKey = token.length >= 32 && !token.includes('.') && (await deps.sha256Hex(token)) === (await deps.sha256Hex(env.ECO_ADMIN_TOKEN));
  const held = !isKey && token.includes('.') ? await readToken(secret, token, 'adm', deps.now()) : null;
  if (!isKey && !(held && held.h === (await keyTag(deps, env.ECO_ADMIN_TOKEN)))) return deps.errorJson('FORBIDDEN', 403, headers, request);
  // The key traded for a token (only the key itself trades: a token copied
  // away can't make itself new ones).
  if (body.action === 'session') {
    if (!isKey) return deps.errorJson('FORBIDDEN', 403, headers, request);
    if (!secret) return deps.errorJson('ADMIN_NO_SESSION', 503, headers, request);
    const e = deps.now() + ADMIN_SESSION_MS;
    return deps.json({ token: await signToken(secret, { k: 'adm', h: await keyTag(deps, env.ECO_ADMIN_TOKEN), e }), exp: e }, 200, headers);
  }
  // (No passes handed out, Jay 12-09: "all passes go through normal create"; every one is made
  // by its owner on a sign-in screen, eco.js create.)
  if (!deps.fsList || !deps.fsCollections || !deps.fsBatch) return deps.errorJson('ECO_UNKNOWN_OP', 400, headers, request);
  // Getting an account back whose pass was lost: `wallets` lists every pass
  // (a short reference, when it was made and last used, balance, entries),
  // `device-code` { wallet: reference } makes a one-time device code for it
  // (10 minutes), so its owner signs in and sets a new pass.
  if (body.action === 'wallets') return deps.json({ wallets: await walletList(env, deps) }, 200, headers);
  // The panel's other views and tools (adminTools below): an overview,
  // one account in full, money by hand, signing an account out,
  // a never-used pass removed, notices, the sources' health.
  // (The mailbox's and privacy@'s ops looked up here, not copied in: the modules read each other in a circle, and a copy made at the start found them not made yet.)
  const tool = Object.hasOwn(ADMIN_TOOLS, body.action) ? ADMIN_TOOLS[body.action] : Object.hasOwn(boxOps, body.action) ? boxOps[body.action] : Object.hasOwn(privacyOps, body.action) ? privacyOps[body.action] : null;
  if (tool) {
    try {
      const out = await tool({ env, deps, body });
      return out.error ? deps.errorJson(out.error, out.status || 400, headers, request) : deps.json(out, 200, headers);
    } catch (error) {
      return deps.errorJson(error?.message === 'wallet busy, try again' ? 'ECO_BUSY' : 'ADMIN_FAILED', 500, headers, request);
    }
  }
  if (body.action === 'device-code') {
    const ref = typeof body.wallet === 'string' ? body.wallet : '';
    const hits = ref.length >= 6 ? (await deps.fsList(env, WALLET_COLLECTION, 300)).filter(w => w.id.startsWith(ref)) : [];
    if (hits.length !== 1) return deps.errorJson('ECO_PAIR_NOT_FOUND', 404, headers, request);
    const wallet = parseWallet(hits[0].payload);
    const code = deps.generateCode(8);
    const exp = deps.now() + PAIR_MS;
    // (`adm`: the owner's code, never a sign-in's proof: eco.js pairRedeem.)
    await deps.fsWrite(env, PAIR_COLLECTION, code, JSON.stringify({ d: hits[0].id, g: gen(wallet), exp, adm: 1 }));
    return deps.json({ code, exp }, 200, headers);
  }
  // Starting an account over, at its owner's request: `reset` { passcode,
  // keep: [apps] } leaves the pass and the kept apps' data (their settings
  // and inbox too) and makes everything else new: a fresh wallet (the
  // opening money comes with the next sign-in), every other app's data gone,
  // every device signed out (so no device sends its old copy back).
  if (body.action === 'reset') {
    const code = String(body.passcode || '').trim().toUpperCase().replace(/[\s-]/g, '');
    const docId = code ? await passAccount(env, deps, code) : '';
    const w = docId ? await deps.fsGet(env, WALLET_COLLECTION, docId) : { exists: false };
    const wallet = w.exists ? parseWallet(w.payload) : null;
    if (!wallet) return deps.errorJson('SYNC_PASSCODE_NOT_FOUND', 404, headers, request);
    const keep = new Set((Array.isArray(body.keep) ? body.keep : []).filter(a => ECO_APPS[a]));
    const now = deps.now();
    const kept = key => [...keep].some(a => key.startsWith(a) || key === `aff:${a}`);
    const fresh = {
      ...emptyWallet(now),
      v2: now,
      sec: { ...(wallet.sec || {}), gen: gen(wallet) + 1 },
      settings: Object.fromEntries(Object.entries(wallet.settings || {}).filter(([k]) => kept(k) || k === 'lang' || k === 'notify')),
      apps: Object.fromEntries(Object.entries(wallet.apps || {}).filter(([a]) => keep.has(a))),
      inbox: Object.fromEntries(Object.entries(wallet.inbox || {}).filter(([a]) => keep.has(a))),
      // (Its passkeys and recovery email stay, as the pass does: they're how its owner signs in.)
      ...(wallet.passkeys ? { passkeys: wallet.passkeys } : {}),
      ...(wallet.mail ? { mail: wallet.mail } : {}),
      // (And the vault: the kept apps' data and settings are locked under its key. Without it they stayed, unreadable for good.)
      ...(wallet.vault ? { vault: wallet.vault } : {})
    };
    const gone = [];
    for (const [app, { collection }] of Object.entries(ECO_APPS)) {
      if (keep.has(app)) continue;
      await deps.fsDelete(env, collection, docId);
      gone.push(app);
      for (const id of wallet.inbox?.[app] || []) if (id.startsWith(`${docId}-`)) await deps.fsDelete(env, INBOX_COLLECTION, id);
    }
    await deps.fsWrite(env, WALLET_COLLECTION, docId, JSON.stringify(fresh));
    // (Every device is signed out: none is sent its notices until it signs in again, push.js keepDevices.)
    await deps.keepDevices?.(env, docId, []).catch(() => {});
    return deps.json({ reset: true, gone, kept: [...keep], settings: Object.keys(fresh.settings) }, 200, headers);
  }
  const plan = await planClean(env, deps);
  // (The panel's 資料整理: what a clean would take, in kinds, and what the last one did.)
  if (body.action === 'scan') return deps.json({ ...summary(plan), kinds: tidyKinds(plan), stop: tidyStop(plan), last: await keptRead(env, TIDY_LAST) }, 200, headers);
  if (body.action !== 'clean') return deps.errorJson('ECO_UNKNOWN_OP', 400, headers, request);
  const done = await runClean(env, deps, plan);
  // (One by hand, the whole of it, is the last clean too; a clean in parts once its last part is done.)
  if (done.done) await keptPut(env, TIDY_LAST, { at: deps.now(), by: 'hand', kinds: tidyKinds(plan) }, TIDY_KEEP_S);
  return deps.json(done, 200, headers);
}

// A clean, up to PER_CALL writes: what it took ({ deleted, tidied, pushes, left, done }).
export async function runClean(env, deps, plan) {
  let budget = PER_CALL;
  const done = { deleted: 0, tidied: 0 };
  await dropPushes(env, plan.kvDeletes);
  const deletes = plan.deletes.slice(0, budget);
  for (let i = 0; i < deletes.length; i += 500) await deps.fsBatch(env, deletes.slice(i, i + 500).map(([c, id]) => ({ delete: [c, id] })));
  done.deleted = deletes.length;
  budget -= deletes.length;
  const tidy = plan.tidy.slice(0, Math.max(0, budget));
  for (let i = 0; i < tidy.length; i += 200) await deps.fsBatch(env, tidy.slice(i, i + 200).map(t => ({ update: [WALLET_COLLECTION, t.id, JSON.stringify(t.wallet)], updateTime: t.updateTime })));
  done.tidied = tidy.length;
  done.pushes = plan.kvDeletes.length;
  return { ...done, left: plan.deletes.length - done.deleted + plan.tidy.length - done.tidied, done: plan.deletes.length === done.deleted && plan.tidy.length === done.tidied };
}

// ---- 資料整理 by itself (Jay 12-10: "confused… make it automatic or stronger manually") ----
// Every night at 04:52 Taiwan, after the backup (worker.js), the clean the panel's button made: data no
// account owns any more, codes and shares that ended, finders of a passkey or an email an account no longer
// has, notices for gone accounts, collections of retired features, old fields in a wallet. All of it is kept
// 30 days in the store's versions (備份與復原) like any write.
// It stops instead, and says why (the panel's 資料整理 and its alert), when what it would do is not what a
// night leaves: an account it can't read (its app data would be taken for an owner's that's gone), no
// account read at all, or more of an app's data than a few gone accounts would leave.
export const TIDY_LAST = 'tidy:last';
const TIDY_KEEP_S = 40 * 86_400;
// (The most of an app's data taken as left behind in one night: a fifth of it, at least 20.)
const TIDY_MOST = (n) => Math.max(20, Math.ceil(n * 0.2));
// What a clean takes, in kinds a person reads: app data of gone accounts, codes and finders that ended,
// retired collections, unreadable accounts, notices; wallets tidied.
export function tidyKinds(plan) {
  const k = { gone: 0, ended: 0, retired: 0, broken: 0, pushes: plan.kvDeletes?.length || 0, wallets: plan.tidy.length };
  const appColls = new Set([...Object.values(ECO_APPS).map(a => a.collection), NOW_COLLECTION, INBOX_COLLECTION]);
  for (const [c] of plan.deletes) {
    if (c === WALLET_COLLECTION) k.broken++;
    else if (RETIRED_COLLECTIONS.includes(c)) k.retired++;
    else if (appColls.has(c)) k.gone++;
    else k.ended++;
  }
  return k;
}
// Why a night's clean should wait for Jay ('' when it shouldn't).
export function tidyStop(plan) {
  const broken = plan.deletes.filter(([c]) => c === WALLET_COLLECTION).length;
  if (broken) return `${broken} 個帳戶讀不出來`;
  const apps = Object.values(ECO_APPS).map(a => a.collection);
  if (!plan.counts[WALLET_COLLECTION] && apps.some(c => plan.counts[c])) return '沒有讀到任何帳戶';
  for (const c of [...apps, NOW_COLLECTION, INBOX_COLLECTION]) {
    const n = plan.deletes.filter(([x]) => x === c).length;
    if (n > TIDY_MOST(plan.counts[c] || 0)) return `要刪的 App 資料比平常多（${n} 份）`;
  }
  return '';
}
// The night's run (worker.js cron): its plan, then the clean or the reason it waits; kept for the panel.
export async function tidyNightly(env, deps, now = deps.now()) {
  const plan = await planClean(env, deps);
  const kinds = tidyKinds(plan);
  const stop = tidyStop(plan);
  const did = stop ? { stopped: stop } : await runClean(env, deps, plan);
  const out = { at: now, by: 'night', kinds, ...did };
  await keptPut(env, TIDY_LAST, out, TIDY_KEEP_S, { now });
  return out;
}

async function walletList(env, deps) {
  const wallets = await deps.fsList(env, WALLET_COLLECTION, 300);
  return wallets.map(w => {
    const wallet = parseWallet(w.payload);
    const last = lastUsed(wallet);
    return {
      ref: w.id.slice(0, 8),
      // (The name its owner gave it, eco.js passName: what the panel shows and finds it by.)
      name: wallet?.sec?.name || '',
      created: wallet?.created ? new Date(wallet.created).toISOString() : null,
      lastUsed: last ? new Date(last).toISOString() : null,
      apps: appsOf(wallet).map(a => a.app),
      gen: wallet ? gen(wallet) : null,
      passkeys: wallet?.passkeys?.keys?.length || 0,
      mail: Boolean(wallet?.mail),
      priority: Boolean(wallet?.sec?.priority),
      // (Its own Orbit AI quota, ai-allow.js: Jay 12-09, set for certain accounts.)
      ownAi: Boolean(wallet?.sec?.ai),
      updateTime: w.updateTime
    };
  });
}

// Everything a clean would do: { counts, deletes: [[collection, id]], tidy: [{ id, wallet, updateTime }] }.
export async function planClean(env, deps) {
  const now = deps.now();
  const collections = await deps.fsCollections(env);
  const counts = {};
  const deletes = [];
  const wallets = await deps.fsList(env, WALLET_COLLECTION, 300);
  counts[WALLET_COLLECTION] = wallets.length;
  const accounts = new Set(wallets.map(w => w.id));
  const inboxIds = new Set();
  const keyIds = new Set();
  const mailIds = new Set();
  const secret = await tokenSecret(env);
  const tidy = [];
  const retired = { entries: 0, money: 0, settings: 0, looks: 0, apps: 0 };
  for (const w of wallets) {
    const wallet = parseWallet(w.payload);
    if (!wallet) {
      deletes.push([WALLET_COLLECTION, w.id]);
      accounts.delete(w.id);
      continue;
    }
    for (const ids of Object.values(wallet.inbox || {})) for (const id of ids) inboxIds.add(id);
    for (const k of wallet.passkeys?.keys || []) keyIds.add(`${w.id}:${k.id}`);
    if (secret && wallet.mail?.addr) mailIds.add(`${await mailIndexId(secret, wallet.mail.addr)}:${w.id}`);
    const { wallet: next, gone } = tidyWallet(wallet, now);
    if (JSON.stringify(next) === JSON.stringify(wallet)) continue;
    tidy.push({ id: w.id, wallet: next, updateTime: w.updateTime });
    for (const k of ['entries', 'settings', 'looks', 'apps']) retired[k] += gone[k];
    retired.money = Math.round((retired.money + gone.money) * 100) / 100;
  }
  for (const name of collections) {
    if (name === WALLET_COLLECTION) continue;
    const docs = await deps.fsList(env, name, 300, { idsOnly: ![SHARE_COLLECTION, PAIR_COLLECTION, PASSKEY_COLLECTION, MAIL_COLLECTION, MAIL_CODES].includes(name) });
    counts[name] = docs.length;
    if (RETIRED_COLLECTIONS.includes(name)) {
      for (const d of docs) deletes.push([name, d.id]);
      continue;
    }
    if (!keep().has(name)) continue;
    if (Object.values(ECO_APPS).some(a => a.collection === name)) {
      for (const d of docs) if (!accounts.has(d.id)) deletes.push([name, d.id]);
    } else if (name === NOW_COLLECTION) {
      // What was under way for an account that's gone (`<account>_<app or family>`).
      for (const d of docs) if (!accounts.has(d.id.slice(0, d.id.lastIndexOf('_')))) deletes.push([name, d.id]);
    } else if (name === INBOX_COLLECTION) {
      for (const d of docs) if (!inboxIds.has(d.id) || !accounts.has(d.id.split('-')[0])) deletes.push([name, d.id]);
    } else if (name === PASSKEY_COLLECTION) {
      // A passkey's finder whose account no longer has that key.
      for (const d of docs) {
        let v = null;
        try {
          v = JSON.parse(d.payload);
        } catch {}
        if (!keyIds.has(`${v?.d}:${v?.id}`)) deletes.push([name, d.id]);
      }
    } else if (name === MAIL_COLLECTION || name === MAIL_CODES) {
      // An address's finder whose account no longer has it; a code ended over a day ago.
      for (const d of docs) {
        let v = null;
        try {
          v = JSON.parse(d.payload);
        } catch {}
        // (No secret to find them by: every finder kept, none taken for lost.)
        const ok = name === MAIL_COLLECTION ? !secret || mailIds.has(`${d.id}:${v?.d}`) : v?.e > now - 86_400_000;
        if (!ok) deletes.push([name, d.id]);
      }
    } else if (name === SHARE_COLLECTION || name === PAIR_COLLECTION) {
      for (const d of docs) {
        let v = null;
        try {
          v = JSON.parse(d.payload);
        } catch {}
        const ok = v && v.exp > now && (name === PAIR_COLLECTION ? accounts.has(v.d) : accounts.has(v.owner));
        if (!ok) deletes.push([name, d.id]);
      }
    }
  }
  // Notice subscriptions (KV) of accounts that are gone.
  const pushes = await pushRecords(env).catch(() => []);
  counts[PUSH_KV] = pushes.length;
  const kvDeletes = pushes.filter(r => !accounts.has(r.account) || !ECO_APPS[r.app]).map(r => r.key);
  return { collections, counts, deletes, kvDeletes, tidy, retired };
}
const PUSH_KV = '通知訂閱';
async function dropPushes(env, keys) {
  const kv = pushStore(env);
  if (!kv || !keys.length) return;
  // (A list's due time is its own key's: gone with it.)
  for (const k of keys) await kv.delete(k);
}

function summary(plan) {
  const byCollection = {};
  for (const [c] of plan.deletes) byCollection[c] = (byCollection[c] || 0) + 1;
  if (plan.kvDeletes?.length) byCollection[PUSH_KV] = plan.kvDeletes.length;
  return {
    collections: plan.collections,
    counts: plan.counts,
    unknown: plan.collections.filter(c => !keep().has(c) && !RETIRED_COLLECTIONS.includes(c)),
    wouldDelete: byCollection,
    wouldTidyWallets: plan.tidy.length,
    // What the tidy takes out: entries, the NT$ they moved (kept in each
    // balance as `eco:rebase:hub`) and settings.
    wouldRetire: plan.retired
  };
}

// ---- The panel's tools ----------------------------------------------------------------
//
// Every one answers { …data } or { error, status }. An account is named by
// the start of its reference (the first 6+ characters of its id, as the
// panel's table shows it): exactly one must match.
const DAY = 86_400_000;
const MAX_GRANT = 1_000_000;
// Only the apps there are now (ECO_APPS): an old wallet's apps.slip (Slips,
// retired) is never shown or counted; 資料整理 takes it out (tidyWallet).
const appsOf = w => Object.entries(w?.apps || {}).filter(([app]) => ECO_APPS[app]).map(([app, a]) => ({ app, first: a.first || null, last: a.last || null }));
const lastUsed = w => Math.max(0, ...appsOf(w).map(a => a.last || 0));
async function findWallet(env, deps, ref) {
  const r = String(ref || '').trim();
  if (r.length < 6) return null;
  const hits = (await deps.fsList(env, WALLET_COLLECTION, 300)).filter(w => w.id.startsWith(r));
  if (hits.length !== 1) return null;
  const wallet = parseWallet(hits[0].payload);
  return wallet ? { id: hits[0].id, wallet, updateTime: hits[0].updateTime } : null;
}
const notFound = { error: 'ECO_PAIR_NOT_FOUND', status: 404 };
// How many times an account got relief (kit/pay.mjs), and its taxes.
export function creditOf(wallet) {
  return {
    reliefs: (wallet?.entries || []).filter(e => e.app === 'eco' && e.kind === 'relief').length,
    // 政府 (kit/gov.mjs): taxes paid, all time.
    tax: govOf(wallet).paidTotal
  };
}
// The plain words for a push service's answer (sendPush's), the gone one removed.
// Each service by who runs it and what device it means (Jay 11-15: not every
// device is Apple's), and where to look when a notice taken doesn't show.
const PUSH_SERVICES = [
  [/(^|\.)push\.apple\.com$/, 'Apple', 'iPhone、iPad 或 Mac 的 Safari', '請看裝置的「設定 › 通知」裡這個 App 是否允許通知、是否開著專注模式'],
  [/(^|\.)googleapis\.com$/, 'Google', 'Chrome 或 Android', '請看瀏覽器或 Android 的通知權限，以及電腦系統是否允許 Chrome 通知'],
  [/mozilla\.com$/, 'Mozilla', 'Firefox', '請看 Firefox 的網站通知權限，以及電腦系統是否允許 Firefox 通知'],
  [/notify\.windows\.com$/, 'Microsoft', 'Edge（Windows）', '請看 Edge 的網站通知權限，以及 Windows 的「通知」設定']
];
export function pushServiceOf(host) {
  const hit = PUSH_SERVICES.find(([re]) => re.test(String(host || '')));
  return hit ? { who: hit[1], device: hit[2], look: hit[3] } : { who: '推播服務', device: '', look: '請看裝置的通知設定' };
}
export async function pushTestResult(r, host, remove) {
  const { who, device, look } = pushServiceOf(host);
  const by = device ? `${who}（${device}）` : who;
  if (r === 'sent') return { ok: true, result: r, state: 'sent', host, service: who, device, text: `${by}已收下通知。幾秒內沒出現的話，${look}。` };
  if (r === 'gone') {
    await remove();
    return { ok: false, result: r, state: 'gone', host, service: who, device, removed: true, text: `${by}說這個裝置的通知已失效（App 被移除或通知被關掉），已刪除。請本人在裝置上重新開啟通知。` };
  }
  const code = /^failed (\d{3})/.exec(r)?.[1] || '';
  return { ok: false, result: r, state: 'failed', host, service: who, device, status: code ? Number(code) : null, text: code ? `${by}拒絕了（狀態碼 ${code}）。` : `送出失敗（${r}）。` };
}
// Push records in D1 (pushStore): push:<account>:<app> ({ sub, items, last, told }).
async function pushRecords(env, prefix = 'push:') {
  const kv = pushStore(env);
  if (!kv?.list) return [];
  const out = [];
  let cursor;
  for (let i = 0; i < 10; i++) {
    const page = await kv.list({ prefix, cursor, all: true });
    for (const k of page.keys) {
      const rest = k.name.slice(5);
      const cut = rest.lastIndexOf(':');
      // (Only an account's lists, `push:<account>:<app>`: never the switches, nor the Worker's own key pair,
      // `push:vapid`. It was listed as a list of nobody's and 資料整理 deleted it: its copy in D1 only, but
      // with the lists in KV the pair itself, and a new pair matches no device's subscription, 11-17.)
      if (cut < 1 || rest.startsWith('prefs:')) continue;
      out.push({ key: k.name, account: rest.slice(0, cut), app: rest.slice(cut + 1) });
    }
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return out;
}
// The sources the apps lean on, each asked once (public reads only, no keys),
// with what each one feeds.
const HEALTH = [
  ['ESPN', 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard', 'Sports：比分、賽程、球員'],
  ['Kambi', 'https://eu-offering-api.kambicdn.com/offering/v2018/ub/listView/formula_1/all/all/all/competitions.json?lang=en_GB&market=GB', 'Sports：場中比分'],
  ['Polymarket', 'https://gamma-api.polymarket.com/events?limit=1&closed=false', 'Sports：預測市場機率'],
  ['OpenF1', 'https://api.openf1.org/v1/sessions?session_key=latest', 'Sports：F1 賽段、勝率'],
  ['NLSC 地點', 'https://api.nlsc.gov.tw/other/TownVillagePointQuery1/121.5645/25.0341', 'Weather、Transit：所在的鄉鎮'],
  // (Read from the bucket itself: a Worker asking its own workers.dev address gets a 404.)
  // (The sports index: written every night, changed or not, so its date is
  // the last build's; a league's days.json is written only when its days
  // change and read two days old with the builder fine.)
  ['資料（R2）', 'r2:sports/index.json', '所有 App：每晚建好的資料']
];

export const ADMIN_TOOLS = {
  // Jay's mailbox (inbox.js; read at mail.<domain>, site/mail/) and the apps' own errors (app-errors.js).
  ...errorOps,
  // The mailbox's AI (mail-ai.js, Jay 12-09: "my mail agent"): Jay's words in, changes to his draft out,
  // or a reply's words from the thread. Never sends; within the day's `aiMail`.
  async 'box-ai'({ env, deps, body }) {
    const f = FEATURES['mail-write'];
    const set = await mailSettings(env, deps);
    let thread = null;
    if (body.mode === 'reply') {
      const t = await readThread(env, deps, String(body.thread || '').slice(0, 24));
      if (!t) return { error: 'BOX_NOT_FOUND', status: 404 };
      const at = ms => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
      thread = { subject: t.subject, who: t.who?.name || t.who?.addr || '', msgs: t.msgs.filter(m => m.text).slice(-8).map(m => ({ by: m.by === 'me' ? 'me' : 'them', at: at(m.at), text: m.text })) };
    }
    const history = readHistory(body.history);
    const input = f.input({ ask: body.ask, mode: body.mode, form: body.form, boxes: set.boxes, tpls: set.tpl, thread, today: twDay(deps.now()) });
    if (!input) return { error: 'AI_NO_ASK', status: 400 };
    // (信箱 AI switched off in 設定, or the family's AI money a day spent: ai-day.js.)
    if (!(capOf((await readDev(env, deps).catch(() => cleanDev())).aiMail, DEV.aiMail.def) > 0)) return { error: 'AI_OFF', status: 503 };
    if (await aiDayOut(env)) return { error: 'AI_DAY_CAP', status: 429 };
    // (Earlier turns count as Jay's words too: 「日期是 12/20」 said one turn back.)
    input.history = history.filter(h => h.role === 'user').map(h => h.text).join('\n');
    try {
      const { out, model } = await runFeature(env, null, 'mail-write', input, { history });
      return out ? { ...out, model } : { error: 'AI_NOTHING', status: 502 };
    } catch {
      return { error: 'AI_NOTHING', status: 502 };
    }
  },
  // The whole pass at a glance: accounts, who’s active, the money, each
  // app's users, the last 14 days' sign-ups and last uses.
  // The family at a glance, by Pass and use (Jay 12-09: "stop using virtual money as base for pass";
  // Securities' money is in its own sheet, `money`).
  async overview({ env, deps }) {
    const now = deps.now();
    const list = (await deps.fsList(env, WALLET_COLLECTION, 300)).map(w => ({ id: w.id, w: parseWallet(w.payload) })).filter(x => x.w);
    const active = ms => list.filter(x => now - lastUsed(x.w) < ms).length;
    const apps = {};
    for (const x of list)
      for (const a of appsOf(x.w)) {
        apps[a.app] ||= { users: 0, week: 0 };
        apps[a.app].users++;
        if (now - (a.last || 0) < 7 * DAY) apps[a.app].week++;
      }
    const day = t => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
    const days = Array.from({ length: 14 }, (_, i) => day(now - (13 - i) * DAY));
    const byDay = f => days.map(d => list.filter(x => f(x.w) && day(f(x.w)) === d).length);
    const rows = list.map(x => ({ ref: x.id.slice(0, 8), name: x.w.sec?.name || '', created: x.w.created || 0, last: lastUsed(x.w), apps: appsOf(x.w).map(a => a.app), ownAi: Boolean(x.w.sec?.ai) }));
    return {
      at: now,
      accounts: list.length,
      used: list.filter(x => lastUsed(x.w)).length,
      active: { day: active(DAY), week: active(7 * DAY), month: active(30 * DAY) },
      newWeek: list.filter(x => now - (x.w.created || 0) < 7 * DAY).length,
      // The Pass itself: its own AI quota, a passkey, a verified email.
      pass: { ownAi: rows.filter(r => r.ownAi).length, passkey: list.filter(x => x.w.passkeys?.keys?.length).length, mail: list.filter(x => x.w.mail).length },
      apps,
      days,
      signups: byDay(w => w.created || 0),
      lastSeen: byDay(lastUsed),
      recent: rows.filter(r => r.last).sort((a, b) => b.last - a.last).slice(0, 5),
      newest: [...rows].sort((a, b) => b.created - a.created).slice(0, 5)
    };
  },
  // One account in full: its apps, money, settings, the last records, its notices.
  async wallet({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const { id, wallet } = hit;
    const now = deps.now();
    const pushes = (await pushRecords(env, `push:${id}:`).catch(() => [])).map(r => r.app).filter(a => ECO_APPS[a]);
    return {
      ref: id.slice(0, 8),
      name: wallet.sec?.name || '',
      created: wallet.created || null,
      lastUsed: lastUsed(wallet) || null,
      gen: gen(wallet),
      balance: poolBalance(wallet),
      apps: appsOf(wallet),
      entries: wallet.entries.length,
      recent: [...wallet.entries].sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 200).map(e => ({ id: e.id, t: e.t, app: e.app, kind: e.kind, amount: e.amount, note: e.note || '', undone: wallet.entries.some(x => x.id === `eco:undo:${e.id}`) })),
      snaps: Object.fromEntries(Object.entries(wallet.snap || {}).map(([k, v]) => [k, typeof v?.cash === 'number' ? v.cash : null])),
      settings: Object.keys(wallet.settings || {}).sort(),
      inbox: Object.fromEntries(Object.entries(wallet.inbox || {}).map(([k, v]) => [k, v.length])),
      pushes,
      passkeys: passkeySummary(wallet),
      mail: mailSummary(wallet),
      // (Its 聯絡 Orbit conversations, for the account's 紀錄: when, what about, where each stands; never their words.)
      cases: (await accountThreads(env, deps, id).catch(() => [])).map(t => ({ id: t.id, at: t.at, subject: t.subject, kind: t.kind, state: t.state })),
      priority: Boolean(wallet.sec?.priority),
      gift: Boolean(wallet.gift),
      // (Orbit AI 額度, ai-allow.js: the rule in force and what's used of it; `own`, the account's own rule.)
      ai: { ...(await allowanceOf(env, deps, id, wallet, now).catch(() => null)), own: wallet.sec?.ai || null },
      ...creditOf(wallet),
      gov: govOf(wallet)
    };
  },
  // The door (door.js): the people in now, the line, the state and the most
  // at once; the priority passes.
  async door({ env, deps }) {
    const [now, list] = await Promise.all([doorReport(env).catch(() => null), deps.fsList(env, WALLET_COLLECTION, 300)]);
    const priority = list
      .map(w => ({ id: w.id, w: parseWallet(w.payload) }))
      .filter(x => x.w?.sec?.priority)
      .map(x => ({ ref: x.id.slice(0, 8), last: lastUsed(x.w) || null }));
    return { door: now, priority };
  },
  async 'door-set'({ env, body }) {
    const out = await doorSet(env, body.max);
    return out ? { door: out } : { error: 'ADMIN_NO_DOOR', status: 503 };
  },
  // A pass made priority, or not: never held to a per-session limit, always
  // let in (from its next session, within 2 minutes).
  async priority({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const on = Boolean(body.on);
    const res = await updateWallet(env, deps, hit.id, w => {
      const sec = { ...(w.sec || {}) };
      if (on) sec.priority = true;
      else delete sec.priority;
      return { ...w, sec };
    });
    return { ok: true, priority: Boolean(res?.wallet?.sec?.priority) };
  },
  // Orbit AI 額度 (ai-allow.js, Jay 11-14): every account's rule as set (or none: the
  // built-in one), the built-in one, and how many accounts have their own; `today`: the
  // free AI a day by the money left (ai-allow.js publicDay).
  async 'ai-allow'({ env, deps }) {
    forgetAllow();
    forgetMoney();
    const rules = await allRules(env, deps, deps.now());
    const own = env.STORE?.prepare
      ? await env.STORE.prepare("SELECT COUNT(*) AS n FROM docs WHERE coll = ?1 AND json_extract(payload, '$.sec.ai') IS NOT NULL").bind(WALLET_COLLECTION).first().then(r => Number(r?.n) || 0).catch(() => 0)
      : 0;
    return { all: rules.all || null, default: AI_DEFAULT, own, today: await publicToday(env, deps), day: await aiDayNow(env).catch(() => null) };
  },
  // Every account's rule (`rule` null: back to the built-in one).
  async 'ai-allow-set'({ env, deps, body }) {
    const rule = body.rule == null ? null : cleanRule(body.rule, deps.now());
    if (body.rule != null && !rule) return { error: 'ADMIN_BAD_AMOUNT', status: 400 };
    return { ok: true, all: (await setAllRule(env, deps, rule)).all || null };
  },
  // One account's own rule (`rule` null: every account's again). Holds from its next ask.
  async 'ai-grant'({ env, deps, body }) {
    const rule = body.rule == null ? null : cleanRule(body.rule, deps.now());
    if (body.rule != null && !rule) return { error: 'ADMIN_BAD_AMOUNT', status: 400 };
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const res = await updateWallet(env, deps, hit.id, w => {
      const sec = { ...(w.sec || {}) };
      if (rule) sec.ai = rule;
      else delete sec.ai;
      return { ...w, sec };
    });
    return { ok: true, ai: await allowanceOf(env, deps, hit.id, res.wallet).catch(() => null) };
  },
  // Every account there is now: this rule as each one's own (an account made later follows
  // every account's), or each one's own taken off (`rule` null).
  async 'ai-grant-all'({ env, deps, body }) {
    const rule = body.rule == null ? null : cleanRule(body.rule, deps.now());
    if (body.rule != null && !rule) return { error: 'ADMIN_BAD_AMOUNT', status: 400 };
    return { ok: true, ...(await grantAll(env, deps, rule)) };
  },
  // Money by hand (a correction, a prize): an 'eco' entry, kind 'admin', with its reason.
  async grant({ env, deps, body }) {
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const note = String(body.note || '').trim().slice(0, 60);
    if (!Number.isFinite(amount) || !amount || Math.abs(amount) > MAX_GRANT || !note) return { error: 'ADMIN_BAD_AMOUNT', status: 400 };
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const now = deps.now();
    const entry = { id: `eco:admin:${now}`, t: now, app: 'eco', kind: 'admin', amount, note };
    const res = await updateWallet(env, deps, hit.id, w => ({ ...w, entries: [...w.entries, entry] }));
    return { ok: true, entry, balance: poolBalance(res.wallet) };
  },
  // Every device signed out (the pass still works: they sign in again).
  async signout({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const res = await updateWallet(env, deps, hit.id, w => ({ ...w, sec: { ...(w.sec || {}), gen: gen(w) + 1 }, live: null }));
    // (…and sent none of its notices until it signs in again: a lost phone showed them on, push.js keepDevices.)
    await deps.keepDevices?.(env, hit.id, []).catch(() => {});
    return { ok: true, gen: gen(res.wallet) };
  },
  // One passkey taken off (a lost phone): the pass and its other keys still sign in.
  async 'passkey-remove'({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    if (!(hit.wallet.passkeys?.keys || []).some(k => k.id === body.id)) return { error: 'ECO_PASSKEY_UNKNOWN', status: 404 };
    const res = await removePasskey(env, deps, hit.id, body.id);
    return { ok: true, passkeys: passkeySummary(res?.wallet) };
  },
  // A pass handed out and never used, taken back (its code stops working).
  async remove({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    if (lastUsed(hit.wallet) || hit.wallet.entries.some(e => e.app !== 'eco' || e.kind !== 'start')) return { error: 'ADMIN_IN_USE', status: 409 };
    await deleteAccount(env, deps, hit.id, { retire: true });
    return { ok: true };
  },
  // Notices: who's subscribed, per app, and what's waiting to be sent.
  async pushes({ env, deps }) {
    const records = await pushRecords(env);
    const kv = pushStore(env);
    const due = kv?.list ? Object.fromEntries(await dueLists(kv)) : {};
    // A subscription outlives an account removed some other way (it keeps
    // 60 days in KV): those are shown apart and 整理 takes them.
    const accounts = new Set((await deps.fsList(env, WALLET_COLLECTION, 300)).map(w => w.id));
    const live = records.filter(r => accounts.has(r.account) && ECO_APPS[r.app]);
    const apps = {};
    for (const r of live) apps[r.app] = (apps[r.app] || 0) + 1;
    const next = Object.values(due).filter(Number.isFinite).sort((a, b) => a - b);
    const list = await Promise.all(
      records.slice(0, 50).map(async r => {
        const v = kv ? await kv.get(r.key, 'json').catch(() => null) : null;
        return { ref: r.account.slice(0, 8), app: r.app, exists: accounts.has(r.account), items: v?.items?.length || 0, last: v?.last || null };
      })
    );
    return { records: live.length, accounts: new Set(live.map(r => r.account)).size, orphans: records.length - live.length, apps, list, due: next.length, next: next[0] || null };
  },
  // A test notice to one account's device for one app. Answers per subscription:
  // state 'none' (nothing saved), 'sent' (taken by the push service: Apple's
  // for an iPhone, Google's for Chrome, pushServiceOf), 'gone' (404/410: removed) or 'failed'
  // (its status code).
  async 'push-test'({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const kv = pushStore(env);
    // One app asked for, or every app this account has a subscription for. Each is its own answer:
    // an Orbit's apps share one phone endpoint, but each has its own record, name and tag.
    const asked = String(body.app || '');
    const apps = asked ? [asked] : (kv ? await pushRecords(env, `push:${hit.id}:`).catch(() => []) : []).map(r => r.app);
    const results = [];
    // Every device's (push.js subsOf): one answer each, named by the device and the home-screen app on it.
    for (const app of apps) {
      const key = `push:${hit.id}:${app}`;
      const record = kv ? await kv.get(key, 'json').catch(() => null) : null;
      const name = BRANDS[app]?.short || app;
      const subs = subsOf(record);
      if (!subs.length) {
        results.push({ app, name, error: 'ADMIN_NO_PUSH', status: 404, state: 'none', text: `這個帳戶在 ${name} 沒有訂閱通知。` });
        continue;
      }
      const gone = [];
      for (const sub of subs) {
        const host = (() => {
          try {
            return new URL(sub.endpoint).host;
          } catch {
            return '';
          }
        })();
        const message = decorate(app, sub, { title: 'Orbit 測試通知', body: '這是管理頁送出的測試通知，收到代表通知正常。', tag: `test:${deps.now()}` });
        const r = String(await sendPush(env, sub, message).catch(e => `failed ${String(e?.message || e).slice(0, 120)}`));
        const done = await pushTestResult(r, host, async () => void gone.push(sub.endpoint));
        const via = sub.via === 'orbit' ? 'orbit' : 'app';
        const where = `${sub.dev || pushServiceOf(host).device || '裝置'}・${via === 'orbit' ? '在 Orbit 裡' : `${name} 自己的 App`}`;
        results.push({ ...done, app, name, dev: sub.dev || '', via, where, endpoint: sub.endpoint, title: message.title, tag: message.tag });
      }
      if (gone.length) {
        const left = subs.filter(x => !gone.includes(x.endpoint));
        if (!left.length) await kv.delete(key).catch(() => {});
        else await kv.put(key, JSON.stringify({ ...record, sub: undefined, via: undefined, o: undefined, subs: left }), { expirationTtl: 60 * 86_400, metadata: { due: record.items?.length ? record.items[0].at : 0 } }).catch(() => {});
      }
    }
    // The endpoint is shared when two apps go to the same address (an Orbit's one worker).
    for (const r of results) r.shared = Boolean(r.endpoint) && results.filter(x => x.endpoint === r.endpoint).length > 1;
    for (const r of results) delete r.endpoint;
    if (asked && results.length === 1) return results[0];
    if (!results.length) return { error: 'ADMIN_NO_PUSH', status: 404, state: 'none', apps: [], text: '這個帳戶沒有任何 App 訂閱通知。' };
    return { ok: results.every(r => r.ok), apps: results, state: results.every(r => r.state === 'sent') ? 'sent' : 'mixed', text: results.map(r => `${r.name}${r.where ? `（${r.where}）` : ''}：${r.text}`).join('\n') };
  },
  // An account gone for good, used or not, at its owner's request or the
  // owner's call: its wallet, every app's data, its inbox, the share keys it
  // made, device codes for it, and its notices (push records, switches, the
  // due list). `confirm` must be the account's full 8-character reference.
  async delete({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    if (String(body.confirm || '').trim() !== hit.id.slice(0, 8)) return { error: 'ADMIN_CONFIRM', status: 400 };
    const balance = poolBalance(hit.wallet);
    // (Its notices go with the account, eco.js deleteAccount: counted first, for the panel's line.)
    const kv = pushStore(env);
    const pushes = kv ? (await pushRecords(env, `push:${hit.id}:`).catch(() => [])).length : 0;
    await deleteAccount(env, deps, hit.id, { retire: true });
    let shares = 0;
    for (const name of [SHARE_COLLECTION, PAIR_COLLECTION]) {
      for (const d of await deps.fsList(env, name, 300).catch(() => [])) {
        let v = null;
        try {
          v = JSON.parse(d.payload);
        } catch {}
        if (v && (v.owner === hit.id || v.d === hit.id)) {
          await deps.fsDelete(env, name, d.id);
          shares++;
        }
      }
    }
    if (kv) {
      // (Under a store without the Worker's own hooks, a test's: taken off here.)
      for (const r of await pushRecords(env, `push:${hit.id}:`).catch(() => [])) await kv.delete(r.key);
      await kv.delete(`push:prefs:${hit.id}`).catch(() => {});
    }
    return { ok: true, ref: hit.id.slice(0, 8), balance, apps: appsOf(hit.wallet).map(a => a.app), shares, pushes };
  },
  // The account behind a Orbit Pass someone read out (its reference).
  async find({ env, deps, body }) {
    const code = String(body.passcode || '').trim().toUpperCase().replace(/[\s-]/g, '');
    if (code.length < 6) return { error: 'SYNC_PASSCODE_NOT_FOUND', status: 404 };
    const id = await passAccount(env, deps, code);
    if (!id) return { error: 'SYNC_PASSCODE_NOT_FOUND', status: 404 };
    return { ref: id.slice(0, 8) };
  },
  // One record undone: an 'admin' entry of the opposite amount, once.
  async undo({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const target = hit.wallet.entries.find(e => e.id === body.entry);
    if (!target || !target.amount) return { error: 'ADMIN_NO_ENTRY', status: 404 };
    const id = `eco:undo:${target.id}`;
    if (hit.wallet.entries.some(e => e.id === id)) return { error: 'ADMIN_DONE_ALREADY', status: 409 };
    const now = deps.now();
    const entry = { id, t: now, app: 'eco', kind: 'admin', amount: -target.amount, note: `撤銷 ${target.app}:${target.kind}`.slice(0, 60) };
    const res = await updateWallet(env, deps, hit.id, w => (w.entries.some(e => e.id === id) ? w : { ...w, entries: [...w.entries, entry] }));
    return { ok: true, entry, balance: poolBalance(res.wallet) };
  },
  // One app's data for an account gone (its inbox too), every device signed
  // out so none sends its old copy back. The wallet and its money stay.
  async 'clear-app'({ env, deps, body }) {
    const app = String(body.app || '');
    if (!ECO_APPS[app]) return { error: 'ADMIN_NO_APP', status: 400 };
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    for (const id of hit.wallet.inbox?.[app] || []) if (id.startsWith(`${hit.id}-`)) await deps.fsDelete(env, INBOX_COLLECTION, id);
    await deps.fsDelete(env, ECO_APPS[app].collection, hit.id);
    const res = await updateWallet(env, deps, hit.id, w => {
      const apps = { ...(w.apps || {}) };
      const inbox = { ...(w.inbox || {}) };
      delete apps[app];
      delete inbox[app];
      const settings = Object.fromEntries(Object.entries(w.settings || {}).filter(([k]) => !k.startsWith(app) && k !== `aff:${app}`));
      return { ...w, apps, inbox, settings, sec: { ...(w.sec || {}), gen: gen(w) + 1 }, live: null };
    });
    // (The notices it had waiting go with it, and no device is sent the account's others until it signs in again: push.js keepDevices.)
    await deps.keepDevices?.(env, hit.id, []).catch(() => {});
    return { ok: true, apps: appsOf(res.wallet).map(a => a.app) };
  },
  // Everything stored for an account, as it's stored (a copy to keep or to
  // hand its owner): the wallet and each app's document.
  async export({ env, deps, body }) {
    const hit = await findWallet(env, deps, body.wallet);
    if (!hit) return notFound;
    const apps = {};
    for (const [app, { collection }] of Object.entries(ECO_APPS)) {
      const d = await deps.fsGet(env, collection, hit.id);
      if (!d.exists) continue;
      try {
        apps[app] = JSON.parse(d.payload);
      } catch {
        apps[app] = d.payload;
      }
    }
    // (Never the vault's recovery copy, even wrapped: only that there is one, Jay 11-15.)
    return { ref: hit.id.slice(0, 8), at: deps.now(), wallet: { ...hit.wallet, ...(hit.wallet.vault ? { vault: publicVault(hit.wallet.vault) } : {}) }, apps };
  },
  // A notice to everyone subscribed in an app (or every app): a news item
  // or a heads-up. Answers how many it reached.
  async broadcast({ env, deps, body }) {
    const title = String(body.title || '').trim().slice(0, 60);
    const text = String(body.body || '').trim().slice(0, 200);
    const app = String(body.app || 'all');
    if (!title || !text) return { error: 'ADMIN_BAD_NOTICE', status: 400 };
    const kv = pushStore(env);
    if (!kv) return { error: 'ADMIN_NO_PUSH', status: 404 };
    const records = (await pushRecords(env)).filter(r => app === 'all' || r.app === app).slice(0, 500);
    const out = { sent: 0, failed: 0, gone: 0 };
    const tag = `admin:${deps.now()}`;
    // Each device once: an Orbit's apps share the phone's one address, a list an app (所有 App rang it once an app, 11-17).
    const asked = new Map();
    const once = x => {
      if (!asked.has(x.endpoint))
        asked.set(
          x.endpoint,
          sendPush(env, x, { title, body: text, tag })
            .then(String, e => String(e?.message || e))
            .then(res => (out[res === 'sent' ? 'sent' : res === 'gone' ? 'gone' : 'failed']++, res))
        );
      return asked.get(x.endpoint);
    };
    for (let i = 0; i < records.length; i += 20)
      await Promise.all(
        records.slice(i, i + 20).map(async r => {
          const rec = await kv.get(r.key, 'json').catch(() => null);
          const subs = subsOf(rec);
          if (!subs.length) return;
          const answers = await Promise.all(subs.map(once));
          if (answers.every(res => res === 'gone')) await kv.delete(r.key).catch(() => {});
        })
      );
    return { ok: true, asked: records.length, ...out };
  },
  // What the Worker uses of what it's allowed: Google (Transit's month,
  // Weather's day, Gemini's day), TDX this Taiwan month, each AI feature's day.
  async usage({ env, deps }) {
    const now = deps.now();
    const transit = await transitUsage(env, now).catch(() => ({}));
    const weatherCalls = env.RATE_LIMIT_KV ? Number(await env.RATE_LIMIT_KV.get(`weather:google:${twDate(now)}`).catch(() => 0)) || 0 : null;
    // TDX by Taiwan's day ({ day: { basic, advanced, calls, kb, points, book } }), this Taiwan month only
    // (it starts again on the 1st): the advanced with the planner's, kb the bytes TDX sent (as read);
    // a day the meter counted short TDX's own numbers (TDX_BOOK, `book`).
    const tdx = await tdxUse(env, now).catch(() => ({}));
    const days = {};
    for (const [k, n] of Object.entries(tdx)) {
      const m = /^tdx:(v?)([bam]):(\d{4}-\d{2}-\d{2})$/.exec(k);
      if (!m) continue;
      const d = (days[m[3]] ||= { basic: 0, advanced: 0, kb: 0 });
      if (m[1]) d.kb += n / 1024;
      else d[m[2] === 'b' ? 'basic' : 'advanced'] += n;
    }
    for (const [day, d] of Object.entries(days)) Object.assign(d, { calls: d.basic + d.advanced, kb: Math.round(d.kb), points: tdxPoints(Object.fromEntries(Object.entries(tdx).filter(([k]) => k.endsWith(day))), now, {}).month });
    const today = twDate(now);
    for (const [day, b] of Object.entries(TDX_BOOK)) if (day.slice(0, 7) === today.slice(0, 7) && day <= today) days[day] = { basic: 0, advanced: 0, ...days[day], calls: b.calls, kb: b.kb, points: b.points, book: true };
    const total = Object.values(days).reduce((a, d) => a + d.calls, 0);
    const pts = tdxPoints(tdx, now);
    // (Ours of them: our tools' (the dev door), the showcase demo's and the builders', counted apart since 2026-11-06.)
    const oursOf = async prefix => tdxPoints(await tdxUse(env, now, prefix).catch(() => ({})), now, {}).month;
    const [devPoints, showPoints, buildPoints] = await Promise.all([oursOf('dev:'), oursOf('show:'), oursOf('build:')]);
    const tw = new Date(now + 8 * 3_600_000);
    // (When TDX starts the next month: 00:00 on the 1st in Taiwan.)
    const resets = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth() + 1, 1) - 8 * 3_600_000;
    // Each paid AI feature's calls today and the six days before (Taiwan's): an app's taps on or off, a shared feature's ceiling (kit DEV `ai*`, 0 = paused);
    // each model on Google's own day (Pacific), when that day ends.
    const dev = await readDev(env, deps).catch(() => cleanDev());
    const use = await aiUse(env, now).catch(() => null);
    const ai = Object.entries(DEV)
      .filter(([, d]) => d.ai)
      .map(([key, d]) => ({ key, ...(typeof d.def === 'boolean' ? { tap: true, on: capOf(dev[key], d.def) > 0, cap: null } : { cap: dev[key] }), days: (use?.week || []).map(day => d.ai.reduce((n, f) => n + (use.byFeature[f]?.[day] || 0), 0)) }));
    return {
      at: now,
      tdx: { days, points: pts.month, devPoints, showPoints, buildPoints, today: pts.today, guard: tdxGuard(pts, now), plan: { ...TDX_POINTS, month: tdxPlan(now).month }, total, resets },
      ai,
      aiDay: await aiDayNow(env, now).catch(() => null),
      google: use ? { day: use.googleDay, resets: use.googleResets, models: use.google } : null,
      // (The meter keeps errors too: the panel's 錯誤, not Transit's. Each
      // count's share spent by our tools and the showcase's demo beside it.)
      transit: Object.fromEntries(Object.entries(transit).filter(([k]) => !/^(tdx|gem[df]?|err|dev|show)(:|$)/.test(k)).map(([k, n]) => [k, { used: n, cap: TRANSIT_CAPS[k] ?? null, dev: transit[`dev:${k}`] || 0, show: transit[`show:${k}`] || 0 }])),
      weather: { googleToday: weatherCalls, ...(await googleToday(env, now).then(m => ({ cap: m.cap, monthBefore: m.before, monthCap: GOOGLE_MONTH_CALLS })).catch(() => ({ cap: null }))) }
    };
  },
  // The sources the apps read, each asked once: answered, how fast.
  // The AI tab: each provider's money left (the balance typed, less the
  // calls since), this month's spend by feature and model, each feature's
  // speed and health, and its cap (DEV ai*). From gemini_call (70 days).
  async ai({ env, deps }) {
    const now = deps.now();
    const saved = await aiMoneyDoc(env, deps, now);
    const since = Math.min(now - 35 * 86_400_000, ...PROVIDERS.map(p => saved[p]?.at || now));
    const calls = await callsSince(env, Math.max(since, now - 70 * 86_400_000)).catch(() => []);
    const monthStart = Date.parse(`${new Date(now + 8 * 3_600_000).toISOString().slice(0, 7)}-01T00:00:00+08:00`);
    const month = spendOf(calls.filter(c => c.at >= monthStart));
    const week = calls.filter(c => c.at >= now - 7 * 86_400_000);
    const first = Object.fromEntries(Object.entries(FEATURES).map(([k, f]) => [k, MODELS[f.models[0]] || f.models[0]]));
    const dev = await readDev(env, deps).catch(() => cleanDev());
    const caps = Object.fromEntries(Object.entries(DEV).filter(([, d]) => d.ai).map(([k]) => [k, dev[k]]));
    return { at: now, rate: saved.rate || 32, rateAt: saved.rateAt || null, money: moneyLeft(saved, calls, now), day: await aiDayNow(env, now).catch(() => null), month, health: healthOf(week, first, now), features: Object.fromEntries(Object.entries(FEATURES).map(([k, f]) => [k, { app: f.app || null, tap: !!f.tap, shared: !!f.shared, models: f.models.map(m => MODELS[m] || m) }])), caps };
  },
  // A provider's balance as read off its own page: from now, its calls' cost is taken off it.
  // Claude and GPT in US$ (`usd`), Gemini in NT$ (`twd`: Google's page shows only NT$, Jay 12-09).
  // (US$ → NT$ is the day's market rate, kept by aiMoneyDoc: never typed, Jay 12-09.)
  async 'ai-set'({ env, deps, body }) {
    const prov = String(body.provider || '');
    const twd = body.twd != null;
    const amount = Number(twd ? body.twd : body.usd);
    if (!PROVIDERS.includes(prov) || !Number.isFinite(amount) || amount < 0 || amount > (twd ? 3e7 : 1e6)) return { error: 'ADMIN_BAD_AMOUNT' };
    const doc = await deps.fsGet(env, CONFIG_COLLECTION, 'ai-money').catch(() => ({ exists: false }));
    let saved = {};
    try {
      if (doc.exists) saved = JSON.parse(doc.payload);
    } catch {}
    saved[prov] = twd ? { twd: amount, at: deps.now() } : { usd: amount, at: deps.now() };
    await deps.fsWrite(env, CONFIG_COLLECTION, 'ai-money', JSON.stringify(saved));
    return saved;
  },
  // The developer settings: as they are, and saved (each in range).
  // (The owner's own numbers to edit, `base`; the ones in use beside them.)
  async config({ env, deps }) {
    const doc = await readDevDoc(env, deps);
    return { ...doc.base, at: doc.now.at, now: doc.now, auto: doc.auto };
  },
  async 'config-set'({ env, deps, body }) {
    const base = cleanDev(body.config || {});
    const p = base.autoScale ? await capacityNow(env, deps, base).catch(() => null) : null;
    const next = await writeDev(env, deps, base, p);
    return { ...base, at: next.at, now: { ...cleanDev(next), at: next.at }, auto: next.auto };
  },
  // People and the plans (capacity.js), and the bill (guard.js): the panel's 容量.
  async capacity({ env, deps }) {
    const doc = await readDevDoc(env, deps);
    return capacityNow(env, deps, doc.base, doc.now);
  },
  // Orbit's money as a whole (money.js): what the system gave, what Orbit
  // earned and what players made, by market, live accounts and deleted ones.
  async money({ env, deps }) {
    const wallets = (await deps.fsList(env, WALLET_COLLECTION, 300)).map(w => parseWallet(w.payload)).filter(Boolean);
    let live = {};
    for (const w of wallets) live = addSides(live, sidesOf(w));
    const doc = await deps.fsGet(env, ...LEDGER).catch(() => ({ exists: false }));
    let retired = null;
    try {
      retired = doc.exists ? JSON.parse(doc.payload) : null;
    } catch {}
    return { at: deps.now(), live, retired };
  },
  // The proxy watching itself (ops.js): the bill and its pace, every cron
  // job's heartbeat, the store, R2's folders, which secrets are set.
  async system({ env, deps }) {
    return systemReport(env, deps);
  },
  // Who hears of the bill (ops.js tellOwner): an account, found by its id or its pass.
  async 'alerts-set'({ env, deps, body }) {
    let account = String(body.account || '').trim();
    const code = String(body.passcode || '').trim().toUpperCase().replace(/[\s-]/g, '');
    if (code) account = await passAccount(env, deps, code);
    if (code && !account) return { error: 'SYNC_PASSCODE_NOT_FOUND', status: 404 };
    if (account && !(await deps.fsGet(env, WALLET_COLLECTION, account).catch(() => null))?.exists) return { error: 'SYNC_PASSCODE_NOT_FOUND', status: 404 };
    await deps.fsWrite(env, ...OPS_DOC, JSON.stringify({ alertAccount: account, at: deps.now() }));
    return { alertAccount: account ? account.slice(0, 8) : '' };
  },
  // A notice to that account now, to see it arrive.
  async 'alert-test'({ env, deps }) {
    const account = await alertAccount(env, deps);
    if (!account) return { told: 'no account set' };
    const told = await tell(env, account, lang => ({ title: lang === 'en' ? 'Orbit admin: a test notice' : 'Orbit 管理：測試通知', body: lang === 'en' ? 'Bill alerts arrive here.' : '帳單警示會送到這裡。', tag: 'ops:test', kind: 'bill', url: `${SITE}/admin/` }));
    return { told };
  },
  // ---- 郵件 (mail.js, mail-alerts.js): the alert mails' address and switches ----
  async mail({ env, deps }) {
    const [settings, counts, log, alerts] = await Promise.all([mailSettings(env, deps), sentCounts(env, deps.now()), mailLog(env), alertState(env)]);
    return { settings, counts: { ...counts, dayMax: RESEND_DAY, monthMax: RESEND_MONTH }, log: log.slice(0, 15), alerts, cloudflare: !!env.MAIL, resend: !!env.RESEND_API_KEY, maxTo: MAX_TO };
  },
  async 'mail-set'({ env, deps, body }) {
    return setMailSettings(env, deps, body);
  },
  // A test alert mail to the address set (or the one typed).
  async 'mail-test'({ env, deps, body }) {
    const to = String(body.to || '').trim().toLowerCase() || (await mailSettings(env, deps)).to;
    if (!isAddress(to)) return { error: 'MAIL_BAD_ADDRESS', status: 400 };
    try {
      return { sent: await sendMail(env, { to, ...alertMail({ test: true, issues: [{ tone: 'warn', title: '範例：Claude 的預付餘額剩 22%', detail: '約 US$1.10，照最近 7 天的速度約 9 天用完。', go: 'usage' }] }), from: { name: 'Orbit 警示', user: 'alerts' }, kind: 'test' }, { now: deps.now() }), to };
    } catch (e) {
      return { failed: e.why || String(e?.message || e), needsResend: !!e.needsResend, to };
    }
  },
  // What the alert mails would say now (every check; nothing mailed).
  async 'mail-check'({ env, deps }) {
    return { issues: await gather(env, deps, ['fast', 'mid', 'slow']) };
  },
  // (寫信 is the mailbox's now: inbox.js `box-new`, site/mail/.)
  // One tiny Gemini call through the relay.
  async 'gemini-check'({ env, deps }) {
    return deps.geminiCheck ? deps.geminiCheck(env) : { ok: false, error: 'not here' };
  },
  // A builder now, whatever the pace (builders/run.js).
  async build({ env, deps, body }) {
    const job = String(body.job || '');
    if (!['watch', 'watch-full', 'cutouts', 'buses', 'asia', 'cpbl', 'sports', 'photos', 'winprob', 'news'].includes(job)) return { error: 'ECO_UNKNOWN_OP', status: 400 };
    return deps.build(env, job);
  },
  // 使用: how the apps are used, the last 35 days' counts (usage.js; no id in them).
  async use({ env, deps, body }) {
    return readUsage(env, { days: Number(body.days) || 35, now: deps.now() });
  },
  // 外部來源: each outside source's last 7 days as the proxy and phones
  // counted them (sources.js), with the ages of what's built from them: the
  // cron jobs' heartbeats, R2's files, Orbit Law's nightly parts. The panel
  // puts them together with kit/sources.mjs and the usage (額度).
  // (`days`: the last days' counts, 7 unless asked; the alert mails read 1, mail-alerts.js.)
  async sources({ env, deps, body = {} }) {
    const now = deps.now();
    const files = [...new Set(SOURCES.map(s => s.fresh?.r2).filter(Boolean))];
    const [rows, jobs, heads, law] = await Promise.all([
      readSources(env, now, Math.min(7, Math.max(1, Number(body.days) || 7))).catch(e => ({ error: String(e?.message || e).slice(0, 160) })),
      beats(env).catch(() => []),
      Promise.all(files.map(f => (env.DATA ? env.DATA.head(f).catch(() => null) : null))),
      lawFetch(`${LAW_DATA}status.json`, { signal: AbortSignal.timeout(5000) })
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null)
    ]);
    return {
      at: now,
      rows,
      jobs: Object.fromEntries((Array.isArray(jobs) ? jobs : []).map(b => [b.job, { at: b.at, ok: b.ok, okAt: b.okAt, fails: b.fails, note: b.note }])),
      files: Object.fromEntries(files.map((f, i) => [f, heads[i]?.uploaded ? new Date(heads[i].uploaded).getTime() : 0])),
      law: law?.parts || null
    };
  },
  async health({ env } = {}) {
    const one = async ([name, url, use]) => {
      const t = Date.now();
      if (url.startsWith('r2:')) {
        // The file there and when it was last built (late past two days).
        const obj = await env?.DATA?.head(url.slice(3)).catch(() => null);
        const built = obj?.uploaded ? new Date(obj.uploaded).getTime() : 0;
        return { name, use, ok: !!obj, status: obj ? 200 : 404, ms: Date.now() - t, built, late: !!built && Date.now() - built > 2 * DAY };
      }
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'curl/8.4.0' }, signal: AbortSignal.timeout(8000) });
        const text = await res.text();
        // A 429 is the source turning the shared address away for a while: the proxy answers its kept copy meanwhile.
        // OpenF1 shuts everyone without a paid key out while an F1 session is on (401, "Live F1 session in progress"), past sessions too, till it ends: the same.
        const locked = res.status === 401 && /live f1 session/i.test(text);
        return { name, use, ok: res.ok, status: res.status, ms: Date.now() - t, busy: res.status === 429, locked };
      } catch (e) {
        return { name, use, ok: false, status: 0, ms: Date.now() - t, error: String(e?.name || e) };
      }
    };
    return { at: Date.now(), checks: await Promise.all(HEALTH.map(one)) };
  }
};

// ---- 備份: kept versions and the nightly copies (doc-store.js, store-backup.js) ----
//
// An account named by the start of its reference, alive or deleted within
// the 30 days its versions are kept. What's put back is the wallet or an
// app's data; then every device of the account is signed out (as `reset`
// does), so none sends its old copy back over it.
async function accountId(env, deps, ref) {
  const r = String(ref || '').trim();
  if (r.length < 6) return null;
  const live = await findWallet(env, deps, r);
  if (live) return live.id;
  const gone = await deps.store.kept(env, WALLET_COLLECTION, { prefix: r });
  return gone.length === 1 ? gone[0].id : null;
}
const appOfColl = () => ({ [WALLET_COLLECTION]: 'wallet', ...Object.fromEntries(Object.entries(ECO_APPS).map(([a, x]) => [x.collection, a])) });
// (A wallet put back over one still there brings back its money, settings and apps only. How the account
// is signed in to and what the owner set for it stay as they are now: its vault (the apps' data is locked
// under today's key: an older wallet's vault, or none, left all of it unreadable), its passkeys and recovery
// email (their finders point here as they are now), its level, priority and Orbit AI allowance.)
async function putBack(env, deps, id, coll, payload) {
  if (payload == null) return notFound;
  if (coll === WALLET_COLLECTION && !parseWallet(payload)) return { error: 'ECO_PAYLOAD_INVALID', status: 400 };
  const was = await deps.fsGet(env, WALLET_COLLECTION, id);
  const live = was.exists ? parseWallet(was.payload) : null;
  const before = live ? gen(live) : 0;
  const { updateTime } = await deps.store.restore(env, coll, id, '', payload);
  await updateWallet(env, deps, id, w => {
    const own = coll === WALLET_COLLECTION && live ? Object.fromEntries(['vault', 'passkeys', 'mail'].map(k => [k, live[k]])) : {};
    const next = { ...w, ...own, sec: { ...((coll === WALLET_COLLECTION && live ? live.sec : w.sec) || {}), gen: Math.max(gen(w), before) + 1 }, live: null };
    for (const k of Object.keys(own)) if (own[k] === undefined) delete next[k];
    return next;
  });
  // (Every device signs in again: none is sent its notices until it has, push.js keepDevices.)
  await deps.keepDevices?.(env, id, []).catch(() => {});
  return { restored: true, ref: id.slice(0, 8), app: appOfColl()[coll], updateTime };
}
Object.assign(ADMIN_TOOLS, {
  // No account named: those deleted in the last 30 days. One account: its
  // kept versions, newest first ({ app, updated, at, why, size }).
  async versions({ env, deps, body }) {
    if (!body.wallet) return { gone: (await deps.store.kept(env, WALLET_COLLECTION, { gone: true })).map(g => ({ ref: g.id.slice(0, 8), at: g.at })) };
    const id = await accountId(env, deps, body.wallet);
    if (!id) return notFound;
    const apps = appOfColl();
    return { ref: id.slice(0, 8), versions: (await deps.store.versions(env, id)).filter(v => apps[v.coll]).map(v => ({ app: apps[v.coll], coll: v.coll, updated: v.updated, at: v.at, why: v.why, size: v.size })) };
  },
  // { wallet, coll, updated }: that kept version put back.
  async restore({ env, deps, body }) {
    const id = await accountId(env, deps, body.wallet);
    if (!id || !appOfColl()[body.coll]) return notFound;
    return putBack(env, deps, id, body.coll, await deps.store.version(env, body.coll, id, String(body.updated || '')));
  },
  // The nightly copies in R2: [{ day, size, docs }], newest first.
  async backups({ env }) {
    return { backups: env.DATA ? await listBackups(env) : [] };
  },
  // { day, wallet }: the account's documents in that night's copy; with
  // `coll`, that one put back (an account gone longer than 30 days too).
  async 'backup-restore'({ env, deps, body }) {
    const ref = String(body.wallet || '').trim();
    const apps = appOfColl();
    if (!env.DATA || ref.length < 6 || !/^\d{4}-\d{2}-\d{2}$/.test(body.day || '')) return notFound;
    const rows = await fromBackup(env, body.day, r => apps[r.coll] && r.id.startsWith(ref));
    const ids = new Set((rows || []).map(r => r.id));
    if (ids.size !== 1) return notFound;
    const [id] = ids;
    if (!body.coll) return { ref: id.slice(0, 8), docs: rows.map(r => ({ app: apps[r.coll], coll: r.coll, updated: r.updated, size: r.payload.length })) };
    return putBack(env, deps, id, body.coll, rows.find(r => r.coll === body.coll)?.payload);
  }
});

// ---- 錯誤 and 部署: what failed, and jobs run again from the panel ----
//
// The proxy's own failures (worker.js counts each route's 5xx by Taiwan's
// day) beside Cloudflare's count of each Worker's errors in 24 hours (the
// guard reads it with its analytics token, guard.js workerErrors).
// GitHub: a workflow started on main, or a failed run's failed jobs again,
// with GH_ACTIONS_TOKEN (a fine-grained token: Actions read and write on the
// family's repos). Its value is never shown or sent back.
// (The repos: github-keep.js, which keeps their schedules on with it.)
async function ghPost(env, path, body) {
  const res = await fetch(`https://api.github.com/repos/${GH_OWNER}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_ACTIONS_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'orbit-admin', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000)
  });
  return res.ok ? { ok: true } : { ok: false, why: res.status === 401 || res.status === 403 ? 'token' : res.status === 404 ? 'missing' : `HTTP ${res.status}` };
}
Object.assign(ADMIN_TOOLS, {
  // { repo, workflow } starts it on main; { repo, run } re-runs that run's failed jobs.
  async 'gh-run'({ env, body }) {
    const repo = String(body.repo || '');
    const workflow = Number(body.workflow);
    const run = Number(body.run);
    if (!GH_REPOS.includes(repo) || !(workflow > 0 || run > 0)) return { error: 'ECO_UNKNOWN_OP', status: 400 };
    if (!env.GH_ACTIONS_TOKEN) return { ok: false, why: 'unset' };
    return run > 0 ? ghPost(env, `${repo}/actions/runs/${run}/rerun-failed-jobs`) : ghPost(env, `${repo}/actions/workflows/${workflow}/dispatches`, { ref: 'main' });
  },
  // { routes: { '/transit': { today, yesterday } }, workers: guard's 24 hours }
  async errors({ env, deps }) {
    const now = deps.now();
    const used = await transitUsage(env, now).catch(() => ({}));
    const today = twDate(now);
    const yesterday = twDate(now - DAY);
    const routes = {};
    for (const [k, n] of Object.entries(used)) {
      const m = /^err:(.+):(\d{4}-\d{2}-\d{2})$/.exec(k);
      if (m && (m[2] === today || m[2] === yesterday)) (routes[m[1]] ||= { today: 0, yesterday: 0 })[m[2] === today ? 'today' : 'yesterday'] += n;
    }
    const workers = env.GUARD ? await env.GUARD.fetch('https://guard/errors').then(r => r.json()).catch(e => ({ error: String(e?.message || e).slice(0, 200) })) : { off: true };
    return { at: now, routes, workers };
  }
});
