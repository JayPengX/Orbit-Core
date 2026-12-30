// A wide screen's layout faults (an iPad, a computer: 900 px or more beside
// the tabs), read in the page (page.evaluate(layoutFaults)): the page in a
// narrow band down the middle, or one half of it empty while the other is
// full (Jay 2026-11-06, his laptop: "the first time I open on my laptop is
// like this"). An open wide sheet is read the same way inside itself.
// And what a dashboard gets wrong (Jay 2026-12-29, iPad and laptop: "differ
// quite from mobile and just lack quality"): columns narrower than a phone's,
// one ending far above its neighbours, a row of cards cut by its column, words
// over an icon, a card across the page with one short line in it, the page's
// first line against the top edge.
// A phone on its side has checks of its own (sideFaults).
// preview.mjs prints them as `layout:`; shots.mjs and layout-check.mjs read
// that. Guarded by tests/layout-faults.test.mjs.
export function layoutFaults() {
  const vw = innerWidth, vh = innerHeight;
  const shown = el => { for (let p = el; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || cs.contentVisibility === 'hidden') return false; } return true; };
  const sheet = [...document.querySelectorAll('dialog[open]')].filter(d => d.getBoundingClientRect().width > 0).at(-1);
  const nav = document.getElementById('tabs');
  const navR = nav?.getBoundingClientRect();
  const railed = document.documentElement.classList.contains("q-tabrail") && navR && navR.width && navR.left < vw / 2;
  const area = sheet ? sheet.getBoundingClientRect() : { left: railed ? navR.right : 0, right: vw, top: 0, bottom: vh };
  const width = area.right - area.left;
  if (vw > vh && vh <= 520 && vw >= 560) return sideFaults();
  if (width < 900 || (sheet && !sheet.classList.contains('q-sheet-wide'))) return [];
  // (What's drawn: text, pictures and controls, never the frame: the
  // tabs, the top bar, the loading cover.)
  const FRAME = '#tabs, .q-appbar, .q-accessory, #loading, .q-toast, .q-sheet-head, script, style';
  const boxes = [];
  const scope = sheet || document.body;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let t; (t = walker.nextNode()); ) {
    if (!t.textContent.trim() || !t.parentElement || t.parentElement.closest(FRAME) || (!sheet && t.parentElement.closest('dialog'))) continue;
    const rg = document.createRange(); rg.selectNodeContents(t);
    for (const r of rg.getClientRects()) if (r.width && r.bottom > area.top && r.top < Math.min(area.bottom, vh) && r.right > area.left && r.left < area.right) boxes.push({ el: t.parentElement, r });
  }
  for (const el of scope.querySelectorAll('img, svg, canvas, video, input, select, textarea, iframe, [class*="map"]')) {
    if (el.closest(FRAME) || (!sheet && el.closest('dialog'))) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 8 && r.height > 8 && r.bottom > area.top && r.top < Math.min(area.bottom, vh) && r.right > area.left && r.left < area.right) boxes.push({ el, r });
  }
  // (And filled cards: a box with its own colour or picture, never one as
  // big as the page, a page's own background.)
  for (const el of scope.querySelectorAll('*')) {
    if (el === sheet || el.closest(FRAME) || (!sheet && el.closest('dialog'))) continue;
    const cs = getComputedStyle(el);
    const filled = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none';
    if (!filled) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 24 || (r.width > 0.8 * width && r.height > 0.8 * vh)) continue;
    if (r.bottom > area.top && r.top < Math.min(area.bottom, vh) && r.right > area.left && r.left < area.right) boxes.push({ el, r: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, self: true });
  }
  // (Each cut to what its scrollers show: a row's cards past its edge aren't drawn.)
  const seen = ({ el, r, self }) => {
    let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom];
    for (let p = self ? el.parentElement : el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      x0 = Math.max(x0, c.left); y0 = Math.max(y0, c.top); x1 = Math.min(x1, c.right); y1 = Math.min(y1, c.bottom);
    }
    return x1 - x0 > 1 && y1 - y0 > 1 ? { left: x0, top: y0, right: x1, bottom: y1 } : null;
  };
  const ink = boxes.filter(b => shown(b.el)).map(seen).filter(Boolean);
  if (ink.length < 3) return [];
  const L = Math.max(area.left, Math.min(...ink.map(r => r.left))), R = Math.min(area.right, Math.max(...ink.map(r => r.right)));
  const out = [];
  // (A band down the middle: narrow, with room left on both sides of it. In
  // a wide sheet, anything under 60% of it: a lone card shrunk to what it
  // holds (Sports' team sheet, 2026-11-06).)
  if (R - L < 0.6 * width && (sheet || (L - area.left > 0.12 * width && area.right - R > 0.12 * width))) out.push(`narrow: ${sheet ? 'the sheet' : 'the page'} fills ${Math.round(R - L)} of ${Math.round(width)} px (${Math.round(L)}–${Math.round(R)})`);
  // (Each half's drawn height, in the first screen.)
  const mid = (area.left + area.right) / 2;
  const tall = Math.min(area.bottom, vh) - Math.max(area.top, 0);
  const cover = side => {
    const ys = ink.filter(r => (side ? r.right > mid + 1 : r.left < mid - 1)).map(r => [Math.max(r.top, area.top), Math.min(r.bottom, vh)]).sort((a, b) => a[0] - b[0]);
    // (Lines and cards a gap apart, under 40, read as one block.)
    let sum = 0, start = null, end = -1e9;
    for (const [a, b] of ys) {
      if (a > end + 40) { if (start != null) sum += end - start; start = a; end = b; } else end = Math.max(end, b);
    }
    return start == null ? 0 : sum + end - start;
  };
  const [l, r] = [cover(0), cover(1)];
  const full = Math.max(l, r), empty = Math.min(l, r);
  if (!out.length && full > 0.45 * tall && empty < 0.2 * full) out.push(`half empty: the ${l < r ? 'left' : 'right'} half ${Math.round(empty)} px drawn beside ${Math.round(full)} px${sheet ? ' (in the sheet)' : ''}`);
  if (!sheet) out.push(...boardFaults());
  return out;

  // ---- A phone on its side (Jay 2026-12-30: "improve phone's landscape view") ----
  // Short: what's read starts by 145 (a title's row, one row of days or pickers), a card fits the screen, nothing lies over other words or a button.
  function sideFaults() {
    const bad = [];
    const HEAD = '#tabs, .q-appbar, .q-tab-action, .q-accessory, #loading, .q-toast, script, style, [aria-hidden="true"], .leaflet-container, .maplibregl-map';
    const CONTROLS = 'h1, input, .q-slim, .q-slim-rest, .q-nav-row, .q-page-head, .q-search, .q-seg, .q-chips, .q-day-bar, .q-day-strip, [role="tablist"], .q-section-head, .q-sheet-head';
    const scope = sheet || document.body;
    const words = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
    const lines = [];
    const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode()); ) {
      const el = t.parentElement;
      if (!t.textContent.trim() || !el || el.closest(HEAD) || (!sheet && el.closest('dialog')) || !shown(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(t);
      for (const r of rg.getClientRects()) {
        // (Cut to what its scrollers show.)
        let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom];
        for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflow !== 'visible') { const c = p.getBoundingClientRect(); x0 = Math.max(x0, c.left); y0 = Math.max(y0, c.top); x1 = Math.min(x1, c.right); y1 = Math.min(y1, c.bottom); }
        if (x1 - x0 > 2 && y1 - y0 > 4 && y0 < vh && y1 > 0) lines.push({ el, x0, y0, x1, y1 });
      }
    }
    if (!sheet && scrollY < 2 && !document.querySelector('.leaflet-container, .maplibregl-map')?.getClientRects().length) {
      const first = lines.filter(l => !l.el.closest(CONTROLS)).sort((a, b) => a.y0 - b.y0)[0];
      if (first && first.y0 > 145) bad.push(`late start: the first thing to read, "${words(first.el).slice(0, 16)}", is ${Math.round(first.y0)} px down a ${vh} px screen`);
      for (const el of document.querySelectorAll('.q-hero-card')) { const r = el.getBoundingClientRect(); if (r.height > vh && r.top < vh && shown(el)) bad.push(`taller than the screen: ${String(el.className).split(' ').slice(0, 2).join('.')} ${Math.round(r.height)} px`); }
    }
    // (Drawn in the same place: a big figure over the line beside it. A line's box is taller than its letters.)
    const pinned = el => { for (let p = el; p && p !== scope; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return p; return null; };
    for (const [i, a] of lines.entries()) {
      const b = lines.slice(i + 1).find(o => o.el !== a.el && !o.el.contains(a.el) && !a.el.contains(o.el) && pinned(a.el) === pinned(o.el) && Math.min(a.x1, o.x1) - Math.max(a.x0, o.x0) > 6 && Math.min(a.y1, o.y1) - Math.max(a.y0, o.y0) > 0.55 * Math.min(a.y1 - a.y0, o.y1 - o.y0));
      if (b) { bad.push(`words over words: "${words(a.el).slice(0, 12)}" and "${words(b.el).slice(0, 12)}"`); break; }
    }
    // (A bar floating over a button at rest.)
    for (const el of scope.querySelectorAll('button, a[href]')) {
      const r = el.getBoundingClientRect();
      // (A chip slid past its row's edge isn't under what's beside the row.)
      const row = el.closest('.q-chips, .q-day-strip, .q-rail');
      if (row && r.right > row.getBoundingClientRect().right + 1) continue;
      if (r.width < 8 || r.bottom > vh || r.top < 0 || el.closest(HEAD) || (!sheet && el.closest('dialog')) || !shown(el) || pinned(el)) continue;
      const over = [r.left + 6, r.right - 6].map(x => document.elementFromPoint(x, (r.top + r.bottom) / 2)).map(n => n && !el.contains(n) && !n.contains(el) && !n.closest('#tabs, .q-tab-action, .q-appbar') && pinned(n)).find(Boolean);
      if (over && over.getBoundingClientRect().width < 0.9 * width) { bad.push(`covered: "${words(el).slice(0, 14)}" by ${String(over.className).split(' ')[0]}`); break; }
    }
    return bad;
  }

  // ---- A page of columns ----
  function boardFaults() {
    const bad = [];
    const say = (kind, el, why) => bad.push(`${kind}: ${(el.className?.baseVal ?? el.className ?? el.tagName).toString().trim().split(/\s+/).slice(0, 2).join('.') || el.tagName.toLowerCase()} ${why}`);
    const words = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
    const on = r => r.width > 1 && r.height > 1 && r.right > area.left + 1 && r.left < area.right - 1;
    const page = [...document.querySelectorAll('body *')].filter(el => !el.closest(FRAME) && !el.closest('dialog, svg, [aria-hidden="true"], .leaflet-container, .maplibregl-map, .gm-style'));
    // (Page columns: boxes side by side from one top, each holding a section or more.)
    const COL = '.q-flow-laid, .q-board-laid, .q-board-cols, .q-cols, [class*="-cols"], [class*="board"]';
    for (const g of page.filter(el => el.matches(COL) && getComputedStyle(el).display === 'grid')) {
      const box = g.getBoundingClientRect();
      if (!on(box) || !shown(g) || box.width < 600) continue;
      const cols = [...g.children].map(el => ({ el, r: el.getBoundingClientRect() })).filter(c => on(c.r) && c.r.width < 0.75 * box.width && words(c.el).length > 12);
      const row = cols.filter(c => Math.abs(c.r.top - cols[0].r.top) < 6);
      if (row.length < 2 || row.length > 4 || !row.some(c => c.r.height > 320)) continue;
      for (const c of row) if (c.r.width < 324) { say('narrow column', c.el, `${Math.round(c.r.width)} px of a page ${Math.round(width)} px wide`); break; }
      // (What a row opened stays put beside its list: a pane of its own, not a column.)
      if (row.some(c => getComputedStyle(c.el).position === 'sticky')) continue;
      // (Where each one's content ends, not its box: a stretched column ends where its last card does.)
      // (And with what's stacked under it in the same grid.)
      const ends = row.map(c => Math.max(c.r.top, ...cols.filter(o => Math.abs(o.r.left - c.r.left) < 6).flatMap(o => [...o.el.children]).map(k => k.getBoundingClientRect()).filter(on).map(r => r.bottom)));
      const far = Math.max(...ends), low = Math.min(...ends);
      if (far - low > 260 && low < vh * 1.4) say('uneven', row[ends.indexOf(low)].el, `ends ${Math.round(far - low)} px above the column beside it`);
    }
    // (A row of cards cut by a column's edge: a phone's rail inside a strip, not the page's own width.)
    for (const el of page) {
      const r = el.getBoundingClientRect();
      if (!on(r) || r.top > vh || r.width > Math.min(600, 0.6 * width) || el.scrollWidth < el.clientWidth + 60 || !shown(el)) continue;
      if (!/auto|scroll/.test(getComputedStyle(el).overflowX) || el.matches('input, textarea, table, .q-chips, .q-seg, [role="tablist"]')) continue;
      const cut = [...el.children].filter(k => { const b = k.getBoundingClientRect(); return b.width > 60 && b.height > 60 && b.left < r.right - 8 && b.right > r.right + 8; });
      if (cut.length) say('cut row', el, `its cards run past a ${Math.round(r.width)} px column`);
    }
    // (Words over a picture that isn't their ground.)
    const pics = page.filter(el => el.matches('img, .q-icon, [class*="icon"]')).map(el => ({ el, r: el.getBoundingClientRect() })).filter(p => on(p.r) && p.r.width <= 64 && p.r.height <= 64 && p.r.top < vh && shown(p.el));
    const svgs = [...document.querySelectorAll('body svg')].filter(el => !el.closest(FRAME) && !el.closest('dialog')).map(el => ({ el, r: el.getBoundingClientRect() })).filter(p => on(p.r) && p.r.width <= 64 && p.r.height <= 64 && p.r.top < vh && shown(p.el));
    for (const { el, r: a } of boxes) {
      if (el.closest('svg, img') || a.top > vh || !shown(el) || !words(el)) continue;
      const hit = [...pics, ...svgs].find(({ el: p, r: b }) => {
        if (p.contains(el) || el.contains(p) || p.parentElement !== el.parentElement) return false;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 4 && h > 6;
      });
      if (hit) { say('over an icon', el, `"${words(el).slice(0, 20)}"`); break; }
    }
    // (A card across the page with a word or two in it: drawn over under a third of its width, all down it.)
    for (const el of page) {
      const cs = getComputedStyle(el);
      if ((cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none') || el.matches('input, button, .q-seg, .q-chips')) continue;
      const r = el.getBoundingClientRect();
      if (!on(r) || r.width < 0.8 * width || r.height < 56 || r.height > 0.6 * vh || r.top > vh || !shown(el)) continue;
      const inside = boxes.filter(b => b.el !== el && el.contains(b.el) && b.r.width).map(b => b.r);
      if (!inside.length || el.querySelector('canvas, video, iframe, [class*="map"]')) continue;
      const slots = 24, full = new Set();
      for (const b of inside) for (let i = 0; i < slots; i++) { const x = r.left + ((i + 0.5) * r.width) / slots; if (x >= b.left - 12 && x <= b.right + 12) full.add(i); }
      if (full.size / slots < 0.4) say('empty card', el, `${Math.round(r.width)} px wide, ${Math.round((100 * full.size) / slots)}% of it drawn`);
    }
    // (The page's first line, at its top.)
    if (scrollY < 2) {
      const heads = boxes.filter(b => !b.self && shown(b.el) && b.r.top > -40);
      const first = Math.min(...heads.map(b => b.r.top));
      const what = heads.find(b => b.r.top === first)?.el;
      if (heads.length && first < 12 && !what.closest('[class*="map"], .q-day-bar')) say('against the top', what, `"${words(what).slice(0, 16)}" ${Math.round(first)} px from the edge`);
    }
    return [...new Set(bad)].slice(0, 12);
  }
}
