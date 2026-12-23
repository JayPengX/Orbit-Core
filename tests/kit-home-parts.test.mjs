// Home parts: ring, month calendar, tile grid, hero, league tile.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ui from '../kit/ui.mjs';
import { classesOfHtml, classesOfTree, sorted, withCls, px } from './fake-dom.mjs';

// ---- exports ----
test('every home builder is exported (the grid and the hero also as HTML)', () => {
  for (const name of ['progressRing', 'monthCalendar', 'monthGrid', 'tileGrid', 'tileGridHtml', 'heroWays', 'hero', 'heroCardHtml', 'heroStyle', 'leagueTile']) assert.equal(typeof ui[name], 'function', name);
});

// ---- ring ----
test('progressRing: track, arc as a percent of the path, label centred, clamped', () => {
  const r = ui.progressRing(0.7, { size: 64, stroke: 8, label: '14/20', sub: '今日', tint: '#ff2d55' });
  assert.ok(r.classList.contains('q-ring') && r.classList.contains('tinted'));
  assert.equal(px(r, '--s'), '64px');
  assert.equal(px(r, '--t'), '#ff2d55');
  assert.equal(r.getAttribute('aria-valuenow'), '70');
  assert.match(r.innerHTML, /stroke-dasharray="70 100"/);
  assert.match(r.innerHTML, /r="28"/, 'radius = (size - stroke) / 2');
  assert.equal(withCls(r, 'q-ring-l')[0].textContent, '14/20');
  assert.equal(withCls(r, 'q-ring-s')[0].textContent, '今日');
  assert.match(ui.progressRing(2).innerHTML, /stroke-dasharray="100 100"/);
  assert.doesNotMatch(ui.progressRing(-1).innerHTML, /q-ring-arc/, 'an empty ring draws no arc (no round-cap dot)');
  assert.equal(ui.progressRing(NaN).getAttribute('aria-valuenow'), '0');
  assert.equal(withCls(ui.progressRing(0.456), 'q-ring-l')[0].textContent, '46%', 'the percent is the default label');
});

// ---- calendar ----
test('monthGrid: weekday of the 1st (Sunday = 0) and days, incl. leap years', () => {
  assert.deepEqual(ui.monthGrid(2026, 10), { offset: 4, days: 31 }, 'Oct 1 2026 is a Thursday');
  assert.deepEqual(ui.monthGrid(2026, 2), { offset: 0, days: 28 }, 'Feb 2026 starts on a Sunday');
  assert.deepEqual(ui.monthGrid(2024, 2), { offset: 4, days: 29 }, 'leap Feb 2024');
  assert.deepEqual(ui.monthGrid(2100, 2), { offset: 1, days: 28 }, '2100 is not a leap year');
  assert.deepEqual(ui.monthGrid(2000, 2), { offset: 2, days: 29 }, '2000 is');
  assert.deepEqual(ui.monthGrid(2026, 11), { offset: 0, days: 30 });
  assert.deepEqual(ui.monthGrid(2025, 12), { offset: 1, days: 31 });
  assert.deepEqual(ui.monthGrid(2026, 1), { offset: 4, days: 31 });
});

test('monthCalendar: weekday labels, days, offset of the 1st, marks, today', () => {
  const c = ui.monthCalendar({ year: 2024, month: 2, marks: { '2024-02-03': 'done', '2024-02-04': 'part', '2024-02-29': 'miss' }, today: '2024-02-04', lang: 'zh' });
  assert.deepEqual(withCls(c, 'q-cal-w').map(w => w.textContent), ['日', '一', '二', '三', '四', '五', '六']);
  const days = withCls(c, 'q-cal-d');
  assert.equal(days.length, 29);
  assert.equal(days[0].textContent, '1');
  assert.equal(px(c, '--off'), '4');
  assert.equal(px(days[0], 'grid-column-start'), '5', 'Thursday is the fifth column');
  assert.ok(days[2].classList.contains('m-done') && days[3].classList.contains('m-part') && days[28].classList.contains('m-miss'));
  assert.ok(days[3].classList.contains('today') && days[3].getAttribute('aria-current') === 'date');
  assert.equal(withCls(c, 'today').length, 1);
  assert.equal(days[0].tag, 'span', 'no handler, no button');
  assert.deepEqual(withCls(ui.monthCalendar({ year: 2026, month: 10, lang: 'en' }), 'q-cal-w').map(w => w.textContent), ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
  assert.equal(withCls(ui.monthCalendar({ year: 2026, month: 2, today: new Date(2026, 1, 14) }), 'today')[0].textContent, '14', 'today as a Date');
  assert.equal(withCls(ui.monthCalendar({ year: 2026, month: 3, today: '2026-02-14' }), 'today').length, 0, 'today in another month is not drawn');
});

test('monthCalendar: onPick makes day buttons', () => {
  const got = [];
  const c = ui.monthCalendar({ year: 2026, month: 10, onPick: k => got.push(k), data: { cal: 'w' } });
  const d = withCls(c, 'q-cal-d')[18];
  assert.equal(d.tag, 'button');
  assert.equal(d.getAttribute('data-day'), '2026-10-19');
  assert.equal(d.getAttribute('data-cal'), 'w');
  d.dispatch('click');
  assert.deepEqual(got, ['2026-10-19']);
});

// ---- tile grid ----
test('tileGrid: a tile an item, its twin the same tiles, every word escaped', () => {
  const items = [{ icon: 'clock', color: '#ff9500', name: '到期提醒', line: '2 天後', value: '3', tap: 'due' }, { name: '<匯出>', line: 'CSV', href: '#export' }];
  const g = ui.tileGrid(items.map(({ tap, ...it }) => ({ ...it, onTap: tap ? () => {} : null })));
  assert.equal(g.children.length, 2);
  assert.equal(g.children[0].find('q-tcard-v').textContent, '3');
  assert.equal(g.children[0].find('q-tile').style.props['--t'], '#ff9500');
  const html = ui.tileGridHtml(items);
  assert.ok(html.includes('data-tap="due"') && html.includes('href="#export"'));
  assert.ok(html.includes('&#60;匯出&#62;') && !html.includes('<匯出>'));
  assert.deepEqual(sorted(classesOfHtml(html)), sorted(classesOfTree(g)));
});

test('heroWays: a way an item on one hero, an AI way marked for aiLock, a tap its own', () => {
  let tapped = '';
  const w = ui.heroWays([{ icon: 'camera', name: '拍照匯入', line: '照片、PDF', ai: true, data: { way: 'photo' }, onTap: () => (tapped = 'photo') }, { icon: 'pencil', name: '編輯課表' }, null], { label: '改課表' });
  assert.ok(w.classList.contains('q-hero-card') && w.classList.contains('q-ways'));
  assert.equal(w.getAttribute('aria-label'), '改課表');
  assert.equal(w.children.length, 2);
  assert.equal(w.children[0].getAttribute('data-ai-tap'), '');
  assert.equal(w.children[0].getAttribute('data-way'), 'photo');
  assert.equal(w.children[1].getAttribute('data-ai-tap'), null);
  w.children[0].dispatch('click');
  assert.equal(tapped, 'photo');
});

test('a light tile colour takes a dark glyph, a deep one keeps white', () => {
  assert.equal(ui.tile('star', '#ffd60a').style.props['--t-on'], '#111318', 'yellow: white would not show');
  assert.equal(ui.tile('star', '#1d4ed8').style.props['--t-on'], undefined);
  assert.ok(ui.tileHtml('star', '#ffd60a').includes('--t-on:#111318'));
  assert.equal(ui.tile('star', 'var(--q-blue)').style.props['--t-on'], undefined, 'a CSS colour is left to the stylesheet');
});

// ---- hero ----
test('hero: a content colour brings words that read on it; the twin matches', () => {
  const amber = ui.hero({ eyebrow: '還能花', big: 'NT$4,554', color: '#f5b301' });
  assert.equal(amber.style.props['--q-hc-on'], '#ffffff', 'white words on amber too, the amber deepened (Jay 12-23)');
  assert.notEqual(amber.style.props['--q-hc-b'], '#f5b301');
  const blue = ui.hero({ eyebrow: '下一班', big: '7 分', color: '#2563eb', actions: [{ label: '出發', onTap() {} }] });
  assert.equal(blue.style.props['--q-hc-on'], '#ffffff');
  assert.equal(blue.tag, 'div', 'a card with its own buttons is not a button');
  assert.equal(ui.hero({ big: '1', onTap() {} }).tag, 'button');
  assert.equal(ui.hero({ big: '1' }).style.props['--q-hc-b'], undefined, 'no colour: the app\'s, from the stylesheet');
  const html = ui.heroCardHtml({ eyebrow: '下一班', big: '7 分', color: '#2563eb', actions: [{ label: '出發', tap: 'go' }] });
  assert.ok(html.includes('--q-hc-on:#ffffff'));
  assert.deepEqual(sorted(classesOfHtml(html)), sorted(classesOfTree(blue)));
});
test('heroStyle: an app’s own card takes a colour with words that read on it', () => {
  assert.match(ui.heroStyle('#f5b301'), /--q-hc-on:#ffffff/);
  assert.match(ui.heroStyle('#2563eb'), /^--q-hc-b:#[0-9a-f]{6};--q-hc-a:#[0-9a-f]{6};--q-hc-on:#ffffff;--q-hc-lift:\d+%$/);
  // (A well on it a step toward white, as far as the words still read.)
  const liftOf = css => Number(/--q-hc-lift:(\d+)%/.exec(css)[1]);
  assert.ok(liftOf(ui.heroStyle('#f5b301')) > 0 && liftOf(ui.heroStyle('#2563eb')) > 0);
  assert.equal(ui.heroStyle(''), '');
});


// ---- league tile ----
test('leagueTile: 56px logo over the name', () => {
  let opened = 0;
  const t = ui.leagueTile({ logo: 'nba.png', name: 'NBA', sub: '12 場', onOpen: () => opened++ });
  assert.equal(t.tag, 'button');
  assert.equal(t.className, 'q-league');
  const logo = withCls(t, 'q-logo')[0];
  assert.equal(px(logo, '--s'), '56px');
  assert.equal(t.children[1].textContent, 'NBA');
  t.dispatch('click');
  assert.equal(opened, 1);
  const none = withCls(ui.leagueTile({ name: '英超' }), 'q-logo')[0];
  assert.equal(none.className, 'q-logo text', 'no logo: a picture of its kind, never a letter');
  assert.equal(none.textContent, '');
  assert.match(none.innerHTML, /<svg/);
});

// ---- additions: trailing calendar, done ring ----
test('monthCalendar: last N days ending today, Sunday-first rows, blanks, marks, pick', () => {
  const opts = { last: 35, today: '2026-10-19', lang: 'en', marks: { '2026-10-19': 'done', '2026-09-15': 'part' } };
  const c = ui.monthCalendar(opts);
  const days = withCls(c, 'q-cal-d');
  assert.equal(days.length, 35);
  assert.equal(days[0].getAttribute('data-day') ?? days[0].getAttribute('aria-label').split(' ')[0], '2026-09-15');
  assert.equal(px(c, '--off'), '2', '2026-09-15 is a Tuesday');
  assert.equal(px(days[0], 'grid-column-start'), '3');
  assert.equal(days.at(-1).textContent, '19');
  assert.ok(days.at(-1).classList.contains('today') && days.at(-1).classList.contains('m-done'));
  assert.ok(days[0].classList.contains('m-part'));
  assert.equal(days[16].textContent, '1', 'rolls over the month');
  assert.equal(withCls(c, 'q-cal-w').length, 7, 'weekday header kept');
  const picked = [];
  const pc = ui.monthCalendar({ ...opts, onPick: k => picked.push(k) });
  withCls(pc, 'q-cal-d')[34].dispatch('click');
  assert.deepEqual(picked, ['2026-10-19']);
  assert.equal(withCls(ui.monthCalendar({ last: 1, today: '2026-03-01' }), 'q-cal-d').length, 1);
});

test('progressRing: done fills the ring and centres a check instead of the label', () => {
  const r = ui.progressRing(0.2, { done: true, label: '20%', size: 48 });
  assert.ok(r.classList.contains('done'));
  assert.equal(r.getAttribute('aria-valuenow'), '100');
  assert.match(r.innerHTML, /stroke-dasharray="100 100"/);
  assert.equal(withCls(r, 'q-ring-l').length, 0);
  assert.ok(withCls(r, 'q-ring-check')[0].innerHTML.includes('<svg'));
  assert.equal(withCls(ui.progressRing(1), 'q-ring-check').length, 0, 'value 1 alone is as before');
  assert.equal(withCls(ui.progressRing(1, { doneCheck: true }), 'q-ring-check').length, 1);
  assert.equal(withCls(ui.progressRing(0.9, { doneCheck: true }), 'q-ring-check').length, 0);
});

