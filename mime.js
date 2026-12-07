// ---- mime.js: a mail as it arrives, read (Jay 2026-12-07, the mailbox: inbox.js) ----
//
// Email Routing hands the proxy a mail's raw bytes (RFC 5322 + MIME). This
// reads what the mailbox shows: who wrote, to whom, the subject, the words
// (plain and HTML) and the files, with no package (the proxy has none).
//   parseMail(bytes|string) → { subject, from: { name, addr }, to: [addr], cc: [addr], date,
//                              messageId, inReplyTo, references, text, html, files: [{ name, type, bytes }] }
// Worked on as a "binary string" (one character a byte) until a part's
// charset is known, then decoded (TextDecoder; utf-8 when the charset is unknown).

// (One character a byte, every byte as it is: TextDecoder's 'latin1' is windows-1252, which turns
// 0x80–0x9F into other characters and so breaks an 8-bit UTF-8 body.)
const bin = x => {
  if (typeof x === 'string') return x;
  const u = x instanceof Uint8Array ? x : new Uint8Array(x);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return s;
};
const bytesOf = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

export function decodeBytes(bytes, charset = 'utf-8') {
  const cs = String(charset || 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '');
  try {
    return new TextDecoder(cs === 'us-ascii' || cs === 'ascii' ? 'utf-8' : cs).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}
const b64 = s => {
  try {
    return atob(String(s).replace(/[^A-Za-z0-9+/]/g, '').replace(/^(.*?)(={0,2})$/s, (m, a) => a + '='.repeat((4 - (a.length % 4)) % 4)));
  } catch {
    return '';
  }
};
const qp = (s, header = false) => (header ? s.replace(/_/g, ' ') : s).replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));

// RFC 2047 words in a header (=?utf-8?B?…?=), adjacent words joined.
export function decodeWords(value) {
  return String(value || '')
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, text) => decodeBytes(bytesOf(/b/i.test(enc) ? b64(text) : qp(text, true)), cs.split('*')[0]));
}

// Headers (folded lines unfolded): name (lower case) → [values].
function headersOf(block) {
  const out = new Map();
  for (const line of block.replace(/\r\n/g, '\n').replace(/\n[ \t]+/g, ' ').split('\n')) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(line.slice(i + 1).trim());
  }
  return out;
}
// A header's main value and its parameters (RFC 2231's name*=utf-8''… too).
export function paramsOf(value) {
  const [main, ...rest] = String(value || '').split(';');
  const params = {};
  const parts = {};
  for (const p of rest) {
    const m = p.match(/^\s*([^=\s]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|(.*?))\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const v = m[2] != null ? m[2].replace(/\\(.)/g, '$1') : m[3];
    const star = key.match(/^([^*]+)\*(\d+)?\*?$/);
    if (star) (parts[star[1]] ||= []).push([Number(star[2] || 0), v, key.endsWith('*')]);
    else params[key] = v;
  }
  for (const [k, list] of Object.entries(parts)) {
    list.sort((a, b) => a[0] - b[0]);
    let cs = 'utf-8';
    const joined = list
      .map(([, v, enc], i) => {
        if (!enc) return v;
        if (i === 0 && /^[^']*'[^']*'/.test(v)) {
          cs = v.split("'")[0] || 'utf-8';
          v = v.split("'").slice(2).join("'");
        }
        return v.replace(/%([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
      })
      .join('');
    params[k] = decodeBytes(bytesOf(joined), cs);
  }
  return { value: main.trim().toLowerCase(), params };
}
// Addresses in a header: [{ name, addr }].
export function addressList(value) {
  const out = [];
  const text = decodeWords(value);
  for (const m of text.matchAll(/(?:"?([^",<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>|([^\s,<>"]+@[^\s,<>"]+)/g)) {
    const addr = (m[2] || m[3] || '').trim().toLowerCase();
    if (addr) out.push({ name: (m[1] || '').trim(), addr });
  }
  return out;
}

// One part (headers + body, a binary string) into the mail being read.
function readPart(raw, mail, depth = 0) {
  const at = raw.search(/\r?\n\r?\n/);
  const head = at < 0 ? raw : raw.slice(0, at);
  let body = at < 0 ? '' : raw.slice(at).replace(/^\r?\n\r?\n/, '');
  const h = headersOf(head);
  const type = paramsOf(h.get('content-type')?.[0] || 'text/plain; charset=us-ascii');
  const cte = (h.get('content-transfer-encoding')?.[0] || '').toLowerCase();
  const disp = paramsOf(h.get('content-disposition')?.[0] || '');
  if (type.value.startsWith('multipart/') && type.params.boundary && depth < 8) {
    const b = type.params.boundary;
    const chunks = body.split(new RegExp(`(?:^|\\r?\\n)--${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?=\\r?\\n|$)`));
    for (const c of chunks.slice(1)) if (c.trim() && c.trim() !== '--') readPart(c.replace(/^\r?\n/, ''), mail, depth + 1);
    return h;
  }
  if (cte === 'base64') body = b64(body);
  else if (cte === 'quoted-printable') body = qp(body);
  const name = decodeWords(disp.params.filename || type.params.name || '');
  const isText = type.value === 'text/plain' || type.value === 'text/html';
  if (isText && disp.value !== 'attachment' && !name) {
    const words = decodeBytes(bytesOf(body), type.params.charset);
    if (type.value === 'text/html') mail.html ||= words;
    else mail.text ||= words;
  } else if (type.value === 'message/rfc822' && depth < 8) {
    mail.files.push({ name: name || 'message.eml', type: 'message/rfc822', bytes: bytesOf(body) });
  } else if (body) {
    mail.files.push({ name: name || `file.${(type.value.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '')}`, type: type.value || 'application/octet-stream', bytes: bytesOf(body), ...(h.get('content-id') ? { cid: h.get('content-id')[0].replace(/[<>]/g, '') } : {}) });
  }
  return h;
}

export function parseMail(raw) {
  const mail = { text: '', html: '', files: [] };
  const h = readPart(bin(raw), mail);
  const one = k => h.get(k)?.[0] || '';
  const from = addressList(one('from'))[0] || { name: '', addr: '' };
  return {
    subject: decodeWords(one('subject')).replace(/\s+/g, ' ').trim(),
    from,
    to: addressList((h.get('to') || []).join(', ')).map(a => a.addr),
    cc: addressList((h.get('cc') || []).join(', ')).map(a => a.addr),
    date: one('date'),
    messageId: one('message-id'),
    inReplyTo: one('in-reply-to'),
    references: one('references'),
    auto: /^(auto-|yes)/i.test(one('auto-submitted')) || /^(bulk|junk|list)$/i.test(one('precedence')),
    ...mail
  };
}

// An HTML mail's words, for a mail with no plain part (and the list's line).
export function textOfHtml(html) {
  return String(html || '')
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
