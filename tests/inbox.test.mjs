// The mailbox (inbox.js, Jay 2026-12-07): 聯絡 Orbit from an app lands in one
// thread with its pictures and diagnostics; Jay's answer goes back to that
// person only (the thread, the account's dot) and is read once opened; the
// limits hold; a mail in finds its thread by In-Reply-To or by sender and subject.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest } from '../eco.js';
import { docStore, SCHEMA, parseDoc } from '../doc-store.js';
import { mailIn, boxOf, personView, fit, bareSubject, caseState, replyMail, filesOut, emptyTrash, BOX_COLL, APP_HOUR, THREAD_MAX, OUT_BYTES } from '../inbox.js';
import { boxesOf } from '../mail.js';
import { mailRender } from '../site/admin/mail-look.mjs';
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
    notifyNow: async (env, account, app, kind, make, group) => (told.push({ account, app, kind, group, note: make('zh') }), 'sent'),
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
  assert.equal(t.told[0].group, 'pass', 'Jay’s answer follows 聯絡 Orbit’s own switch, not the app’s');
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
  assert.equal(boxOf(`privacy@${DOMAIN}`, []), 'privacy', 'privacy@ is the mailbox’s, on no list (Jay 12-09: his to answer)');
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

test('a case: the person or Jay closes it, each sees who did; writing again opens it', async () => {
  const t = setup();
  t.advance(10 * 3_600_000);
  const made = (await newPass(t.call, t.deps, 'match')).data;
  const id = (await t.call({ op: 'contact', qt: made.token, do: 'send', kind: 'bug', text: '比分不動' })).data.thread.id;
  const mine = async () => (await t.call({ op: 'contact', qt: made.token, do: 'list' })).data.threads.find(x => x.id === id);
  assert.equal((await mine()).state, 'open');
  await t.admin('box-reply', { id, text: '我看一下' });
  assert.equal((await mine()).state, 'answered', 'Jay wrote last: answered');

  const closed = await t.call({ op: 'contact', qt: made.token, do: 'close', thread: id });
  assert.equal(closed.data.thread.state, 'closed');
  assert.equal(closed.data.thread.closedBy, 'them');
  const row = (await t.admin('box')).threads.find(x => x.id === id);
  assert.equal(row.closed, 'them', 'Jay sees the person closed it');
  assert.equal(row.done, true, 'and it leaves his 待處理');

  await t.call({ op: 'contact', qt: made.token, do: 'send', thread: id, text: '又不動了' });
  assert.equal((await mine()).state, 'open', 'a new message opens it again');
  assert.equal((await t.admin('box')).threads.find(x => x.id === id).done, false);

  await t.admin('box-reply', { id, text: '修好了', close: true });
  const v = await mine();
  assert.equal(v.state, 'closed');
  assert.equal(v.closedBy, 'me', 'answered and closed by Jay in one');
  await t.admin('box-set', { id, closed: false });
  assert.equal((await mine()).state, 'answered', 'Jay opens it again');

  const other = (await newPass(t.call, t.deps, 'match')).data;
  assert.equal((await t.call({ op: 'contact', qt: other.token, do: 'close', thread: id })).status, 400, 'nobody else closes it');
});

test('a case’s pictures: Jay’s answer may carry files; the person reads their own case’s, never another’s', async () => {
  const t = setup();
  t.advance(20 * 3_600_000);
  const made = (await newPass(t.call, t.deps, 'match')).data;
  const id = (await t.call({ op: 'contact', qt: made.token, do: 'send', text: '看這裡', shots: [{ data: PNG, type: 'image/png' }] })).data.thread.id;
  const r = await t.admin('box-reply', { id, text: '', files: [{ name: '修好的樣子.png', type: 'image/png', data: PNG }] });
  assert.equal(r.thread.msgs.at(-1).files.length, 1, 'an answer of only a picture goes');
  const v = (await t.call({ op: 'contact', qt: made.token, do: 'list' })).data.threads[0];
  const pic = v.msgs.at(-1).pics[0];
  assert.equal(pic.name, '修好的樣子.png');
  const got = await t.call({ op: 'contact', qt: made.token, do: 'file', thread: id, key: pic.key });
  assert.equal(got.data.data, PNG);
  assert.equal((await t.call({ op: 'contact', qt: made.token, do: 'file', thread: id, key: 'private/mail/tother/m1-0' })).status, 400, 'only a file of that case');
  const other = (await newPass(t.call, t.deps, 'match')).data;
  assert.equal((await t.call({ op: 'contact', qt: other.token, do: 'file', thread: id, key: pic.key })).status, 400, 'another person reads nothing');
});

test('files Jay sends: decoded, at most a few, under the body limit; a mail with files never goes without them', async () => {
  assert.equal(filesOut([{ name: 'a/b.txt', type: 'text/plain', data: btoa('hi') }]).files[0].name, 'a_b.txt');
  assert.equal(filesOut([{ name: 'x', data: btoa('x'.repeat(OUT_BYTES + 1)) }]).error, 'BOX_FILES_TOO_BIG');
  assert.equal(filesOut([{ name: 'x', data: '' }]).error, 'BOX_BAD_FILE');

  const t = setup();
  const sent = [];
  t.env.MAIL = { send: async m => (sent.push(m), { messageId: 'x' }) };
  const raw = `From: Ann <a@example.com>\r\nTo: hello@${DOMAIN}\r\nSubject: Hi\r\nMessage-ID: <1@x>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n你好`;
  const id = await mailIn({ to: `hello@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: new TextEncoder().encode(raw) });
  const r = await t.admin('box-reply', { id, text: '附件給你', files: [{ name: 'a.txt', type: 'text/plain', data: btoa('hi') }] });
  assert.match(r.failed, /附件/, 'Cloudflare sends no files: refused, not sent bare');
  assert.equal(sent.length, 0);
  const ok = await t.admin('box-reply', { id, text: '收到' });
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /a@example\.com|Ann/, 'their message quoted under the answer');
  assert.ok(ok.thread.msgs.at(-1).html, 'the thread keeps the mail as it went');
});

test('a mail answer looks as chosen, else as Jay’s default; the preview renders the same', async () => {
  const thread = { ch: 'mail', subject: '問題', who: { name: 'Ann', addr: 'a@example.com' }, msgs: [{ by: 'them', at: T0, text: '你好\n第二行' }] };
  const def = replyMail(thread, { text: '嗨' }, { reply: { look: 'note', accent: 'news', sign: 'J' } });
  assert.deepEqual([def.look, def.accent, def.sign, def.subject], ['note', 'news', 'J', 'Re: 問題']);
  assert.equal(replyMail(thread, { text: '嗨', look: 'plain', sign: '' }, { reply: { look: 'note' } }).look, 'plain', 'one answer’s own look wins');
  assert.equal(replyMail(thread, { text: '嗨', look: 'nope' }).look, 'plain', 'an unknown look: the simple one');
  const m = mailRender(def);
  assert.match(m.text, /Ann 寫道：\n> 你好\n> 第二行/);
  assert.match(m.html, /Ann 寫道/);

  const t = setup();
  assert.deepEqual((await t.admin('box-prefs', { reply: { look: 'thanks', accent: 'weather', sign: 'Orbit 團隊', style: { font: 'serif', bogus: 1 } } })).reply, { look: 'thanks', accent: 'weather', sign: 'Orbit 團隊', style: { font: 'serif' } });
  assert.equal((await t.admin('box')).reply.look, 'thanks', 'kept for the next answer, on any device');
});

test('純文字 goes as plain words alone, in a reply too; templates are kept by name, replaced, dropped', async () => {
  const t = setup();
  const sent = [];
  t.env.MAIL = { send: async m => (sent.push(m), { messageId: 'x' }) };
  const r = await t.admin('box-new', { look: 'text', subject: '會議', body: '嗨\n\n**改到三點**', sign: 'Jay', to: 'a@example.com', accent: '#ff0000', style: { font: 'mono' } });
  assert.equal(r.sent.length, 1);
  assert.equal(sent[0].html, undefined, 'no HTML part at all');
  assert.equal(sent[0].text, '嗨\n\n**改到三點**\n\nJay', 'the words exactly as typed, the name under them');
  const id = (await t.admin('box')).threads[0].id;
  await t.admin('box-reply', { id, text: '好', look: 'text' });
  assert.equal(sent.at(-1).html, undefined);
  assert.match(sent.at(-1).text, /^好\n\nJay$/m);

  assert.deepEqual((await t.admin('box-tpl', {})).tpl, []);
  const f = { look: 'news', accent: '#0a7d5a', subject: 'S', body: 'B', style: { ground: 'warm', nope: 'x' }, to: 'kept@nowhere.com' };
  const one = (await t.admin('box-tpl', { do: 'save', name: '月報', f })).tpl;
  assert.deepEqual([one.length, one[0].name, one[0].f.look, one[0].f.accent, one[0].f.style], [1, '月報', 'news', '#0a7d5a', { ground: 'warm' }]);
  assert.equal(one[0].f.to, undefined, 'never the recipients');
  const again = (await t.admin('box-tpl', { do: 'save', name: '月報', f: { ...f, subject: 'S2' } })).tpl;
  assert.deepEqual([again.length, again[0].id, again[0].f.subject], [1, one[0].id, 'S2'], 'the same name replaced, not doubled');
  assert.equal((await t.admin('box-tpl', { do: 'save', name: ' ', f })).error?.code, 'TPL_NO_NAME');
  assert.deepEqual((await t.admin('box-tpl', { do: 'drop', id: one[0].id })).tpl, []);
});

test('where a case stands', () => {
  assert.equal(caseState({ msgs: [{ by: 'them' }] }), 'open');
  assert.equal(caseState({ msgs: [{ by: 'them' }, { by: 'me', via: 'app' }] }), 'answered');
  assert.equal(caseState({ msgs: [{ by: 'them' }, { by: 'me', fwd: ['x'] }] }), 'open', 'a forward is not an answer');
  assert.equal(caseState({ closed: { by: 'them' }, msgs: [{ by: 'them' }] }), 'closed');
});

const rawMail = (to, { from = 'Ann <a@example.com>', subject = 'Order', id = to } = {}) => new TextEncoder().encode(`From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMessage-ID: <${id}@x>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nhi`);

test('a new address is an inbox of its own at once; taken, reserved and bad names are told apart; any other address is refused', async () => {
  const t = setup();
  const sent = [];
  t.env.MAIL = { send: async m => (sent.push(m), { messageId: 'x' }) };
  const code = async (action, body) => (await t.admin(action, body)).error?.code;
  assert.equal(await mailIn({ to: `shop@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`shop@${DOMAIN}`) }), 'not ours', 'before it exists');
  // The same person, the same subject, to hello@: another inbox's.
  const other = await mailIn({ to: `hello@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`hello@${DOMAIN}`) });
  const made = await t.admin('box-add', { user: 'Shop', name: 'Jay 的店', color: 'pink', orbit: false });
  assert.deepEqual([made.user, made.back, made.boxes.map(b => b.user)], ['shop', false, ['hello', 'jay', 'shop']]);
  assert.equal(await code('box-add', { user: 'shop' }), 'BOX_TAKEN');
  assert.equal(await code('box-add', { user: 'privacy' }), 'BOX_RESERVED');
  assert.equal(await code('box-add', { user: '店' }), 'BOX_BAD_USER');
  const id = await mailIn({ to: `shop@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`shop@${DOMAIN}`) });
  assert.notEqual(id, other, 'never joined to another address’s mail');
  assert.equal((await t.admin('box')).threads.find(x => x.id === id).box, 'shop');

  await t.admin('box-reply', { id, text: '你的訂單出貨了', look: 'plain', from: 'shop' });
  assert.equal(sent.at(-1).from.email, `shop@${DOMAIN}`);
  assert.equal(sent.at(-1).from.name, 'Jay 的店', 'sent in the address’s own name');
  assert.doesNotMatch(sent.at(-1).html, /Orbit|apple-touch-icon/, 'no Orbit mark from an ordinary address');
  assert.doesNotMatch(sent.at(-1).text, new RegExp(`寄自 ${DOMAIN}`));
  const orbit = mailRender({ look: 'plain', body: 'hi', bare: false });
  assert.match(orbit.html, /Orbit/, 'from Orbit’s own address it keeps the small mark');
});

test('an address edited keeps the others as they are; stopped, its mail is refused and what it had stays; added again, it comes back', async () => {
  const t = setup();
  const code = async (action, body) => (await t.admin(action, body)).error?.code;
  await t.admin('box-add', { user: 'shop', name: '店', color: 'pink' });
  const id = await mailIn({ to: `shop@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`shop@${DOMAIN}`) });
  const { boxes } = await t.admin('box-edit', { user: 'shop', name: '新的名字' });
  assert.deepEqual(boxes.map(b => [b.user, b.name, b.color]), [['hello', 'Orbit', 'indigo'], ['jay', 'Jay', 'teal'], ['shop', '新的名字', 'pink']]);
  assert.equal(await code('box-edit', { user: 'nobody' }), 'BOX_NO_USER');
  assert.equal(await code('box-remove', { user: 'hello' }), 'BOX_KEEP', 'the apps’ 聯絡 Orbit lands there');
  assert.ok((await t.admin('box-remove', { user: 'shop' })).boxes.find(b => b.user === 'shop').off);
  assert.equal(await mailIn({ to: `shop@${DOMAIN}`, from: 'b@example.com' }, t.env, t.deps, { raw: rawMail(`shop@${DOMAIN}`, { from: 'b@example.com', id: 'later' }) }), 'not ours');
  assert.ok((await t.admin('box')).threads.some(x => x.id === id), 'what it had is still there');
  const back = await t.admin('box-add', { user: 'shop' });
  assert.deepEqual([back.back, back.boxes.find(b => b.user === 'shop')].map(x => x.name ?? x), [true, '新的名字']);
  assert.equal(back.boxes.find(b => b.user === 'shop').off, undefined);
});

test('a list of addresses kept before 12-29 (with its groups) still reads: no colour or style lost', () => {
  assert.deepEqual(boxesOf([{ user: 'hello', name: 'Orbit', cat: 'orbit' }, { user: 'jay', name: 'Jay', cat: 'personal' }, { user: 'shop', name: '店', cat: '購物' }]), [
    { user: 'hello', name: 'Orbit', color: 'indigo', orbit: true },
    { user: 'jay', name: 'Jay', color: 'teal', orbit: false },
    { user: 'shop', name: '店', color: 'orange', orbit: false }
  ]);
});

test('a mail Jay sends is only sent until it is answered', async () => {
  const t = setup();
  t.env.MAIL = { send: async () => ({ messageId: 'x' }) };
  await t.admin('box-new', { from: 'jay', to: 'a@example.com', subject: 'Tomorrow', body: '三點', look: 'plain' });
  const line = async () => (await t.admin('box')).threads[0];
  assert.deepEqual([(await line()).them, (await line()).mine], [false, T0]);
  t.advance(60_000);
  await mailIn({ to: `jay@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`jay@${DOMAIN}`, { subject: 'Re: Tomorrow' }) });
  assert.deepEqual([(await line()).them, (await line()).seen, (await line()).n], [true, false, 2], 'their answer, on the same thread');
});

test('deleted mail waits in the trash: put back, kept 30 days, then gone with its files; a new answer takes it out', async () => {
  const t = setup();
  const made = (await newPass(t.call, t.deps, 'match')).data;
  const sent = (await t.call({ op: 'contact', qt: made.token, do: 'send', kind: 'bug', app: 'match', text: '打不開', shots: [{ data: PNG, type: 'image/png' }] })).data.thread;
  const mail = await mailIn({ to: `hello@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: rawMail(`hello@${DOMAIN}`) });
  const cases = async () => (await t.call({ op: 'contact', qt: made.token, do: 'list' })).data.threads.length;
  assert.equal(await cases(), 1);
  assert.equal((await t.admin('box-delete', { id: sent.id })).thread.trash, T0);
  assert.equal(await cases(), 0, 'gone from the person’s app at once');
  assert.equal((await t.admin('box')).unseen, 1, 'the trash is never counted unread');
  assert.equal((await t.admin('box-delete', { id: sent.id, back: true })).thread.trash, 0);
  assert.equal(await cases(), 1);
  assert.equal((await t.admin('box-purge', { id: sent.id })).error?.code, 'BOX_NOT_FOUND', 'only what is in the trash goes for good');

  await t.admin('box-delete', { id: sent.id });
  await t.admin('box-delete', { id: mail });
  t.advance(29 * 86_400_000);
  assert.deepEqual(await emptyTrash(t.env, t.deps), { deleted: 0 });
  // Their answer by mail: out of the trash and unread, never lost in it.
  const again = await mailIn({ to: `hello@${DOMAIN}`, from: 'a@example.com' }, t.env, t.deps, { raw: new TextEncoder().encode(`From: a@example.com\r\nTo: hello@${DOMAIN}\r\nSubject: Re: Order\r\nMessage-ID: <n@x>\r\nIn-Reply-To: <hello@${DOMAIN}@x>\r\n\r\nstill here`) });
  t.advance(2 * 86_400_000);
  assert.equal(t.env.DATA.m.size, 1);
  assert.deepEqual(await emptyTrash(t.env, t.deps), { deleted: 1 });
  assert.deepEqual((await t.admin('box')).threads.map(x => [x.id, x.trash]).filter(([x]) => x === sent.id || x === again), [[again, 0]]);
  assert.equal(t.env.DATA.m.size, 0, 'its pictures too');
});

test('an answer quotes only their own words, never the chain under them', () => {
  const t = { ch: 'mail', subject: 'Hi', who: { addr: 'a@example.com' }, msgs: [{ by: 'them', at: T0, text: '你好\n\nOn 2026/12/7, Orbit wrote:\n> 謝謝你的來信' }] };
  assert.equal(replyMail(t, { text: 'ok' }).quote.text, '你好');
});
