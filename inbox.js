// ---- inbox.js: Orbit's one mailbox (Jay 2026-12-07) ----
//
// Jay: "a new way to report bug, people can write, have in-app screenshot and
// we get the logs and it get send to the new mail.jaypengx.com … I can there
// thank them … or come back with them inside the app", "not only bug report
// but people should be able to reach me via the in app system, and email
// should still be there". One mailbox, two ways in:
//   - in the app (the Pass sheet's 聯絡 Orbit, kit/contact.mjs): /eco
//     { op: 'contact' }, words, up to 3 pictures and, if the person leaves it
//     on, what went wrong lately on that phone (the kit's error list: never a
//     pass, a token or a place). Jay's answer goes back into the app (the
//     thread, a notice, the Pass sheet's row and the account's dot).
//   - by mail: hello@ and jay@ (and a reply to pass@ or alerts@) come in
//     through Email Routing to the proxy's email() (worker.js), are read
//     (mime.js) and kept here; Jay answers from hello@ or jay@ (Resend, the
//     family's look: site/admin/mail-look.mjs), forwards, or writes anew.
// Each new message mails Jay's own address (the panel's 郵件 `to`) a short
// alert with a link to the thread (mail.<DOMAIN>, site/mail/).
//
// A conversation from the app is a case (Jay 12-08: "people or me as admin can close it"):
// open (waiting on Jay), answered (Jay wrote last), closed (`closed: { by, at }`, by the
// person's 結束對話 or Jay's 結案); a new message from them opens it again. Jay's answers
// may carry files, both ways; the person sees their thread's pictures (`do: 'file'`).
//
// Kept: D1 docs `orbit-mail`, one thread a document (`t…`), an account's
// threads listed in `a_<account>`, message ids in `_mids` (to thread a
// reply); files in R2 `private/mail/<thread>/…` (never served: the mailbox
// reads them through the admin op `box-file`). A deleted account takes its
// in-app threads with it; a new pass takes them along (eco.js).

import { DOMAIN } from './kit/domain.mjs';
import { BRANDS } from './kit/brand.mjs';
import { parseMail, textOfHtml } from './mime.js';
import { changeDoc, parseDoc } from './doc-store.js';
import { mailSettings, setMailSettings, replyLook, sendMail, isAddress, addressesOf, MAX_TO, boxesOf, openBoxes, changeBoxes, nameOk, RESERVED, BOXES_MAX, BOX_COLORS } from './mail.js';
import { updateWallet } from './eco.js';
import { accountOfMail } from './pass-mail.js';
import { sessionLimited } from './orbit-token.js';
import { cleanReport, MAIL_FILES, LOG_END } from './rec-report.js';
import { mailRender, cardMailHtml, esc, replyMail, bareFrom, TPL_MAX } from './site/admin/mail-look.mjs';

export { replyMail };

export const BOX_COLL = 'orbit-mail';
// The addresses with an inbox are Jay's list (mail.js `boxes`, made in the mailbox), and
// privacy@, always (the privacy policy's; Jay 12-09: his to answer, privacy-mail.js). Mail reaches the proxy by Email Routing's catch-all
// (deploy.yml), so an address made here takes mail at once; one not on the list is refused.
// Mail to these is a reply to something Orbit sent: kept with hello@'s.
const SENDERS = ['pass', 'alerts'];
export const PRIVACY_BOX = 'privacy';
export const MIDS_ID = '_mids';
const MIDS_MAX = 3000;
export const FILE_PREFIX = MAIL_FILES;
export const APP_TEXT_MAX = 4000;
const MAIL_TEXT_MAX = 60_000;
const MAIL_HTML_MAX = 400_000;
export const SHOTS_MAX = 3;
export const SHOT_BYTES = 1_500_000;
const FILE_BYTES = 10_000_000;
// What Jay attaches to one answer or new mail: a few files, all under the proxy's body
// limit (8 MB of JSON, base64 a third bigger).
export const OUT_FILES = 5;
export const OUT_BYTES = 5_000_000;
// What one account may send in the app: a session 6 an hour, an account 30 a day.
export const APP_HOUR = 6;
export const APP_DAY = 30;
const ALERT_EVERY = 10 * 60_000;
// What Jay deletes waits in 垃圾桶 this long (復原), then goes for good (emptyTrash, nightly).
export const TRASH_DAYS = 30;
const DAY = 86_400_000;
const SITE = `https://orbit.${DOMAIN}`;
export const BOX_SITE = `https://mail.${DOMAIN}`;
const twDay = t => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
export const threadId = now => `t${now.toString(36)}${rand(4)}`;
const msgId = now => `m${now.toString(36)}${rand(3)}`;
const accountIndex = account => `a_${account}`;
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const appName = (app, lang = 'zh') => BRANDS[app]?.short || (lang === 'en' ? 'Orbit' : 'Orbit');
// A subject without its Re:/Fwd:/回覆: marks (to find the thread a reply belongs to).
export const bareSubject = s => String(s || '').replace(/^(\s*(re|fwd?|aw|sv|回覆|回复|轉寄|转发)\s*[:：]\s*)+/i, '').trim().toLowerCase();

// ---- The store ----
export const readThread = async (env, deps, id) => (/^t[0-9a-z]{4,20}$/.test(id) ? parseDoc(await deps.fsGet(env, BOX_COLL, id)) : null);
// (A listing's rows carry no `exists`.)
const listed = d => parseDoc({ exists: true, payload: d.payload });
// A thread kept under D1's row size: the oldest messages' HTML goes first (their words stay), then the oldest messages.
export const THREAD_MAX = 1_500_000;
export function fit(t) {
  if (!t || JSON.stringify(t).length <= THREAD_MAX) return t;
  const msgs = t.msgs.map(m => ({ ...m }));
  for (const m of msgs) {
    if (JSON.stringify({ ...t, msgs }).length <= THREAD_MAX) break;
    delete m.html;
  }
  while (msgs.length > 1 && JSON.stringify({ ...t, msgs }).length > THREAD_MAX) msgs.shift();
  return { ...t, msgs };
}
const changeThread = (env, deps, id, change) => changeDoc(env, deps, BOX_COLL, id, change, { write: fit });
async function putFile(env, key, bytes, type, name) {
  await env.DATA.put(key, bytes, { httpMetadata: { contentType: type || 'application/octet-stream' }, customMetadata: { name: String(name || '').slice(0, 200) } });
}
// A thread's line in a list (no words but the last message's start).
export function summaryOf(t) {
  const last = t.msgs[t.msgs.length - 1] || {};
  return {
    id: t.id,
    ch: t.ch,
    box: t.box,
    subject: t.subject,
    who: t.who,
    at: t.at,
    last: t.last,
    seen: !!t.seen,
    done: !!t.done,
    closed: t.closed?.by || '',
    n: t.msgs.length,
    by: last.by || '',
    snippet: String(last.text || '').replace(/\s+/g, ' ').slice(0, 140),
    files: t.msgs.reduce((n, m) => n + (m.files?.length || 0), 0),
    log: t.msgs.some(m => m.log),
    // `them`: anything came in (a mail of Jay's nobody has answered is only in 寄件備份); `mine`: when he last wrote; `to`: whom.
    them: t.msgs.some(m => m.by === 'them'),
    mine: t.msgs.findLast(m => m.by === 'me')?.at || 0,
    trash: t.trash || 0,
    unreadThem: t.unreadThem || 0
  };
}
// Where an app case stands, as the person and Jay both see it.
const visible = m => m.by === 'them' || m.via === 'app';
export function caseState(t) {
  if (t.closed) return 'closed';
  const seen = t.msgs.filter(visible);
  return seen[seen.length - 1]?.by === 'me' ? 'answered' : 'open';
}
// Files Jay sends ([{ name, type, data (base64) }]): checked, decoded, at most OUT_FILES and OUT_BYTES.
export function filesOut(list) {
  const out = [];
  let total = 0;
  for (const f of Array.isArray(list) ? list.slice(0, OUT_FILES) : []) {
    let bytes;
    try {
      bytes = Uint8Array.from(atob(str(f?.data, OUT_BYTES * 1.4).replace(/^data:[^,]*,/, '')), ch => ch.charCodeAt(0));
    } catch {
      return { error: 'BOX_BAD_FILE' };
    }
    total += bytes.length;
    if (!bytes.length) return { error: 'BOX_BAD_FILE' };
    if (total > OUT_BYTES) return { error: 'BOX_FILES_TOO_BIG' };
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(f?.type || '') ? f.type : 'application/octet-stream';
    out.push({ name: str(f?.name, 120).replace(/[\\/]/g, '_') || 'file', type, bytes });
  }
  return { files: out };
}
async function keepFiles(env, id, mid, files) {
  const kept = [];
  for (const [i, f] of files.entries()) {
    const key = `${FILE_PREFIX}${id}/${mid}-o${i}`;
    await putFile(env, key, f.bytes, f.type, f.name);
    kept.push({ key, name: f.name, type: f.type, size: f.bytes.length });
  }
  return kept;
}
const b64 = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Message ids (theirs and ours) → their thread, so a reply finds its thread.
async function rememberMids(env, deps, id, mids) {
  const list = mids.map(m => String(m || '').trim()).filter(Boolean);
  if (!list.length) return;
  await changeDoc(env, deps, BOX_COLL, MIDS_ID, v => {
    const map = { ...(v?.map || {}) };
    for (const m of list) map[m] = id;
    const keys = Object.keys(map);
    if (keys.length > MIDS_MAX) for (const k of keys.slice(0, keys.length - MIDS_MAX)) delete map[k];
    return { map };
  }).catch(() => {});
}
const midsOf = s => String(s || '').match(/<[^<>\s]+>/g) || [];

// Jay's own address told of a new message (at most once in ALERT_EVERY a thread), with a link to it.
async function alertJay(env, deps, t, m) {
  const set = await mailSettings(env, deps).catch(() => null);
  if (!set?.to || (t.alerted && deps.now() - t.alerted < ALERT_EVERY)) return false;
  const who = t.ch === 'app' ? `${appName(t.who.app)} · 帳戶 ${t.who.ref}` : t.who.name ? `${t.who.name} <${t.who.addr}>` : t.who.addr;
  const link = `${BOX_SITE}/#t=${t.id}`;
  const extra = [m.files?.length ? `附 ${m.files.length} 個檔案` : '', m.log ? '附除錯資料' : ''].filter(Boolean).join('、');
  const html = cardMailHtml({
    eyebrow: t.ch === 'app' ? 'App 內來信' : `寄到 ${t.box}@`,
    headline: t.subject || '（沒有主旨）',
    paras: [`來自 ${who}`, String(m.text || '').slice(0, 600), ...(extra ? [extra] : [])],
    buttons: [{ label: '打開信箱回覆', link }],
    foot: `Orbit 信箱 · ${BOX_SITE.replace('https://', '')}`
  });
  const text = `來自 ${who}\n\n${String(m.text || '').slice(0, 1200)}\n\n${extra}\n打開信箱回覆：${link}`;
  try {
    await sendMail(env, { to: set.to, subject: `[Orbit 信箱] ${t.subject || who}`.slice(0, 200), html, text, from: { name: 'Orbit 信箱', user: 'alerts' }, kind: 'inbox' }, { now: deps.now() });
    await changeThread(env, deps, t.id, x => (x ? { ...x, alerted: deps.now() } : x));
    return true;
  } catch (e) {
    console.log('inbox: alert not sent', String(e?.why || e?.message || e).slice(0, 160));
    return false;
  }
}

// ---- Mail in (worker.js email()) ----
// Which mailbox a mail to `to` is for: privacy@, an address on the list (`users`), a reply to pass@ or alerts@ (hello@'s), else ''.
export function boxOf(to, users = openBoxes(boxesOf()).map(b => b.user)) {
  const m = String(to || '').trim().toLowerCase().match(/^([^@+]+)(?:\+[^@]*)?@(.+)$/);
  if (!m || m[2] !== DOMAIN) return '';
  if (m[1] === PRIVACY_BOX || users.includes(m[1])) return m[1];
  return SENDERS.includes(m[1]) ? 'hello' : '';
}
// The sender for a mail from Jay: an address on the list (else `fallback`) and its name.
const senderOf = (set, user, fallback = 'hello') => {
  const open = openBoxes(set.boxes);
  return open.find(b => b.user === user) || open.find(b => b.user === fallback) || open.find(b => b.user === 'hello');
};
export async function mailIn(message, env, deps, { raw = null, waitUntil = null } = {}) {
  const set = await mailSettings(env, deps).catch(() => ({ boxes: boxesOf() }));
  const box = boxOf(message.to, openBoxes(set.boxes).map(b => b.user));
  if (!box) return 'not ours';
  const bytes = raw || new Uint8Array(await new Response(message.raw).arrayBuffer());
  const mail = parseMail(bytes);
  const now = deps.now();
  const from = mail.from.addr || String(message.from || '').toLowerCase();
  if (!isAddress(from)) return 'no sender';
  let text = (mail.text || textOfHtml(mail.html)).slice(0, MAIL_TEXT_MAX);
  const m = { id: msgId(now), by: 'them', at: now, text, ...(mail.html ? { html: mail.html.slice(0, MAIL_HTML_MAX) } : {}), files: [], mid: mail.messageId, to: mail.to, cc: mail.cc, ...(mail.auto ? { auto: true } : {}) };
  // Its thread: the one a message it answers belongs to, else the same sender's same subject to the same address in 60 days, else a new one.
  const mids = parseDoc(await deps.fsGet(env, BOX_COLL, MIDS_ID))?.map || {};
  let id = [...midsOf(mail.inReplyTo), ...midsOf(mail.references).reverse()].map(x => mids[x]).find(Boolean) || '';
  if (!id && deps.fsList) {
    const want = bareSubject(mail.subject);
    const all = (await deps.fsList(env, BOX_COLL, 300)).map(listed).filter(t => t?.id && t.ch === 'mail');
    id = all.find(t => t.box === box && !t.trash && t.who.addr === from && bareSubject(t.subject) === want && now - t.last < 60 * DAY)?.id || '';
  }
  id ||= threadId(now);
  for (const [i, f] of mail.files.entries()) {
    if (f.bytes.length > FILE_BYTES || i >= 20) continue;
    const key = `${FILE_PREFIX}${id}/${m.id}-${i}`;
    if (env.DATA) await putFile(env, key, f.bytes, f.type, f.name).catch(() => {});
    m.files.push({ key, name: f.name, type: f.type, size: f.bytes.length, ...(f.cid ? { cid: f.cid } : {}) });
  }
  const t = await changeThread(env, deps, id, x =>
    x
      ? { ...x, last: now, seen: false, done: false, trash: 0, msgs: [...x.msgs, m].slice(-200) }
      : { id, ch: 'mail', box, subject: mail.subject.slice(0, 300), who: { name: mail.from.name.slice(0, 120), addr: from }, at: now, last: now, seen: false, done: false, msgs: [m] }
  );
  if (!t) throw new Error('inbox: thread busy');
  await rememberMids(env, deps, id, [mail.messageId]);
  // (An automatic mail, a bounce or an auto-reply, is kept but never alerted.)
  if (!mail.auto && !/^(mailer-daemon|postmaster)@/i.test(from)) {
    const job = alertJay(env, deps, t, m);
    if (waitUntil) waitUntil(job);
    else await job;
  }
  return id;
}

// ---- In the app (/eco { op: 'contact' }) ----
// `c`: the session (eco.js liveSession), or null.
export async function contactOp(ctx, c) {
  const { env, headers, deps, request, body, waitUntil } = ctx;
  if (!c) return deps.errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  const now = deps.now();
  const what = str(body.do, 12);
  const idx = parseDoc(await deps.fsGet(env, BOX_COLL, accountIndex(c.d))) || { threads: [] };
  const mine = async () => (await Promise.all(idx.threads.slice(0, 30).map(id => readThread(env, deps, id)))).filter(t => t?.who?.account === c.d && !t.trash);
  if (what === 'list') {
    if (sessionLimited(`contact-list:${c.s}`, 30, 60_000, now)) return deps.errorJson('RATE_LIMITED', 429, headers, request);
    const list = await mine();
    // (Read now: what Jay wrote is no longer new, here or on the account's dot.)
    for (const t of list.filter(t => t.unreadThem)) await changeThread(env, deps, t.id, x => (x ? { ...x, unreadThem: 0 } : x)).catch(() => {});
    await updateWallet(env, deps, c.d, w => (w.sec?.contact ? { ...w, sec: { ...w.sec, contact: null } } : w)).catch(() => {});
    return deps.json({ threads: list.map(personView) }, 200, headers);
  }
  // 結束對話: the person's case closed (Jay's list says who closed it); writing again opens it.
  if (what === 'close') {
    const id = str(body.thread, 24);
    if (!(await mine()).some(t => t.id === id)) return deps.errorJson('INVALID_JSON', 400, headers, request);
    const t = await changeThread(env, deps, id, x => (x ? { ...x, closed: { by: 'them', at: now }, done: true } : x));
    if (!t) return deps.errorJson('ECO_BUSY', 409, headers, request);
    return deps.json({ ok: true, thread: personView(t) }, 200, headers);
  }
  // A picture of the person's own case (theirs or one Jay sent back), never another's.
  if (what === 'file') {
    if (sessionLimited(`contact-file:${c.s}`, 60, 60_000, now)) return deps.errorJson('RATE_LIMITED', 429, headers, request);
    const key = str(body.key, 200);
    const t = (await mine()).find(x => x.id === str(body.thread, 24));
    if (!t || !env.DATA || !t.msgs.some(m => visible(m) && m.files?.some(f => f.key === key))) return deps.errorJson('INVALID_JSON', 400, headers, request);
    const obj = await env.DATA.get(key);
    if (!obj) return deps.errorJson('INVALID_JSON', 404, headers, request);
    return deps.json({ type: obj.httpMetadata?.contentType || 'application/octet-stream', name: obj.customMetadata?.name || '', data: b64(new Uint8Array(await obj.arrayBuffer())) }, 200, headers);
  }
  if (what !== 'send') return deps.errorJson('INVALID_JSON', 400, headers, request);
  if (!env.DATA) return deps.errorJson('MISSING_STORE', 500, headers, request);
  const text = str(body.text, APP_TEXT_MAX).trim();
  const shots = Array.isArray(body.shots) ? body.shots.slice(0, SHOTS_MAX) : [];
  if (!text && !shots.length) return deps.errorJson('INVALID_JSON', 400, headers, request);
  if (sessionLimited(`contact:${c.s}`, APP_HOUR, 3_600_000, now)) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  const list = await mine();
  const today = list.reduce((n, t) => n + t.msgs.filter(m => m.by === 'them' && twDay(m.at) === twDay(now)).length, 0);
  if (today >= APP_DAY) return deps.errorJson('RATE_LIMITED', 429, headers, request);
  let id = str(body.thread, 24);
  if (id && !list.some(t => t.id === id)) return deps.errorJson('INVALID_JSON', 400, headers, request);
  id ||= threadId(now);
  const m = { id: msgId(now), by: 'them', at: now, text, files: [] };
  for (const [i, s] of shots.entries()) {
    const data = str(s?.data, SHOT_BYTES * 1.4).replace(/^data:[^,]*,/, '');
    const type = /^image\/(jpeg|png|webp)$/.test(s?.type) ? s.type : 'image/jpeg';
    let bytes;
    try {
      bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
    } catch {
      continue;
    }
    if (!bytes.length || bytes.length > SHOT_BYTES) continue;
    const key = `${FILE_PREFIX}${id}/${m.id}-${i}`;
    await putFile(env, key, bytes, type, `截圖 ${i + 1}.${type.split('/')[1]}`);
    m.files.push({ key, name: `截圖 ${i + 1}`, type, size: bytes.length });
  }
  // What went wrong lately on that phone (scrubbed: rec-report.js).
  const report = body.log ? cleanReport(body.log, now) : null;
  if (report) {
    const key = `${FILE_PREFIX}${id}/${m.id}${LOG_END}`;
    await putFile(env, key, JSON.stringify(report), 'application/json', 'log.json');
    m.log = key;
  }
  const app = str(body.app, 12) || c.a || '';
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const kind = ['bug', 'idea', 'ask'].includes(body.kind) ? body.kind : 'ask';
  const subject = { bug: '問題回報', idea: '建議', ask: '問題' }[kind];
  const t = await changeThread(env, deps, id, x =>
    x
      ? { ...x, last: now, seen: false, done: false, closed: null, msgs: [...x.msgs, m].slice(-200) }
      : { id, ch: 'app', box: 'hello', kind, subject: `${appName(app)}：${subject}`, who: { account: c.d, ref: String(c.d).slice(0, 8), app, lang }, at: now, last: now, seen: false, done: false, msgs: [m] }
  );
  if (!t) return deps.errorJson('ECO_BUSY', 409, headers, request);
  if (!idx.threads.includes(id)) await changeDoc(env, deps, BOX_COLL, accountIndex(c.d), v => ({ threads: [id, ...(v?.threads || []).filter(x => x !== id)].slice(0, 50) }));
  const job = alertJay(env, deps, t, m);
  if (waitUntil) waitUntil(job);
  else await job;
  return deps.json({ ok: true, thread: personView(t) }, 200, headers);
}
// What the person sees of a thread: the words both ways, its pictures and files, where the
// case stands, never Jay's notes or what he forwarded.
export function personView(t) {
  return {
    id: t.id,
    subject: t.subject,
    kind: t.kind || 'ask',
    at: t.at,
    last: t.last,
    unread: t.unreadThem || 0,
    state: caseState(t),
    closedBy: t.closed?.by || '',
    msgs: t.msgs.filter(visible).map(m => ({ by: m.by, at: m.at, text: m.text, files: m.files?.length || 0, pics: (m.files || []).map(f => ({ key: f.key, name: f.name, type: f.type, size: f.size })), log: !!m.log }))
  };
}

// ---- The mailbox (site/mail/, the admin ops `box…`: eco-admin.js) ----
// The list's lines, kept while this Worker lives (Jay 12-28: Mail "laggy"): every minute's check and
// every search used to read and parse every thread whole, its mails' HTML too. Now only the ids and
// their stamps are read, and a thread again only when its stamp changed (doc-store's `updated`,
// never the same twice); many changed at once (a new Worker), all in one read as before.
const listKept = new Map();
const LIST_ONE_BY_ONE = 24;
const hayOf = t => [t.subject, t.who?.name, t.who?.addr, t.who?.ref, ...t.msgs.map(m => m.text)].map(s => String(s || '').toLowerCase()).join('\n');
export async function listThreads(env, deps) {
  const ids = (await deps.fsList(env, BOX_COLL, 300, { idsOnly: true })).filter(d => d.id.startsWith('t'));
  // (A store that answers ids with their documents anyway, as the tests' do: those are read as they are.)
  const whole = ids.some(d => d.payload);
  const stale = whole ? ids : ids.filter(d => !d.updateTime || listKept.get(d.id)?.v !== d.updateTime);
  let read = [];
  if (whole) read = ids;
  else if (stale.length > LIST_ONE_BY_ONE || stale.some(d => !d.updateTime)) read = (await deps.fsList(env, BOX_COLL, 300)).filter(d => d.id.startsWith('t'));
  else if (stale.length) read = await Promise.all(stale.map(d => deps.fsGet(env, BOX_COLL, d.id).then(g => ({ id: d.id, payload: g?.exists ? g.payload : '' }))));
  const stampOf = new Map(ids.map(d => [d.id, d.updateTime]));
  for (const d of read) {
    const t = listed(d);
    if (t?.id && stampOf.has(d.id)) listKept.set(d.id, { v: stampOf.get(d.id) || '', sum: summaryOf(t), hay: hayOf(t) });
    else listKept.delete(d.id);
  }
  for (const id of listKept.keys()) if (!stampOf.has(id)) listKept.delete(id);
  return ids.map(d => listKept.get(d.id)).filter(Boolean);
}
// What Jay chooses of an address: only what was sent is changed.
const boxFields = body => ({
  ...(typeof body.name === 'string' ? { name: body.name.trim().slice(0, 60) } : {}),
  ...(BOX_COLORS.includes(body.color) ? { color: body.color } : {}),
  ...(typeof body.orbit === 'boolean' ? { orbit: body.orbit } : {})
});
export const boxOps = {
  // Every thread, newest first; `q`: words to find.
  async box({ env, deps, body }) {
    if (!deps.fsList) return { threads: [] };
    const q = str(body.q, 80).trim().toLowerCase();
    const threads = (await listThreads(env, deps)).filter(x => !q || x.hay.includes(q)).map(x => x.sum).sort((a, b) => b.last - a.last);
    const set = await mailSettings(env, deps).catch(() => ({}));
    return { threads, unseen: threads.filter(t => !t.seen && !t.done && !t.trash).length, me: set.to || '', name: set.name || 'Orbit', reply: set.reply || replyLook(), boxes: set.boxes || boxesOf(), reserved: RESERVED };
  },
  // The domain's addresses, each an inbox of its own (Jay 12-29: a new one was only a name). One added
  // takes mail at once (Email Routing's catch-all); a stopped one added again comes back with its mail.
  async 'box-add'({ env, deps, body }) {
    const user = str(body.user, 60).trim().toLowerCase();
    if (!nameOk(user)) return { error: 'BOX_BAD_USER', status: 400 };
    if (RESERVED.includes(user)) return { error: 'BOX_RESERVED', status: 409 };
    let back = false;
    const next = await changeBoxes(env, deps, list => {
      const was = list.find(b => b.user === user);
      if (was && !was.off) return { error: 'BOX_TAKEN', status: 409 };
      if (!was && list.length >= BOXES_MAX) return { error: 'BOX_TOO_MANY', status: 400 };
      back = !!was;
      const { off, ...kept } = was || { at: deps.now() };
      const box = { ...kept, ...boxFields(body), user };
      return was ? list.map(b => (b === was ? box : b)) : [...list, box];
    });
    return next.error ? next : { ...next, user, back };
  },
  // Its name, colour and style; never the address itself (mail to the old one would be refused).
  async 'box-edit'({ env, deps, body }) {
    const next = await changeBoxes(env, deps, list => (list.some(b => b.user === body.user && !b.off) ? list.map(b => (b.user === body.user ? { ...b, ...boxFields(body) } : b)) : { error: 'BOX_NO_USER', status: 404 }));
    return next;
  },
  // Stopped: mail to it is refused from now; what it had stays, under 已停用.
  async 'box-remove'({ env, deps, body }) {
    if (body.user === 'hello') return { error: 'BOX_KEEP', status: 400 };
    return changeBoxes(env, deps, list => (list.some(b => b.user === body.user && !b.off) ? list.map(b => (b.user === body.user ? { ...b, off: deps.now() } : b)) : { error: 'BOX_NO_USER', status: 404 }));
  },
  // How answers look unless changed for one: { look, accent, sign } (mail.js replyLook).
  async 'box-prefs'({ env, deps, body }) {
    const next = await setMailSettings(env, deps, { reply: body.reply || {} });
    return next.error ? next : { reply: next.reply };
  },
  // Jay's templates (範本, Jay 12-09): listed; one kept under its name (that name's replaced); one dropped.
  async 'box-tpl'({ env, deps, body }) {
    const { tpl } = await mailSettings(env, deps);
    let next = tpl;
    if (body.do === 'save') {
      const name = str(body.name, 40).trim();
      if (!name) return { error: 'TPL_NO_NAME', status: 400 };
      const was = tpl.find(t => t.name === name);
      if (!was && tpl.length >= TPL_MAX) return { error: 'TPL_FULL', status: 400 };
      next = [{ id: was?.id || `t${deps.now().toString(36)}`, name, at: deps.now(), f: body.f && typeof body.f === 'object' ? body.f : {} }, ...tpl.filter(t => t.name !== name)];
    } else if (body.do === 'drop') next = tpl.filter(t => t.id !== body.id);
    else return { tpl };
    const set = await setMailSettings(env, deps, { tpl: next });
    return set.error ? set : { tpl: set.tpl };
  },
  // One thread, opened: seen from now.
  async 'box-thread'({ env, deps, body }) {
    const t = await readThread(env, deps, str(body.id, 24));
    if (!t) return { error: 'BOX_NOT_FOUND', status: 404 };
    if (!t.seen && body.peek !== true) await changeThread(env, deps, t.id, x => (x ? { ...x, seen: true } : x));
    // (A privacy@ request: the account its sender's address is the recovery email of, now, or '': what Jay's one tap would send.)
    const account = t.box === PRIVACY_BOX && t.ch === 'mail' ? { account: (await accountOfMail(env, deps, t.who.addr).catch(() => '')).slice(0, 8) } : {};
    return { thread: { ...t, seen: true, ...account } };
  },
  // A file of a thread, as base64 (a picture shown, a file saved).
  async 'box-file'({ env, deps, body }) {
    const key = str(body.key, 200);
    const t = await readThread(env, deps, str(body.id, 24));
    const known = t?.msgs.some(m => m.log === key || m.files?.some(f => f.key === key));
    if (!known || !env.DATA) return { error: 'BOX_NOT_FOUND', status: 404 };
    const obj = await env.DATA.get(key);
    if (!obj) return { error: 'BOX_NOT_FOUND', status: 404 };
    return { type: obj.httpMetadata?.contentType || 'application/octet-stream', name: obj.customMetadata?.name || '', data: b64(new Uint8Array(await obj.arrayBuffer())) };
  },
  // done/seen: Jay's own marks; closed: an app case 結案 (true) or opened again (false), the person sees it.
  async 'box-set'({ env, deps, body }) {
    const now = deps.now();
    const t = await changeThread(env, deps, str(body.id, 24), x =>
      x
        ? {
            ...x,
            ...(typeof body.done === 'boolean' ? { done: body.done } : {}),
            ...(typeof body.seen === 'boolean' ? { seen: body.seen } : {}),
            ...(typeof body.closed === 'boolean' ? { closed: body.closed ? { by: 'me', at: now } : null, done: body.closed } : {})
          }
        : x
    );
    return t ? { thread: summaryOf(t) } : { error: 'BOX_NOT_FOUND', status: 404 };
  },
  // To 垃圾桶 (gone from a person's app at once), or back out of it.
  async 'box-delete'({ env, deps, body }) {
    const t = await changeThread(env, deps, str(body.id, 24), x => (x ? { ...x, trash: body.back === true ? 0 : deps.now(), seen: true } : x));
    return t ? { thread: summaryOf(t) } : { error: 'BOX_NOT_FOUND', status: 404 };
  },
  // Gone for good: one that's in 垃圾桶, or (no `id`) all of it.
  async 'box-purge'({ env, deps, body }) {
    if (!body.id) return emptyTrash(env, deps, Infinity);
    const t = await readThread(env, deps, str(body.id, 24));
    if (!t?.trash) return { error: 'BOX_NOT_FOUND', status: 404 };
    await dropThread(env, deps, t);
    return { deleted: 1 };
  },
  // An answer: to the app (the thread, a notice, the account's dot) or by mail from hello@ or jay@.
  async 'box-reply'({ env, deps, body }) {
    const t = await readThread(env, deps, str(body.id, 24));
    if (!t) return { error: 'BOX_NOT_FOUND', status: 404 };
    const text = str(body.text, 20_000).trim();
    const out = filesOut(body.files);
    if (out.error) return { error: out.error, status: 400 };
    if (!text && !out.files.length) return { error: 'BOX_EMPTY', status: 400 };
    if (out.files.length && !env.DATA) return { error: 'MISSING_STORE', status: 500 };
    const now = deps.now();
    const m = { id: msgId(now), by: 'me', at: now, text, files: [] };
    // (`close`: an app case answered and closed in one; `done`: Jay's own mark.)
    const marks = x => ({ done: body.done === true || body.close === true ? true : x.done, ...(body.close === true ? { closed: { by: 'me', at: now } } : {}) });
    if (t.ch === 'app') {
      m.via = 'app';
      m.files = await keepFiles(env, t.id, m.id, out.files);
      const next = await changeThread(env, deps, t.id, x => (x ? { ...x, last: now, seen: true, ...marks(x), unreadThem: (x.unreadThem || 0) + 1, msgs: [...x.msgs, m].slice(-200) } : x));
      if (!next) return { error: 'ECO_BUSY', status: 409 };
      await updateWallet(env, deps, t.who.account, w => ({ ...w, sec: { ...(w.sec || {}), contact: { unread: ((w.sec?.contact?.unread || 0) + 1), at: now } } })).catch(() => null);
      const told = deps.notifyNow
        ? await deps.notifyNow(env, t.who.account, t.who.app || 'orbit', 'reply', lang => ({ title: lang === 'en' ? 'Orbit replied' : 'Orbit 回覆你了', body: text.slice(0, 120) || (lang === 'en' ? `${out.files.length} file${out.files.length > 1 ? 's' : ''}` : `${out.files.length} 個檔案`), tag: `contact:${t.id}`, kind: 'reply', url: `${SITE}/${BRANDS[t.who.app]?.slug || 'app'}/` }), 'pass').catch(e => `failed ${e?.message || e}`)
        : 'off';
      return { thread: next, told };
    }
    const set = await mailSettings(env, deps);
    // (A privacy@ request is answered from privacy@ unless Jay picks another.)
    const box = t.box === PRIVACY_BOX && (body.from || PRIVACY_BOX) === PRIVACY_BOX ? { user: PRIVACY_BOX, name: 'Orbit', orbit: true } : senderOf(set, body.from, t.box);
    const from = box.user;
    const r = replyMail(t, body, set);
    const look = mailRender({ ...r, bare: bareFrom(r.look, box) });
    const last = [...t.msgs].reverse().find(x => x.by === 'them' && x.mid);
    const refs = [...new Set([...midsOf(last?.mid), ...t.msgs.flatMap(x => midsOf(x.mid))])].slice(-10).join(' ');
    try {
      const sent = await sendMail(env, { to: t.who.addr, subject: look.subject, html: look.html, text: look.text, from: { name: str(body.name, 60) || box.name || set.name || 'Orbit', user: from }, kind: 'reply', headers: last?.mid ? { 'In-Reply-To': last.mid, References: refs } : {}, attachments: out.files.map(f => ({ filename: f.name, content: b64(f.bytes) })) }, { now });
      m.to = [t.who.addr];
      m.from = `${from}@${DOMAIN}`;
      m.via = sent.via;
      m.html = look.html;
      if (out.files.length) m.files = await keepFiles(env, t.id, m.id, out.files);
    } catch (e) {
      return { failed: e.why || String(e?.message || e) };
    }
    const next = await changeThread(env, deps, t.id, x => (x ? { ...x, last: now, seen: true, ...marks(x), msgs: [...x.msgs, m].slice(-200) } : x));
    return { thread: next };
  },
  // A message sent on to someone else (its words and files), noted in the thread.
  async 'box-forward'({ env, deps, body }) {
    const t = await readThread(env, deps, str(body.id, 24));
    if (!t) return { error: 'BOX_NOT_FOUND', status: 404 };
    const to = addressesOf(body.to);
    if (!to.length || to.length > MAX_TO || to.some(a => !isAddress(a))) return { error: 'MAIL_BAD_ADDRESS', status: 400 };
    const src = t.msgs.find(x => x.id === body.msg) || t.msgs[t.msgs.length - 1];
    const now = deps.now();
    const note = str(body.text, 8000).trim();
    const who = t.ch === 'app' ? `${appName(t.who.app)} 帳戶 ${t.who.ref}` : `${t.who.name || ''} <${t.who.addr}>`.trim();
    const head = `---------- 轉寄的訊息 ----------\n寄件人：${src.by === 'me' ? 'Orbit' : who}\n日期：${new Date(src.at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}\n主旨：${t.subject}`;
    const attachments = [];
    if (env.DATA)
      for (const f of src.files || []) {
        const obj = await env.DATA.get(f.key).catch(() => null);
        if (!obj) continue;
        attachments.push({ filename: f.name, content: b64(new Uint8Array(await obj.arrayBuffer())) });
      }
    const html = `${note ? `<p style="font:15px/1.6 -apple-system,'PingFang TC',sans-serif;white-space:pre-wrap">${esc(note)}</p>` : ''}<div style="border-left:3px solid #c7d2fe;padding:4px 0 4px 14px;margin-top:14px;color:#334155;font:14px/1.6 -apple-system,'PingFang TC',sans-serif"><p style="white-space:pre-wrap;color:#64748b">${esc(head)}</p>${src.html ? src.html : `<p style="white-space:pre-wrap">${esc(src.text)}</p>`}</div>`;
    const set = await mailSettings(env, deps);
    const box = senderOf(set, body.from, t.box);
    const sent = [];
    const failed = [];
    for (const a of to)
      try {
        await sendMail(env, { to: a, subject: `Fwd: ${t.subject}`.slice(0, 200), html, text: `${note}\n\n${head}\n\n${src.text}`, from: { name: box.name || set.name || 'Orbit', user: box.user }, kind: 'forward', attachments }, { now });
        sent.push(a);
      } catch (e) {
        failed.push({ to: a, why: e.why || String(e?.message || e) });
      }
    if (sent.length) await changeThread(env, deps, t.id, x => (x ? { ...x, msgs: [...x.msgs, { id: msgId(now), by: 'me', at: now, text: note, fwd: sent, of: src.id, files: [] }].slice(-200) } : x));
    return { sent, failed };
  },
  // A new mail (the family's looks: mail-look.mjs), one thread a person, from hello@ or jay@; `test`: to Jay alone, kept nowhere.
  async 'box-new'({ env, deps, body }) {
    const set = await mailSettings(env, deps);
    const to = body.test ? [set.to].filter(Boolean) : addressesOf(body.to);
    if (!to.length) return { error: 'MAIL_NO_TO', status: 400 };
    if (to.length > MAX_TO) return { error: 'MAIL_TOO_MANY', status: 400 };
    if (to.some(a => !isAddress(a))) return { error: 'MAIL_BAD_ADDRESS', status: 400 };
    const box = senderOf(set, body.from);
    const look = mailRender({ ...body, bare: bareFrom(body.look, box) });
    if (!look.subject) return { error: 'MAIL_NO_SUBJECT', status: 400 };
    const out = filesOut(body.files);
    if (out.error) return { error: out.error, status: 400 };
    const attachments = out.files.map(f => ({ filename: f.name, content: b64(f.bytes) }));
    const from = box.user;
    const sent = [];
    const failed = [];
    for (const a of to) {
      const now = deps.now();
      try {
        const r = await sendMail(env, { to: a, ...look, from: { name: str(body.name, 60) || box.name || set.name || 'Orbit', user: from }, kind: body.test ? 'try' : 'compose', attachments }, { now });
        sent.push({ to: a, ...r });
        if (body.test) continue;
        const id = threadId(now);
        const mid = msgId(now);
        const files = env.DATA ? await keepFiles(env, id, mid, out.files) : [];
        await deps.fsWrite(env, BOX_COLL, id, JSON.stringify(fit({ id, ch: 'mail', box: from, subject: look.subject, who: { name: '', addr: a }, at: now, last: now, seen: true, done: false, msgs: [{ id: mid, by: 'me', at: now, text: look.text, html: look.html, files, to: [a], from: `${from}@${DOMAIN}`, via: r.via }] })), { exists: false });
      } catch (e) {
        failed.push({ to: a, why: e.why || String(e?.message || e) });
      }
    }
    return { sent, failed };
  }
};

// A message of Jay's sent another way (privacy-mail.js's links) noted in its thread: → the thread.
export async function noteMine(env, deps, id, m, { done = false } = {}) {
  const now = deps.now();
  return changeThread(env, deps, id, x => (x ? { ...x, last: now, seen: true, ...(done ? { done: true } : {}), msgs: [...x.msgs, { id: msgId(now), by: 'me', at: now, files: [], ...m }].slice(-200) } : x));
}

// 垃圾桶's mail past its days gone for good (worker.js, nightly; `until` Infinity: 清空, all of it).
export async function emptyTrash(env, deps, until = deps.now() - TRASH_DAYS * DAY) {
  let deleted = 0;
  if (!deps.fsList) return { deleted };
  for (const { sum } of await listThreads(env, deps)) {
    if (!sum.trash || sum.trash > until) continue;
    const t = await readThread(env, deps, sum.id);
    // (Taken out of it, or answered, since the list was read: kept.)
    if (!t?.trash || t.trash > until) continue;
    await dropThread(env, deps, t);
    deleted++;
  }
  return { deleted };
}

// A thread and its files gone.
async function dropThread(env, deps, t) {
  if (env.DATA) for (const m of t.msgs) for (const key of [...(m.files || []).map(f => f.key), m.log].filter(Boolean)) await env.DATA.delete(key).catch(() => {});
  await deps.fsDelete(env, BOX_COLL, t.id);
  if (t.who?.account) await changeDoc(env, deps, BOX_COLL, accountIndex(t.who.account), v => (v ? { threads: (v.threads || []).filter(x => x !== t.id) } : v), { write: v => (v?.threads?.length ? v : null) }).catch(() => {});
}
// An account deleted (eco.js deleteAccount): its in-app threads with it.
export async function dropAccountThreads(env, deps, account) {
  const idx = parseDoc(await deps.fsGet(env, BOX_COLL, accountIndex(account)));
  for (const id of idx?.threads || []) {
    const t = await readThread(env, deps, id);
    if (t?.who?.account === account) await dropThread(env, deps, t);
  }
  await deps.fsDelete(env, BOX_COLL, accountIndex(account)).catch(() => {});
}
// An account under a new id (a new pass, eco.js moveAccount): its threads point there.
export async function moveAccountThreads(env, deps, from, to) {
  const idx = parseDoc(await deps.fsGet(env, BOX_COLL, accountIndex(from)));
  if (!idx?.threads?.length) return 0;
  for (const id of idx.threads) await changeThread(env, deps, id, x => (x && x.who?.account === from ? { ...x, who: { ...x.who, account: to, ref: String(to).slice(0, 8) } } : x));
  await changeDoc(env, deps, BOX_COLL, accountIndex(to), v => ({ threads: [...new Set([...(v?.threads || []), ...idx.threads])].slice(0, 50) }));
  await deps.fsDelete(env, BOX_COLL, accountIndex(from)).catch(() => {});
  return idx.threads.length;
}
// What an account's copy of its data holds (privacy-mail.js): its in-app threads' words.
export async function accountThreads(env, deps, account) {
  const idx = parseDoc(await deps.fsGet(env, BOX_COLL, accountIndex(account)));
  const out = [];
  for (const id of idx?.threads || []) {
    const t = await readThread(env, deps, id);
    if (t?.who?.account === account) out.push(personView(t));
  }
  return out;
}
