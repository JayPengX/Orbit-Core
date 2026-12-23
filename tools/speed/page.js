// In every page tools/speed.mjs opens (an init script): what the person
// waits on and what the phone does, kept in window.__speed.
(() => {
  if (window.__speed) return;
  const S = (window.__speed = { long: [], cls: 0, lcp: 0, events: [], mut: 0, lastMut: 0, ready: null, frames: null });
  const watch = (type, fn, opts = {}) => {
    try {
      new PerformanceObserver(list => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts });
    } catch {}
  };
  watch('longtask', e => S.long.push([Math.round(e.startTime), Math.round(e.duration)]));
  watch('largest-contentful-paint', e => (S.lcp = Math.round(e.startTime)));
  // (And what moved: each shift's largest element, by how much it shifted, so a jump can be found.)
  S.shifts = [];
  const nameOf = n => {
    if (!n || n.nodeType !== 1) return n?.nodeName || '?';
    const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${cls ? `.${cls}` : ''}`;
  };
  watch('layout-shift', e => {
    if (e.hadRecentInput) return;
    S.cls += e.value;
    const src = (e.sources || []).map(s => [nameOf(s.node), Math.round(Math.abs(s.currentRect.top - s.previousRect.top) + Math.abs(s.currentRect.height - s.previousRect.height))]).sort((a, b) => b[1] - a[1])[0];
    // (Then every element the browser names for it: where it was and is ([left, top, width, height]
    // before, then after), to tell a row pushed down from a box that grew or a column that moved over.)
    const box = r => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    const all = (e.sources || []).map(s => [nameOf(s.node), box(s.previousRect), box(s.currentRect)]);
    if (S.shifts.length < 200) S.shifts.push([Math.round(e.startTime), +e.value.toFixed(3), src ? src[0] : '', src ? src[1] : 0, all]);
  });
  // A tap's delay to its next paint (INP's events).
  watch('event', e => e.interactionId && S.events.push([e.name, Math.round(e.startTime), Math.round(e.duration)]), { durationThreshold: 16 });
  // How much the page redraws: nodes added or removed, text and attributes
  // changed. lastMut: the last real redraw (more than a few changes at once:
  // a ticking clock or a live dot's blink doesn't count).
  const mo = new MutationObserver(list => {
    let n = 0;
    for (const m of list) n += m.type === 'childList' ? m.addedNodes.length + m.removedNodes.length : 1;
    S.mut += n;
    if (n > 4) S.lastMut = performance.now();
  });
  const start = () => mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  if (document.documentElement) start();
  else document.addEventListener('readystatechange', start, { once: true });
  // The first screen: the kit's loading cover gone (Class: its booting class off).
  const isReady = () => {
    // (In Orbit's window, a frame held hidden until the Pass's word is in is not on screen yet.)
    try {
      if (window.frameElement?.parentElement?.style.opacity === '0') return false;
    } catch {}
    const box = document.getElementById('loading');
    // (A cover the app hid but boot.js still holds for its update check is still up: q-boot-hold.)
    if (box) return !box.classList.contains('q-boot-hold') && (box.hidden || getComputedStyle(box).display === 'none' || box.style.opacity === '0');
    return document.readyState !== 'loading' && !!document.body && !document.body.classList.contains('orbit-booting') && !!document.querySelector('#app, main, [id^="panel-"]');
  };
  const tick = () => {
    if (S.ready == null && document.readyState !== 'loading' && isReady()) S.ready = Math.round(performance.now());
    if (S.ready == null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setInterval(() => S.ready == null && isReady() && (S.ready = Math.round(performance.now())), 50);
  // Frames while something moves (a scroll): each frame's gap.
  S.frameStart = () => {
    const gaps = [];
    let last = performance.now();
    let on = true;
    const f = t => {
      gaps.push(t - last);
      last = t;
      if (on) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
    S.frames = () => ((on = false), gaps);
  };
})();
