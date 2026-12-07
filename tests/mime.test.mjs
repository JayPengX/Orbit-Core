// A mail as it arrives (mime.js, the mailbox's reader): headers in any
// charset, nested parts, base64 and quoted-printable, files with RFC 2231
// names, a Big5 mail from an older Taiwanese client, automatic replies told apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMail, decodeWords, addressList, textOfHtml } from '../mime.js';

const b64 = s => Buffer.from(s).toString('base64');

test('a nested multipart mail: words, HTML, a file, who and what it answers', () => {
  const raw = [
    'From: =?UTF-8?B?' + b64('王小明') + '?= <Ming@Example.com>',
    'To: hello@jaypengx.com, "Jay" <jay@jaypengx.com>',
    'Subject: =?UTF-8?B?' + b64('Re: 賽程') + '?=',
    '  =?UTF-8?Q?=E9=A0=81?=',
    'Message-ID: <abc@x>',
    'In-Reply-To: <orig@jaypengx.com>',
    'Content-Type: multipart/mixed; boundary="OUT"',
    '',
    '--OUT',
    'Content-Type: multipart/alternative; boundary=IN',
    '',
    '--IN',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '=E4=BD=A0=E5=A5=BD=',
    '=EF=BC=8C=E8=AC=9D=E8=AC=9D',
    '--IN',
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64('<p>你好，謝謝</p>'),
    '--IN--',
    '--OUT',
    "Content-Type: image/png",
    "Content-Disposition: attachment; filename*=utf-8''%E6%88%AA%E5%9C%96.png",
    'Content-Transfer-Encoding: base64',
    '',
    b64('PNGDATA'),
    '--OUT--',
    ''
  ].join('\r\n');
  const m = parseMail(new TextEncoder().encode(raw));
  assert.deepEqual(m.from, { name: '王小明', addr: 'ming@example.com' });
  assert.deepEqual(m.to, ['hello@jaypengx.com', 'jay@jaypengx.com']);
  assert.equal(m.subject, 'Re: 賽程頁');
  assert.equal(m.text, '你好，謝謝');
  assert.equal(m.html, '<p>你好，謝謝</p>');
  assert.equal(m.inReplyTo, '<orig@jaypengx.com>');
  assert.equal(m.files.length, 1);
  assert.equal(m.files[0].name, '截圖.png');
  assert.equal(new TextDecoder().decode(m.files[0].bytes), 'PNGDATA');
  assert.equal(m.auto, false);
});

test('an 8-bit UTF-8 body (no transfer encoding) reads as written', () => {
  const m = parseMail(new TextEncoder().encode('From: a@b.co\r\nSubject: hi\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>你好，我用 Orbit Money 記帳三個月了。</p>'));
  assert.equal(textOfHtml(m.html), '你好，我用 Orbit Money 記帳三個月了。');
});

test('a Big5 mail, an automatic reply, an HTML-only mail', () => {
  const big5 = Uint8Array.from([0xa7, 0x41, 0xa6, 0x6e]); // 你好
  const head = new TextEncoder().encode('From: a@b.co\r\nSubject: hi\r\nAuto-Submitted: auto-replied\r\nContent-Type: text/plain; charset=big5\r\n\r\n');
  const m = parseMail(new Uint8Array([...head, ...big5]));
  assert.equal(m.text, '你好');
  assert.equal(m.auto, true);
  assert.equal(decodeWords('=?big5?B?' + Buffer.from(big5).toString('base64') + '?='), '你好');
  assert.deepEqual(addressList('"Lin, A" <a@b.co>, c@d.co').map(a => a.addr), ['a@b.co', 'c@d.co']);
  assert.equal(textOfHtml('<style>p{}</style><p>一</p><p>二 &amp; 三</p>'), '一\n二 & 三');
});
