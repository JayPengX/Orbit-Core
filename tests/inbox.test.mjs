// The mailbox (inbox.js, Jay 2026-12-07): 聯絡 Orbit from an app lands in one
// thread with its pictures and diagnostics; Jay's answer goes back to that
// person only (the thread, the account's dot) and is read once opened; the
// limits hold; a mail in finds its thread by In-Reply-To or by sender and subject.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest } from '../eco.js';
import { docStore, SCHEMA, parseDoc } from '../doc-store.js';
import { mailIn, boxOf, personView, fit, bareSubject, BOX_COLL, APP_HOUR, THREAD_MAX } from '../inbox.js';
import { DOMAIN } from '../kit/domain.mjs';
import { exportOf } from '../privacy-mail.js';
import { readToken } from '../orbit-token.js';
import { fakeD1 } from './fake-d1.mjs';
import { newPass } from './new-pass.mjs';

const T0 = Date.parse('2026-12-07T02:00:00Z');
const fakeR2 = () => {
  const m = new Map();
  return {
    m,
    put: async (key, bytes, meta) => void m.set(key, { bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, meta }),
    get: async key => (m.has(key) ? { arrayBuffer: async () => m.get(key).bytes.buffer, httpMetadata: m.get(key).meta.httpMetadata, customMetadata: m.get(key).meta.customMetadata } : null),
    delete: async key => void m.delete(key)
  };
};
function setup() {
  const DOCS = docStore();
  let clock = T0;
  let codeN = 0;
  const told = [];
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
    readJsonBody: req => Promise.resolve(req.body),
    INVALID_BODY: Symbol('bad'),
    rateLimitResponse: async () => null,
    fsGet: DOCS.get,
    fsWrite: DOCS.write,
    fsDelete: DOCS.delete,
    fsList: DOCS.list,
    fsCollections: DOCS.collections,
    fsBatch: DOCS.batch,
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 7 + i * 13) % 32]).join('');
    },
    notifyNow: async (env, account, app, kind, make) => (told.push({ account, app, kind, note: make('zh') }), 'sent'),
    now: () => clock
  };
  const env = { STORE: fakeD1(SCHEMA), DATA: fakeR2(), ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on', ECO_ADMIN_TOKEN: 'o'.repeat(40) };
  const call = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, '1.1.1.1', deps);
  const admin = async (action, extra = {}) => (await call({ op: 'admin', token: 'o'.repeat(40), action, ...extra })).data;
  const get = qt => handleEcoRequest({ method: 'GET', url: `https://w/eco?qt=${encodeURIComponent(qt)}&app=match` }, env, {}, '1.1.1.1', deps);
  return { env, deps, call, get, admin, told, advance: ms => (clock += ms) };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64').toString('base64');

test('聯絡 Orbit: a message with a screenshot and diagnostics lands in the mailbox; Jay answers in the app; the dot clears when read', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'match')).data;
  const sent = await t.call({ op: 'contact', qt: made.token, do: 'send', kind: 'bug', app: 'match', text: '賽程頁打不開', shots: [{ data: PNG, type: 'image/png' }], log: { app: 'match', log: [{ kind: 'error', at: T0, data: { message: 'TypeError: x is undefined' } }, { kind: 'tap', at: T0, data: {} }] } });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const id = sent.data.thread.id;
  assert.equal(sent.data.thread.msgs[0].files, 1, 'the person sees one picture went');

  const box = await t.admin('box');
  assert.equal(box.threads.length, 1);
  assert.equal(box.threads[0].ch, 'app');
  assert.match(box.threads[0].subject, /問題回報/);
  assert.equal(box.threads[0].files, 1);
  const open = (await t.admin('box-thread', { id })).thread;
  const shotKey = open.msgs[0].files[0].key;
  assert.ok(t.env.DATA.m.has(shotKey), 'the picture is kept in R2');
  assert.equal((await t.admin('box-file', { id, key: shotKey })).data, PNG, 'the mailbox reads the picture back');
  assert.ok(open.msgs[0].log && t.env.DATA.m.has(open.msgs[0].log), 'the diagnostics are kept');
  const log = JSON.parse(Buffer.from((await t.admin('box-file', { id, key: open.msgs[0].log })).data, 'base64').toString());
  assert.deepEqual(log.log.map(e => e.kind), ['error'], 'only what went wrong, never taps');
  assert.ok((await t.admin('box-file', { id, key: 'private/bugs/other' })).error, 'only a file of that thread');

  const reply = await t.admin('box-reply', { id, text: '謝謝回報，已經修好了' });
  assert.equal(reply.told, 'sent');
  assert.equal(t.told[0].kind, 'reply');
  assert.match(t.told[0].note.url, /\/sports\/$/, 'the notice opens the app it was written from');
  const before = await t.get(made.token);
  assert.equal(before.data.wallet.contact?.unread, 1, 'the account shows one unread answer');

  const list = await t.call({ op: 'contact', qt: made.token, do: 'list' });
  assert.equal(list.data.threads[0].msgs.at(-1).text, '謝謝回報，已經修好了');
  assert.equal(list.data.threads[0].msgs.at(-1).by, 'me');
  const after = await t.get(made.token);
  assert.equal(after.data.wallet.contact, undefined, 'read: the dot is gone');
  // The person's own copy of their data holds the conversation.
  const copy = await exportOf(t.env, t.deps, (await readToken('test-secret', made.token, 'ses', 0)).d);
  assert.deepEqual(copy.contactOrbit[0].msgs.map(m => m.by), ['them', 'me']);

  // Another person never sees it, and can't write into it.
  const other = (await newPass(t.call, t.deps, 'match')).data;
  assert.deepEqual((await t.call({ op: 'contact', qt: other.token, do: 'list' })).data.threads, []);
  assert.equal((await t.call({ op: 'contact', qt: other.token, do: 'send', thread: id, text: 'hi' })).status, 400);
  assert.equal((await t.call({ op: 'contact', do: 'list' })).status, 401, 'signed out: nothing');
});

test('聯絡 Orbit: at most a few an hour, and nothing empty', async () => {
  const t = setup();
  // (Another hour than the test before: the limit is counted in memory by session.)
  t.advance(5 * 3_600_000);
  const made = (await newPass(t.call, t.deps, 'weather')).data;
  assert.equal((await t.call({ op: 'contact', qt: made.token, do: 'send', text: '  ' })).status, 400);
  for (let i = 0; i < APP_HOUR; i++) assert.equal((await t.call({ op: 'contact', qt: made.token, do: 'send', kind: 'idea', text: `想法 ${i}` })).status, 200);
  const over = await t.call({ op: 'contact', qt: made.token, do: 'send', text: 'one more' });
  assert.equal(over.status, 429);
  assert.equal(over.data.error.code, 'RATE_LIMITED');
});

test('the person sees the words both ways, never a note Jay kept or the mail he forwarded', () => {
  const v = personView({ id: 't1', subject: 's', at: 1, last: 2, unreadThem: 1, msgs: [{ by: 'them', at: 1, text: 'hi', files: [{}], log: 'k' }, { by: 'me', at: 2, text: 'fwd', fwd: true }, { by: 'me', at: 3, text: 'ans', via: 'app' }] });
  assert.deepEqual(v.msgs.map(m => m.text), ['hi', 'ans']);
  assert.equal(v.msgs[0].files, 1);
  assert.equal(v.msgs[0].log, true);
});

test('mail in: hello@, jay@ and replies to pass@/alerts@ are the mailbox’s; a reply finds its thread', async () => {
  assert.equal(boxOf(`hello@${DOMAIN}`), 'hello');
  assert.equal(boxOf(`Jay+x@${DOMAIN}`), 'jay');
  assert.equal(boxOf(`pass@${DOMAIN}`), 'hello');
  assert.equal(boxOf(`privacy@${DOMAIN}`), '', 'privacy@ stays with its own code');
  assert.equal(boxOf('hello@example.com'), '');

  const t = setup();
  const mail = (subject, extra = '') => ({ to: `hello@${DOMAIN}`, from: 'a@example.com', raw: null, _raw: `From: Ann <a@example.com>\r\nTo: hello@${DOMAIN}\r\nSubject: ${subject}\r\nMessage-ID: <${subject.length}.${extra.length}@x>\r\n${extra}Content-Type: text/plain; charset=utf-8\r\n\r\n你好` });
  const first = mail('問題');
  const id = await mailIn(first, t.env, t.deps, { raw: new TextEncoder().encode(first._raw) });
  assert.match(id, /^t/);
  const reply = mail('Re: 問題', 'In-Reply-To: <2.0@x>\r\n');
  t.advance(60_000);
  assert.equal(await mailIn(reply, t.env, t.deps, { raw: new TextEncoder().encode(reply._raw) }), id, 'In-Reply-To: the same thread');
  const again = mail('RE: 問題', 'X: y\r\n');
  t.advance(60_000);
  assert.equal(await mailIn(again, t.env, t.deps, { raw: new TextEncoder().encode(again._raw) }), id, 'same sender, same subject: the same thread');
  const other = mail('別的事');
  assert.notEqual(await mailIn(other, t.env, t.deps, { raw: new TextEncoder().encode(other._raw) }), id);
  const kept = parseDoc(await t.deps.fsGet(t.env, BOX_COLL, id));
  assert.equal(kept.msgs.length, 3);
  assert.equal(kept.who.addr, 'a@example.com');
  assert.equal(kept.seen, false);
  assert.equal(bareSubject('回覆：Fwd: Re: Hi'), 'hi');
});

test('a thread past D1’s row size drops old HTML before old messages', () => {
  const big = 'x'.repeat(THREAD_MAX / 2);
  const t = { id: 't1', msgs: [{ text: 'a', html: big }, { text: 'b', html: big }, { text: 'c' }] };
  const f = fit(t);
  assert.ok(JSON.stringify(f).length <= THREAD_MAX);
  assert.equal(f.msgs.length, 3, 'every message kept');
  assert.equal(f.msgs[0].html, undefined);
  assert.equal(f.msgs[0].text, 'a');
});
