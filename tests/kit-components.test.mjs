// The kit's cards and tiles (sectionHead, logoTile, matchCard…): they exist, import without a DOM, their
// classes are in the stylesheet, and empty/confirm keep an emoji icon working.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ui from '../kit/ui.mjs';
import * as orbit from '../kit/orbit.mjs';

// A just-enough DOM for h(): elements with a class, attributes and children.
class FakeNode {}
class FakeEl extends FakeNode {
  constructor(tag) {
    super();
    this.tag = tag;
    this.className = '';
    this.attrs = {};
    this.children = [];
    this.style = { props: {}, setProperty: (k, v) => (this.style.props[k] = v) };
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  addEventListener() {}
  append(...xs) {
    this.children.push(...xs);
  }
  replaceChildren(...xs) {
    this.children = xs;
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
globalThis.Node = FakeNode;
globalThis.document = { createElement: t => new FakeEl(t), createTextNode: s => String(s) };

test('every new export exists', () => {
  for (const name of ['sectionHead', 'logoTile', 'matchCard', 'liveStrip', 'actionGrid', 'sheetHero', 'sheetFoot', 'confirm', 'stakeInput', 'ballRow', 'placeTile']) {
    assert.equal(typeof ui[name], 'function', name);
  }
  for (const name of ['work', 'school', 'chevron']) assert.match(ui.icons[name], /^<svg/, `icons.${name}`);
  assert.equal(typeof orbit.ask, 'function');
});

test('components build their markup', () => {
  const head = ui.sectionHead('為你推薦', { count: 4, more: '全部', onMore() {} });
  assert.equal(head.className, 'q-section-head q-shd');
  assert.ok(head.find('q-sh-count') && head.find('q-sh-more'));
  assert.equal(ui.sectionHead('x').find('q-sh-more'), null);

  const logo = ui.logoTile('a.png', { size: 32 });
  assert.equal(logo.className, 'q-logo');
  assert.equal(logo.style.props['--s'], '32px');
  assert.equal(ui.logoTile('', { size: 24, fallbackText: '蒙札' }).className, 'q-logo text');

  const m = ui.matchCard({ league: '義甲', when: '明天', sides: [{ name: 'A', score: 2 }, { name: 'B', score: 1 }], live: true });
  assert.match(m.className, /q-match live/);
  assert.equal(m.find('q-match-mid').textContent, '2 : 1');
  assert.equal(ui.matchCard({ sides: [{ name: 'A' }, { name: 'B' }] }).find('q-match-mid').textContent, 'VS');
  assert.equal(ui.matchCard({ tag: { text: '', tone: 'orange' }, sides: [{ name: 'A' }, { name: 'B' }] }).find('q-tag'), null, 'a tag with no text is no capsule');

  assert.equal(ui.liveStrip([{ min: "45'", rows: [{ name: 'A', score: 1 }, { name: 'B', score: 0 }] }]).className, 'q-live-strip');
  const grid = ui.actionGrid([{ icon: 'live', tint: 'red', label: '場中', badge: 0 }, { icon: 'ticket', label: '彩券', badge: 3 }]);
  assert.equal(grid.className, 'q-actions-grid');
  assert.equal(grid.children[0].find('q-badge'), null, 'a badge of 0 is hidden');
  assert.ok(grid.children[1].find('q-badge'));

  const hero = ui.sheetHero({ eyebrow: 'e', big: 'NT$1', sub: 's', tint: 'green', tags: ['a'] });
  assert.ok(hero.find('q-sh-big') && hero.find('q-sh-row'));
  assert.equal(hero.style.props['--t'], 'green');

  const foot = ui.sheetFoot({ summary: { small: '餘額', big: 'NT$1' }, button: { label: '確認', disabled: true } });
  assert.equal(foot.className, 'q-sheet-foot q-sf');
  assert.ok(foot.find('q-sf-sum'));

  const balls = ui.ballRow([1, 2, null], { special: 7, hit: [2] });
  assert.equal(balls.children.length, 4);
  assert.match(balls.children[1].className, /hit/);
  assert.match(balls.children[2].className, /empty/);
  assert.match(balls.children[3].className, /sp/);

  assert.match(ui.placeTile('school').className, /q-tile.*q-place school/);
  assert.match(ui.placeTile('nope').className, /pin/);
  assert.ok(ui.stakeInput({ presets: [100, 500], value: 500 }).find('q-stake-presets'));
});

test('empty(): an icon name is a tile, anything else renders as before', () => {
  const named = ui.empty({ icon: 'ticket', title: 't' });
  assert.ok(named.find('q-empty-tile'));
  assert.equal(named.find('q-empty-icon'), null);
  const emoji = ui.empty({ icon: '🎫', title: 't' });
  assert.equal(emoji.find('q-empty-tile'), null);
  assert.equal(emoji.find('q-empty-icon').textContent, '🎫');
  assert.equal(ui.empty({ title: 't' }).find('q-empty-icon'), null);
});

// waiting(): a part still being read, held in the shape that's coming (Jay
// 2026-11-03: 預計先發 came in last and pushed the game's page down).
test('waiting(): words turn to bars where they sit, empty boxes and pictures shimmer in their own shape, the kept title stays', () => {
  class Text {
    constructor(data) {
      this.nodeType = 3;
      this.data = data;
    }
    replaceWith(n) {
      const kids = this.parentNode.childNodes;
      kids[kids.indexOf(this)] = n;
      n.parentNode = this.parentNode;
    }
  }
  const doc = { createElement: tag => new El(tag) };
  class El {
    constructor(tag, cls = '', kids = []) {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.ownerDocument = doc;
      this.attrs = {};
      this.childNodes = [];
      this.set = new Set(cls.split(' ').filter(Boolean));
      this.classList = { add: c => this.set.add(c), contains: c => this.set.has(c) };
      for (const k of kids) this.append(typeof k === 'string' ? new Text(k) : k);
    }
    append(n) {
      n.parentNode = this;
      this.childNodes.push(n);
    }
    set className(v) {
      this.set = new Set(v.split(' '));
    }
    set textContent(v) {
      this.childNodes = [];
      this.append(new Text(v));
    }
    matches(sel) {
      return sel.split(',').some(s => this.set.has(s.trim().replace(/^\./, '')));
    }
    querySelectorAll() {
      return [];
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
  }
  const title = new El('span', 'head', ['先發陣容']);
  const name = new El('strong', '', ['口口口口']);
  const face = new El('span', 'face');
  const pic = new El('img');
  const row = new El('li', '', [face, pic, name, ' ']);
  const card = new El('div', 'card', [title, row]);
  assert.equal(ui.waiting(card, { keep: '.head' }), card);
  assert.ok(card.set.has('q-wait') && card.attrs['aria-busy'] === 'true' && card.inert === true);
  assert.equal(title.childNodes[0].nodeType, 3, 'the title kept as it is');
  assert.ok(face.set.has('q-wait-bit') && pic.set.has('q-wait-bit'), 'an empty box and a picture: their own shape');
  const bar = name.childNodes[0];
  assert.ok(bar.set.has('q-wait-bit') && bar.tagName === 'SPAN' && bar.childNodes[0].data === '口口口口', 'words: a bar of their own width');
  assert.equal(row.childNodes[3].nodeType, 3, 'a bare space is left alone');
  assert.ok(!name.set.has('q-wait-bit') && !row.set.has('q-wait-bit'));
  // (Again: nothing marked twice, a bar never wrapped in another.)
  ui.waiting(card, { keep: '.head' });
  assert.equal(name.childNodes[0], bar);
  assert.equal(bar.childNodes[0].nodeType, 3);
  assert.equal(ui.waiting(null), null);
});

// Reorder (Jay 2026-11-03): where a lifted row lands, and the keys in their new order.
test('reorder: a lifted row lands past the middles it crossed, keys follow', () => {
  const rows = [0, 60, 120, 180].map(top => ({ top, height: 60 }));
  assert.equal(ui.reorderSlot(rows, 0, 30), 0, 'not moved');
  assert.equal(ui.reorderSlot(rows, 0, 95), 1, 'past the second row’s middle');
  assert.equal(ui.reorderSlot(rows, 0, 89), 0, 'not yet past it');
  assert.equal(ui.reorderSlot(rows, 0, 500), 3, 'below the end: last');
  assert.equal(ui.reorderSlot(rows, 3, 20), 0, 'up to the top');
  assert.equal(ui.reorderSlot(rows, 2, 140), 2, 'on its own place');
  // (Held at the top, a row sits on the first row's middle: the finger past it decides.)
  assert.equal(ui.reorderSlot(rows, 1, 30), 1, 'drawn at the end: not past its middle');
  assert.deepEqual(ui.moveKey(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(ui.moveKey(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(ui.moveKey(['a', 'b'], 0, 5), ['a', 'b'], 'out of range: unchanged');
  assert.equal(typeof ui.reorder, 'function');
  assert.match(ui.gripHtml('排序'), /class="q-grip"[^>]*aria-label="排序"[^>]*data-no-sheet-swipe/);
});
