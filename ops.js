// ---- ops.js: the proxy watching itself ----
// What the admin panel's 系統 shows (the owner, 2026-10-14: more monitoring;
// alerts; pace it out). What needs him is mailed: mail-alerts.js.
//
//   - Heartbeats: every cron job (the builders, the notices, Weather's
//     scoring, F1's lap log) leaves one row in D1 (`beats`: when it last ran,
//     whether it worked, how long it took, a short note, how many failures in
//     a row). One small write a run.
//   - The system report (POST /eco admin `system`, and /ops for the repo's
//     workflow): the guard, the pace, the heartbeats, the store's
//     collections, R2's folders, which secrets and bindings are set (never
//     their values).

import { keptRead, keptPut } from './kept-store.js';
import { STATE_KEY as GUARD_STATE } from './guard.js';
import { paceOf } from './pace.js';
import { GH_KEEP } from './github-keep.js';

const BEATS = 'CREATE TABLE IF NOT EXISTS beats (job TEXT PRIMARY KEY, at INTEGER NOT NULL, ok INTEGER NOT NULL, ms INTEGER NOT NULL, note TEXT NOT NULL, ok_at INTEGER, fails INTEGER NOT NULL DEFAULT 0)';
const made = new WeakSet();
async function beatsTable(db) {
  if (made.has(db)) return;
  await db.prepare(BEATS).run();
  made.add(db);
}

// What a job's result says, short (its counts; never a document).
const noteOf = r => {
  if (r == null) return '';
  try {
    // (A run that failed in part: the parts that failed first, so the note says why.)
    const failed = r && typeof r === 'object' ? Object.entries(r).filter(([, v]) => v && typeof v === 'object' && (Array.isArray(v.failed) ? v.failed.length : v.failed)) : [];
    if (failed.length) return JSON.stringify(Object.fromEntries(failed.map(([k, v]) => [k, { failed: v.failed }]))).slice(0, 160);
    return (typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 160);
  } catch {
    return '';
  }
};
// A failed step inside a job that otherwise ran (a builder's `{ failed:
// reason }`; a count of `failed: 0` is a step that ran clean).
const failedIn = r => !!r && typeof r === 'object' && Object.values(r).some(v => v && typeof v === 'object' && (Array.isArray(v.failed) ? v.failed.length > 0 : Boolean(v.failed)));

// `fn` run and its heartbeat kept; its result (or its error) passed on.
export async function beat(env, job, fn, now = () => Date.now()) {
  const t = now();
  let r;
  let err = null;
  try {
    r = await fn();
  } catch (e) {
    err = e;
  }
  const ok = !err && !failedIn(r);
  if (env.STORE)
    try {
      await beatsTable(env.STORE);
      const at = now();
      await env.STORE.prepare('INSERT INTO beats (job, at, ok, ms, note, ok_at, fails) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (job) DO UPDATE SET at = ?2, ok = ?3, ms = ?4, note = ?5, ok_at = COALESCE(?6, ok_at), fails = CASE WHEN ?3 = 1 THEN 0 ELSE fails + 1 END')
        .bind(job, at, ok ? 1 : 0, at - t, err ? `error: ${String(err?.message || err)}`.slice(0, 160) : noteOf(r), ok ? at : null, ok ? 0 : 1)
        .run();
    } catch (e) {
      console.log('beat failed', job, String(e?.message || e).slice(0, 120));
    }
  if (err) throw err;
  return r;
}
export async function beats(env) {
  if (!env.STORE) return [];
  await beatsTable(env.STORE);
  const { results } = await env.STORE.prepare('SELECT job, at, ok, ms, note, ok_at, fails FROM beats ORDER BY job').all();
  return results.map(r => ({ job: r.job, at: r.at, ok: !!r.ok, ms: r.ms, note: r.note, okAt: r.ok_at, fails: r.fails }));
}

// ---- The system report ----
// The secrets and bindings the proxy runs on: set or not (never a value).
export const SECRETS = ['ECO_TOKEN_SECRET', 'ECO_ADMIN_TOKEN', 'DATA_PUSH_SECRET', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_MAPS_KEY', 'GOOGLE_MAPS_BROWSER_KEY', 'GOOGLE_WEATHER_KEY', 'CWA_KEY', 'MOENV_KEY', 'TDX_CLIENT_ID', 'TDX_CLIENT_SECRET', 'GH_ACTIONS_TOKEN', 'RESEND_API_KEY', 'FIREBASE_PRIVATE_KEY'];
export const BINDINGS = ['STORE', 'DATA', 'RATE_LIMIT_KV', 'F1_LOG', 'RELAY', 'GUARD', 'MAIL'];
// R2's folders: files and bytes under each top folder (one list a 1,000).
export async function dataFolders(bucket, { pages = 30 } = {}) {
  const out = {};
  let cursor;
  let n = 0;
  do {
    const r = await bucket.list({ cursor, limit: 1000 });
    for (const o of r.objects) {
      const top = o.key.includes('/') ? o.key.slice(0, o.key.indexOf('/')) : '(top)';
      const f = (out[top] ||= { files: 0, bytes: 0, newest: 0 });
      f.files++;
      f.bytes += o.size || 0;
      f.newest = Math.max(f.newest, o.uploaded ? Date.parse(o.uploaded) || +o.uploaded : 0);
    }
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor && ++n < pages);
  return { folders: out, more: !!cursor };
}
// Listing R2 takes ~16 list calls and 20-odd seconds (15,000+ files), so the
// cron counts it every 6 hours (worker.js, `data-folders`) and keeps it in KV;
// the report only reads that (the edge cache it used before doesn't exist on
// workers.dev, so every panel load listed it all again).
export const FOLDERS_KEY = 'ops:data-folders';
export async function countFolders(env) {
  const out = { ...(await dataFolders(env.DATA)), at: Date.now() };
  await keptPut(env, FOLDERS_KEY, out, 2 * 86_400);
  return { files: Object.values(out.folders).reduce((n, f) => n + f.files, 0) };
}
async function foldersKept(env) {
  return (await keptRead(env, FOLDERS_KEY)) || { pending: true };
}
export async function systemReport(env, deps) {
  const kv = env.RATE_LIMIT_KV;
  const g = kv ? JSON.parse((await kv.get(GUARD_STATE).catch(() => null)) || 'null') : null;
  // (GH_ACTIONS_TOKEN's end, as GitHub said it last: github-keep.js; the free plans' watch prints it.)
  const gh = await keptRead(env, GH_KEEP).catch(() => null);
  const [pace, rows, store, data] = await Promise.all([
    paceOf(env),
    beats(env).catch(e => ({ error: String(e?.message || e) })),
    deps.count ? deps.count(env).catch(e => ({ error: String(e?.message || e) })) : null,
    env.DATA ? foldersKept(env).catch(e => ({ error: String(e?.message || e) })) : null
  ]);
  return {
    at: deps.now(),
    guard: g && { at: g.at, armed: g.armed, free: !!g.free, error: g.error, share: g.share, projected: g.projected, plan: g.plan, top: g.top, pace: g.pace || 0, paceTop: g.paceTop, paceWhy: g.paceWhy || null, forecast: g.forecast || null, paceSince: g.paceSince, alert: g.alert || 0, stopped: g.stopped ? { at: g.stopped.at, why: g.stopped.why } : null, period: g.period, partial: g.partial },
    pace,
    beats: rows,
    store,
    data,
    github: gh ? { tokenEnds: gh.tokenEnds ?? null, at: gh.at ?? null, bad: gh.bad?.status ?? null } : null,
    secrets: Object.fromEntries(SECRETS.map(k => [k, !!env[k]])),
    bindings: Object.fromEntries(BINDINGS.map(k => [k, !!env[k]]))
  };
}

// The free plans' watch (tools/free-watch.mjs) started on GitHub, as
// news-clips is (builders/news.js): GitHub's schedule runs late or not at all.
// The showcase's demos kept on each app's newest (Jay 11-21: "make sure demo catch up the newest
// version"): its deploy started with look=true every hour, which records the demos again only when an
// app's main or the kit has moved on (Orbit-Showcase scripts/demo/stale.mjs).
// (GitHub's own hourly timer for it ran 2 or 3 of its 14 a day, some at 04:00 in Taiwan, 11-21 to 11-23.)
export async function startShowcaseLook(env, fetchImpl = fetch) {
  if (!env?.GH_ACTIONS_TOKEN) return { off: 'no token' };
  const go = await fetchImpl('https://api.github.com/repos/JayPengX/Orbit-Showcase/actions/workflows/deploy.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_ACTIONS_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'orbit-ops', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main', inputs: { look: 'true' } }),
    signal: AbortSignal.timeout(10_000)
  });
  return go.ok ? { started: true } : { failed: `start: HTTP ${go.status}` };
}

// 大學選系 (JayPengX/Apply) put live when its main has moved on (apply-site.yml). Its push starts that
// itself (tools/push.sh); this is for a change that came any other way, a merge on GitHub (Jay 12-30:
// "why wait so long"). The main last started is kept, so an unchanged one costs one read of GitHub.
export const APPLY_HEAD = 'ops:apply-head';
export async function startApplySite(env, fetchImpl = fetch, { read = keptRead, put = keptPut } = {}) {
  if (!env?.GH_ACTIONS_TOKEN) return { off: 'no token' };
  const headers = { Authorization: `Bearer ${env.GH_ACTIONS_TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'orbit-ops' };
  const main = await fetchImpl('https://api.github.com/repos/JayPengX/Apply/commits/main', { headers: { ...headers, Accept: 'application/vnd.github.sha' }, signal: AbortSignal.timeout(10_000) });
  if (!main.ok) return { failed: `its main: HTTP ${main.status}` };
  const sha = (await main.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) return { failed: 'its main: not a commit' };
  if ((await read(env, APPLY_HEAD)) === sha) return { same: true };
  const go = await fetchImpl('https://api.github.com/repos/JayPengX/Orbit-Core/actions/workflows/apply-site.yml/dispatches', {
    method: 'POST',
    headers: { ...headers, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!go.ok) return { failed: `start: HTTP ${go.status}` };
  await put(env, APPLY_HEAD, sha, 30 * 86_400);
  return { started: sha.slice(0, 7) };
}

export async function startFreeWatch(env, fetchImpl = fetch) {
  if (!env?.GH_ACTIONS_TOKEN) return { off: 'no token' };
  const go = await fetchImpl('https://api.github.com/repos/JayPengX/Orbit-Core/actions/workflows/free-watch.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_ACTIONS_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'orbit-ops', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
    signal: AbortSignal.timeout(10_000)
  });
  return go.ok ? { started: true } : { failed: `start: HTTP ${go.status}` };
}
