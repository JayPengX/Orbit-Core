// ---- list.mjs ----
// The inboxes and the mail in them. 收件匣 is everything that came in; each address is an inbox of its own;
// what Jay sent waits in 寄件備份 until it's answered; 封存 and 垃圾桶 are what he put away. A row swiped
// left is put away, right is marked read or unread.
import { $, S, on, call, busy, sure, ic, h, toast, sheet, openBoxes, boxOf, at, dot, whoName, face, day, skel, iconBtn } from './core.mjs';
import { search } from '#kit/ui.mjs';

const PLACES = { in: ['收件匣', 'mail'], app: ['聯絡 Orbit', 'chat'], sent: ['寄件備份', 'send'], done: ['封存', 'archive'], trash: ['垃圾桶', 'trash'] };
const came = t => !t.trash && !t.done && t.them;
const isIn = {
  in: came,
  app: t => came(t) && t.ch === 'app',
  sent: t => !t.trash && t.mine && t.ch === 'mail',
  done: t => !t.trash && t.done && t.them,
  trash: t => t.trash
};
const inPlace = (t, where) => (where.startsWith('box:') ? (boxOf(where.slice(4)).off ? !t.trash : came(t)) && t.ch === 'mail' && t.box === where.slice(4) : isIn[where](t));
const placeName = where => (where.startsWith('box:') ? where.slice(4) : PLACES[where][0]);
const unread = where => (where === 'sent' || where === 'done' || where === 'trash' ? 0 : S.all.filter(t => !t.seen && inPlace(t, where)).length);
// (privacy@ is code's own address, not one of the list: an inbox only once a request is in it.)
const boxPlaces = () => [...openBoxes().map(b => b.user), ...(S.all.some(t => t.box === 'privacy' && !t.trash) ? ['privacy'] : [])].map(u => `box:${u}`);
const stopped = () => S.boxes.filter(b => b.off && S.all.some(t => t.box === b.user && !t.trash));

// ---- The inboxes: a computer's side, a phone's sheet from the title ----
function placeRow(where, go) {
  const box = where.startsWith('box:') ? where.slice(4) : '';
  const n = unread(where);
  return h('button', { type: 'button', class: 'm-place', 'aria-current': String(S.where === where), onclick: () => go(where) }, [
    box ? dot(box) : h('span', { class: 'm-place-ic', html: ic(PLACES[where][1]) }),
    h('span', { class: 'm-place-t', text: box || PLACES[where][0] }),
    n ? h('b', { class: 'm-count', text: String(n) }) : null
  ]);
}
export function places(go) {
  const act = (icon, text, fn) => h('button', { type: 'button', class: 'm-place', onclick: fn }, [h('span', { class: 'm-place-ic', html: ic(icon) }), h('span', { class: 'm-place-t', text })]);
  const off = stopped();
  return [
    h('div', { class: 'm-places' }, [placeRow('in', go)]),
    h('div', { class: 'm-places' }, [...boxPlaces().map(w => placeRow(w, go)), placeRow('app', go), act('plus', '新增信箱', () => on.addBox())]),
    h('div', { class: 'm-places' }, ['sent', 'done', 'trash'].map(w => placeRow(w, go))),
    ...(off.length ? [h('p', { class: 'm-places-h', text: '已停用' }), h('div', { class: 'm-places' }, off.map(b => placeRow(`box:${b.user}`, go)))] : []),
    h('div', { class: 'm-places' }, [act('sliders', '設定', () => on.settings())])
  ];
}
export function pickPlace(where) {
  S.where = where;
  paint();
  scrollTo(0, 0);
  $('main').scrollTop = 0;
}
const openPlaces = () => {
  const sh = sheet({ title: '信箱', cls: 'm-sheet', body: [h('div', { class: 'm-places-in' }, places(w => (pickPlace(w), sh.close())))] });
};

// ---- What's found: the list's own lines at once, then the server's, which reads inside every message ----
const input = search({ placeholder: '搜尋所有信件', onInput: () => (paintList(), clearTimeout(timer), (timer = setTimeout(() => refresh().catch(() => {}), 300))) });
let timer = 0;
let found = null;
const words = () => input.input.value.trim().toLowerCase();
const quickHit = (t, q) => [t.subject, t.who?.name, t.who?.addr, t.who?.ref, t.snippet].some(s => String(s || '').toLowerCase().includes(q));

function shown() {
  const q = words();
  if (q) return (found?.q === q ? S.all.filter(t => found.ids.has(t.id)) : S.all.filter(t => quickHit(t, q))).filter(t => !t.trash);
  const mine = S.all.filter(t => inPlace(t, S.where));
  return S.where === 'sent' ? mine.sort((a, b) => b.mine - a.mine) : mine;
}
const placeOf = t => (t.done ? '封存' : t.them ? '' : '寄件備份');
function row(t) {
  const q = words();
  const sent = S.where === 'sent' && !q;
  const mixed = q || S.where === 'in' || S.where === 'done' || S.where === 'trash' || sent;
  const tags = [
    q && placeOf(t) ? h('span', { text: placeOf(t) }) : null,
    mixed && t.ch === 'mail' ? h('span', { class: 'm-tag' }, [dot(t.box), t.box]) : null,
    t.ch === 'app' ? h('span', { text: t.closed ? '已結案' : '聯絡 Orbit' }) : null,
    t.files ? h('span', { class: 'm-tag' }, [h('i', { class: 'm-clip', html: ic('clip') }), String(t.files)]) : null,
    t.n > 1 ? h('span', { text: `${t.n} 則` }) : null
  ].filter(Boolean);
  const li = h('li', { class: `m-row${t.seen || sent ? '' : ' unseen'}`, 'data-id': t.id, 'aria-current': String(t.id === S.openId) }, [
    h('button', { type: 'button', class: 'm-card', onclick: () => on.open(t.id), onpointerdown: () => on.peek(t.id) }, [
      face(t),
      h('span', { class: 'm-card-t' }, [
        h('span', { class: 'm-card-top' }, [h('b', { text: sent ? `給 ${whoName(t)}` : whoName(t) }), h('time', { text: day(sent ? t.mine : t.last) })]),
        h('span', { class: 'm-card-sub', text: t.subject || '（沒有主旨）' }),
        h('span', { class: 'm-card-snip', text: `${t.by === 'me' && !sent ? '你：' : ''}${t.snippet || (t.files ? '（只有附件）' : '')}` }),
        tags.length ? h('span', { class: 'm-tags' }, tags) : null
      ])
    ])
  ]);
  if (S.where !== 'trash') swipe(li, t);
  return li;
}
// A finger along a row: the row follows, what it does shows under it, and past a third (or a flick) it's done.
function swipe(li, t) {
  const card = li.firstElementChild;
  let x0 = 0, y0 = 0, t0 = 0, dx = 0, on1 = false, live = false;
  const under = h('div', { class: 'm-under', 'aria-hidden': 'true' });
  const start = e => {
    if (e.touches.length !== 1) return;
    [x0, y0, t0, dx, on1, live] = [e.touches[0].clientX, e.touches[0].clientY, performance.now(), 0, false, e.touches[0].clientX > 24];
  };
  const move = e => {
    if (!live) return;
    const mx = e.touches[0].clientX - x0;
    const my = e.touches[0].clientY - y0;
    if (!on1) {
      if (Math.abs(my) > 8 && Math.abs(my) > Math.abs(mx)) return void (live = false);
      if (Math.abs(mx) < 10) return;
      on1 = true;
      li.prepend(under);
      card.style.transition = 'none';
    }
    e.preventDefault();
    dx = mx;
    const left = dx < 0;
    under.className = `m-under ${left ? 'end' : 'start'}`;
    under.innerHTML = left ? `${ic('archive')}<span>${t.done ? '移回' : '封存'}</span>` : `${ic('mail')}<span>${t.seen ? '未讀' : '已讀'}</span>`;
    card.style.transform = `translateX(${dx}px)`;
  };
  const end = () => {
    if (!on1) return void (live = false);
    live = on1 = false;
    const go = Math.abs(dx) > li.offsetWidth / 3 || (Math.abs(dx) > 44 && Math.abs(dx) / (performance.now() - t0) > 0.5);
    card.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)';
    const away = go && dx < 0;
    card.style.transform = away ? 'translateX(-100%)' : '';
    setTimeout(() => {
      under.remove();
      if (!go) return;
      if (away) on.archive(t, !t.done);
      else mark(t, { seen: !t.seen }).catch(e => toast(e.message));
    }, 210);
  };
  li.addEventListener('touchstart', start, { passive: true });
  li.addEventListener('touchmove', move, { passive: false });
  li.addEventListener('touchend', end, { passive: true });
  li.addEventListener('touchcancel', end, { passive: true });
  // (A finger that slid isn't a tap.)
  li.addEventListener('click', e => Math.abs(dx) > 10 && (e.preventDefault(), e.stopPropagation(), (dx = 0)), true);
}
// A line changed here at once, then on the server; put back if that fails.
export async function mark(t, change, action = 'box-set') {
  const line = S.all.find(x => x.id === t.id);
  const was = line && { ...line };
  if (line) Object.assign(line, change);
  paint();
  try {
    const r = await call(action, { id: t.id, ...change, ...(action === 'box-delete' ? { back: !change.trash } : {}) });
    if (line) Object.assign(line, r.thread);
    sig = '';
    return r.thread;
  } catch (e) {
    if (line) Object.assign(line, was);
    paint();
    throw e;
  }
}

const EMPTY = { in: ['check', '都看完了'], app: ['chat', '沒有新的訊息'], sent: ['send', '還沒寄過信'], done: ['archive', '沒有封存的信'], trash: ['trash', '垃圾桶是空的'] };
export function paintList() {
  const rows = shown();
  const [icon, say] = words() ? ['search', '找不到符合的信'] : EMPTY[S.where] || ['mail', '還沒有信'];
  const box = !words() && S.where.startsWith('box:') ? S.where.slice(4) : '';
  $('list').replaceChildren(...rows.map(row));
  document.querySelector('.m-none')?.remove();
  if (rows.length) return;
  $('list').after(
    h('div', { class: 'm-none' }, [
      h('span', { class: 'm-none-ic', html: ic(icon) }),
      h('p', { text: box ? `寄到 ${at(box)} 的信會在這裡` : say }),
      box && box !== 'privacy' && !boxOf(box).off ? h('button', { type: 'button', class: 'q-btn tinted', text: '複製地址', onclick: () => copy(at(box)) }) : null
    ])
  );
}
export const copy = async text => {
  try {
    await navigator.clipboard.writeText(text);
    toast('已複製');
  } catch {
    toast(text);
  }
};
export function paint() {
  const box = S.where.startsWith('box:') ? S.where.slice(4) : '';
  $('where-name').textContent = placeName(S.where);
  $('where-line').hidden = !box;
  $('where-line').textContent = box ? `${at(box)}${boxOf(box).off ? ' · 已停用' : ''}` : '';
  const total = unread('in');
  document.title = total ? `(${total}) Orbit 信箱` : 'Orbit 信箱';
  $('side').replaceChildren(h('div', { class: 'm-side-in' }, places(pickPlace)));
  // A phone's inboxes at a tap: everything, each address, the apps' own.
  const chip = w => {
    const n = unread(w);
    return h('button', { type: 'button', class: 'm-chip', 'aria-pressed': String(S.where === w), onclick: () => pickPlace(w) }, [w.startsWith('box:') ? dot(w.slice(4)) : null, w === 'in' ? '全部' : w === 'app' ? '聯絡 Orbit' : w.slice(4), n ? h('b', { text: String(n) }) : null]);
  };
  const live = ['in', ...boxPlaces(), 'app'];
  $('chips').hidden = !live.includes(S.where);
  const left = $('chips').scrollLeft;
  $('chips').replaceChildren(...live.map(chip));
  $('chips').scrollLeft = left;
  // (The one chosen in sight, whole.)
  const c = $('chips').querySelector('[aria-pressed=true]');
  if (c && (c.offsetLeft < left || c.offsetLeft + c.offsetWidth > left + $('chips').clientWidth)) $('chips').scrollLeft = c.offsetLeft - 20;
  // What an inbox itself can do.
  $('where-act').replaceChildren(
    ...(S.where === 'trash' && S.all.some(t => t.trash)
      ? [h('button', { type: 'button', class: 'q-btn small danger tinted', text: '清空', onclick: e => busy(e.currentTarget, clear) })]
      : box && box !== 'privacy'
        ? [iconBtn('sliders', '信箱設定', () => on.editBox(box))]
        : [])
  );
  paintList();
}
async function clear() {
  const n = S.all.filter(t => t.trash).length;
  if (!(await sure({ title: `永遠刪除 ${n} 封信？`, body: '附件也會刪掉，找不回來。', ok: '清空', danger: true }))) return;
  try {
    await call('box-purge');
    if (S.thread?.trash) on.close();
    await refresh();
    toast('垃圾桶清空了');
  } catch (e) {
    toast(e.message);
  }
}

// Only the open mail's row marked: the list isn't drawn again for it.
export const markCurrent = () => {
  for (const li of $('list').children) li.setAttribute('aria-current', String(li.dataset.id === S.openId));
};
// (Nothing new: nothing drawn again, a redraw under a finger stops its scroll.)
let sig = '';
export async function refresh() {
  const q = words();
  const r = await call('box', { q });
  if (q !== words()) return;
  if (q) return void ((found = { q, ids: new Set(r.threads.map(t => t.id)) }), S.all.push(...r.threads.filter(t => !S.all.some(x => x.id === t.id))), paintList());
  found = null;
  const next = JSON.stringify([r.threads, r.boxes, r.name, r.me, r.reply]);
  if (next === sig) return;
  sig = next;
  Object.assign(S, { all: r.threads, boxes: r.boxes || [], reserved: r.reserved || [], me: r.me, name: r.name, reply: r.reply });
  if (S.where.startsWith('box:') && !boxPlaces().includes(S.where) && !stopped().some(b => S.where === `box:${b.user}`)) S.where = 'in';
  paint();
}
export function startList() {
  $('find').append(input);
  $('where').onclick = openPlaces;
  $('where-ic').innerHTML = ic('chevron');
  $('list').replaceChildren(...Array.from({ length: 6 }, () => h('li', { class: 'm-row wait' }, [skel()])));
}
