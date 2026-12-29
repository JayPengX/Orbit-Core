// ---- thread.mjs ----
// One mail (or one person's 聯絡 Orbit) open: its messages, their files, and what can be done with it
// along the foot: 回覆, 轉寄, 封存, 刪除.
import { $, S, on, call, busy, sure, ic, h, toast, sheet, menu, at, dot, boxOf, whoName, face, full, kb, skel, fileUrl, frameOf, iconBtn } from './core.mjs';
import { mark, markCurrent, refresh, copy } from './list.mjs';
import { picViewer } from '#kit/ui.mjs';
import { deviceOf } from '#kit/format.mjs';
import { splitQuote } from './mail-look.mjs';

const KIND = { bug: '問題回報', idea: '建議', ask: '問題' };
// Threads read before, kept for this visit (the newest 30): one opened again shows at once. A row pressed
// is read already while the finger is down (`peek`: not marked read until it's opened).
const kept = new Map();
const keepThread = t => {
  kept.delete(t.id);
  kept.set(t.id, t);
  if (kept.size > 30) kept.delete(kept.keys().next().value);
};
const asked = new Map();
const has = id => kept.has(id) && S.all.find(t => t.id === id)?.last === kept.get(id).last;
export const peek = id => {
  if (has(id)) return Promise.resolve(kept.get(id));
  if (!asked.has(id)) {
    const p = call('box-thread', { id, peek: true }).then(r => (keepThread(r.thread), r.thread)).finally(() => asked.delete(id));
    p.catch(() => {});
    asked.set(id, p);
  }
  return asked.get(id);
};
const threadSig = t => JSON.stringify([t.msgs.length, t.last, t.msgs.at(-1)?.id, t.done, t.closed, t.account, t.trash]);

// ---- Files ----
// A picture's preview read only when it's about to be seen.
const lazy = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && (lazy.unobserve(e.target), e.target.load?.())), { rootMargin: '600px 0px' });
const whenSeen = (node, load) => ((node.load = load), lazy.observe(node));
const isPic = f => /^image\/(png|jpe?g|gif|webp|heic|avif|svg\+xml)$/i.test(f.type || '');
// A mail's own pictures (cid:) that its words show in place: never listed again as files.
const cidOf = f => String(f.cid || '').replace(/^<|>$/g, '');
const shownInline = m => new Set((m.files || []).filter(f => f.cid && m.html?.includes(`cid:${cidOf(f)}`)).map(f => f.key));
const loose = m => {
  const inline = shownInline(m);
  return (m.files || []).filter(f => !inline.has(f.key));
};
// Every picture of the thread, in order: the viewer steps through them all.
let pics = [];
function filesOf(t, m) {
  const files = loose(m);
  if (!files.length) return null;
  return h('div', { class: 'm-files' }, files.map(f => {
    if (isPic(f)) {
      const b = h('button', { type: 'button', class: 'm-thumb', 'aria-label': f.name || '圖片', onclick: () => picViewer(pics.map(p => ({ name: p.name, load: () => fileUrl(t.id, p.key).then(x => x.url) })), { start: pics.findIndex(p => p.key === f.key) }) });
      whenSeen(b, () =>
        fileUrl(t.id, f.key)
          .then(x => b.append(h('img', { src: x.url, alt: f.name || '' })))
          .catch(() => ((b.textContent = '讀不到'), b.classList.add('failed')))
      );
      return b;
    }
    const b = h('button', { type: 'button', class: 'm-file' }, [h('i', { html: ic('clip') }), h('span', {}, [h('b', { text: f.name || '檔案' }), h('small', { text: kb(f.size || 0) })])]);
    b.onclick = () =>
      busy(b, async () => {
        try {
          const x = await fileUrl(t.id, f.key);
          // (What a browser shows itself, a PDF or plain text, opens; anything else is saved.)
          if (/^(application\/pdf|text\/plain)$/.test(x.type)) open(x.url, '_blank');
          else h('a', { href: x.url, download: f.name || 'file' }).click();
        } catch (e) {
          toast(e.message);
        }
      });
    return b;
  }));
}
// What went wrong on that phone (kit contactLog → inbox.js, scrubbed): the device and the errors, newest last.
// (Kept 90 days, the privacy policy's word: rec-report.js pruneReports.)
const DIAG_DAYS = 90;
function diagOf(t, m) {
  if (!m.log) return null;
  if (Date.now() - m.at > DIAG_DAYS * 86_400_000) return h('p', { class: 'm-note', text: `除錯資料已過 ${DIAG_DAYS} 天，已刪除。` });
  const d = h('details', { class: 'm-diag' }, [h('summary', { text: '除錯資料' })]);
  d.addEventListener('toggle', async () => {
    if (!d.open || d.dataset.done) return;
    d.dataset.done = '1';
    try {
      const x = await fileUrl(t.id, m.log);
      const r = JSON.parse(new TextDecoder().decode(x.bytes));
      const log = r.log || [];
      const errs = log.filter(e => e.kind === 'error' || e.kind === 'proxy-fail' || e.kind === 'slow');
      const kv = [['裝置', deviceOf(r.ua, r.screen, r.os)], ['畫面', r.view ? r.view.replace('x', '×') : r.screen || '—'], ['加到主畫面', r.installed ? '是' : '否'], ['Kit', (r.kit || '—').slice(0, 12)], ['紀錄', `${log.length} 筆，錯誤 ${errs.length} 筆`]];
      d.append(
        h('div', { class: 'm-diag-kv' }, kv.flatMap(([k, v]) => [h('span', { text: k }), h('b', { text: v })])),
        h('ul', { class: 'm-diag-log' }, log.slice(-25).reverse().map(e => h('li', {}, [h('small', { text: `${full(e.at)} · ${e.kind}` }), h('code', { text: e.data?.message ? `${e.data.message}${e.data.at ? `\n${e.data.at}` : ''}${e.data.stack ? `\n${String(e.data.stack).split('\n').slice(0, 4).join('\n')}` : ''}` : JSON.stringify(e.data).slice(0, 600) })]))),
        h('button', { type: 'button', class: 'q-btn small', text: '下載完整資料', onclick: () => h('a', { href: x.url, download: `orbit-${t.id}.json` }).click() })
      );
    } catch (e) {
      d.append(h('p', { class: 'ow-err', text: e.message }));
    }
  });
  return d;
}

// ---- A message's words ----
// Plain words, with what they answer folded away under a button (mail-look.mjs splitQuote).
function wordsOf(m) {
  const [own, quoted] = splitQuote(m.text || '');
  const b = h('div', { class: 'm-words', text: own || (m.files?.length ? '（只有附件）' : '') });
  if (quoted) {
    const q = h('span', { class: 'm-quoted', text: quoted, hidden: '' });
    b.append(h('button', { type: 'button', class: 'm-quote', text: '⋯', 'aria-label': '顯示之前的信', onclick: () => (q.hidden = !q.hidden) }), q);
  }
  return b;
}
// A mail with HTML: drawn as it was written, in a white card as tall as it is; its own pictures in place.
function mailCard(t, m) {
  const frame = h('iframe', { sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox', title: '信件內容' });
  const card = h('div', { class: 'm-html' }, [frame]);
  // As tall as the mail, and a mail laid out wider than the card (a newsletter's 600px table) shrunk to
  // its width, as a phone's Mail does (Jay 12-28: it was cut off at the right, scrolling sideways inside).
  const fit = () => {
    try {
      const root = frame.contentDocument.documentElement;
      const w = frame.clientWidth;
      if (!w) return;
      root.style.zoom = '';
      const wide = root.scrollWidth;
      const z = wide > w + 1 ? Math.max(0.3, w / wide) : 1;
      if (z < 1) root.style.zoom = String(z);
      const tall = Math.ceil(root.getBoundingClientRect().height * (z < 1 && !zoomScales ? z : 1));
      if (tall) frame.style.height = `${Math.min(6000, tall)}px`;
    } catch {}
  };
  frame.addEventListener('load', () => {
    fit();
    try {
      const doc = frame.contentDocument;
      new ResizeObserver(fit).observe(doc.documentElement);
      for (const img of doc.images) img.addEventListener('load', fit);
    } catch {}
  });
  // (A phone turned: the card's new width fitted again.)
  new ResizeObserver(() => frame.contentDocument?.readyState === 'complete' && fit()).observe(frame);
  (async () => {
    let html = m.html;
    for (const f of m.files || [])
      if (f.cid && html.includes(`cid:${cidOf(f)}`))
        try {
          const x = await fileUrl(t.id, f.key);
          html = html.split(`cid:${cidOf(f)}`).join(x.url);
        } catch {}
    frame.srcdoc = `<base target="_blank"><meta name="color-scheme" content="light"><style>html,body{margin:0;background:#fff}body{padding:14px 16px;font:16px/1.55 -apple-system,'PingFang TC',sans-serif;color:#111;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}</style>${html}`;
  })();
  return card;
}
// (Does a zoomed root report its own height zoomed? Engines differ; asked once.)
const zoomScales = (() => {
  const d = h('div', { style: 'position:absolute;visibility:hidden;height:100px;zoom:0.5' });
  document.documentElement.append(d);
  const tall = d.getBoundingClientRect().height;
  d.remove();
  return tall < 75;
})();
const seeSent = m => sheet({ title: '寄出的樣子', cls: 'm-sheet m-tall', detent: 'large', body: [frameOf(m.html)] });

const fromWho = (t, m) => (m.by !== 'me' ? (t.ch === 'app' ? '對方' : t.who.name || t.who.addr) : m.fwd?.length ? `轉寄給 ${m.fwd.join('、')}` : '你');
function message(t, m) {
  const mine = m.by === 'me';
  const app = t.ch === 'app';
  const html = !mine && m.html;
  const plain = html ? wordsOf(m) : null;
  if (plain) plain.hidden = true;
  const card = html ? mailCard(t, m) : null;
  const words = html ? [card, plain] : m.fwd?.length && !m.text ? [] : [wordsOf(m)];
  const more = [
    html ? { label: '只看文字', onClick: () => ((plain.hidden = !plain.hidden), (card.hidden = !plain.hidden)) } : null,
    mine && m.html ? { label: '寄出的樣子', onClick: () => seeSent(m) } : null,
    m.fwd?.length ? null : { label: '轉寄這則', onClick: () => on.write({ mode: 'forward', thread: t, msg: m }) },
    { label: '複製文字', onClick: () => copy(m.text || '') }
  ].filter(Boolean);
  const dots = iconBtn('more', '這則訊息', () => menu(dots, more));
  return h('div', { class: `m-msg${mine ? ' me' : ''}${app ? ' chat' : ''}` }, [
    h('div', { class: 'm-msg-h' }, [h('b', { text: fromWho(t, m) }), h('time', { text: full(m.at) }), dots]),
    ...words,
    filesOf(t, m),
    diagOf(t, m)
  ]);
}
// A privacy@ request (Jay 12-09: "I decide or send the regular link in one click"): whom the links would
// lead to, and them sent in one tap from privacy@ (privacy-mail.js box-privacy).
function privacyCard(t) {
  const went = t.msgs.filter(m => m.privacy).length;
  const go = h('button', { type: 'button', class: 'q-btn primary block', text: went ? '再寄一次連結' : '寄出資料請求連結' });
  go.onclick = () =>
    busy(go, async () => {
      const r = await call('box-privacy', { id: t.id }).catch(e => ({ failed: e.message }));
      if (r.failed) return void toast(`沒寄出：${r.failed}`);
      draw({ ...r.thread, account: r.account });
      toast('已寄出資料請求連結');
      refresh().catch(() => {});
    });
  return h('div', { class: 'm-privacy' }, [
    h('b', { text: '資料請求' }),
    h('p', { text: t.account ? `寄件信箱是帳戶 ${t.account} 的救援信箱，對方點連結就能下載副本、刪除帳戶或停止使用統計。` : '寄件信箱不是任何帳戶的救援信箱，連結會請對方輸入通行碼。' }),
    h('p', { class: 'm-note', text: `連結 24 小時有效。${went ? `已寄過 ${went} 次。` : ''}` }),
    go
  ]);
}
const STATE = t => (t.trash ? `在垃圾桶，${Math.max(1, 30 - Math.floor((Date.now() - t.trash) / 86_400_000))} 天後刪除` : t.ch === 'app' ? (t.closed ? (t.closed === 'them' || t.closed.by === 'them' ? '對方結束了對話' : '已結案') : '') : t.done ? '已封存' : '');

function draw(t) {
  S.thread = t;
  keepThread(t);
  pics = t.msgs.flatMap(m => loose(m).filter(isPic));
  const app = t.ch === 'app';
  const state = STATE(t);
  const head = h('header', { class: 'm-top' }, [
    h('h2', { text: t.subject || '（沒有主旨）' }),
    h('div', { class: 'm-who' }, [
      face(t),
      h('div', {}, [h('b', { text: whoName(t) }), h('small', { text: app ? `${KIND[t.kind] || '訊息'} · 帳戶 ${t.who.ref}` : t.who.name ? t.who.addr : `寄到 ${at(t.box)}` })]),
      app ? null : h('span', { class: 'm-tag' }, [dot(t.box), t.box])
    ]),
    state ? h('p', { class: 'm-state', text: state }) : null
  ]);
  // An earlier mail with its own look waits folded to a line, the newest open.
  const msgs = t.msgs.map((m, i) => {
    if (i === t.msgs.length - 1 || m.by === 'me' || !m.html) return message(t, m);
    const fold = h('button', { type: 'button', class: 'm-fold', 'aria-expanded': 'false', onclick: () => fold.replaceWith(message(t, m)) }, [
      h('span', { class: 'm-card-top' }, [h('b', { text: fromWho(t, m) }), h('time', { text: full(m.at) })]),
      h('span', { class: 'm-card-snip', text: splitQuote(m.text || '')[0].replace(/\s+/g, ' ').slice(0, 120) || '打開看信' })
    ]);
    return fold;
  });
  const box = $('thread');
  box.replaceChildren(head, ...(t.box === 'privacy' && !app ? [privacyCard(t)] : []), ...msgs);
  paintActs(t);
  // Where it opens: a conversation at its end (the newest under your thumb); a mail at the top of the
  // newest one (a long one used to open at its end), or from the start when that's near anyway.
  const last = box.lastElementChild;
  const top = last.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12;
  const long = !app && (t.msgs.at(-1).html || last.offsetHeight > box.clientHeight * 0.75);
  box.scrollTop = !long ? box.scrollHeight : top < box.clientHeight * 0.45 ? 0 : top;
}

// ---- What can be done with it ----
function paintActs(t) {
  const act = (icon, text, fn, cls = '') => h('button', { type: 'button', class: `m-act ${cls}`.trim(), onclick: fn }, [h('i', { html: ic(icon) }), h('span', { text })]);
  const last = t.msgs.findLast(m => m.by === 'them') || t.msgs.at(-1);
  const app = t.ch === 'app';
  $('acts').replaceChildren(
    ...(t.trash
      ? [act('history', '復原', () => trash(t, false)), act('trash', '永遠刪除', () => purge(t), 'danger')]
      : [
          act('reply', '回覆', () => on.write({ mode: 'reply', thread: S.thread }), 'main'),
          act('forward', '轉寄', () => on.write({ mode: 'forward', thread: S.thread, msg: last })),
          app ? act(t.closed ? 'history' : 'check', t.closed ? '重開' : '結案', () => on.archive(t, !t.closed)) : act('archive', t.done ? '移回' : '封存', () => on.archive(t, !t.done)),
          act('trash', '刪除', () => trash(t, true))
        ])
  );
  const dots = iconBtn('more', '更多', () =>
    menu(dots, [
      { label: '標成未讀', onClick: () => (mark(t, { seen: false }).catch(e => toast(e.message)), on.close()) },
      app ? null : { label: '複製對方地址', onClick: () => copy(t.who.addr) },
      app || boxOf(t.box).off || t.box === 'privacy' ? null : { label: `只看 ${t.box}@`, onClick: () => on.go(`box:${t.box}`) }
    ].filter(Boolean))
  );
  $('bar').replaceChildren(iconBtn('chevron', '返回', on.close, 'back'), h('span', { class: 'm-grow' }), ...(t.trash ? [] : [dots]));
}
async function trash(t, away) {
  try {
    await mark(t, { trash: away ? Date.now() : 0, seen: true }, 'box-delete');
    kept.delete(t.id);
    if (S.openId === t.id) on.close();
    toast(away ? '已移到垃圾桶' : '已復原', away ? { ms: 5000, action: { label: '復原', onTap: () => trash(t, false) } } : {});
  } catch (e) {
    toast(e.message);
  }
}
async function purge(t) {
  if (!(await sure({ title: '永遠刪除這封信？', body: '附件也會刪掉，找不回來。', ok: '刪除', danger: true }))) return;
  try {
    await call('box-purge', { id: t.id });
    kept.delete(t.id);
    if (S.openId === t.id) on.close();
    await refresh();
    toast('已永遠刪除');
  } catch (e) {
    toast(e.message);
  }
}

export async function openThread(id) {
  S.openId = id;
  S.thread = null;
  $('blank').hidden = true;
  $('open').hidden = false;
  $('box').classList.add('open');
  markCurrent();
  $('bar').replaceChildren(iconBtn('chevron', '返回', on.close, 'back'));
  $('acts').replaceChildren();
  const row = S.all.find(t => t.id === id);
  // (Read, as far as the list's concerned, once it's opened: its dot goes now, the server told with the read.)
  const wasSeen = row?.seen;
  if (row && !wasSeen) ((row.seen = true), on.paint());
  try {
    // Read before (or being read since the finger went down): shown at once, then checked.
    let had = kept.get(id);
    if (!had) {
      $('thread').replaceChildren(h('div', { class: 'm-wait' }, [skel(5)]));
      had = asked.has(id) ? await asked.get(id).catch(() => null) : null;
      if (S.openId !== id) return;
    }
    if (had) draw(had);
    // (Nothing new in it since, and read already: no need to ask again.)
    if (had && wasSeen && had.msgs.length === row.n && had.last === row.last) return;
    const r = await call('box-thread', { id });
    if (S.openId !== id) return;
    if (!had || threadSig(had) !== threadSig(r.thread)) draw(r.thread);
    else ((S.thread = r.thread), keepThread(r.thread));
  } catch (e) {
    if (S.openId !== id) return;
    if (!kept.has(id)) $('thread').replaceChildren(h('p', { class: 'ow-err', text: e.message }));
    else toast(e.message);
  }
}
// An answer sent, or a message sent on: the thread as it now is.
export function drawAgain(t) {
  if (S.openId === t.id) draw(t);
  else keepThread(t);
}
export function closeThread() {
  S.openId = '';
  S.thread = null;
  $('open').hidden = true;
  $('blank').hidden = false;
  $('box').classList.remove('open');
  markCurrent();
}
export function startThread() {
  // A computer's keys, as a mail app's: r an answer, e away.
  addEventListener('keydown', e => {
    if (!S.thread || S.thread.trash || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'r') (e.preventDefault(), on.write({ mode: 'reply', thread: S.thread }));
    if (e.key === 'e') on.archive(S.thread, !(S.thread.ch === 'app' ? S.thread.closed : S.thread.done));
  });
}
