// ---- mail-alerts.js: what the admin panel would tell the owner, by mail ----
// (Jay 2026-11-14: "send emails … when there is admin panel related alert
// that I need to know".) The cron (worker.js, every 10 minutes) looks at the
// same things the panel's 今天 and 系統 judge, with the panel's own rules
// (site/admin/ops-watch.mjs, kit/sources.mjs), and mails the owner (mail.js) what
// needs him:
//   - the bill: the proxy stopped, a free amount past 75% (90% red), the
//     forecast to pass it, the guard not running;
//   - a cron job failing 3 times in a row, or 3 times its time late;
//   - a key or binding gone;
//   - an outside source broken (red in 外部來源);
//   - errors: a Worker failing more than 5% of requests, a route's 100
//     server errors in a Taiwan day;
//   - AI: a feature at its day cap (someone was refused), a maker's
//     balance at 25% (10% red), a model failing every call today;
//   - TDX's month past 80% (95% red);
//   - GitHub's token (GH_ACTIONS_TOKEN) failing, or ending within 21 days
//     (github-keep.js keeps the family's GitHub schedules on with it).
// Amber in the panel that fixes itself (a slow source, a late job) is never
// mailed: only what's red, and the few ambers above that cost money.
//
// Not spam: a problem must be seen twice in a row (20 minutes) before it's
// mailed (once for the slow checks and a stopped proxy); each is mailed
// once, again only if it turns red or is still there 24 hours later;
// everything due goes in one mail; at most 6 a Taiwan day and one each 30
// minutes (a stopped proxy goes at once); 00:00–07:00 Taiwan waits for 7 AM
// (the panel's 安靜時段, on unless turned off); what was mailed and is fixed
// goes in the next mail, never one of its own (Jay 11-16), and not at all
// once it is back. An outside source
// (公路局, a city's buses, YouBike) mends itself: mailed only when broken 6
// hours straight, its mending never.
// A failed send is tried again 6 hours later. State: kept `mail:alerts`.

import { keptRead, keptPut } from './kept-store.js';
import { STATE_KEY as GUARD_STATE } from './guard.js';
import { paceOf } from './pace.js';
import { beats, SECRETS, BINDINGS } from './ops.js';
import { GH_KEEP, keepIssues } from './github-keep.js';
import { ADMIN_TOOLS, readDev, TIDY_LAST } from './eco-admin.js';
import { callsSince } from './gemini-use.js';
import { aiDayNow } from './ai-day.js';
import { aiMoneyDoc, moneyLeft, PROVIDERS } from './ai.js';
import { makerOf } from './ai-other.js';
import { DEV } from './kit/devconfig.mjs';
import { tdxUse, tdxPoints, tdxPlan } from './transit.js';
import { SOURCES, freshAt, sourceState } from './kit/sources.mjs';
import { JOBS, isLate, errTone, errRate, realErrors, routeTone } from './site/admin/ops-watch.mjs';
import { alertMail } from './site/admin/mail-look.mjs';
import { mailSettings, sendMail } from './mail.js';
import { ADMIN } from './kit/domain.mjs';

export const STATE = 'mail:alerts';
export const DAY_MAX = 6;
const GAP = 30 * 60_000;
const AGAIN = 24 * 3_600_000;
const RETRY = 6 * 3_600_000;
const HOUR = 3_600_000;
const twHour = ms => new Date(ms + 8 * HOUR).getUTCHours();
const twDay = ms => new Date(ms + 8 * HOUR).toISOString().slice(0, 10);
const pct = v => `${Math.round(v * 100)}%`;
const PROV = { anthropic: 'Claude', openai: 'GPT', google: 'Gemini' };

// Which checks run on this tick: 'fast' every time, 'mid' each half hour, 'slow' each 6 hours.
export function groupsAt(ms) {
  const d = new Date(ms);
  const min = d.getUTCMinutes();
  const out = ['fast'];
  if (min % 30 < 10) out.push('mid');
  if (min < 10 && d.getUTCHours() % 6 === 0) out.push('slow');
  return out;
}

// ---- The checks: [{ id, group, tone, title, detail, go, confirm, now }] ----
// (`mail`: amber worth a mail; red always is.)
async function fast(env, deps, now) {
  const out = [];
  const g = env.RATE_LIMIT_KV ? JSON.parse((await env.RATE_LIMIT_KV.get(GUARD_STATE).catch(() => null)) || 'null') : null;
  const pace = (await paceOf(env).catch(() => ({ pace: 0 }))).pace || 0;
  if (g?.stopped) out.push({ id: 'guard:stopped', tone: 'bad', now: true, title: '代理已停（帳單保護）', detail: `${g.stopped.why || '免費額度快用完'}，所有 App 讀不到資料，直到下個週期。`, go: 'usage' });
  else if (g && !g.armed) out.push({ id: 'guard:off', tone: 'bad', title: '帳單保護沒在運作', detail: '它停了就沒人在額度用完前把代理停下來。', go: 'usage' });
  if (g && (g.alert || 0) >= 2 && !g.stopped) {
    const top = g.top || 'requests';
    out.push({ id: 'guard:alert', tone: g.alert >= 3 ? 'bad' : 'warn', mail: true, title: `Cloudflare 用量過 ${g.alert >= 3 ? '90' : '75'}%`, detail: `用得最多的是 ${top}（${pct(g.share?.[top] || 0)}）${pace ? `，已節流 ${pace} 級` : ''}。`, go: 'usage' });
  }
  // (A forecast is amber and never mailed: the guard acts on it; guard:alert mails once 75% is really used.)
  if (g?.paceTop >= 0.9 && !g.stopped) out.push({ id: 'guard:forecast', tone: 'warn', title: `Cloudflare 照這速度會用到 ${pct(g.paceTop)}`, detail: g.free ? '推估到今天結束（台灣早上 8 點重算）。' : '推估到月底。', go: 'usage' });
  for (const b of await beats(env).catch(() => [])) {
    if (!JOBS[b.job]) continue;
    const name = JOBS[b.job][0];
    if (!b.ok && b.fails >= 3) out.push({ id: `job:${b.job}`, tone: 'bad', title: `排程「${name}」一直失敗`, detail: `連續 ${b.fails} 次。錯誤內容在管理面板的「系統」；一天後還在，請 Claude 看看。`, go: 'system' });
    else if (!pace && isLate(b, now, 3)) out.push({ id: `late:${b.job}`, tone: 'bad', title: `排程「${name}」停了`, detail: `上次跑是 ${Math.round((now - b.at) / 60_000)} 分鐘前。`, go: 'system' });
  }
  // 資料整理 that waited for Jay last night (eco-admin.js tidyStop): what it saw, mailed once.
  const tidy = await keptRead(env, TIDY_LAST).catch(() => null);
  if (tidy?.stopped && now - tidy.at < 2 * 86_400_000) out.push({ id: `tidy:${tidy.stopped}`, tone: 'warn', mail: true, title: '資料整理昨晚沒有自動跑', detail: `${tidy.stopped}，所以什麼都沒刪。到管理面板 › 設定 ›「資料整理」看一下；沒問題就按「現在整理」。`, go: 'settings' });
  const gone = [...SECRETS.filter(k => k !== 'FIREBASE_PRIVATE_KEY' && !env[k]), ...BINDINGS.filter(k => !env[k])];
  if (gone.length) out.push({ id: `secrets:${gone.sort().join(',')}`, tone: 'bad', title: `${gone.length} 個金鑰或綁定沒設定`, detail: `代理少了它要用的設定，有些功能會壞。請 Claude 看看（名稱在管理面板的「系統」）。`, go: 'system' });
  return out;
}
async function mid(env, deps, now) {
  const out = [];
  const tools = ADMIN_TOOLS;
  const [src, errs, calls, dev, tdx] = await Promise.all([
    tools.sources({ env, deps, body: { days: 1 } }).catch(() => null),
    tools.errors({ env, deps }).catch(() => null),
    callsSince(env, Date.parse(`${twDay(now)}T00:00:00+08:00`)).catch(() => null),
    readDev(env, deps).catch(() => null),
    tdxUse(env, now).catch(() => null)
  ]);
  if (src && !src.rows?.error)
    for (const s of SOURCES) {
      if (sourceState(s, src.rows?.[s.id], freshAt(s, src), src.at) !== 'bad') continue;
      // (An outside source mends itself, nothing for Jay to do: mailed only
      // when broken 6 hours straight, its mending never, Jay 11-16: "boomed
      // by these emails every day".)
      // (Its error as it came, a host and a path, is the panel's to show: the mail says it in words, 12-10.)
      out.push({ id: `src:${s.id}`, tone: 'bad', confirm: 12, quiet: true, title: `${s.zh.replace(/（.*）/, '')} 壞了`, detail: `用到它的「${s.feeds}」暫時讀不到。外部的網站通常會自己恢復，不用做什麼。`, go: 'sources' });
    }
  for (const [name, w] of Object.entries(errs?.workers?.workers || {}))
    if (errTone(w) === 'bad') out.push({ id: `err:${name}`, tone: 'bad', title: `${workerWords(name)}的錯誤變多`, detail: `24 小時內 ${realErrors(w).toLocaleString()} / ${w.requests.toLocaleString()} 次失敗（${pct(errRate(w))}）。一天後還在，請 Claude 看看。`, go: 'errors' });
  for (const [route, n] of Object.entries(errs?.routes || {})) if (routeTone(n) === 'bad') out.push({ id: `route:${route}`, tone: 'bad', title: `${routeWords(route)}今天出錯 ${n.today} 次`, detail: `昨天 ${n.yesterday} 次。用的人可能看到「讀不到」；常是對方網站暫時出問題。`, go: 'errors' });
  if (calls && dev) {
    const today = {};
    for (const c of calls) today[c.feature] = (today[c.feature] || 0) + 1;
    // (A shared feature's safety ceiling, which normal use never meets: reached, something runs away.)
    for (const [key, d] of Object.entries(DEV)) {
      if (!d.ai || typeof d.def === 'boolean' || !dev[key]) continue;
      const n = d.ai.reduce((a, f) => a + (today[f] || 0), 0);
      if (n >= dev[key]) out.push({ id: `ai-cap:${key}`, tone: 'warn', mail: true, title: `AI「${String(d.zh || key).replace(/（.*）/, '')}」今天碰到保險上限`, detail: `${n} / ${dev[key]} 次，平常用不到這麼多，之後的今天先顯示原文。看看是不是有東西一直重複叫 AI。`, go: 'ai' });
    }
  }
  // The family's AI money a day (ai-day.js): reached, every AI waits till tomorrow.
  const day = await aiDayNow(env, now).catch(() => null);
  if (day?.capTwd > 0 && day.out) out.push({ id: 'ai-day', tone: 'warn', mail: true, title: '今天全站 AI 花費到上限了', detail: `今天約 NT$${Math.round(day.twd)}，上限 NT$${day.capTwd}。到明天前個人提問會說用完了，共用的先顯示原文。要調高在管理面板 › 設定 › AI。`, go: 'ai' });
  out.push(...modelIssues(calls));
  out.push(...tdxIssue(tdx, now));
  out.push(...watchIssues(await keptRead(env, WATCH).catch(() => null), now));
  return out;
}
// The free plans' watch (tools/free-watch.mjs, every 3 hours on GitHub) never
// fails its run (GitHub mailed each one: Jay 11-24, "never do that again"); it
// hands what only it sees (a page or route not answering, a Cloudflare token
// ending, an account left plain) to /ops?check=watch-report, and this mail says
// it: once seen in two runs in a row (a blip isn't mailed), gone once a run
// doesn't see it, a report older than 7 hours ignored.
export const WATCH = 'mail:watch';
// (Each finding is "title：what happened", in Chinese, 12-10; the title is its key.)
const watchKey = p => String(p).split(/[:：]/)[0].trim().slice(0, 60);
const watchSaid = p => String(p).replace(/^[^:：]*[:：]\s*/, '');
export function watchMerge(prev, problems, now) {
  const before = Object.fromEntries((prev?.problems || []).map(p => [p.key, p.runs]));
  const list = (Array.isArray(problems) ? problems : []).slice(0, 40).map(p => String(p).slice(0, 300));
  return { at: now, problems: list.map(text => ({ key: watchKey(text), text, runs: (before[watchKey(text)] || 0) + 1 })) };
}
export async function keepWatchReport(env, body, now = Date.now()) {
  const next = watchMerge(await keptRead(env, WATCH).catch(() => null), body?.problems, now);
  await keptPut(env, WATCH, next, 2 * 86_400);
  return { kept: next.problems.length };
}
// Findings with one title are one item (three late notices were three of one id, 12-10).
export function watchIssues(report, now = Date.now()) {
  if (!report?.at || now - report.at > 7 * HOUR) return [];
  const by = new Map();
  for (const p of report.problems.filter(p => p.runs >= 2)) by.set(p.key, [...(by.get(p.key) || []), watchSaid(p.text)]);
  return [...by].map(([key, said]) => ({ id: `watch:${key}`, tone: 'bad', title: key, detail: said.length > 2 ? `${said.slice(0, 2).join(' ')} 另外還有 ${said.length - 2} 則。` : said.join(' '), go: 'system' }));
}
// TDX's month (transit.js tdxPlan). On 銅級 a month near its 200 points is news, mailed. On the free tier
// (from 2026-12-01: 3 points) the guard spends the month to 95% by design, keeping answers longer as it
// goes (tdxGuard), so most months come near it: shown amber, never mailed (nothing for Jay to do but pay).
export function tdxIssue(tdx, now = Date.now()) {
  if (!tdx) return [];
  const plan = tdxPlan(now);
  const share = tdxPoints(tdx, now).month / plan.month;
  if (share < 0.8) return [];
  if (!plan.paid) return [{ id: 'tdx', tone: 'warn', title: `TDX 免費的 3 點這個月用了 ${pct(share)}`, detail: '用到 95% 之後，公車與鐵路的即時資料只用存著的，到下個月 1 號。', go: 'usage' }];
  return [{ id: 'tdx', tone: share >= 0.95 ? 'bad' : 'warn', mail: true, title: `TDX 這個月的點數用了 ${pct(share)}`, detail: '用完之後公車與鐵路的即時資料會停到下個月。', go: 'usage' }];
}
async function slow(env, deps, now) {
  // (GitHub's token failing or ending soon: github-keep.js.)
  const keep = keepIssues(await keptRead(env, GH_KEEP).catch(() => null), now);
  // (Also where the day's US$ → NT$ rate is kept fresh, unseen: aiMoneyDoc.)
  const saved = await aiMoneyDoc(env, deps, now);
  const typed = PROVIDERS.filter(p => saved[p]?.at);
  if (!typed.length) return keep;
  const calls = await callsSince(env, Math.max(now - 70 * 86_400_000, Math.min(now - 7 * 86_400_000, ...typed.map(p => saved[p].at)))).catch(() => null);
  if (!calls) return keep;
  const left = moneyLeft(saved, calls, now);
  return [
    ...keep,
    ...typed
      .filter(p => left[p].tone)
      .map(p => ({ id: `ai-money:${p}`, tone: left[p].tone, mail: true, title: left[p].left > 0 ? `${PROV[p]} 的預付餘額剩 ${pct(left[p].share)}` : `${PROV[p]} 的預付餘額用完了`, detail: `約 ${saved[p].twd != null ? `NT$${Math.round(Math.max(0, left[p].left) * (saved.rate || 32))}` : `US$${Math.max(0, left[p].left).toFixed(2)}`}${left[p].left > 0 && left[p].days != null ? `，照最近 7 天的速度約 ${left[p].days} 天用完` : ''}。`, go: 'ai' }))
  ];
}
// A model failing every call today, 6 or more (its maker's balance at zero,
// the model retired, its key revoked): the next maker answers and nothing
// stops (Jay 11-17: keeping all three), but the owner hears it.
export function modelIssues(calls) {
  const by = {};
  for (const c of calls || []) {
    const m = (by[c.model] ||= { ok: 0, bad: 0, status: 0 });
    if (c.status === 200) m.ok++;
    else (m.bad++, (m.status = c.status));
  }
  return Object.entries(by)
    .filter(([, m]) => !m.ok && m.bad >= 6)
    .map(([model, m]) => ({ id: `ai-model:${model}`, tone: 'warn', mail: true, title: `${PROV[makerOf(model) || 'google']} 的 ${model} 今天每次都失敗`, detail: `${m.bad} 次，最後是 HTTP ${m.status}。另外兩家在接手，功能沒停。402/400 多半是預付餘額用完（要用就儲值）；404 是這個模型下架了（ai.js 的 MODELS 換成新的名字）；401 是金鑰失效。`, go: 'ai' }));
}
// A Worker and a route by what they do, never their names in code (Jay 12-10).
export function workerWords(name) {
  if (/guard/.test(name)) return '帳單保護';
  if (/relay/.test(name)) return 'AI 中繼';
  if (/proxy/.test(name)) return '資料代理（所有 App 讀資料的地方）';
  return '一個背景服務';
}
const ROUTE_APPS = [['sports', 'Sports'], ['f1', 'Sports'], ['transit', 'Transit'], ['bus', 'Transit'], ['weather', 'Weather'], ['law', 'Law'], ['news', 'News'], ['stock', 'Securities'], ['money', 'Money'], ['class', 'Class'], ['ai', 'AI']];
export function routeWords(route) {
  const app = ROUTE_APPS.find(([k]) => String(route).toLowerCase().includes(k))?.[1];
  return app ? `${app} 讀資料` : '代理讀資料';
}
const CHECKS = { fast, mid, slow };
const CONFIRM = { fast: 2, mid: 1, slow: 1 };

// ---- What to mail, from what was seen (pure: tests/mail-alerts.test.mjs) ----
// state: { open: { id: { group, tone, title, detail, go, seen, miss, sent, sentTone } }, fixed: [{ id, title }],
//          day, n, last, failAt }
export function plan(prev, seen, ran, now, { quiet = true } = {}) {
  const s = { open: {}, fixed: [], day: '', n: 0, last: 0, failAt: 0, ...structuredClone(prev || {}) };
  const ids = new Set(seen.map(i => i.id));
  // Gone: twice in a row (for a check that ran this time); mailed ones are said to be fixed.
  for (const [id, r] of Object.entries(s.open)) {
    if (ids.has(id) || !ran.includes(r.group)) continue;
    // (Not seen: "in a row" starts again.)
    r.seen = 0;
    if (++r.miss < 2) continue;
    delete s.open[id];
    if (r.sent && !r.quiet) s.fixed.push({ id, title: r.title });
  }
  for (const i of seen) {
    const r = (s.open[i.id] ||= { seen: 0, sent: 0 });
    Object.assign(r, { group: i.group, tone: i.tone, title: i.title, detail: i.detail || '', go: i.go || '', now: !!i.now, quiet: !!i.quiet, miss: 0, seen: r.seen + 1, need: i.now ? 1 : i.confirm || CONFIRM[i.group] || 2 });
  }
  // (Back again before its mending was told: the mending isn't told. An AI cap reached two days running,
  // its count starting again at midnight, was mailed as the day's problem with 已恢復 for the same line
  // under it, 11-18.)
  s.fixed = s.fixed.filter(f => !ids.has(f.id));
  const worse = r => r.sentTone === 'warn' && r.tone === 'bad';
  const due = Object.entries(s.open).filter(([, r]) => r.seen >= r.need && (!r.sent || worse(r) || now - r.sent >= AGAIN));
  // (What's fixed rides along with the next mail, never a mail of its own.)
  if (!due.length) return { state: s, mail: null };
  const urgent = due.some(([, r]) => r.now && !r.sent);
  if (s.day !== twDay(now)) Object.assign(s, { day: twDay(now), n: 0 });
  const hold = !urgent && ((quiet && twHour(now) < 7) || s.n >= DAY_MAX || now - s.last < GAP || now - s.failAt < RETRY);
  if (hold) return { state: s, mail: null };
  const issues = due.map(([id, r]) => ({ id, tone: r.tone, title: r.title, detail: r.detail, go: r.go, again: !!r.sent && !worse(r) })).sort((a, b) => (a.tone === 'bad' ? 0 : 1) - (b.tone === 'bad' ? 0 : 1));
  return { state: s, mail: { issues, fixed: s.fixed.slice() } };
}
// After the mail went (or didn't).
export function settle(state, mail, ok, now) {
  const s = structuredClone(state);
  if (!ok) return { ...s, failAt: now };
  for (const i of mail.issues) Object.assign(s.open[i.id], { sent: now, sentTone: s.open[i.id].tone });
  return { ...s, fixed: [], n: s.n + 1, last: now, failAt: 0 };
}

// What's wrong right now, every check (the panel's 現在檢查 and the cron's).
export async function gather(env, deps, groups, now = deps.now()) {
  const out = [];
  for (const g of groups) for (const i of await CHECKS[g](env, deps, now).catch(e => (console.log('mail-alerts', g, String(e?.message || e).slice(0, 120)), []))) out.push({ ...i, group: g });
  // Amber that isn't worth a mail stays out.
  return out.filter(i => i.tone === 'bad' || i.mail);
}

// The cron's: look, and mail what's due.
export async function mailAlerts(env, deps, now = deps.now()) {
  const set = await mailSettings(env, deps);
  if (!set.to || !set.on) return { off: !set.to ? 'no address' : 'off' };
  const ran = groupsAt(now);
  const seen = await gather(env, deps, ran, now);
  const { state, mail } = plan(await keptRead(env, STATE), seen, ran, now, set);
  let next = state;
  let sent = null;
  if (mail) {
    const m = alertMail({ ...mail, admin: `${ADMIN}/` });
    try {
      sent = await sendMail(env, { to: set.to, ...m, from: { name: 'Orbit 警示', user: 'alerts' }, kind: 'alert' }, { now });
      next = settle(state, mail, true, now);
    } catch (e) {
      sent = { failed: e.why || String(e?.message || e) };
      next = settle(state, mail, false, now);
    }
  }
  await keptPut(env, STATE, next, 30 * 86_400);
  return { seen: seen.length, mailed: mail ? mail.issues.length + mail.fixed.length : 0, ...(sent?.failed ? { failed: sent.failed } : {}) };
}
// The panel's 郵件 card: what's open now and what was mailed.
export async function alertState(env) {
  const s = (await keptRead(env, STATE)) || {};
  return { open: Object.entries(s.open || {}).map(([id, r]) => ({ id, tone: r.tone, title: r.title, sent: r.sent || 0 })), n: s.n || 0, day: s.day || '', last: s.last || 0, failAt: s.failAt || 0 };
}
