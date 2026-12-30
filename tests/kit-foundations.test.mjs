// The foundations: lang, format, sidesInOrder, ready, toast's action and batch,
// segmented's count, the shared service worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as lang from '../kit/lang.mjs';
import * as orbit from '../kit/orbit.mjs';
import * as fmt from '../kit/format.mjs';
import { sidesInOrder } from '../kit/catalog.mjs';
import { webcrypto, createHash } from 'node:crypto';

// A just-enough DOM (see kit-components.test.mjs) with classList, remove and a body.
class FakeNode {}
class FakeEl extends FakeNode {
  constructor(tag) {
    super();
    this.tag = tag;
    this.className = '';
    this.attrs = {};
    this.children = [];
    this.handlers = {};
    this.hidden = false;
    this.isConnected = false;
    this.style = { props: {}, setProperty: (k, v) => (this.style.props[k] = v) };
    this.classList = {
      add: c => (this.className = `${this.className} ${c}`.trim()),
      contains: c => this.className.split(' ').includes(c)
    };
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
    if (k === 'hidden') this.hidden = true;
  }
  removeAttribute(k) {
    delete this.attrs[k];
  }
  addEventListener(k, f) {
    this.handlers[k] = f;
  }
  append(...xs) {
    for (const x of xs) if (x instanceof FakeEl) x.isConnected = this.isConnected || this === body;
    this.children.push(...xs);
  }
  remove() {
    this.isConnected = false;
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
    const i = body.children.indexOf(this);
    if (i >= 0) body.children.splice(i, 1);
  }
  set textContent(v) {
    this.children = [String(v)];
  }
  get textContent() {
    return this.children.map(c => (c instanceof FakeEl ? c.textContent : c)).join('');
  }
  find(cls) {
    return this.className.split(' ').includes(cls) ? this : this.children.filter(c => c instanceof FakeEl).map(c => c.find(cls)).find(Boolean) || null;
  }
}
const body = new FakeEl('body');
const loading = new FakeEl('div');
globalThis.Node = FakeNode;
globalThis.document = {
  body,
  createElement: t => new FakeEl(t),
  createTextNode: s => String(s),
  getElementById: id => (id === 'loading' ? loading : null),
  querySelector: sel => (sel === '.q-toast' ? body.children.find(c => c.className.split(' ').includes('q-toast')) || null : null)
};
// Toasts show on the real body: append marks them connected.
const ui = await import('../kit/ui.mjs');
const toasts = () => body.children.filter(c => c.className.split(' ').includes('q-toast'));

test('lang: W, en, makeT', () => {
  assert.equal(lang.lang, 'zh');
  assert.equal(lang.en, false);
  assert.equal(lang.W('今天', 'Today'), '今天');
  const strings = { zh: { hi: '你好 {name}', only: '只有中文' }, en: { hi: 'Hello {name}' } };
  const t = lang.makeT(strings, 'en');
  assert.equal(t('hi', { name: 'Amy' }), 'Hello Amy');
  assert.equal(t('only'), '只有中文', 'English falls back to Chinese');
  assert.equal(t('nope'), 'nope', 'then to the key');
  assert.equal(t('hi'), 'Hello ', 'a variable not given is empty');
  assert.equal(lang.makeT(strings, 'zh')('hi', { name: 'A' }), '你好 A');
  assert.equal(lang.makeT(strings)('hi', { name: 'B' }), '你好 B', 'the page language by default (zh under Node)');
});

test('format: DASH, and a zero never carries a sign', () => {
  assert.equal(fmt.DASH, '—');
  for (const f of [() => fmt.num(NaN), () => fmt.money(NaN, 'TWD'), () => fmt.price(undefined, 'TWD'), () => fmt.pct(Infinity), () => fmt.compact(NaN)]) assert.equal(f(), '—');
  assert.equal(fmt.money(1234, 'TWD'), 'NT$1,234');
  assert.equal(fmt.money(500, 'TWD', { sign: true }), '+NT$500');
  assert.equal(fmt.money(-500, 'TWD'), '−NT$500');
  for (const x of [0, 0.4, -0.4, -0.49, 1e-9, -0]) {
    assert.equal(fmt.money(x, 'TWD', { sign: true }), 'NT$0', `${x}`);
    // The same rule as orbit.mjs money() (NT$ play money).
    assert.equal(fmt.money(x, 'TWD', { sign: true }), orbit.money(x, { sign: true }), `orbit ${x}`);
  }
  assert.equal(fmt.money(-0.5, 'TWD'), orbit.money(-0.5));
  assert.equal(fmt.money(0.004, 'USD', { sign: true }), 'US$0.00');
  assert.equal(fmt.money(-3.2, 'EUR'), '−€3.20');
  assert.equal(fmt.pct(0.0123), '+1.23%');
  assert.equal(fmt.pct(-0.0123), '−1.23%');
  assert.equal(fmt.pct(0.0123, { sign: false }), '1.23%');
  assert.equal(fmt.pct(0.00001), '0.00%');
  assert.equal(fmt.pct(-0.00001), '0.00%');
  assert.equal(fmt.price(2550, 'TWD'), '2,550.00');
  assert.equal(fmt.price(83415, 'USD', { short: true }), '83,415');
  assert.equal(fmt.price(0.000012, 'USD'), '0.000012');
  assert.equal(fmt.num(1234.5, 1), '1,234.5');
  assert.equal(fmt.compact(12345), '1.2萬');
  fmt.setFormatLocale('en');
  assert.equal(fmt.compact(12345678), '12.3M');
  fmt.setFormatLocale('zh');
});

test('sidesInOrder: soccer home first, US-style away first', () => {
  const game = sport => ({ sport, home: 'H', away: 'A' });
  assert.deepEqual(sidesInOrder(game('epl')), ['H', 'A']);
  assert.deepEqual(sidesInOrder(game('mls')), ['H', 'A']);
  assert.deepEqual(sidesInOrder(game('mlb')), ['A', 'H']);
  assert.deepEqual(sidesInOrder(game('nba')), ['A', 'H']);
  assert.deepEqual(sidesInOrder(game('cpbl')), ['A', 'H']);
  assert.deepEqual(sidesInOrder({ family: 'soccer', home: 1, away: 2 }), [1, 2]);
  assert.deepEqual(sidesInOrder({ family: 'basketball', home: 1, away: 2 }), [2, 1]);
  assert.deepEqual(sidesInOrder(game('unknown')), ['A', 'H']);
  assert.deepEqual(sidesInOrder({ home: 1 }), [undefined, 1]);
});

test('segmented: a count badge after the label, none for 0 or null', () => {
  const seg = ui.segmented([{ id: 'a', label: 'A', count: 3 }, { id: 'b', label: 'B', count: 0 }, { id: 'c', label: 'C' }, { id: 'd', label: 'D', count: 120 }]);
  const badge = i => seg.children[i].find('q-seg-count');
  assert.equal(badge(0).textContent, '3');
  assert.equal(badge(1), null);
  assert.equal(badge(2), null);
  assert.equal(badge(3).textContent, '99+');
  assert.equal(ui.segCount(null), '');
  assert.equal(ui.segCount(-1), '');
  const html = ui.segHtml([['a', 'A', 2], ['b', 'B', 0], ['c', 'C']], 'a');
  assert.equal(html.match(/q-seg-count/g).length, 1);
  assert.match(html, />A<span class="q-seg-count">2<\/span><\/button>/);
  assert.equal(ui.segHtml([['a', 'A']], 'a'), '<div class="q-seg" role="tablist" style="--q-seg-n:1;--q-seg-i:0" data-to="0"><button type="button" role="tab" aria-selected="true" >A</button></div>', 'unchanged without a count');
});

test('pickSeg: a few as the capsule (aria-pressed, thumb from the last pick), more as chips', async () => {
  const picks = [];
  const a = ui.pickSeg([['x', 'X'], ['y', 'Y', 4]], 'x', id => picks.push(id), { cls: 'test-seg' });
  assert.equal(a.className, 'q-seg test-seg');
  assert.deepEqual(a.children.map(b => b.attrs['aria-pressed']), ['true', 'false']);
  assert.equal(a.children[1].find('q-seg-count').textContent, '4');
  a.children[0].handlers.click();
  a.children[1].handlers.click();
  assert.deepEqual(picks, ['y'], 'a tap on the one on does nothing');
  const b = ui.pickSeg([{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }], 'y', () => {}, { cls: 'test-seg' });
  assert.match(b.attrs.style, /--q-seg-i:0/, 'starts on the last pick');
  assert.equal(b.attrs['data-to'], '1');
  await Promise.resolve();
  assert.equal(b.style.props['--q-seg-i'], '1', 'not in the page: straight to the pick');
  const many = ui.pickSeg(['a', 'b', 'c', 'd', 'e'].map(k => [k, k]), 'c', () => {});
  assert.equal(many.className, 'q-chips');
  assert.equal(many.children[2].className, 'q-chip');
  assert.equal(ui.pickSeg(['a', 'b', 'c', 'd', 'e'].map(k => [k, k]), 'c', () => {}, { seg: true }).className, 'q-seg');
  assert.equal(ui.pickSeg([['a', 'A']], 'a', () => {}, { chips: true }).className, 'q-chips');
  // A row not drawn again on a pick: it shows the pick, and a tap back on the first one counts (F1's 排名 after 賽道).
  const got = [];
  const row = ui.pickSeg([['o', '排名'], ['t', '賽道'], ['y', '輪胎']], 'o', id => got.push(id), { chips: true });
  row.children[1].handlers.click();
  assert.deepEqual(row.children.map(b => b.attrs['aria-pressed']), ['false', 'true', 'false']);
  row.children[0].handlers.click();
  row.children[0].handlers.click();
  assert.deepEqual(got, ['t', 'o']);
  assert.equal(ui.segHtml([['a', 'A']], 'a', { pressed: true, cls: 'small' }), '<div class="q-seg small" role="group" style="--q-seg-n:1;--q-seg-i:0" data-to="0"><button type="button" aria-pressed="true" >A</button></div>');
});

test('places in English: one list for the pages and the Worker, in a file with nothing of the page in it', () => {
  // (The list sat in lang.mjs, which reads the page's language from orbit.mjs: the Worker couldn't read it,
  // and a weather notice to an English reader named its place in Chinese, 11-18.)
  const { placeEn } = fmt;
  assert.equal(lang.placeEn, placeEn, 'the pages read the same one through lang.mjs');
  assert.equal(placeEn('信義區'), 'Xinyi');
  assert.equal(placeEn('台北市'), 'Taipei', '台 as 臺');
  assert.equal(placeEn('東區'), 'East District');
  assert.equal(placeEn('示範高中'), undefined, 'a name it doesn’t know');
  assert.equal(lang.place('信義區'), '信義區', 'a page in Chinese keeps the name');
});

test('toast over a sheet that draws itself again: put back while it is up, never once replaced or gone', () => {
  const real = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const timers = [];
  globalThis.setTimeout = (f, ms) => timers.push({ f, ms }) && timers.length;
  globalThis.clearTimeout = () => {};
  const watchers = [];
  globalThis.MutationObserver = class {
    constructor(f) {
      this.f = f;
    }
    observe(target) {
      watchers.push(this);
      this.target = target;
    }
    disconnect() {
      this.off = true;
    }
  };
  const over = new FakeEl('dialog');
  over.open = true;
  over.isConnected = true;
  FakeEl.prototype.showPopover = function () {};
  document.querySelectorAll = sel => (sel === 'dialog[open]' ? [over] : []);
  const redraw = () => {
    for (const c of over.children) if (c instanceof FakeEl) c.isConnected = false;
    over.children = [];
    for (const w of watchers) if (!w.off) w.f();
  };
  try {
    body.children.length = 0;
    const a = ui.toast('已加入「上學」', { batch: 'status' });
    assert.ok(over.children.includes(a), 'in the sheet, over it');
    redraw();
    assert.ok(over.children.includes(a), 'the sheet drew itself again: the toast is back');
    const b = ui.toast('已釘選', { batch: 'status' });
    redraw();
    assert.ok(over.children.includes(b));
    assert.ok(!over.children.includes(a), 'a toast replaced stays gone');
    for (const t of timers.splice(0)) t.f();
    redraw();
    assert.ok(!over.children.includes(b), 'its time up: gone, not put back');
  } finally {
    globalThis.setTimeout = real;
    globalThis.clearTimeout = realClear;
    delete globalThis.MutationObserver;
    delete FakeEl.prototype.showPopover;
    delete document.querySelectorAll;
    body.children.length = 0;
  }
});

test('toast: as before, an action button, and batch', () => {
  const real = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const timers = [];
  globalThis.setTimeout = (f, ms) => timers.push({ f, ms }) && timers.length;
  globalThis.clearTimeout = () => {};
  try {
    body.children.length = 0;
    const a = ui.toast('hello');
    assert.equal(a.textContent, 'hello');
    assert.equal(a.children.length, 1);
    ui.toast('second');
    assert.equal(toasts().length, 1, 'one at a time, as always');
    assert.equal(toasts()[0].textContent, 'second');

    let tapped = 0;
    const b = ui.toast('Deleted', { action: { label: 'Undo', onTap: () => tapped++ } });
    const button = b.find('q-toast-action');
    assert.equal(button.textContent, 'Undo');
    button.handlers.click();
    assert.equal(tapped, 1);
    assert.match(b.className, /out/, 'a tap closes it');

    body.children.length = 0;
    ui.toast('Saved', { batch: 'save' });
    ui.toast('Saved', { batch: 'save' });
    assert.equal(toasts().length, 1);
    assert.equal(toasts()[0].textContent, 'Saved ×2');
    ui.toast('Saved', { batch: 'save' });
    assert.equal(toasts()[0].textContent, 'Saved ×3');
    ui.toast('Other text', { batch: 'save' });
    assert.equal(toasts()[0].textContent, 'Other text', 'the same key, other text: replaces, no count');
    ui.toast('Other text', { batch: 'else' });
    assert.equal(toasts()[0].textContent, 'Other text', 'another key starts again');
  } finally {
    globalThis.setTimeout = real;
    globalThis.clearTimeout = realClear;
  }
});

test('ready: lifts when the first screen settles, or after max', async () => {
  loading.hidden = false;
  loading.className = '';
  await ui.ready(Promise.resolve(1), { max: 5000 });
  assert.match(loading.className, /q-lift/);
  await new Promise(r => setTimeout(r, 260));
  assert.equal(loading.hidden, true, 'hidden once faded');

  loading.hidden = false;
  loading.className = '';
  const t0 = Date.now();
  await ui.ready(new Promise(() => {}), { max: 40 });
  assert.ok(Date.now() - t0 < 1000, 'a screen that never settles is cut at max');
  assert.match(loading.className, /q-lift/);

  loading.hidden = false;
  loading.className = '';
  await ui.ready(() => Promise.reject(new Error('offline')), { max: 5000 });
  assert.match(loading.className, /q-lift/, 'a failed first screen still lifts');
  await ui.ready(Promise.resolve(), { max: 10 });
  await new Promise(r => setTimeout(r, 260));
});

// The worker as an app runs it (its settings, then kit/sw.js), in a made-up
// browser: caches by name, and a network that answers from `net` (a path →
// text, or a function of the try).
function runWorker(settings, net = {}) {
  const listeners = {};
  const store = new Map([['app-a-v1', new Map()], ['app-a-data', new Map()], ['app-b-v1', new Map()], ['orbit-images-v1', new Map()]]);
  const cacheOf = name => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    const key = r => (typeof r === 'string' ? new URL(r, 'https://x.test/App/').href : r.url);
    return {
      addAll: async us => us.forEach(u => m.set(key(u), new Response('page'))),
      keys: async (u, o) => [...m.keys()].filter(k => !u || (o?.ignoreSearch ? k.split('?')[0] === u : k === u)).map(url => ({ url })),
      put: async (r, res) => m.set(key(r), res),
      delete: async r => m.delete(key(r)),
      match: async r => m.get(key(r))?.clone()
    };
  };
  const self = {
    ORBIT_SW: settings,
    addEventListener: (k, f) => (listeners[k] = f),
    skipWaiting: async () => (self.skipped = true),
    clients: { claim: async () => (self.claimed = true) },
    location: { origin: 'https://x.test' },
    registration: { scope: 'https://x.test/App/' }
  };
  const caches = {
    open: async n => cacheOf(n),
    keys: async () => [...store.keys()],
    delete: async n => store.delete(n),
    match: async r => {
      for (const n of store.keys()) {
        const hit = await cacheOf(n).match(r);
        if (hit) return hit;
      }
    }
  };
  const asked = [];
  const fetch = async (r, init) => {
    const url = typeof r === 'string' ? r : r.url;
    const path = new URL(url).pathname;
    asked.push({ path, cache: init?.cache });
    const body = typeof net[path] === 'function' ? net[path](asked.filter(a => a.path === path).length) : net[path];
    // A request the connection never answers: only its time limit ends it.
    if (body === HANG) return new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));
    if (body == null) throw new TypeError('Load failed');
    return new Response(body, { status: 200 });
  };
  vm.runInNewContext(readFileSync(new URL('../kit/sw.js', import.meta.url), 'utf8'), { self, caches, URL, Request, Response, Promise, setTimeout: f => setTimeout(f, 0), clearTimeout, AbortController, fetch, crypto: webcrypto, Uint8Array });
  const go = async url => {
    let answer;
    const work = [];
    listeners.fetch({ request: new Request(url), respondWith: p => (answer = p), waitUntil: p => work.push(p) });
    const res = await answer;
    await Promise.all(work);
    return res;
  };
  return { listeners, store, asked, go, self };
}
const served = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const HANG = Symbol('hang');

test('a file the connection leaves hanging is dropped and asked again, fresh (an app stuck on its loading screen until it was closed)', async () => {
  const fresh = 'export const a = 2;';
  const url = `https://x.test/App/app.mjs?v=${served(fresh)}`;
  let w = runWorker({ cache: 'app-a-v2' }, { '/App/app.mjs': n => (n === 1 ? HANG : fresh) });
  assert.equal(await (await w.go(url)).text(), fresh);
  assert.equal(w.asked.length, 2);
  assert.equal(w.asked[1].cache, 'reload');
  // A file without a hash too; one that hangs both times fails (the kept copies answer, or boot.js says so).
  w = runWorker({ cache: 'app-a-v2' }, { '/App/x.json': n => (n === 1 ? HANG : '{}') });
  assert.equal(await (await w.go('https://x.test/App/x.json')).text(), '{}');
  w = runWorker({ cache: 'app-a-v2' }, { '/App/y.json': HANG });
  await assert.rejects(w.go('https://x.test/App/y.json'));
  assert.equal(w.asked.length, 2);
});

test("the worker installs, and drops only this app's old caches (its data kept)", async () => {
  const w = runWorker({ cache: 'app-a-v2', spare: ['app-a-data'] });
  let work;
  w.listeners.install({ waitUntil: p => (work = p) });
  await work;
  assert.ok(w.self.skipped);
  w.listeners.activate({ waitUntil: p => (work = p) });
  await work;
  assert.ok(w.self.claimed);
  assert.deepEqual([...w.store.keys()].sort(), ['app-a-data', 'app-a-v2', 'app-b-v1', 'orbit-images-v1']);
});

test("a file under its hash is kept only when it's that file: the CDN's old copy is asked again, never kept", async () => {
  const fresh = 'export const a = 2;';
  const old = 'export const a = 1;';
  const url = `https://x.test/App/app.mjs?v=${served(fresh)}`;
  // The CDN on the old file for two tries, then the new one.
  let w = runWorker({ cache: 'app-a-v2' }, { '/App/app.mjs': n => (n <= 2 ? old : fresh) });
  let res = await w.go(url);
  assert.equal(await res.text(), fresh);
  assert.equal(w.asked[1].cache, 'reload', "asked again past the browser's cache");
  assert.equal(await (await w.store.get('app-a-v2').get(url)).text(), fresh);
  // Still the old one after every try: a 503, and nothing kept.
  w = runWorker({ cache: 'app-a-v2' }, { '/App/app.mjs': old });
  res = await w.go(url);
  assert.equal(res.status, 503);
  assert.equal(w.store.get('app-a-v2')?.has(url) || false, false);
  // An address without a file hash (an old deploy's, the kit's version) is taken as it comes.
  w = runWorker({ cache: 'app-a-v2' }, { '/App/x.mjs': old });
  assert.equal(await (await w.go('https://x.test/App/x.mjs?v=abc123')).text(), old);
});

test("the proxy's answers are the app's, never this cache's: at the page's own /api/, and 開發版's /__dev/api/ from a build under /__dev", async () => {
  const w = runWorker({ cache: 'app-a-v2', route: () => 'pageFirst' }, { '/api/data/a.json': '{}', '/__dev/api/data/a.json': '{}' });
  w.self.location.pathname = '/__dev/App/sw.js';
  assert.equal(await w.go('https://x.test/__dev/api/data/a.json'), undefined, 'left to the browser');
  w.self.location.pathname = '/App/sw.js';
  assert.equal(await w.go('https://x.test/api/data/a.json'), undefined);
  assert.equal(w.asked.length, 0);
});

test("an app's own routes: its data kept-first, its samples answered its way", async () => {
  const w = runWorker({ cache: 'app-a-v2', route: (r, u) => (u.pathname.includes('/data/') ? 'pageFirst' : u.pathname.includes('/samples/') ? Promise.resolve(new Response('mine')) : null) }, { '/App/data/a.json': '{"a":1}' });
  assert.equal(await (await w.go('https://x.test/App/samples/kick.wav')).text(), 'mine');
  assert.equal(await (await w.go('https://x.test/App/data/a.json')).text(), '{"a":1}');
  assert.ok(w.store.get('app-a-v2').has('https://x.test/App/data/a.json'));
});

test("the files a page lists are kept, never over a newer version kept for its update (each downloaded again, and the new page's too)", async () => {
  const old = 'export const a = 1;';
  const fresh = 'export const a = 2;';
  const was = `https://x.test/App/app.mjs?v=${served(old)}`;
  const now = `https://x.test/App/app.mjs?v=${served(fresh)}`;
  const w = runWorker({ cache: 'app-a-v2' }, { '/App/app.mjs': n => (n === 1 ? old : fresh), '/App/x.json': '{}' });
  const tell = async urls => {
    let work;
    w.listeners.message({ data: { type: 'cache', urls }, waitUntil: p => (work = p) });
    await work;
  };
  const kept = () => [...w.store.get('app-a-v2').keys()].filter(k => k.includes('/App/app.mjs')).sort();
  // A first visit: what the page loaded before the worker was in charge, kept (its reads through /api/, or 開發版's /__dev/api/, never).
  await tell([was, 'https://x.test/App/x.json', 'https://x.test/api/data/x.json?qt=1', 'https://x.test/__dev/api/data/x.json?qt=1']);
  assert.deepEqual(kept(), [was]);
  assert.ok(w.store.get('app-a-v2').has('https://x.test/App/x.json'));
  assert.ok(!w.asked.some(a => /^\/(__dev\/)?api\//.test(a.path)));
  // The update fetches the new version (the old one dropped)…
  assert.equal(await (await w.go(now)).text(), fresh);
  assert.deepEqual(kept(), [now]);
  const asked = w.asked.length;
  // …and the page leaving for it lists the old one as it goes: left alone, nothing downloaded.
  await tell([was]);
  assert.deepEqual(kept(), [now]);
  assert.equal(w.asked.length, asked);
});

test('format: SYMBOLS match stock-markets CURRENCIES', async () => {
  const { SYMBOLS } = await import('../kit/format.mjs');
  const { CURRENCIES } = await import('../kit/stock-markets.mjs');
  assert.deepEqual(Object.keys(SYMBOLS).sort(), Object.keys(CURRENCIES).sort());
  for (const [k, c] of Object.entries(CURRENCIES)) assert.deepEqual(SYMBOLS[k], [c.symbol, c.digits], k);
});

test('errorText blames the connection only when Orbit gave no answer', () => {
  const net = orbit.errorText(new TypeError('Load failed'), 'zh');
  assert.match(net, /網路/);
  const refused = orbit.errorText(Object.assign(new Error('x'), { code: 'ECO_PAYLOAD_INVALID', status: 400 }), 'zh');
  assert.doesNotMatch(refused, /網路|連線/);
  assert.match(refused, /ECO_PAYLOAD_INVALID/);
  assert.doesNotMatch(orbit.errorText({ code: 'HTTP_500', status: 500 }, 'en'), /connection/);
  // (Busy, or the server's free day used up: a calm busy line, never a code, 11-14.)
  for (const status of [429, 500, 503]) assert.equal(orbit.errorText({ code: `HTTP_${status}`, status }, 'zh'), 'Orbit 現在比較忙，請稍後再試。');
});

// Jay 12-30: "I log in to my orbit pass then the page just get stuck". A first sign-in on a device opens the page again to
// read the data it unlocked; a side tool's page is a frame over the tool, so it must come back as it was, not empty.
test('a side tool’s Pass page, opened again while on screen, shows itself again', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../site/connect/index.html', import.meta.url), 'utf8');
  const start = page.slice(page.indexOf('window.orbitBridge = {'));
  assert.match(start, /if \(frameElement && !frameElement\.hidden\) window\.orbitBridge\.open\(\);\s*else if \(kit\.storedAccount\(\)\) begin\(\);/);
  assert.match(start, /if \(kit\.storedAccount\(\)\) paint\(\);/);
});

// Jay 12-08: 大學選系 saves on the Pass from jaypengx.com (site/connect/); signing out there must leave
// the tool's own record (and the site's) where it was: only Orbit's keys go.
test('signed out on a side tool’s page: only Orbit’s own keys go', () => {
  const fake = () => {
    const m = new Map();
    return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), keys: () => [...m.keys()].sort() };
  };
  const was = [globalThis.localStorage, globalThis.sessionStorage];
  try {
    for (const side of [true, false]) {
      globalThis.localStorage = fake();
      globalThis.sessionStorage = fake();
      for (const k of ['apply116-v1', 'orbit.account', 'orbit.payload.apply', 'orbit.token:apply', 'orbit.lang']) localStorage.setItem(k, '1');
      orbit.wipeDevice({ keepKeys: true, side });
      assert.deepEqual(localStorage.keys(), side ? ['apply116-v1', 'orbit.lang'] : ['orbit.lang']);
    }
  } finally {
    [globalThis.localStorage, globalThis.sessionStorage] = was;
  }
});
