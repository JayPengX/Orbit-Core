// ---- A wide screen: the board, and a detail beside the list ----
// (Jay 2026-12-29: "on iPad or Laptop the UI look like shit and differ quite
// from mobile and just lack quality"; a dense dashboard, a tapped thing opens
// beside the list. docs/DESIGN.md §10 and §12.)
//
// board({ phone, cols3, cols2 }): a tab's sections, placed by the app, the
// same place every day; never dealt by height. On a phone: `phone`, in order.
// sheet({ beside: true }) (ui.mjs): on a wide screen its page docks down the
// right side, the page beside it still there to tap and scroll.
// covered() is what "is something over the page?" asks: a docked one isn't.
import { pinRow, sameMark, sameRow } from './hold-place.mjs';

const isDom = typeof document !== 'undefined';

// ---- Beside the list ----
export const BESIDE_ROOM = 900;
// The detail's width in a page `room` px wide, or 0: no room, today's sheet.
// (A page taller than wide, an iPad upright, or a phone on its side: never.)
export function besideWidth(room, w, h) {
  if (!(room >= BESIDE_ROOM) || !(w > h) || !(h > 520)) return 0;
  return Math.round(Math.min(760, Math.max(520, room * 0.56)));
}
// (The gap on each side of it.)
const GAP = 10;
let last = { room: 0, w: 0, h: 0 };
const docked = () => (isDom ? [...document.querySelectorAll('dialog.q-docked[open]:not(.q-leaving)')] : []);
// Something over the page (a sheet, a dialog): not one docked beside it.
const over = (root = document) => [...(root.querySelectorAll?.('dialog[open]') || [])].filter(d => !d.classList?.contains('q-docked'));
export function covered(root = document) {
  const first = root.querySelector('dialog[open]');
  return Boolean(first) && (!first.classList?.contains('q-docked') || over(root).length > 0);
}
// Whether what `target` is in lies over `panel`: another sheet on top of it, or
// the docked detail touched while the panel is the page's (and the other way).
export const sheetsOver = over;
export function overPanel(panel, target) {
  const top = over().pop();
  if (top) return !top.contains(panel);
  return (panel.closest?.('dialog[open]') || null) !== (target?.closest?.('dialog[open]') || null);
}

// Closed and shown again another way, with no 'close' for its app to hear
// (the ways are the browser's: a docked one is show(), a sheet showModal()).
function reshow(d, modal) {
  const at = [d, ...d.querySelectorAll('*')].filter(n => n.scrollTop).map(n => [n, n.scrollTop]);
  d.__qHush = (d.__qHush || 0) + 1;
  d.close();
  d.classList.toggle('q-docked', !modal);
  d.classList.add('q-risen');
  if (modal) d.showModal();
  else d.show();
  for (const [n, y] of at) n.scrollTop = y;
}

// measureScreen (orbit.mjs) asks this each time the screen changes: the room
// the docked detail takes from the page, itself turned into a sheet when
// there's none for it (the iPad turned upright) and back when there is.
export function fitBeside({ room, w, h }) {
  last = { room, w, h };
  if (!isDom) return 0;
  const root = document.documentElement;
  const pane = besideWidth(room, w, h);
  const open = [...document.querySelectorAll('dialog[open]:not(.q-leaving)')];
  if (!pane) for (const d of open.filter(d => d.classList.contains('q-docked'))) reshow(d, true);
  else if (open.length && open.every(d => d.__qBeside)) for (const d of open) d.classList.contains('q-docked') || reshow(d, false);
  const on = Boolean(pane && docked().length);
  if (on) root.style.setProperty('--q-beside', `${pane}px`);
  if (root.classList.contains('q-beside') !== on) root.classList.toggle('q-beside', on);
  if (!on) light(null);
  // (Turned upright and back: the row it was opened from lit again.
  // Its list may be drawn for the new width a moment later: the observer below finds it then.)
  else if (!lit && (lit = docked()[0].__qRow || null) && rowNow()) light(rowNow());
  return on ? pane + 2 * GAP : 0;
}

// The page's row tapped last (as sameMark has it), and the detail it was tapped in (a picker opened from
// a detail counts as in it).
let tapped = null;
let from = null;
const ROW = 'a[href], button, [role="button"], [data-story], [data-open], summary';
// The row the detail beside is of: lit, and lit again when the list is drawn anew.
let lit = null;
let relight = 0;
function light(node) {
  document.querySelectorAll('.is-beside').forEach(n => n !== node && n.classList.remove('is-beside'));
  lit = node ? sameMark(node) : null;
  node?.classList.add('is-beside');
}
const rowNow = () => {
  const n = lit && sameRow(lit);
  return n?.isConnected && n.getClientRects().length ? n : null;
};
// (The page's width set, the row or what's in view kept where it is.)
function relay(node) {
  const keep = node?.isConnected && node.getClientRects().length ? pinRow(node) : () => {};
  globalThis.orbitMeasure?.();
  keep();
}
const inView = n => {
  const r = n?.getBoundingClientRect();
  return r && r.height && r.bottom > 0 && r.top < innerHeight ? n : null;
};
const midRow = () => {
  const s = getComputedStyle(document.documentElement);
  return document.elementFromPoint((parseFloat(s.paddingLeft) || 0) + 60, innerHeight * 0.4);
};

// sheet() with `beside`: true when it was docked (else the caller shows it over
// the page). Tapped in the detail itself: over it, ✕ goes back to it. Tapped in
// the page: in its place, the old one's onClose called first.
export function dock(d) {
  d.__qBeside = true;
  d.__qRow = tapped;
  if (!isDom || !globalThis.orbitMeasure || !besideWidth(last.room, last.w, last.h) || over().some(x => !x.classList.contains('q-leaving'))) return false;
  const was = docked();
  const inside = Boolean(from && was.includes(from));
  if (!inside) for (const x of was) x.__qGone?.();
  d.classList.add('q-docked');
  d.__qTab = tabNow();
  if (was.length) d.classList.add('q-risen');
  d.show();
  if (!inside) {
    const page = tapped && sameRow(tapped);
    relay(page || inView(rowNow()) || midRow());
    light(page);
  }
  return true;
}
// The docked detail the last tap was in, or null (tapped in the page: what opens takes its place).
export const tappedBeside = () => (from?.isConnected && from.classList.contains('q-docked') ? from : null);
const tabNow = () => document.querySelector('.q-tabbar .q-tab[aria-selected="true"]');
export function closeBeside() {
  for (const d of docked().reverse()) (globalThis.orbitCloseSheet || (x => x.close()))(d);
}
// A docked one is on its way out: the page takes its room back as it slides.
export const undock = () => relay(inView(rowNow()) || midRow());

if (isDom && !globalThis.__orbitBeside && globalThis.addEventListener) {
  globalThis.__orbitBeside = true;
  const note = t => {
    if (!(t instanceof Element)) return;
    const host = t.closest('dialog');
    const row = !host && !t.closest('.q-tabbar, .q-appbar, .q-actions') && t.closest(ROW);
    tapped = row ? sameMark(row) : null;
    if (!host || host.classList.contains('q-docked')) from = host;
  };
  addEventListener('click', e => note(e.target), true);
  addEventListener('keydown', e => {
    if (e.key === 'Enter') note(e.target);
  }, true);
  addEventListener('close', e => {
    const d = e.target;
    if (d.__qHush) return void (d.__qHush--, e.stopImmediatePropagation());
    if (d.classList?.contains('q-docked') && !d.classList.contains('q-leaving')) queueMicrotask(undock);
  }, true);
  // (Escape closes the top one, as it does a sheet; a menu's or a field's own Escape first.)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || covered() || document.querySelector('.q-menu, :popover-open')) return;
    const d = docked().at(-1);
    if (d) (globalThis.orbitCloseSheet || (x => x.close()))(d);
  });
  // Another tab: its own page, whole. (Not one opened with it, a link to a game.)
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => docked().some(d => d.__qTab !== tabNow()) && closeBeside()).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
  // The list drawn anew (a live score, a price): its row lit again.
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => {
    if (!lit || relight || lit.node.isConnected) return;
    relight = requestAnimationFrame(() => {
      relight = 0;
      const n = rowNow();
      if (n && lit && !lit.node.isConnected) light(n);
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// ---- The board ----
// Each column a phone's or wider: three from 3 × 325, two from 2 × 325, else one.
export const BOARD_MIN = 325;
export const BOARD_GAP = 16;
export const boardCount = w => (w >= 3 * BOARD_MIN + 2 * BOARD_GAP ? 3 : w >= 2 * BOARD_MIN + BOARD_GAP ? 2 : 1);
// No two-column layout given: the third column's sections under the first's.
export function foldCols(cols3) {
  if (!cols3) return null;
  const all = cols3.map(c => (Array.isArray(c) ? { parts: c } : c));
  if (all.length < 3) return all;
  return [{ parts: [...all[0].parts, ...all.slice(2).flatMap(partsOf)] }, all[1]];
}
const partsOf = c => (Array.isArray(c) ? c : [...(c.parts || []), ...(c.cols || []).flatMap(partsOf), ...(c.foot || [])]);

const box = (cls, kids = []) => Object.assign(document.createElement('div'), { className: cls, __qKids: kids });
// A box's children made these, in this order, moving only what isn't in its place.
function kidsAre(host, kids) {
  const want = new Set(kids);
  for (const k of [...host.childNodes]) if (!want.has(k)) k.remove();
  kids.forEach((k, i) => host.childNodes[i] !== k && host.insertBefore(k, host.childNodes[i] || null));
}
// The columns' boxes, kept from one draw to the next (by their place), so a live
// redraw moves nothing that stands where it should.
function lay(host, cols, n, store, path = '') {
  host.style.setProperty('--q-board-n', String(n));
  return cols.map((c, i) => {
    const { parts = [], cols: sub = null, foot = [], span = 1 } = Array.isArray(c) ? { parts: c } : c;
    const at = `${path}${i}`;
    const col = (store[at] ||= box('q-board-col'));
    col.style.setProperty('--q-board-span', String(Math.min(span, n)));
    const kids = parts.filter(Boolean);
    if (sub?.length) {
      const inner = (store[`${at}/`] ||= box('q-board-cols'));
      kidsAre(inner, lay(inner, sub, sub.length, store, `${at}/`));
      kids.push(inner);
    }
    kids.push(...foot.filter(Boolean));
    col.classList.toggle('q-board-across', span > 1);
    kidsAre(col, kids);
    return col;
  });
}
const nodesOf = (b, list) => (list || []).map(x => (typeof x === 'string' ? b.__qParts.get(x) : x)).filter(Boolean);
const resolve = (b, cols) =>
  cols
    ?.map(c => (Array.isArray(c) ? { parts: nodesOf(b, c) } : { ...c, parts: nodesOf(b, c.parts), cols: resolve(b, c.cols), foot: nodesOf(b, c.foot) }))
    // (A column with nothing in it today takes no room.)
    .filter(c => c.parts.length || c.cols?.length || c.foot?.length);
const spanOf = cols => cols.reduce((n, c) => n + (c.span || 1), 0);

function widthOf(b) {
  // (A phone: one column, and no size read while a page is drawn.)
  if (globalThis.innerWidth > 0 && innerWidth < 600) return 0;
  if (b.isConnected && b.getClientRects().length) return b.clientWidth;
  // (Not on the page yet: the screen's room less the page's margins; put right as it's shown.)
  return Math.min(globalThis.orbitRoom?.() || 0, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--q-page-max')) || 1180) - 32;
}
// A phone on its side is too short for a board: its sections dealt by height
// into two columns, as they always were (ui.mjs flowColumns, given at load).
let deal = null;
export const dealWith = f => (deal = f);
const onSide = () => Boolean(deal) && innerHeight <= 520 && innerWidth >= 600;
const countOf = b => (onSide() ? 0 : boardCount(widthOf(b)));

function draw(b) {
  const spec = b.__qSpec;
  const n = countOf(b);
  if (!n) {
    b.__qN = 0;
    if (!b.classList.contains('q-flow')) {
      b.classList.remove('q-board-laid');
      b.classList.add('q-flow');
      kidsAre(b, nodesOf(b, spec.phone));
    }
    deal(b, nodesOf(b, spec.phone));
    return watch(b, []);
  }
  if (b.classList.contains('q-flow')) (b.classList.remove('q-flow', 'q-flow-laid'), (b.__qItems = null));
  const cols = n > 1 ? resolve(b, n === 3 ? spec.cols3 || spec.cols2 : spec.cols2 || foldCols(spec.cols3)) : null;
  b.__qN = n;
  const all = nodesOf(b, spec.phone);
  if (!cols?.length) {
    b.classList.remove('q-board-laid');
    kidsAre(b, all);
  } else {
    b.classList.add('q-board-laid');
    kidsAre(b, lay(b, cols, Math.min(n, spanOf(cols)), (b.__qStore ||= {})));
  }
  watch(b, all);
  if (cols?.length) fill(b);
}

// Even ends: rows a section has besides those a phone shows (.q-extra, real
// ones), shown one by one while their column still ends above its neighbours.
// (Everything read in one go, all of them shown and nothing stretched.)
const colsIn = host => [...host.children].filter(c => c.classList.contains('q-board-col'));
function fill(b) {
  const all = [...b.querySelectorAll('.q-extra')];
  if (!all.length || !b.getClientRects().length) return;
  const was = all.map(x => x.classList.contains('q-in'));
  b.classList.add('q-board-measure');
  all.forEach(x => x.classList.add('q-in'));
  const look = col => {
    const own = col.getBoundingClientRect();
    const host = [...col.children].find(c => c.classList.contains('q-board-cols'));
    // (What each adds: a second card in the same row adds nothing.)
    const more = [...col.querySelectorAll('.q-extra')].filter(x => !host?.contains(x)).map(x => {
      const r = x.getBoundingClientRect(), up = x.previousElementSibling?.getBoundingClientRect();
      return [x, Math.max(0, up?.height ? r.bottom - up.bottom : r.height)];
    });
    const sum = more.reduce((n, [, h]) => n + h, 0);
    if (!host) return { more, bare: own.height - sum };
    // (What's over the inner columns, and under them: its own extra rows left out.)
    const inner = colsIn(host).map(look);
    const at = host.getBoundingClientRect();
    const footed = Boolean(host.nextElementSibling);
    const above = at.top - own.top - (footed ? 0 : sum);
    const tall = Math.max(...inner.map(c => c.bare));
    return { more, inner, above, footed, tall, bare: above + tall + (footed ? own.bottom - at.bottom - sum : 0) };
  };
  const cols = colsIn(b).map(look);
  b.classList.remove('q-board-measure');
  const give = ({ more, inner, above, footed, tall, bare }, goal) => {
    if (inner) inner.forEach(c => give(c, footed ? tall : goal - above));
    let left = inner && !footed ? 0 : goal - bare + 12;
    for (const [x, h] of more) x.classList.toggle('q-in', (left -= h) >= 0);
  };
  const goal = Math.max(...cols.map(c => c.bare));
  cols.forEach(c => give(c, goal));
  if (all.some((x, i) => x.classList.contains('q-in') !== was[i])) b.__qFilled = Date.now();
}
let widths = null;
let parts = null;
function watch(b, all) {
  if (typeof ResizeObserver === 'undefined') return;
  widths ||= new ResizeObserver(rows => {
    for (const { target: x } of rows) if (x.isConnected && x.getClientRects().length) countOf(x) !== x.__qN ? draw(x) : x.classList.contains('q-board-laid') && fill(x);
  });
  if (!b.__qWatched) (b.__qWatched = true), widths.observe(b);
  // (A section read later, a list that grew: the ends made even again, never while something in it is typed in.)
  parts ||= new ResizeObserver(rows => {
    for (const x of new Set(rows.map(r => r.target.__qBoard).filter(Boolean))) {
      clearTimeout(x.__qAgain);
      if (!x.classList.contains('q-board-laid') || Date.now() - (x.__qFilled || 0) < 300) continue;
      x.__qAgain = setTimeout(() => x.isConnected && !(x.contains(document.activeElement) && document.activeElement.matches('input, textarea, select, [contenteditable]')) && fill(x), 150);
    }
  });
  for (const p of all) if (p.__qBoard !== b && p.nodeType === 1) (p.__qBoard = b), parts.observe(p);
}

// board({ phone, cols3, cols2 }, el): el's sections laid out (or a new board's).
//   phone: every section, in the phone's order.
//   cols3 / cols2: the columns when three / two fit, left to right: a list of
//     sections, or { span: 2, parts: […], cols: [[…], […]], foot: […] }: a wide
//     column (.q-board-across), its own sections over and under columns of their own. No cols2: cols3's third
//     column goes under its first.
// A section is a node, or the name of one already in el (data-part="now").
// Called again with the new sections, only what changed is touched.
export function board(spec, el = null) {
  const b = el || box('q-board');
  b.classList.add('q-board');
  b.__qSpec = spec;
  const named = b.querySelectorAll?.('[data-part]') || [];
  if (named.length) b.__qParts = new Map([...named].map(n => [n.dataset.part, n]));
  b.__qParts ||= new Map();
  draw(b);
  return b;
}
