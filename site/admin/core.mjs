// ---- core.mjs ----
// What every part of the panel shares: the sign-in and calls (site/owner/owner.mjs), the pages and how one
// opens another, the apps' names and icons, dates and numbers, and the rows they're all drawn with.
// The parts: today.mjs (今天), accounts.mjs (帳戶, one account), system.mjs (系統, 外部來源, 錯誤, 用量),
// settings.mjs (設定, AI, 備份與復原), use.mjs (使用統計); problems.mjs says what's wrong; admin.mjs starts them.
import { ownerSite, busy, sure, ic, field, iconBtn } from '/Orbit-Core/owner/owner.mjs';
import { BRANDS, SIDE_APPS, appIcon, familyMark } from '#kit/brand.mjs';
import { h, toast, sheet, menu, tileHtml, toggle, segmented, search } from '#kit/ui.mjs';
import { DOMAIN } from '#kit/domain.mjs';

export { busy, sure, ic, field, iconBtn, h, toast, sheet, menu, toggle, segmented, search, DOMAIN, BRANDS };

export const site = ownerSite({
  id: 'admin',
  name: 'Orbit 管理',
  words: {
    ECO_PAIR_NOT_FOUND: '找不到這個帳戶。',
    SYNC_PASSCODE_NOT_FOUND: '找不到這組 Orbit Pass。',
    ADMIN_BAD_AMOUNT: '金額不對，再看一次。',
    ADMIN_NO_PUSH: '這個帳戶沒有開這個 App 的通知。',
    ECO_PASSKEY_UNKNOWN: '這把通行密鑰已經移除了。',
    ADMIN_CONFIRM: '帳戶代號不對。',
    ADMIN_NO_APP: '選一個 App。',
    MAIL_BAD_ADDRESS: '信箱格式不對。',
    BACKUP_NOT_FOUND: '找不到這份資料。'
  },
  start: () => on.start(),
  again: () => on.reload()
});
export const call = site.call;
// What admin.mjs does for the parts: on.start(), on.go('usage'), on.reload().
export const on = {};
export const go = (...a) => on.go(...a);

// ---- One answer kept a moment ----
// Two parts asking the same thing share it: ask('system') → the op's answer, asked again after `ms`.
const kept = new Map();
export function ask(op, extra = {}, ms = 60_000) {
  const key = `${op} ${JSON.stringify(extra)}`;
  const k = kept.get(key);
  if (k && Date.now() - k.at < ms) return k.p;
  const p = call(op, extra);
  kept.set(key, { at: Date.now(), p });
  p.catch(() => kept.get(key)?.p === p && kept.delete(key));
  return p;
}
export const forget = (...ops) => {
  if (!ops.length) return kept.clear();
  for (const k of [...kept.keys()]) if (ops.includes(k.split(' ')[0])) kept.delete(k);
};

// ---- The apps ----
const APPS = { stock: 'Orbit Securities', match: 'Orbit Sports', vocab: 'Orbit Words', orbit: 'Orbit Class', weather: 'Orbit Weather', transit: 'Orbit Transit', beats: 'Orbit Beats', law: 'Orbit Law', money: 'Orbit Money', news: 'Orbit News', ...Object.fromEntries(Object.entries(SIDE_APPS).map(([k, a]) => [k, a.zh])) };
export const APP_IDS = Object.keys(APPS);
export const appName = a => BRANDS[a]?.short || APPS[a] || { pass: 'Orbit Pass', wallet: 'Orbit Pass', suite: 'Orbit', app: 'Orbit', showcase: 'Showcase', home: '首頁', key: '公開領取', legal: '隱私權與條款', other: '其他' }[a] || a;
const svgUrl = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const PIC = Object.fromEntries([...Object.keys(BRANDS).map(id => [id, svgUrl(appIcon(id, { crisp: true }))]), ...Object.entries(SIDE_APPS).map(([k, a]) => [k, a.icon])]);
export const hasIcon = a => Boolean(PIC[a]);
export const appIc = (a, size = 28) => h('img', { class: 'a-app', src: PIC[a] || svgUrl(familyMark()), alt: '', width: size, height: size, style: `--s:${size}px` });
export const appRow = (ids, most = 6) => h('span', { class: 'a-apps' }, [...ids.slice(0, most).map(a => appIc(a, 20)), ids.length > most ? h('small', { text: `+${ids.length - most}` }) : null]);

// ---- Words ----
export const nf = v => Math.round(v || 0).toLocaleString();
export const pct = v => (v == null || !Number.isFinite(v) ? '—' : `${v >= 0.1 || v === 0 ? Math.round(v * 100) : (v * 100).toFixed(1)}%`);
export const nt = v => (v == null ? '—' : `NT$${(v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString()}`);
export const kb = n => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const span = ms => (ms < 60_000 ? '剛剛' : ms < 3_600_000 ? `${Math.floor(ms / 60_000)} 分鐘` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)} 小時` : `${Math.floor(ms / 86_400_000)} 天`);
export const ago = t => {
  const ms = Date.now() - (typeof t === 'string' ? Date.parse(t) : t);
  return !t || !Number.isFinite(ms) ? '—' : ms < 60_000 ? '剛剛' : `${span(ms)}前`;
};
export const day = t => (t ? new Date(t).toLocaleDateString('zh-TW', { ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'numeric', day: 'numeric' }) : '—');
export const when = t => (t ? `${day(t)} ${new Date(t).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}` : '—');
export const clock = t => new Date(t).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
// A job's note (its result, JSON) as words: "watched 0 · sent 2"; an error as it is.
export const noteText = note => {
  try {
    const flat = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? (Array.isArray(v) ? [`${pre}${k} ${v.length}`] : flat(v, `${k} `)) : [`${pre}${k} ${v}`]));
    const j = JSON.parse(note);
    return j && typeof j === 'object' ? flat(j).slice(0, 6).join(' · ') : String(j);
  } catch {
    return String(note || '');
  }
};

// ---- An account's face ----
export const whoOf = w => w.name || w.ref;
export const face = (w, big = false) => h('span', { class: `a-face${big ? ' big' : ''}`, style: `--c:hsl(${parseInt(String(w.ref).slice(0, 4), 16) % 360} 45% 45%)`, 'aria-hidden': 'true', text: (w.name ? [...w.name][0] : w.ref.slice(0, 2)).toUpperCase() });
export const acctRow = (w, sub) =>
  h('button', { type: 'button', class: 'ow-row a-acct', onclick: () => go('account', w.ref) }, [face(w), h('span', { class: 'ow-row-t' }, [h('b', { text: whoOf(w) }), h('small', { text: sub })]), appRow(w.apps || [], 4)]);

// ---- Rows ----
export const dot = tone => h('i', { class: `a-dot ${tone || 'ok'}`, 'aria-hidden': 'true' });
export const tile = (icon, color) => h('span', { class: 'a-tile', html: tileHtml(ic(icon), color, 'sm') });
// row({ icon, color | tone | lead, title, sub, value, onTap, more }): a line of a card; tapped, a › at its end.
export function row({ icon, color = 'var(--q-accent)', tone, lead, title, sub = '', value = '', end = null, onTap = null, danger = false, wrap = false }) {
  return h(onTap ? 'button' : 'div', { ...(onTap ? { type: 'button', onclick: onTap } : {}), class: `ow-row a-row${danger ? ' danger' : ''}` }, [
    lead || (tone != null ? dot(tone) : icon ? tile(icon, color) : null),
    h('span', { class: 'ow-row-t' }, [h('b', { text: title }), sub ? h('small', { text: sub, class: wrap ? 'wrap' : '' }) : null]),
    value !== '' && value != null ? h('span', { class: 'ow-row-v', text: String(value) }) : null,
    end,
    onTap && !end && !danger ? h('span', { class: 'a-go', html: ic('chevron') }) : null
  ]);
}
export const card = kids => h('div', { class: 'ow-list' }, kids.filter(Boolean));
export const sec = (title, kids, { act = null, note = '' } = {}) => h('section', { class: 'a-sec' }, [title ? h('div', { class: 'a-sec-h' }, [h('h2', { text: title }), act]) : null, ...[].concat(kids), note ? h('p', { class: 'a-note', text: note }) : null]);
export const link = (label, onTap) => h('button', { type: 'button', class: 'a-link', text: label, onclick: onTap });
export const wait = (n = 3) => h('div', { class: 'ow-list a-wait', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('div', { class: 'ow-row' }, [h('span', { class: 'q-skel a-w1' }), h('span', { class: 'ow-row-t' }, [h('span', { class: 'q-skel a-w2' }), h('span', { class: 'q-skel a-w3' })])])));
export const none = (icon, text) => h('div', { class: 'a-none' }, [h('span', { html: ic(icon) }), h('p', { text })]);
// What couldn't be read: said where it would have stood, with its own 再試一次.
export const failed = (e, again) => h('div', { class: 'a-none bad' }, [h('p', { text: e?.message || String(e) }), again ? h('button', { type: 'button', class: 'q-btn', text: '再試一次', onclick: again }) : null]);
// A share used, as a bar: bar(0.62) amber past 75 %, red past 90 %.
export const barTone = v => (v >= 0.9 ? 'bad' : v >= 0.75 ? 'warn' : '');
export const bar = (v, tone = barTone(v)) => h('span', { class: `a-bar ${tone}`, 'aria-hidden': 'true' }, [h('i', { style: `width:${Math.max(v > 0 ? 2 : 0, Math.min(100, (v || 0) * 100))}%` })]);
// A picture of a few numbers: a card of two to four figures.
export const figure = ({ label, value, sub = '', tone = '', onTap = null, extra = null }) => h(onTap ? 'button' : 'div', { ...(onTap ? { type: 'button', onclick: onTap } : {}), class: `a-fig ${tone}` }, [h('small', { text: label }), h('strong', { text: value }), sub ? h('span', { text: sub }) : null, extra]);

// ---- Sheets ----
export const open = o => {
  const s = sheet({ cls: 'a-sheet', closeLabel: '關閉', ...o, body: [].concat(o.body).filter(Boolean) });
  return s;
};
// A form in a sheet: form({ title, body, ok, run }); run() does it and says what happened (a string: the toast).
export function form({ title, body, ok = '儲存', danger = false, run, extra = [] }) {
  const err = h('p', { class: 'ow-err', role: 'alert' });
  const btn = h('button', { type: 'submit', class: `q-btn ${danger ? 'danger' : 'primary'} large block`, text: ok });
  const f = h('form', { class: 'ow-form' }, [...[].concat(body), err, btn, ...extra]);
  const s = open({ title, body: f });
  f.onsubmit = e => {
    e.preventDefault();
    busy(btn, async () => {
      err.textContent = '';
      try {
        const said = await run();
        if (said === false) return;
        s.close();
        if (said) toast(said);
      } catch (x) {
        err.textContent = x.message;
      }
    });
  };
  return s;
}
export async function copy(text, said = '已複製') {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast('複製不了');
  }
}
