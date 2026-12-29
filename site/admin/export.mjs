// ---- export.mjs ----
// An account's data: saved as a file, or read here (Jay 11-15: "just view the decoded formatted version
// directly", "human readable not a bunch of id"): the apps it used and whether each one's data is locked
// (docs/PRIVACY.md), its settings in words, and everything, unpacked and searchable, for finding a fault.
import { h, call, toast, busy, open, row, card, sec, search, appIc, appName, APP_IDS, day, when } from './core.mjs';
import { passkeyName } from '#kit/passkey.mjs';
import { NOTICE_KINDS } from '#kit/notice-kinds.mjs';

const LOCKED = '已上鎖：只有本人的裝置打得開';
// An App's packed data (a prefix like m1: or gz1:, then gzip in base64) unpacked; e1: is locked on its
// owner's phone (kit vault.mjs): nobody else, this page included, can read it.
async function unpack(v) {
  if (v.startsWith('e1:')) return `${LOCKED}（${Math.round(v.length / 1024)} KB）`;
  const m = /^([a-z]+\d*):([A-Za-z0-9+/=]+)$/.exec(v);
  if (m && m[2].length > 16) {
    try {
      const text = await new Response(new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch {}
  }
  if (/^[[{]/.test(v))
    try {
      return JSON.parse(v);
    } catch {}
  return v;
}
export async function decode(v, depth = 0) {
  if (depth > 12) return v;
  if (typeof v === 'string') {
    const u = await unpack(v);
    return u === v ? v : decode(u, depth + 1);
  }
  if (Array.isArray(v)) return Promise.all(v.map(x => decode(x, depth + 1)));
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await decode(x, depth + 1)])));
  return v;
}

// The whole of it as a tree: every level folded, the first open; long lists 200 at a time as they're opened.
const KEY = { wallet: '帳戶', entries: '模擬金紀錄', settings: '設定', apps: 'App', created: '建立', t: '時間', amount: '金額', kind: '種類', passkeys: '通行密鑰', live: '最近連線', sec: '安全', first: '第一次用', last: '最近一次', vault: '資料鎖', inbox: '收件匣', snap: '快照' };
const nameOf = k => (/^\d+$/.test(k) ? `第 ${Number(k) + 1} 筆` : KEY[k] ? `${KEY[k]}（${k}）` : k);
function tree(v, key = '', depth = 0) {
  if (!v || typeof v !== 'object') {
    const time = typeof v === 'number' && v > 1.5e12 && v < 2.2e12 ? `（${when(v)}）` : '';
    return h('p', { class: 'a-leaf' }, [h('b', { text: nameOf(key) }), h('span', { text: `${v === true ? '是' : v === false ? '否' : v == null || v === '' ? '（空）' : v}${time}` })]);
  }
  const all = Object.entries(v).filter(([, x]) => x !== undefined);
  const d = h('details', { class: 'a-node' }, [h('summary', {}, [h('b', { text: key ? nameOf(key) : '全部' }), h('small', { text: `${all.length} 項` })])]);
  let shown = 0;
  const more = () => {
    for (const [k, x] of all.slice(shown, shown + 200)) d.append(tree(x, k, depth + 1));
    shown += 200;
    if (shown < all.length) d.append(h('button', { type: 'button', class: 'a-link', text: `再 ${all.length - shown} 項`, onclick: e => (e.currentTarget.remove(), more()) }));
  };
  d.fill = () => shown || more();
  d.addEventListener('toggle', () => d.open && d.fill());
  if (depth < 1) (d.fill(), (d.open = true));
  return d;
}
// A setting as what it means; one locked on its owner's devices says so.
function settingRow([k, x]) {
  const names = { notify: '通知', passkeyAsk: '要不要加通行密鑰', usageSeen: '看過用量說明', lang: '語言', vault: '資料鎖' };
  const title = names[k] || (k.startsWith('ms.') ? `里程碑：${appName(k.slice(3))}` : k);
  const v = x?.value;
  const off = ids => ids.map(id => { const [app, kind] = String(id).split(':'); return `${appName(app)} ${kind === 'all' ? '全部' : (NOTICE_KINDS[app] || []).find(r => r[0] === kind)?.[1] || '其他'}`; }).join('、');
  const said = typeof x?.e === 'string' ? LOCKED : k === 'notify' ? (v?.on === false ? '全部關閉' : v?.off?.length ? `關掉了 ${off(v.off)}` : '全部開著') : k === 'lang' ? { en: 'English', zh: '中文' }[v] || String(v) : k === 'passkeyAsk' ? { yes: '要', no: '之後再說', never: '不要再問' }[v] || String(v) : v && typeof v === 'object' ? Object.entries(v).map(([a, b]) => `${a} ${typeof b === 'object' ? JSON.stringify(b) : b}`).join('、') : String(v ?? '—');
  return row({ title, sub: `${said}${x?.t ? ` · ${day(x.t)}` : ''}` });
}

async function view(ref, raw) {
  const data = await decode(raw);
  const w = data.wallet || {};
  const used = APP_IDS.filter(k => w.apps?.[k] || data.apps?.[k] != null);
  const state = k => {
    const d = data.apps?.[k];
    if (d == null) return '沒存資料';
    if (typeof d === 'string' && d.startsWith(LOCKED)) return '已上鎖';
    return k === 'stock' ? '看得到（由伺服器成交，刻意不鎖）' : '還沒上鎖';
  };
  const keys = w.passkeys?.keys || (Array.isArray(w.passkeys) ? w.passkeys : []);
  const settings = Object.entries(w.settings || {});
  const all = tree({ ...data, ref: undefined, at: undefined });
  const find = search({
    placeholder: '在全部資料裡找',
    onInput: v => {
      const q = v.trim().toLowerCase();
      if (q) for (let n = 0, list; n < 12 && (list = [...all.querySelectorAll('details:not([open])')]).length; n++) for (const d of list) (d.fill(), (d.open = true));
      for (const n of all.querySelectorAll('.a-leaf')) n.hidden = Boolean(q) && !n.textContent.toLowerCase().includes(q);
      for (const n of all.querySelectorAll('.a-node')) n.hidden = Boolean(q) && !n.querySelector('.a-leaf:not([hidden])');
    }
  });
  open({
    title: `${w.sec?.name || ref} 的資料`,
    detent: 'large',
    body: [
      sec('App', used.length ? card(used.map(k => row({ lead: appIc(k), title: appName(k), sub: `${state(k)}${w.apps?.[k]?.last ? ` · ${day(w.apps[k].last)}用過` : ''}` }))) : h('p', { class: 'a-note', text: '還沒用過任何 App。' })),
      settings.length ? sec('設定', card(settings.map(settingRow))) : null,
      keys.length ? sec('通行密鑰', card(keys.map(k => row({ icon: 'key', color: '#0a84ff', title: k.on || passkeyName(k, 'zh'), sub: `${day(k.t)} 加入${k.used ? ` · ${day(k.used)}用過` : ''}` })))) : null,
      sec('全部資料', [find, all])
    ]
  });
}

export function exportSheet(a) {
  const read = () => call('export', { wallet: a.ref });
  const s = open({ title: '匯出', body: card([
    row({ icon: 'eye', title: '在這裡看', sub: '解開、整理好，可以搜尋', onTap: e => busy(e.currentTarget, async () => { try { const r = await read(); s.close(); await view(a.ref, r); } catch (x) { toast(x.message); } }) }),
    row({ icon: 'archive', color: '#475569', title: '存成檔案', sub: 'JSON，Pass 和每個 App 的資料', onTap: e => busy(e.currentTarget, async () => {
      try {
        const url = URL.createObjectURL(new Blob([JSON.stringify(await read(), null, 2)], { type: 'application/json' }));
        h('a', { href: url, download: `Orbit ${a.ref} ${new Date().toISOString().slice(0, 10)}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        s.close();
      } catch (x) { toast(x.message); }
    }) })
  ]) });
}
