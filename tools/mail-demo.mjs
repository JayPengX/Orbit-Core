// ---- mail-demo.mjs ----
// Made-up mail for the mailbox in a preview (`preview.mjs mail`): put through the mailbox's own code
// (inbox.js), so what's drawn is what the Worker answers. Nobody's real mail.
import { mailIn, contactOp, boxOps } from '../inbox.js';
import { setMailSettings } from '../mail.js';
import { DOMAIN } from '../kit/domain.mjs';

const b64 = s => Buffer.from(s).toString('base64').replace(/.{76}/g, '$&\r\n');
const eml = ({ from, to, subject, text, html = '', id, file = null }) => {
  const head = `From: ${from}\r\nTo: ${to}\r\nSubject: =?utf-8?B?${Buffer.from(subject).toString('base64')}?=\r\nMessage-ID: <${id}@example.com>\r\nMIME-Version: 1.0\r\n`;
  const part = (type, body, extra = '') => `Content-Type: ${type}\r\nContent-Transfer-Encoding: base64\r\n${extra}\r\n${b64(body)}\r\n`;
  if (!html && !file) return new TextEncoder().encode(head + part('text/plain; charset=utf-8', text));
  const parts = [part('text/plain; charset=utf-8', text), html ? part('text/html; charset=utf-8', html) : '', file ? part(`${file.type}; name="${file.name}"`, file.body, `Content-Disposition: attachment; filename="${file.name}"\r\n`) : ''].filter(Boolean);
  const kind = html ? 'alternative' : 'mixed';
  return new TextEncoder().encode(`${head}Content-Type: multipart/${kind}; boundary="b1"\r\n\r\n${parts.map(p => `--b1\r\n${p}`).join('')}--b1--\r\n`);
};
const NEWS = `<table width="640" style="width:640px;font-family:sans-serif"><tr><td style="background:#0f766e;color:#fff;padding:28px;font-size:26px;font-weight:700">示範週報</td></tr><tr><td style="padding:24px;font-size:16px;line-height:1.7"><p>本週重點：示範公園步道整修完成，週末開放。</p><p>下週六有市集，早上九點開始。</p></td></tr></table>`;

export async function seedMail(env, deps) {
  const HOUR = 3_600_000;
  const base = deps.now();
  const at = h => ({ ...deps, now: () => base - h * HOUR });
  const files = new Map();
  env.DATA = { put: async (k, bytes, o) => void files.set(k, { bytes, ...o }), get: async k => (files.has(k) ? { ...files.get(k), arrayBuffer: async () => files.get(k).bytes.buffer ?? files.get(k).bytes } : null), delete: async k => void files.delete(k), head: async () => null, list: async () => ({ objects: [] }) };
  env.MAIL = { send: async () => ({ messageId: `demo-${Math.random()}` }) };
  await setMailSettings(env, deps, { to: 'me@example.com' });
  await boxOps['box-add']({ env, deps, body: { user: 'shop', name: '購物', color: 'orange' } });
  const mail = (h, to, m) => mailIn({ to: `${to}@${DOMAIN}`, from: m.from.match(/<(.+)>/)?.[1] || m.from }, env, at(h), { raw: eml({ ...m, to: `${to}@${DOMAIN}` }) });
  await boxOps['box-new']({ env, deps: at(70), body: { from: 'jay', to: 'lin@example.com', subject: '謝謝你的幫忙', body: '昨天幫忙搬東西，謝謝！', look: 'plain' } });
  const old = await mail(60, 'shop', { id: 'm1', from: 'Old Shop <old@example.com>', subject: '年終特賣', text: '全館八折，只到週日。' });
  await boxOps['box-delete']({ env, deps: at(50), body: { id: old } });
  const done = await mail(48, 'jay', { id: 'm2', from: 'Chen <chen@example.com>', subject: '下週的講義', text: '附件是下週的講義，先看第三章。', file: { name: 'notes.pdf', type: 'application/pdf', body: '%PDF-1.4 demo' } });
  await boxOps['box-set']({ env, deps: at(40), body: { id: done, done: true } });
  await mail(26, 'hello', { id: 'm3', from: 'Demo Weekly <news@example.com>', subject: '示範週報：步道整修完成，週末開放', text: '本週重點：示範公園步道整修完成，週末開放。', html: NEWS });
  await mail(5, 'shop', { id: 'm4', from: 'Demo Store <order@example.com>', subject: '訂單 #1024 已出貨', text: '你的訂單已經出貨，預計三天內送達。', file: { name: 'order-1024.pdf', type: 'application/pdf', body: '%PDF-1.4 demo' } });
  const chat = await mail(4, 'jay', { id: 'm5', from: 'Ming <ming@example.com>', subject: '週六的聚會', text: '嗨，週六下午兩點在示範公園可以嗎？' });
  await boxOps['box-reply']({ env, deps: at(3), body: { id: chat, text: '可以，我帶飲料。', from: 'jay' } });
  await mail(2, 'jay', { id: 'm6', from: 'Ming <ming@example.com>', subject: 'Re: 週六的聚會', text: '太好了！那我帶點心。\n\n對了，小華也會來，總共五個人。如果下雨我們就改到旁邊的咖啡店。\n\n小明' });
  const account = (await deps.fsList(env, 'eco-wallets', 1))[0]?.id;
  if (account) await contactOp({ env, headers: {}, request: null, ip: '127.0.0.1', deps: at(0.4), body: { do: 'send', kind: 'bug', app: 'match', text: '昨天的比賽結束了，首頁還是顯示第四節。' } }, { d: account, s: 'demo' });
}
