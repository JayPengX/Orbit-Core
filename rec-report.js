// 除錯紀錄 sent from a phone, made safe (Jay 12-09: the weekly AI review is gone; a report
// now goes to the mailbox, inbox.js): the Pass sheet's 傳給 Orbit and 聯絡 Orbit's 附上除錯資料
// both send the kit's report, scrubbed here (cleanReport) before it is kept beside the thread.
// What went wrong only (errors, slow or failed reads, network, updates), never the pass or a token.
// Reports sent before 12-09 (R2 `private/bugs/<day>/`) go after REC_KEEP_DAYS, as the privacy
// policy says (pruneReports, the nightly backup's slot).

const KEEP_KINDS = new Set(['error', 'slow', 'proxy-fail', 'net', 'update', 'reboot']);
const MAX_ENTRIES = 300;
const MAX_ENTRY = 2000;
const MAX_REPORT = 200_000;
const REC_PREFIX = 'private/bugs/';
// A mailbox thread's files (inbox.js FILE_PREFIX) and its diagnostics' name (inbox.js contactOp).
export const MAIL_FILES = 'private/mail/';
export const LOG_END = '-log.json';
const DAY = 86_400_000;
const twDay = now => new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);

const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
// An entry's data, cut to size (as JSON; a long one kept as its start).
function small(data) {
  let t = '';
  try {
    t = JSON.stringify(data ?? null);
  } catch {
    return null;
  }
  if (t.length <= MAX_ENTRY) return JSON.parse(t);
  return { cut: t.slice(0, MAX_ENTRY) };
}

// What a report never keeps, whatever a phone sent (the security audit, 2026-12-01; the privacy
// policy: a place is never stored, a report holds errors and device details): an address's query
// values (a trip's ends, a place or words searched, a token a kit let through), a sign-in token, an
// email address, a place's coordinates. Their names stay: what was asked is still plain. Run on a
// report's JSON text, so nothing it replaces can leave a string.
export function scrubText(text) {
  return String(text)
    .replace(/([?&][\w.%[\]-]{1,40})=[^&#\s"\\]*/g, '$1=…')
    .replace(/\b[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g, '<token>')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<at>')
    .replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '<place>');
}

// A report as a phone sends it (the kit's recDump), made safe: what went
// wrong only (no screens or app details), 300 entries at most, 200 KB.
export function cleanReport(x, now = Date.now()) {
  const out = shapeReport(x, now);
  if (!out) return null;
  try {
    return JSON.parse(scrubText(JSON.stringify(out)));
  } catch {
    return null;
  }
}
function shapeReport(x, now) {
  if (!x || typeof x !== 'object') return null;
  const app = s(x.app, 12);
  if (!/^[a-z]{2,12}$/.test(app)) return null;
  const pick = e => (e && typeof e === 'object' && KEEP_KINDS.has(e.kind) && Number.isFinite(e.at) ? { at: e.at, kind: e.kind, data: small(e.data) } : null);
  const log = (Array.isArray(x.log) ? x.log : []).map(pick).filter(Boolean).slice(-MAX_ENTRIES);
  const last = Object.values(x.last && typeof x.last === 'object' ? x.last : {}).map(pick).filter(Boolean);
  const out = { app, sent: now, kit: s(x.kit, 40), ua: s(x.ua, 300), installed: x.installed === true, screen: s(x.screen, 30), view: s(x.view, 30), os: s(x.os, 20), log: [...last, ...log] };
  while (JSON.stringify(out).length > MAX_REPORT && out.log.length) out.log.splice(0, Math.ceil(out.log.length / 10));
  return out;
}

// Sent 除錯紀錄 go after REC_KEEP_DAYS (the privacy policy's word; the
// nightly backup's slot). One R2 list of the days, then their files.
export const REC_KEEP_DAYS = 90;
export async function pruneReports(env, now = Date.now()) {
  if (!env?.DATA) return { off: true };
  const before = twDay(now - REC_KEEP_DAYS * DAY);
  const days = [];
  let cursor;
  do {
    const r = await env.DATA.list({ prefix: REC_PREFIX, delimiter: '/', cursor });
    for (const p of r.delimitedPrefixes || []) {
      const day = p.slice(REC_PREFIX.length, -1);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day < before) days.push(p);
    }
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  let removed = 0;
  for (const prefix of days.slice(0, 30)) {
    const r = await env.DATA.list({ prefix, limit: 1000 });
    const keys = r.objects.map(o => o.key);
    if (keys.length) await env.DATA.delete(keys);
    removed += keys.length;
  }
  // (The diagnostics beside a mailbox thread too, 傳給 Orbit's and 聯絡 Orbit's: the same 90 days. The
  // thread's words and pictures stay; the mailbox says the diagnostics are gone.)
  const old = now - REC_KEEP_DAYS * DAY;
  cursor = undefined;
  do {
    const r = await env.DATA.list({ prefix: MAIL_FILES, cursor, limit: 1000 });
    const keys = r.objects.filter(o => o.key.endsWith(LOG_END) && +new Date(o.uploaded) < old).map(o => o.key);
    if (keys.length) await env.DATA.delete(keys);
    removed += keys.length;
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return { removed };
}
