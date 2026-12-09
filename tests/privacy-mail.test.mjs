// privacy@: requests by mail, kept in Jay's mailbox; his one tap sends the links; a copy once in 30 days, deletion always.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest, WALLET_COLLECTION, newPasscode, updateWallet } from '../eco.js';
import { accountOfMail } from '../pass-mail.js';
import { privacyOps, mailLang, unpack, EXPORT_EVERY_MS, EXPORT_TRIES, KINDS } from '../privacy-mail.js';
import { mailIn, boxOps, readThread, PRIVACY_BOX } from '../inbox.js';
import { PRIVACY_USER } from '../privacy-mail.js';
import { gzipSync, deflateRawSync } from 'node:zlib';
import { DOMAIN } from '../kit/domain.mjs';

let runs = 0;
function setup() {
  const store = new Map();
  const sent = [];
  let clock = 1_900_000_000_000 + ++runs * 3_600_000;
  let n = 0;
  let codeN = 0;
  const key = (c, id) => `${c}/${id}`;
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
    upstreamFailed: error => ({ status: 502, data: { error: { code: 'UPSTREAM_FAILED', message: error.message } } }),
    readJsonBody: req => Promise.resolve(req.body),
    INVALID_BODY: Symbol('bad'),
    rateLimitResponse: async () => null,
    fsGet: async (env, c, id) => {
      const d = store.get(key(c, id));
      return d ? { exists: true, ...d } : { exists: false, payload: '', updateTime: '' };
    },
    fsWrite: async (env, c, id, payload, pre) => {
      const had = store.get(key(c, id));
      if (pre?.exists === false && had) throw Object.assign(new Error('exists'), { precondition: true });
      if (pre?.updateTime && had?.updateTime !== pre.updateTime) throw Object.assign(new Error('stale'), { precondition: true });
      const d = { payload, updateTime: `u${++n}` };
      store.set(key(c, id), d);
      return { updateTime: d.updateTime };
    },
    fsDelete: async (env, c, id) => void store.delete(key(c, id)),
    fsList: async (env, c) => [...store.entries()].filter(([k]) => k.startsWith(`${c}/`)).map(([k, d]) => ({ id: k.slice(c.length + 1), payload: d.payload, updateTime: d.updateTime })),
    fsCollections: async () => [...new Set([...store.keys()].map(k => k.split('/')[0]))],
    fsBatch: async () => {},
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 7 + i * 13) % 32]).join('');
    },
    sendMail: async (env, mail) => void sent.push(mail),
    mailReady: () => true,
    now: () => (clock += 1000)
  };
  const env = { STORE: {}, ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on' };
  const waits = [];
  const post = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, '1.1.1.1', deps, p => waits.push(p));
  const settle = () => Promise.all(waits.splice(0));
  return { store, deps, env, post, sent, settle, now: () => clock, advance: ms => (clock += ms) };
}
// (A pass already in use, signed in with it: a never-used one would sign in fresh, for `rotate` only.)
async function account(t) {
  const { passcode, docId } = await newPasscode(t.env, t.deps);
  await updateWallet(t.env, t.deps, docId, w => ({ ...w, v2: t.now(), apps: { match: { t: t.now() } } }), { create: true });
  const res = await t.post({ op: 'login', passcode, app: 'match' });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return { ...res.data, passcode };
}
async function link(t, qt, addr) {
  assert.equal((await t.post({ op: 'mail-begin', qt, addr })).status, 200);
  await t.settle();
  const code = t.sent.at(-1).text.match(/\b(\d{6})\b/)[1];
  return t.post({ op: 'mail-confirm', qt, code });
}
// A mail to privacy@, as Email Routing hands it over: kept in Jay's mailbox (inbox.js mailIn).
let mids = 0;
const enc = v => `=?UTF-8?B?${Buffer.from(v).toString('base64')}?=`;
async function deliver(t, from, { Subject = 'My data', to = `privacy@${DOMAIN}`, extra = '' } = {}) {
  const raw = `From: <${from}>\r\nTo: ${to}\r\nSubject: ${enc(Subject)}\r\nMessage-ID: <m${++mids}@x>\r\n${extra}Content-Type: text/plain; charset=utf-8\r\n\r\nplease`;
  return mailIn({ to, from }, t.env, t.deps, { raw: new TextEncoder().encode(raw) });
}
// …then Jay's one tap there (admin op box-privacy): → the mail it sent, its links (by kind) and the account it leads to.
async function tap(t, id, body = {}) {
  const out = [];
  t.env.MAIL = { send: async m => (out.push(m), { messageId: 'x' }) };
  const r = await privacyOps['box-privacy']({ env: t.env, deps: t.deps, body: { id, ...body } });
  delete t.env.MAIL;
  const urls = out[0]?.text.match(/https:\S+\/privacy\/request\/#\S+/g) || [];
  const order = ['export', 'delete', 'stop'];
  return { ...r, mail: out[0], sent: out.length, links: Object.fromEntries(order.map((k, n) => [k, urls[n]])), docId: r.account ?? null, lang: /&l=en$/.test(urls[0] || '') ? 'en' : 'zh' };
}
async function ask(t, from, headers = {}) {
  return tap(t, await deliver(t, from, headers));
}
const tokenOf = (link, kind) => new URLSearchParams(link[kind].split('#')[1]).get('t');

test('privacy@ is kept in Jay’s mailbox and answered by nobody else (Jay 12-09); his one tap sends the links from privacy@, as an answer; the thread says so, the links kept nowhere', async () => {
  const t = setup();
  assert.equal(PRIVACY_USER, PRIVACY_BOX);
  assert.deepEqual(KINDS, ['export', 'delete', 'stop']);
  const out = [];
  t.env.MAIL = { send: async m => (out.push(m), { messageId: 'x' }) };
  const id = await deliver(t, 'a@example.com', { Subject: '刪除我的資料' });
  delete t.env.MAIL;
  assert.ok(id, 'kept');
  assert.equal(out.length, 0, 'nothing answered by itself');
  const kept = await readThread(t.env, t.deps, id);
  assert.equal(kept.box, 'privacy');
  assert.equal(kept.ch, 'mail');
  // (Before the tap: whether the address is an account's recovery email.)
  assert.equal((await boxOps['box-thread']({ env: t.env, deps: t.deps, body: { id } })).thread.account, '');
  const r = await tap(t, id);
  assert.equal(r.sent, 1);
  assert.equal(r.mail.to, 'a@example.com');
  assert.equal(r.mail.from.email, `privacy@${DOMAIN}`);
  assert.equal(r.mail.subject, '你的 Orbit 資料請求');
  assert.ok(r.links.export && r.links.delete && r.links.stop);
  const after = await readThread(t.env, t.deps, id);
  const note = after.msgs.at(-1);
  assert.equal(note.by, 'me');
  assert.equal(note.from, `privacy@${DOMAIN}`);
  assert.match(note.text, /已寄出資料請求連結/);
  assert.doesNotMatch(JSON.stringify(after), /privacy\/request/, 'no link kept');
  assert.equal(after.done, true);
  // (Only a privacy@ thread.)
  const hello = await deliver(t, 'b@example.com', { to: `hello@${DOMAIN}` });
  assert.equal((await privacyOps['box-privacy']({ env: t.env, deps: t.deps, body: { id: hello } })).error, 'BOX_NOT_FOUND');
  // (A robot's mail is kept too, and nothing goes back by itself.)
  const sent = [];
  t.env.MAIL = { send: async m => (sent.push(m), { messageId: 'x' }) };
  assert.ok(await deliver(t, 'mailer-daemon@example.com', { extra: 'Auto-Submitted: auto-replied\r\n' }));
  assert.equal(sent.length, 0);
  // (Jay's own answer to it goes from privacy@ too.)
  const ans = await boxOps['box-reply']({ env: t.env, deps: t.deps, body: { id, text: '已經幫你刪除了' } });
  assert.ok(ans.thread, JSON.stringify(ans));
  assert.equal(sent.at(-1).from.email, `privacy@${DOMAIN}`);
  delete t.env.MAIL;
});

test('from the recovery email the link alone does it; a copy once in 30 days', async () => {
  const t = setup();
  const a = await account(t);
  await link(t, a.token, 'me@example.com');
  const id = await deliver(t, 'Me@Example.com');
  const shown = (await boxOps['box-thread']({ env: t.env, deps: t.deps, body: { id } })).thread.account;
  assert.match(shown, /^[0-9a-f]{8}$/, 'the thread shows the account before the tap');
  const r = await tap(t, id);
  assert.equal(r.docId, shown);
  assert.match((await readThread(t.env, t.deps, id)).msgs.at(-1).text, new RegExp(`帳戶 ${shown} 的救援信箱`));
  const exp = await t.post({ op: 'privacy', token: tokenOf(r.links, 'export') });
  assert.equal(exp.status, 200, JSON.stringify(exp.data));
  assert.equal(exp.data.file.account.recoveryEmail, 'me@example.com');
  assert.match(exp.data.file.downloadedAt, /^\d{4}-\d\d-\d\dT/);
  // (Another mail's link inside the 30 days: none.)
  t.advance(3_600_000);
  const soon = await ask(t, 'me@example.com');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(soon.links, 'export') })).data.error.code, 'PRIVACY_EXPORT_WAIT');
  t.advance(EXPORT_EVERY_MS + 1);
  const later = await ask(t, 'me@example.com');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(later.links, 'export') })).status, 200);
});

test('from another address the pass is asked; deletion takes the account and its recovery email', async () => {
  const t = setup();
  const a = await account(t);
  await link(t, a.token, 'me@example.com');
  const r = await ask(t, 'stranger@example.com');
  assert.equal(r.docId, '');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(r.links, 'stop') })).data.error.code, 'PRIVACY_NEEDS_PASS');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(r.links, 'stop'), passcode: 'ZZZZZZZZZZ' })).status, 404);
  const stop = await t.post({ op: 'privacy', token: tokenOf(r.links, 'stop'), passcode: a.passcode });
  assert.equal(stop.data.stopped, true);
  const id = await accountOfMail(t.env, t.deps, 'me@example.com');
  assert.equal(JSON.parse(t.store.get(`${WALLET_COLLECTION}/${id}`).payload).settings.usage.value, 'off');
  const del = await t.post({ op: 'privacy', token: tokenOf(r.links, 'delete'), passcode: a.passcode });
  assert.equal(del.data.deleted, true);
  assert.equal(t.store.has(`${WALLET_COLLECTION}/${id}`), false);
  assert.equal(await accountOfMail(t.env, t.deps, 'me@example.com'), '');
});

test('a link from a recovery email works only while it still is the account’s: changed since, the pass is asked (12-09)', async () => {
  const t = setup();
  const a = await account(t);
  await link(t, a.token, 'old@example.com');
  const r = await ask(t, 'old@example.com');
  assert.ok(r.docId);
  // (The owner changes it: their pass shows it's them, eco.js proven.)
  t.advance(120_000);
  const begin = await t.post({ op: 'mail-begin', qt: a.token, addr: 'new@example.com', passcode: a.passcode });
  assert.equal(begin.status, 200, JSON.stringify(begin.data));
  await t.settle();
  const changed = await t.post({ op: 'mail-confirm', qt: a.token, code: t.sent.at(-1).text.match(/\b(\d{6})\b/)[1] });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(r.links, 'delete') })).data.error.code, 'PRIVACY_NEEDS_PASS');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(r.links, 'export') })).data.error.code, 'PRIVACY_NEEDS_PASS');
  const id = await accountOfMail(t.env, t.deps, 'new@example.com');
  assert.ok(t.store.has(`${WALLET_COLLECTION}/${id}`), 'still there');
  const stop = await t.post({ op: 'privacy', token: tokenOf(r.links, 'stop'), passcode: a.passcode });
  assert.equal(stop.data.stopped, true, 'with the pass it is theirs');
  // (A new request from the new address: the link alone again.)
  const now = await ask(t, 'new@example.com');
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(now.links, 'stop') })).data.stopped, true);
});

test('a link is good 24 hours, and only as a privacy link', async () => {
  const t = setup();
  const r = await ask(t, 'x@example.com');
  t.advance(24 * 3_600_000 + 1);
  assert.equal((await t.post({ op: 'privacy', token: tokenOf(r.links, 'delete'), passcode: 'ABCDEFGHJK' })).data.error.code, 'PRIVACY_LINK_OLD');
  assert.equal((await t.post({ op: 'privacy', token: 'abc.def' })).data.error.code, 'PRIVACY_LINK_OLD');
});

test('the links’ mail is in one language, the request’s own unless Jay picks', async () => {
  const h = o => new Map(Object.entries(o));
  assert.equal(mailLang(h({ Subject: '刪除帳號' })), 'zh');
  assert.equal(mailLang(h({ Subject: '=?UTF-8?B?5Yiq6Zmk5biz6Jmf?=' })), 'zh');
  assert.equal(mailLang(h({ Subject: 'Delete my data' })), 'en');
  assert.equal(mailLang(h({ Subject: 'hi', 'Content-Language': 'zh-TW' })), 'zh');
  assert.equal(mailLang(h({})), 'zh');
  const t = setup();
  const en = await ask(t, 'a@example.com', { Subject: 'My data please' });
  assert.equal(en.lang, 'en');
  assert.match(en.links.export, /&l=en$/);
  const html = en.mail.html;
  assert.match(html, /Download a copy of my data/);
  assert.doesNotMatch(html, /下載/);
  const zh = await ask(t, 'b@example.com', { Subject: '我的資料' });
  assert.match(zh.links.delete, /&l=zh$/);
  // (Jay may pick the other.)
  const picked = await tap(t, await deliver(t, 'c@example.com', { Subject: '我的資料' }), { lang: 'en' });
  assert.match(picked.links.stop, /&l=en$/);
});

test('a copy holds each app unpacked, as it reads', async () => {
  const data = { a: [1, 2], b: '中文' };
  const gz = `m1:${gzipSync(JSON.stringify(data)).toString('base64')}`;
  assert.deepEqual(await unpack(gz), data);
  assert.deepEqual(await unpack('w1:{"a":[1,2],"b":"中文"}'), data);
  assert.deepEqual(await unpack(JSON.stringify(data)), data);
  assert.equal(await unpack('plain words'), 'plain words');
  // (Class's backup text: base91 of deflate-raw, between [ORBIT] marks.)
  const B91 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+,-./:;<=>?@[]^_`{|}~';
  const bytes = deflateRawSync(JSON.stringify(data));
  let b = 0, n = 0, out = '';
  for (const x of bytes) {
    b |= x << n;
    n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) { b >>= 13; n -= 13; } else { v = b & 16383; b >>= 14; n -= 14; }
      out += B91[v % 91] + B91[Math.floor(v / 91)];
    }
  }
  if (n > 0) { out += B91[b % 91]; if (n > 7 || b > 90) out += B91[Math.floor(b / 91)]; }
  assert.deepEqual(await unpack(`[ORBIT]${out}[/ORBIT]`), data);
});

test('the owner’s own copy comes unlocked: the apps’ data and the wallet’s locked parts opened for the verified ask (Jay 11-15: "give user decrypted ones")', async () => {
  const { sealSweep, ECO_APPS } = await import('../eco.js');
  const t = setup();
  const a = await account(t);
  await link(t, a.token, 'me2@example.com');
  const places = { places: [[24.8, 121.0]] };
  const w = await handleEcoRequest({ method: 'POST', url: 'https://w/eco?app=match', body: { op: 'write', qt: a.token, payload: '{"follow":["LAL"]}', wallet: { settings: { 'fb:transit': { value: places, t: t.now() } } } } }, t.env, {}, '1.1.1.1', t.deps, () => {});
  assert.equal(w.status, 200, JSON.stringify(w.data));
  await sealSweep(t.env, t.deps);
  const stored = [...t.store.entries()].find(([k]) => k.startsWith(`${ECO_APPS.match.collection}/`))[1];
  assert.match(stored.payload, /^e1:/, 'locked where it is kept');
  const r = await ask(t, 'me2@example.com');
  const exp = await t.post({ op: 'privacy', token: tokenOf(r.links, 'export') });
  assert.equal(exp.status, 200, JSON.stringify(exp.data));
  const file = exp.data.file;
  assert.deepEqual(file.apps['Orbit Sports'], { follow: ['LAL'] });
  assert.deepEqual(file.account.settings['fb:transit'].value, places);
  assert.ok(!JSON.stringify(file).includes('e1:'), 'nothing locked left in it');
  assert.equal(file.account.vault, undefined);
});

// A copy that never arrived isn't 30 days' wait (2026-11-17): the count was kept before the file was on its
// way, so a connection that dropped, or a mail app's own browser that saves no file, left the person without
// their data and a link that said 30 天內下載過了. The same link works EXPORT_TRIES times in all.
test('the same link downloads the copy again, three times in all; the 30 days run from the first', async () => {
  const t = setup();
  const a = await account(t);
  await link(t, a.token, 'again@example.com');
  const r = await ask(t, 'again@example.com');
  const get = () => t.post({ op: 'privacy', token: tokenOf(r.links, 'export') });
  const first = t.now();
  for (let i = 0; i < EXPORT_TRIES; i++) assert.equal((await get()).status, 200, `try ${i + 1}`);
  const fourth = await get();
  assert.equal(fourth.data.error.code, 'PRIVACY_EXPORT_WAIT');
  assert.ok(Math.abs(fourth.data.error.next - (first + EXPORT_EVERY_MS)) < 60_000, 'counted from the first download');
});

// Full-width letters and digits (a 注音 keyboard's) at the Worker too (2026-11-17): the pass typed on the
// confirm page went as typed and was called wrong, and a mailed code sent as typed was never used.
const wide = text => String(text).replace(/[!-~]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
test('a pass typed full-width on the confirm page, and a mailed code sent full-width, count', async () => {
  const t = setup();
  const a = await account(t);
  const r = await ask(t, 'stranger2@example.com');
  const stop = await t.post({ op: 'privacy', token: tokenOf(r.links, 'stop'), passcode: wide(a.passcode) });
  assert.equal(stop.data.stopped, true, JSON.stringify(stop.data));
  assert.equal((await t.post({ op: 'mail-begin', qt: a.token, addr: 'wide@example.com' })).status, 200);
  await t.settle();
  const code = t.sent.at(-1).text.match(/\b(\d{6})\b/)[1];
  assert.equal((await t.post({ op: 'mail-confirm', qt: a.token, code: wide(code) })).status, 200);
});
