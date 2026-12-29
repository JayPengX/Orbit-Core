// ---- core.mjs ----
// What every part of the mailbox shares: the sign-in and calls (site/owner/owner.mjs), what's been read, whose
// address is which, dates, faces and files. The parts: list.mjs (the inboxes and their mail), thread.mjs
// (one mail open), compose.mjs (writing), boxes.mjs (the addresses); mail.mjs starts them.
import { ownerSite, busy, sure, ic, field, iconBtn } from '/Orbit-Core/owner/owner.mjs';
import { BRANDS, appIcon } from '#kit/brand.mjs';
import { h, toast, sheet, menu } from '#kit/ui.mjs';
import { DOMAIN } from '#kit/domain.mjs';
import { replyLook } from './mail-look.mjs';

export { busy, sure, ic, field, iconBtn, h, toast, sheet, menu, DOMAIN };
export const $ = id => document.getElementById(id);
const svgUrl = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;

// The mail as last read. `all`: every thread's line; `where`: the inbox shown ('in', 'box:<user>', 'app',
// 'sent', 'done', 'trash').
export const S = { all: [], boxes: [], reserved: [], me: '', name: 'Orbit', reply: replyLook(), where: 'in', openId: '', thread: null };
// What one part asks of another (mail.mjs wires them): on.list(), on.open(id), on.write(opts)…
export const on = {};

export const site = ownerSite({
  id: 'mail',
  name: 'Orbit 信箱',
  words: {
    BOX_NOT_FOUND: '找不到這封信（可能刪掉了）。',
    BOX_EMPTY: '先寫點什麼。',
    MAIL_BAD_ADDRESS: '收件人的信箱格式不對。',
    MAIL_NO_TO: '先填收件人。',
    MAIL_TOO_MANY: '一次最多寄給 20 個信箱。',
    MAIL_NO_SUBJECT: '信要有主旨。',
    BOX_BAD_FILE: '有個檔案讀不出來，換一個試試。',
    BOX_FILES_TOO_BIG: '檔案加起來最多 5 MB。',
    BOX_BAD_USER: '只能用英文小寫、數字和 . _ -，頭尾要是字母或數字。',
    BOX_TAKEN: '這個地址已經有了。',
    BOX_RESERVED: '這個地址 Orbit 自己要用，換一個。',
    BOX_TOO_MANY: '最多 30 個地址。',
    BOX_KEEP: 'hello@ 要留著：App 裡的「聯絡 Orbit」會寄到這裡。',
    TPL_NO_NAME: '幫範本取個名字。',
    TPL_FULL: '最多存 30 個範本，先刪掉一個。',
    AI_NO_ASK: '先說你要寫什麼。',
    AI_DAY_CAP: '今天全站的 AI 用完了，明天再來。',
    AI_OFF: '信箱 AI 關著，到管理面板的設定打開。',
    AI_NOTHING: 'AI 這次沒寫出能用的內容，換個說法再試一次。'
  },
  start: () => on.start(),
  again: () => on.list()
});
export const call = site.call;

// ---- Whose address ----
export const openBoxes = () => S.boxes.filter(b => !b.off);
export const boxOf = user => S.boxes.find(b => b.user === user) || { user, name: '', color: 'gray', orbit: user === 'hello' || user === 'privacy' };
export const boxColor = user => `var(--q-${boxOf(user).color || 'gray'})`;
export const at = user => `${user}@${DOMAIN}`;
export const dot = user => h('i', { class: 'm-dot', style: `--c:${boxColor(user)}`, 'aria-hidden': 'true' });

// ---- Words and pictures ----
const APP_PIC = Object.fromEntries(Object.keys(BRANDS).map(id => [id, svgUrl(appIcon(id, { crisp: true }))]));
export const appName = app => BRANDS[app]?.short || 'Orbit';
export const whoName = t => (t.ch === 'app' ? `${appName(t.who.app)} 使用者` : t.who.name || t.who.addr);
const HUES = ['indigo', 'teal', 'orange', 'pink', 'blue', 'green', 'purple', 'brown', 'cyan'];
const hue = s => HUES[[...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % HUES.length];
export const face = t =>
  t.ch === 'app' && APP_PIC[t.who.app]
    ? h('img', { class: 'm-face app', src: APP_PIC[t.who.app], alt: '' })
    : h('span', { class: 'm-face', style: `--c:var(--q-${hue(t.who.addr || t.who.ref || '')})`, 'aria-hidden': 'true', text: (t.who.name || t.who.addr || '?').trim().slice(0, 1).toUpperCase() });
export const day = t => {
  const d = new Date(t);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (new Date(now - 86_400_000).toDateString() === d.toDateString()) return '昨天';
  if (now - d < 6 * 86_400_000) return d.toLocaleDateString('zh-TW', { weekday: 'short' });
  return d.toLocaleDateString('zh-TW', d.getFullYear() === now.getFullYear() ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' });
};
export const full = t => new Date(t).toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const kb = n => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
export const skel = (n = 3) => h('div', { class: 'q-skel-lines', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('div', { class: 'q-skel' })));

// Everyone mail went to or came from, the latest first: whom a new one may go to.
export function people() {
  const out = new Map();
  for (const t of [...S.all].sort((a, b) => b.last - a.last)) if (t.ch === 'mail' && t.who?.addr && !(out.get(t.who.addr)?.name)) out.set(t.who.addr, { addr: t.who.addr, name: t.who.name || '' });
  return [...out.values()];
}

// ---- A mail's own files, read once ----
const files = new Map();
export function fileUrl(id, key) {
  if (!files.has(key))
    files.set(
      key,
      call('box-file', { id, key })
        .then(r => {
          const bytes = Uint8Array.from(atob(r.data), c => c.charCodeAt(0));
          return { url: URL.createObjectURL(new Blob([bytes], { type: r.type })), type: r.type, name: r.name, bytes };
        })
        .catch(e => (files.delete(key), Promise.reject(e)))
    );
  return files.get(key);
}
// A mail as sent, in a frame that can run nothing.
export const frameOf = (html, cls = 'm-frame') => h('iframe', { class: cls, sandbox: 'allow-popups allow-popups-to-escape-sandbox', title: '預覽', srcdoc: html.replace('<head>', '<head><base target="_blank">') });
