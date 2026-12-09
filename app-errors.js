// ---- app-errors.js: the apps' own errors, gathered by themselves (Jay 2026-12-07) ----
//
// Jay: "automatically detect bug and error and send to server as a list I can
// view in admin panel so I can tackle them manually". Every app's page sends
// its uncaught errors (the kit, orbit.mjs errWatch: each kind once a page,
// 8 at most, never a network failure or another site's script) to /eco
// { op: 'errors' }, signed in or not. Here they are grouped: the same app,
// message and place is one row, counted by day, with the last pages, kit
// versions and device it was seen on, never who (no account, no address: a
// page's address loses its query: rec-report.js scrubText). The admin
// panel's 健康 › App 錯誤 lists them (eco-admin.js `app-errors`); 處理好了
// hides a row until it happens again on a kit newer than when it was marked.
//
// Kept: D1 docs `orbit-errors`, one row a group. An address 30 reports
// in ten minutes; a group written at most once a minute beyond its first 20
// a day (counted in memory between), so an error on every page of every
// phone costs a few writes, not thousands.

import { changeDoc, parseDoc } from './doc-store.js';
import { sessionLimited } from './orbit-token.js';
import { scrubText } from './rec-report.js';
import { BRANDS } from './kit/brand.mjs';

export const ERR_COLL = 'orbit-errors';
export const ERR_BATCH = 8;
const KEEP_DAYS = 21;
const DAY = 86_400_000;
const twDay = t => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const APPS = new Set([...Object.keys(BRANDS), 'orbit', 'app', 'showcase', 'home', 'admin', 'mail']);
// (A page that errs before its session starts names itself by its address: /sports/ is `match`.)
const BY_SLUG = Object.fromEntries(Object.entries(BRANDS).map(([id, b]) => [b.slug, id]));
export const appOf = x => (APPS.has(x) ? x : BY_SLUG[x] || 'other');

// Not a bug of ours: a network that dropped, a page left mid-read, a browser's own extension, a
// script of another site (its words hidden: "Script error."), the resize loop browsers report.
export function noise(e) {
  const m = String(e?.message || '');
  const where = `${e?.where || ''} ${e?.stack || ''}`;
  return (
    !m.trim() ||
    /^Script error\.?$/i.test(m) ||
    /ResizeObserver loop/i.test(m) ||
    /AbortError|aborted|The user aborted/i.test(m) ||
    /^(TypeError: )?(Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?|Network request failed)$/i.test(m) ||
    /(chrome|moz|safari(-web)?)-extension:|webkit-masked-url:/i.test(where)
  );
}
// The group an error belongs to: its app, its words with the numbers and addresses that vary
// taken out, and the first place in our code it was thrown.
export function groupKey(app, e) {
  const words = String(e.message || '')
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/\b\d{3,}\b/g, '#')
    .replace(/["'][^"']{24,}["']/g, '"…"')
    .slice(0, 200);
  const frame = (String(e.stack || '').match(/(?:\/[\w.-]+)+\.m?js:\d+/) || [String(e.where || '').replace(/:\d+$/, '')])[0] || '';
  return `${app}|${words}|${frame.replace(/^.*\/([^/]+\/[^/]+)$/, '$1')}`;
}
async function idOf(key) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return `e${Array.from(h.slice(0, 10), b => b.toString(16).padStart(2, '0')).join('')}`;
}
// An error as sent, made safe and small.
export function cleanError(e) {
  if (!e || typeof e !== 'object') return null;
  const out = {
    message: str(e.message, 400),
    where: str(e.where, 300),
    stack: str(e.stack, 1500),
    page: str(e.page, 300)
  };
  return JSON.parse(scrubText(JSON.stringify(out)));
}

// Writes held back in memory (a busy group), by id.
const held = new Map();
export async function errorsOp(ctx) {
  const { env, headers, deps, request, body, ip } = ctx;
  const now = deps.now();
  if (sessionLimited(`errs:${ip || ''}`, 30, 600_000, now)) return deps.json({ ok: true, kept: 0 }, 200, headers);
  const app = appOf(body.app);
  const list = (Array.isArray(body.errors) ? body.errors : []).slice(0, ERR_BATCH).map(cleanError).filter(e => e && !noise(e));
  const day = twDay(now);
  let kept = 0;
  for (const e of list) {
    const id = await idOf(groupKey(app, e));
    const h = held.get(id) || { n: 0, day, wrote: 0 };
    if (h.day !== day) Object.assign(h, { n: 0, day, wrote: 0 });
    h.n++;
    held.set(id, h);
    if (held.size > 2000) held.clear();
    // (Its first 20 of a day each written; past them, once a minute with what was counted between.)
    if (h.n > 20 && now - h.wrote < 60_000) continue;
    const add = h.n > 20 ? h.n - (h.flushed || 0) : 1;
    h.wrote = now;
    h.flushed = h.n;
    await changeDoc(env, deps, ERR_COLL, id, g => {
      const days = { ...(g?.days || {}), [day]: (g?.days?.[day] || 0) + add };
      for (const d of Object.keys(days)) if (Date.parse(d) < now - KEEP_DAYS * DAY) delete days[d];
      const kit = str(body.kit, 40);
      const back = !!(g?.solved && (!g.solvedKit || (kit && kit !== g.solvedKit)));
      return {
        id,
        app,
        message: e.message,
        where: e.where,
        stack: e.stack || g?.stack || '',
        first: g?.first || now,
        last: now,
        n: (g?.n || 0) + add,
        days,
        pages: [...new Set([e.page, ...(g?.pages || [])].filter(Boolean))].slice(0, 5),
        kits: [...new Set([kit, ...(g?.kits || [])].filter(Boolean))].slice(0, 4),
        ua: str(body.ua, 200) || g?.ua || '',
        demo: !!body.demo || !!g?.demo,
        // (Marked 處理好了: kept so while it comes back only on the kit it was marked on.)
        solved: back ? null : g?.solved || null,
        solvedKit: back ? '' : g?.solvedKit || '',
        back: back || !!g?.back
      };
    }).catch(() => {});
    kept++;
  }
  return deps.json({ ok: true, kept }, 200, headers);
}

// ---- The admin panel's list (eco-admin.js) ----
export const errorOps = {
  async 'app-errors'({ env, deps }) {
    if (!deps.fsList) return { groups: [] };
    const now = deps.now();
    const groups = (await deps.fsList(env, ERR_COLL, 300))
      .map(d => parseDoc({ exists: true, payload: d.payload }))
      .filter(g => g?.id)
      .map(g => ({ ...g, week: Object.entries(g.days || {}).filter(([d]) => Date.parse(d) >= now - 7 * DAY).reduce((n, [, v]) => n + v, 0) }));
    // (Open first, the ones seen lately on top; then those marked done.)
    groups.sort((a, b) => !!a.solved - !!b.solved || b.last - a.last);
    return { groups: groups.slice(0, 200), open: groups.filter(g => !g.solved).length };
  },
  async 'app-errors-set'({ env, deps, body }) {
    const id = str(body.id, 40);
    if (body.drop === true) {
      await deps.fsDelete(env, ERR_COLL, id);
      return { dropped: id };
    }
    const g = await changeDoc(env, deps, ERR_COLL, id, x => (x ? { ...x, solved: body.solved ? deps.now() : null, solvedKit: body.solved ? x.kits?.[0] || '' : '', back: false } : x));
    return g ? { group: g } : { error: 'BOX_NOT_FOUND', status: 404 };
  }
};
