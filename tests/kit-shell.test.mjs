// The shell pieces (design review): one sheet (detents, foot, one way to close),
// empty(), navTitle, pull to refresh, topActions without help/refresh buttons
// on a phone, and the HTML-string twins (escaping, and the same classes).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ui from '../kit/ui.mjs';
import * as orbit from '../kit/orbit.mjs';
import { FakeEl, body, doc, classesOfHtml, classesOfTree, closed, reset, sorted } from './fake-dom.mjs';

// ---- exports ----
test('every new export exists', () => {
  for (const name of ['bindSheet', 'setSheetDetent', 'navTitle', 'bindNavTitle', 'pullToRefresh', 'rubber', 'escHtml', 'wireLogos', 'wireNavTitles', 'heroCardHtml']) assert.equal(typeof ui[name], 'function', name);
  for (const name of ['tile', 'tag', 'empty', 'stats', 'section', 'sectionHead', 'logoTile', 'sheetHero', 'placeTile', 'navTitle']) {
    assert.equal(typeof ui[`${name}Html`], 'function', `${name}Html`);
  }
  assert.equal(typeof orbit.sheetVerdict, 'function');
});

// ---- the sheet ----
test('sheet(): title centred, lead, a ✕ by default, a trailing node instead of it', () => {
  reset();
  const lead = new FakeEl('button');
  const s = ui.sheet({ title: '賽事', body: [new FakeEl('p'), null], lead });
  assert.equal(s.el.className, 'q-sheet');
  assert.equal(s.el.getAttribute('aria-label'), '賽事');
  assert.equal(s.el.open, true);
  assert.equal(s.head.children[0], lead);
  assert.equal(s.head.children[1].tag, 'h2');
  assert.ok(s.head.children[2].classList.contains('q-close'));
  assert.equal(s.head.children[2].hasAttribute('data-q-close'), true);
  const done = new FakeEl('button');
  const t = ui.sheet({ title: 'x', trailing: done });
  assert.equal(t.head.children[2], done, 'the trailing node replaces the ✕');
  assert.equal(t.head.find('q-close'), null);
});

test('sheet(): detent and foot', () => {
  reset();
  const foot = ui.sheetFoot({ button: { label: '確認' } });
  const s = ui.sheet({ title: 'x', detent: 'medium', foot, body: [new FakeEl('p')] });
  assert.equal(s.el.getAttribute('data-detent'), 'medium');
  assert.equal(s.el.hasAttribute('data-expandable'), true, 'a medium sheet can be dragged to large');
  assert.ok(s.el.classList.contains('q-has-foot'));
  assert.equal(s.el.children.at(-1), foot, 'the foot is last');
  s.setDetent('large');
  assert.equal(s.el.getAttribute('data-detent'), 'large');
  s.setDetent('huge');
  assert.equal(s.el.getAttribute('data-detent'), 'large', 'only the two detents');
  const l = ui.sheet({ title: 'y', detent: 'large' });
  assert.equal(l.el.hasAttribute('data-expandable'), false);
  assert.equal(ui.sheet({ title: 'z' }).el.hasAttribute('data-detent'), false);
  assert.equal(ui.sheet({ title: 'z' }).el.classList.contains('q-has-foot'), false);
});

test('sheet(): the ✕, Escape and a tap on the backdrop close it the same way, and onClose fires once', () => {
  for (const how of ['x', 'escape', 'backdrop']) {
    reset();
    closed.length = 0;
    let fired = 0;
    const s = ui.sheet({ title: 't', onClose: () => fired++ });
    const d = s.el;
    if (how === 'x') d.dispatch('click', { target: Object.assign(new FakeEl('button'), { parentElement: d, attrs: { 'data-q-close': '' } }) });
    if (how === 'escape') {
      const e = d.dispatch('cancel');
      assert.equal(e.defaultPrevented, true, 'the browser does not drop it at once');
    }
    if (how === 'backdrop') {
      d.dispatch('click', { clientX: 10, clientY: 20 });
    }
    assert.deepEqual(closed, [d], `${how} slides it away (orbitCloseSheet)`);
    assert.equal(fired, 1, `${how}: onClose once`);
    assert.equal(d.isConnected, false, 'removed');
    s.close();
    d.dispatch('close');
    assert.equal(fired, 1, 'and not again');
  }
  // A tap inside the sheet's own box (on the dialog element itself) isn't a backdrop tap.
  reset();
  closed.length = 0;
  const s = ui.sheet({ title: 't' });
  s.el.dispatch('click', { clientX: 10, clientY: 300 });
  assert.equal(closed.length, 0);
});

test('sheetVerdict: close, expand, shrink, settle', () => {
  const v = orbit.sheetVerdict;
  assert.equal(v({ dy: 150, raw: 150 }), 'close');
  assert.equal(v({ dy: 40, raw: 40, speed: 0.8 }), 'close', 'a flick');
  assert.equal(v({ dy: 30, raw: 30 }), 'settle');
  assert.equal(v({ dy: -20, raw: -100, detent: 'medium', expandable: true }), 'expand');
  assert.equal(v({ dy: -5, raw: -10, speed: -0.6, detent: 'medium', expandable: true }), 'expand', 'an upward flick');
  assert.equal(v({ dy: -20, raw: -100, detent: 'large', expandable: true }), 'settle', 'a large one has nowhere to grow');
  assert.equal(v({ dy: -20, raw: -100 }), 'settle', 'an ordinary sheet only gives');
  assert.equal(v({ dy: 150, raw: 150, detent: 'large', expandable: true }), 'shrink');
  assert.equal(v({ dy: 150, raw: 150, speed: 1.5, detent: 'large', expandable: true }), 'close', 'a hard flick still closes');
  assert.equal(v({ dy: 150, raw: 150, detent: 'medium', expandable: true }), 'close', 'medium closes');
  assert.equal(v({ dy: 150, raw: 150, detent: 'large' }), 'close', 'a sheet opened large closes');
});

// ---- empty ----
test('empty(): an accent tile, one line, one button; an emoji and a node action still work', () => {
  const e = ui.empty({ icon: 'ticket', title: '沒有票', body: '去買', action: { label: '去看看', onTap() {} } });
  assert.equal(e.find('q-empty-tile').style.props['--t'], 'var(--q-accent)', 'the accent unless given');
  assert.equal(e.find('q-btn').tag, 'button');
  assert.equal(e.find('q-btn').textContent, '去看看');
  assert.equal(ui.empty({ icon: 'ticket', tint: 'green', title: 't' }).find('q-empty-tile').style.props['--t'], 'green');
  const link = ui.empty({ title: 't', action: { label: 'go', href: '#x' } }).find('q-btn');
  assert.equal(link.tag, 'a');
  assert.equal(link.getAttribute('href'), '#x');
  assert.equal(ui.empty({ title: 't', action: { label: 'go', data: { tab: 'ipo' } } }).find('q-btn').getAttribute('data-tab'), 'ipo');
  assert.equal(ui.empty({ icon: '🎫', title: 't' }).find('q-empty-icon').textContent, '🎫');
  const mine = new FakeEl('button');
  assert.equal(ui.empty({ title: 't', action: mine }).children.at(-1), mine);
});

// ---- data-* on tileGrid / sectionHead ----
test('tileGrid and sectionHead take data-* attributes, in both forms', () => {
  const grid = ui.tileGrid([{ icon: 'live', name: '場中', data: { tab: 'ipo', n: 3 } }, { icon: 'ticket', name: '彩券', data: { tab: null } }]);
  assert.equal(grid.children[0].getAttribute('data-tab'), 'ipo');
  assert.equal(grid.children[0].getAttribute('data-n'), '3');
  assert.equal(grid.children[1].hasAttribute('data-tab'), false);
  const head = ui.sectionHead('t', { more: '全部', data: { tab: 'all' } });
  assert.equal(head.find('q-sh-more').getAttribute('data-tab'), 'all');
  assert.match(ui.sectionHeadHtml('t', { more: '全部', data: { tab: 'all' } }), /class="q-sh-more" type="button" data-tab="all"/);
  assert.match(ui.sectionHeadHtml('t', { more: '全部', moreHref: '#a', data: { tab: 'all' } }), /<a class="q-sh-more" href="#a" data-tab="all">/);
  assert.match(ui.emptyHtml({ title: 't', action: { label: 'go', href: '#x' } }), /<a class="q-btn primary" href="#x">go<\/a>/);
  assert.match(ui.emptyHtml({ title: 't', action: { label: 'go', data: { tab: 'ipo' } } }), /<button class="q-btn primary" type="button" data-tab="ipo">go<\/button>/);
});

// ---- navTitle ----
test('navTitle: a large title that scrolls away with the page, no bar', () => {
  reset();
  const h1 = ui.navTitle('賽程');
  assert.equal(h1.tag, 'h1');
  assert.ok(h1.classList.contains('q-nav-title'));
  h1.setTitle('比賽');
  assert.equal(h1.textContent, '比賽');
  assert.equal(body.querySelector('.q-navbar'), null);
});

test('navTitle and pageHead: a line of facts under the title, changed or taken away', () => {
  const h1 = ui.navTitle('交通', { line: '週二 12/22 · 2 段行程' });
  assert.equal(h1.find('q-nav-line').textContent, '週二 12/22 · 2 段行程');
  h1.setTitle('行程');
  assert.equal(h1.find('q-nav-line')?.textContent, '週二 12/22 · 2 段行程', 'renaming keeps the line');
  assert.ok(h1.textContent.startsWith('行程'));
  h1.setLine('今天 1 段');
  assert.equal(h1.find('q-nav-line').textContent, '今天 1 段');
  h1.setLine('');
  assert.equal(h1.find('q-nav-line'), null);
  assert.equal(h1.textContent, '行程');
  assert.equal(ui.navTitle('賽程').find('q-nav-line'), null, 'no line asked, none drawn');
  assert.match(ui.navTitleHtml('<x>', { line: '今天 13 場' }), /<h1 class="q-nav-title" data-q-nav>&#60;x&#62;<span class="q-nav-line">今天 13 場<\/span><\/h1>/);
  const head = ui.pageHead('法規', { line: '12,803 部' });
  assert.equal(head.find('q-page-line').textContent, '12,803 部');
  head.setLine('');
  assert.equal(head.find('q-page-line'), null);
  assert.equal(ui.pageHead('法規').find('q-page-line'), null);
});
test('navTitle: one action beside the title, its tap the app’s', () => {
  let tapped = 0;
  const row = ui.navTitle('交通', { line: '2 段行程', act: { label: '偏好', icon: 'sliders', onTap: () => tapped++ } });
  assert.equal(row.className, 'q-nav-row');
  const btn = row.querySelector('.q-nav-act');
  assert.match(btn.innerHTML, /<svg[^>]*>.*<\/svg><span>偏好<\/span>/);
  btn.dispatch('click');
  assert.equal(tapped, 1);
  row.setLine('3 段行程');
  assert.equal(row.querySelector('.q-nav-line').textContent, '3 段行程');
  const html = ui.navTitleHtml('交通', { act: { label: '偏好', data: { prefs: 1 } } });
  assert.match(html, /^<div class="q-nav-row"><h1 class="q-nav-title" data-q-nav>交通<\/h1><button class="q-nav-act q-press" type="button" data-prefs="1"><span>偏好<\/span><\/button><\/div>$/);
  assert.doesNotMatch(ui.navTitleHtml('交通'), /q-nav-row/);
});


// ---- pull to refresh ----
const ptr = () => body.children.filter(c => c instanceof FakeEl && c.classList.contains('q-ptr')).at(-1);
const touch = (type, x, y, target = body) => ({ touches: [{ clientX: x, clientY: y }], target });
const withTouchRoot = () => {
  reset();
  const root = doc;
  return root;
};
test('rubber(): 1:1 at first, never past the max', () => {
  assert.equal(ui.rubber(-5), 0);
  assert.ok(Math.abs(ui.rubber(1) - 1) < 0.02);
  assert.ok(ui.rubber(70) < 70 && ui.rubber(70) > 40);
  assert.ok(ui.rubber(10_000) <= 90);
});

test('pull to refresh: past the threshold it ticks once and refreshes on release; short of it, nothing', async () => {
  const root = withTouchRoot();
  let ticks = 0;
  globalThis.orbitHaptic = () => ticks++;
  let calls = 0;
  let release;
  const stop = ui.pullToRefresh(() => (calls++, new Promise(r => (release = r))));
  // Short of the threshold.
  root.dispatch('touchstart', touch('touchstart', 100, 100));
  let e = body.dispatch('touchmove', touch('touchmove', 100, 150));
  assert.equal(e.defaultPrevented, false, "the page's own bounce, never held");
  assert.ok(ptr(), 'a spinner follows the finger');
  body.dispatch('touchend');
  assert.equal(calls, 0);
  assert.equal(ticks, 0);
  // Past it.
  root.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 140));
  body.dispatch('touchmove', touch('touchmove', 100, 200));
  body.dispatch('touchmove', touch('touchmove', 100, 230));
  assert.equal(ticks, 1, 'one tick as it passes the threshold');
  assert.ok(ptr().classList.contains('armed'));
  body.dispatch('touchend');
  assert.equal(calls, 1);
  assert.ok(ptr().classList.contains('hold'), 'it turns while the refresh runs');
  // A second pull while one runs is ignored.
  root.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 300));
  body.dispatch('touchend');
  assert.equal(calls, 1);
  release();
  await new Promise(r => setTimeout(r, 750));
  assert.equal(ptr()?.classList.contains('hold') ?? false, false, 'let go of when it settles');
  // Again, now that it is done.
  root.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 190));
  body.dispatch('touchend');
  assert.equal(calls, 2);
  stop();
  assert.equal((root.listeners.touchstart || []).length, 0, 'stop() unhooks');
  delete globalThis.orbitHaptic;
});

// Jay 12-30: the spinner stuck at the top of the admin's 系統. The page drew itself again under the
// finger, and a touchend goes to the element the touch began on, in the page or not: heard there.
test('pull to refresh: the page drawn again under the finger, the spinner still goes', async () => {
  withTouchRoot();
  let calls = 0;
  const stop = ui.pullToRefresh(() => calls++);
  const card = new FakeEl('div');
  body.append(card);
  doc.dispatch('touchstart', touch('touchstart', 100, 100, card));
  card.dispatch('touchmove', touch('touchmove', 100, 140, card));
  assert.ok(ptr());
  body.children = body.children.filter(x => x !== card); // (its touches reach the page no more)
  card.dispatch('touchend');
  await new Promise(r => setTimeout(r, 320));
  assert.equal(ptr(), undefined, 'no spinner left behind');
  assert.equal(calls, 0);
  assert.equal((card.listeners.touchend || []).length, 0, 'nothing still listening');
  stop();
});

test('pull to refresh: not from a scrolled page, a sheet, a sideways list, sideways, up, or while disabled', () => {
  let calls = 0;
  let off = false;
  const stop = ui.pullToRefresh(() => calls++, { disabled: () => off });
  const pull = (target = body, dx = 0) => {
    doc.dispatch('touchstart', touch('touchstart', 100, 100, target));
    target.dispatch('touchmove', touch('touchmove', 100 + dx, 120, target));
    target.dispatch('touchmove', touch('touchmove', 100 + dx, 260, target));
    target.dispatch('touchend');
  };
  reset();
  doc.scrollingElement.scrollTop = 40;
  pull();
  assert.equal(calls, 0, 'the page is scrolled');
  reset();
  const dlg = new FakeEl('dialog');
  dlg.open = true;
  body.append(dlg);
  pull();
  assert.equal(calls, 0, 'a sheet is open');
  reset();
  const chips = new FakeEl('div');
  chips.classList.add('q-chips');
  body.append(chips);
  pull(chips);
  assert.equal(calls, 0, 'a sideways list');
  reset();
  off = true;
  pull();
  assert.equal(calls, 0, 'a load is running');
  off = false;
  doc.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 200, 110));
  body.dispatch('touchmove', touch('touchmove', 300, 250));
  body.dispatch('touchend');
  assert.equal(calls, 0, 'sideways');
  doc.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 80));
  body.dispatch('touchmove', touch('touchmove', 100, 300));
  body.dispatch('touchend');
  assert.equal(calls, 0, 'up first');
  stop();
});

// ---- topActions ----
const session = () => ({ lang: 'zh', app: 'stock', wallet: null, on() {} });
const bar = () => ({ classList: { add() {} }, kids: [], replaceChildren(...x) { this.kids = x; } });
const ids = into => into.kids.map(k => k.attrs?.id || k.className);
test('topActions on a phone: no help button, no refresh button, pull to refresh instead', () => {
  reset();
  globalThis.matchMedia = q => ({ matches: /coarse/.test(q) });
  let calls = 0;
  const into = bar();
  const r = orbit.topActions(session(), { refresh: () => calls++, into });
  assert.deepEqual(ids(into), ['q-account'], 'only the account');
  assert.equal(r.help, null);
  assert.equal(r.refresh.hidden, true, 'a real button, kept hidden (apps look up #refresh)');
  r.refresh.disabled = true; // an app that sets it while loading holds the pull off
  doc.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 130));
  body.dispatch('touchmove', touch('touchmove', 100, 260));
  body.dispatch('touchend');
  assert.equal(calls, 0);
  // The page is pulled: the app's refresh runs.
  r.refresh.disabled = false;
  doc.dispatch('touchstart', touch('touchstart', 100, 100));
  body.dispatch('touchmove', touch('touchmove', 100, 130));
  body.dispatch('touchmove', touch('touchmove', 100, 260));
  body.dispatch('touchend');
  assert.equal(calls, 1);
  // Called again (the app redraws its bar): one listener, not two.
  orbit.topActions(session(), { refresh: () => calls++, into: bar() });
  assert.equal(doc.listeners.touchstart.length, 1);
  delete globalThis.matchMedia;
});

test('topActions on a computer keeps the refresh button; an app help() keeps its 說明 button', () => {
  reset();
  globalThis.matchMedia = q => ({ matches: false });
  const into = bar();
  const r = orbit.topActions(session(), { refresh() {}, into });
  assert.deepEqual(ids(into), ['refresh', 'q-account']);
  assert.ok(r.refresh.classList.contains('q-refresh'));
  const own = bar();
  orbit.topActions(session(), { help() {}, into: own });
  assert.deepEqual(ids(own), ['help-button', 'q-account']);
  const plain = bar();
  orbit.topActions(session(), { into: plain });
  assert.deepEqual(ids(plain), ['q-account'], 'the Pass sheet has the guide');
  delete globalThis.matchMedia;
});

test('the Pass sheet has a 說明 tab for every app', async () => {
  const help = await import('../kit/help.mjs');
  assert.ok(help.HELP_ORDER.includes('pass'));
  for (const id of ['stock', 'match', 'vocab', 'orbit', 'weather', 'transit', 'beats']) assert.ok(help.HELP_ORDER.includes(id) && orbit.APPS[id], `${id} has a guide`);
});

// ---- HTML twins ----
const evil = `<u>"x"</u>&'`;
const noRaw = (out, what) => {
  assert.doesNotMatch(out, /<u>/, `${what}: no raw tag`);
  assert.doesNotMatch(out, /"x"/, `${what}: no raw quote`);
  assert.match(out, /&#60;u&#62;/, `${what}: the text is there, escaped`);
};
test('escHtml and the twins escape every text', () => {
  assert.equal(ui.escHtml(`<a href="x">&'`), '&#60;a href=&#34;x&#34;&#62;&#38;&#39;');
  assert.equal(ui.escHtml(null), '');
  noRaw(ui.emptyHtml({ icon: '🎫', title: evil, body: evil, action: { label: evil, tap: evil } }), 'emptyHtml');
  noRaw(ui.tileHtml(evil), 'tileHtml');
  noRaw(ui.tagHtml(evil, evil), 'tagHtml');
  noRaw(ui.navTitleHtml(evil), 'navTitleHtml');
  noRaw(ui.heroCardHtml({ eyebrow: evil, title: evil, big: evil, sub: evil, pill: evil, tap: evil, actions: [{ label: evil, tap: evil }] }), 'heroCardHtml');
  noRaw(ui.statsHtml([{ label: evil, value: evil, href: evil }]), 'statsHtml');
  noRaw(ui.sectionHtml(evil, '', { more: evil, moreHref: evil }), 'sectionHtml');
  noRaw(ui.sectionHeadHtml(evil, { more: evil, count: evil, data: { a: evil } }), 'sectionHeadHtml');
  noRaw(ui.logoTileHtml(evil, { alt: evil, fallbackText: evil }), 'logoTileHtml');
  noRaw(ui.logoTileHtml('', { alt: '<u>"x"</u>' }) + ui.escHtml('<u>"x"</u>'), 'logoTileHtml letter');
  noRaw(ui.sheetHeroHtml({ eyebrow: evil, big: evil, sub: evil, tags: [evil] }), 'sheetHeroHtml');
});

test('a colour or length can not end its style declaration', () => {
  const out = ui.tileHtml('x', 'red;position:fixed;background:url("//e")');
  assert.doesNotMatch(out, /;position/);
  assert.doesNotMatch(out, /"\/\/e/);
  assert.doesNotMatch(ui.logoTileHtml('a.png', { size: '40px;x:y' }), /;x:y/);
});

test('data attributes: names are cleaned, values escaped', () => {
  const out = ui.sectionHeadHtml('t', { more: 'm', data: { 'a b"c': 'v"w' } });
  assert.match(out, / data-abc="v&#34;w"/);
});

test('twins carry the DOM builders\' classes', () => {
  const cases = [
    ['tile', () => ui.tile('<svg></svg>', 'red', 'sm'), () => ui.tileHtml('<svg></svg>', 'red', 'sm')],
    ['tag', () => ui.tag('直播', 'red'), () => ui.tagHtml('直播', 'red')],
    ['tag tint', () => ui.tag('3', '', '#abc'), () => ui.tagHtml('3', '', '#abc')],
    ['empty tile', () => ui.empty({ icon: 'ticket', title: 't', body: 'b', action: { label: 'go', onTap() {} } }), () => ui.emptyHtml({ icon: 'ticket', title: 't', body: 'b', action: { label: 'go', tap: 1 } })],
    ['empty emoji', () => ui.empty({ icon: '🎫', title: 't' }), () => ui.emptyHtml({ icon: '🎫', title: 't' })],
    ['empty link', () => ui.empty({ title: 't', action: { label: 'go', href: '#' } }), () => ui.emptyHtml({ title: 't', action: { label: 'go', href: '#' } })],
    ['stats', () => ui.stats([{ label: 'l', value: 'v', icon: 'x', tint: true, href: '#' }]), () => ui.statsHtml([{ label: 'l', value: 'v', icon: 'x', tint: true, href: '#' }])],
    ['section', () => ui.section('t', [], { more: 'm', onMore() {} }), () => ui.sectionHtml('t', '', { more: 'm', moreTap: 1 })],
    ['sectionHead', () => ui.sectionHead('t', { more: 'm', count: 3, onMore() {} }), () => ui.sectionHeadHtml('t', { more: 'm', count: 3, moreTap: 1 })],
    ['logo img', () => ui.logoTile('a.png', { size: 32 }), () => ui.logoTileHtml('a.png', { size: 32 })],
    ['logo text', () => ui.logoTile('', { fallbackText: '蒙札' }), () => ui.logoTileHtml('', { fallbackText: '蒙札' })],
    ['sheetHero', () => ui.sheetHero({ eyebrow: 'e', big: 'b', sub: 's', logos: ['a.png'], tags: ['t'] }), () => ui.sheetHeroHtml({ eyebrow: 'e', big: 'b', sub: 's', logos: ['a.png'], tags: ['t'] })],
    ['placeTile', () => ui.placeTile('work', 'sm'), () => ui.placeTileHtml('work', 'sm')]
  ];
  for (const [name, dom, html] of cases) assert.deepEqual(sorted(classesOfHtml(html())), sorted(classesOfTree(dom())), name);
});

test('the twins mirror the DOM builders\' text and flags', () => {
  assert.match(ui.logoTileHtml('a.png', { fallbackText: 'AB', tint: 'red' }), /data-fallback="team" data-tint="red"/);
  assert.match(ui.logoTileHtml('a.png', { kind: 'person' }), /data-fallback="person"/);
  assert.match(ui.logoTileHtml('', { fallbackText: '蒙札', tint: 'red', size: 24 }), /class="q-logo text" role="img" aria-label="蒙札" style="--s:24px;--t:red"><svg/);
});

test('sheet(): a subtitle under the title, before the ✕; none by default', () => {
  reset();
  const s = ui.sheet({ title: 'T', subtitle: '2330 · 台股' });
  assert.equal(s.head.children[1].tag, 'h2');
  assert.equal(s.head.children[2].className, 'q-sheet-sub');
  assert.equal(s.head.children[2].textContent, '2330 · 台股');
  assert.ok(s.head.children[3].classList.contains('q-close'), 'the ✕ stays last');
  assert.equal(ui.sheet({ title: 'T' }).head.children.length, 3);
});

test('a finger on a sheet’s scroll bar is the bar’s, never the sheet’s swipe down (Jay 2026-11-17)', () => {
  const box = (parent, { scrolls = false, right = 390 } = {}) => {
    const n = { nodeType: 1, parentElement: parent, scrollHeight: scrolls ? 2000 : 500, clientHeight: 500, getBoundingClientRect: () => ({ right }), contains: x => { for (; x; x = x.parentElement) if (x === n) return true; return false; } };
    return n;
  };
  globalThis.getComputedStyle = () => ({ overflowY: 'auto' });
  // A sheet that scrolls: its right edge strip is the bar's, its middle swipes it down.
  const sheet = box(null, { scrolls: true });
  const row = box(box(sheet));
  assert.equal(orbit.onScrollBar(row, 380, sheet), true);
  assert.equal(orbit.onScrollBar(row, 200, sheet), false);
  // One that fits has no bar: its edge swipes it down as anywhere.
  const still = box(null);
  assert.equal(orbit.onScrollBar(box(still), 380, still), false);
  // A box inside that scrolls (Class's sheets): its own edge, not the sheet's.
  const outer = box(null, { right: 600 });
  const list = box(outer, { scrolls: true, right: 400 });
  assert.equal(orbit.onScrollBar(box(list), 390, outer), true);
  assert.equal(orbit.onScrollBar(box(outer), 590, outer), false, 'beside the list: the sheet, which fits, swipes down');
  // A finger outside the sheet: never.
  assert.equal(orbit.onScrollBar(box(null), 380, sheet), false);
  delete globalThis.getComputedStyle;
});

