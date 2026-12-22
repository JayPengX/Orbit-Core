// Words on colour (kit/brand.mjs, DESIGN.md §3): whatever colour a hero, a
// button or a tile is given, its words read 4.5:1 or better, its quiet line
// too, and the colour stays itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, heroColors, onColor, hexOf, mixHex, QUIET, INK_ON, appHero, accentOf, BRANDS } from '../kit/brand.mjs';

const quiet = (b, on) => contrast(mixHex(b, on, QUIET), b);

test('contrast: WCAG ratios of known pairs, any spelling of a colour', () => {
  assert.equal(contrast('#000', '#fff').toFixed(2), '21.00');
  assert.equal(contrast('#ffffff', '#ffffff'), 1);
  assert.equal(contrast('rgb(255, 255, 255)', '777777').toFixed(2), contrast('#fff', '#777').toFixed(2));
  assert.equal(contrast('var(--q-blue)', '#fff'), 0, 'not a colour: no ratio');
  assert.equal(hexOf('#ABC'), '#aabbcc');
  assert.equal(hexOf('nope'), null);
});

test('every colour the helper is given: its words and its quiet line read on all of the card and its wells', () => {
  const step = 17;
  let checked = 0;
  for (let r = 0; r < 256; r += step)
    for (let g = 0; g < 256; g += step)
      for (let b = 0; b < 256; b += step) {
        const c = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
        const h = heroColors(c);
        // (The card's colour, its foot, and a well on it: a field, a pill, a choice.)
        for (const at of [h.b, h.a, mixHex(h.a, '#ffffff', h.lift)]) {
          assert.ok(contrast(at, h.on) >= 4.5, `${c}: words on ${at}`);
          assert.ok(quiet(at, h.on) >= 4.5, `${c}: the quiet line on ${at}`);
        }
        checked++;
      }
  assert.equal(checked, 16 ** 3);
});

test('a colour stays itself: deepened a little for white words, amber and yellow keep their light', () => {
  for (const c of ['#2563eb', '#e5484d', '#15803d', '#7c3aed']) {
    const h = heroColors(c);
    assert.equal(h.on, '#ffffff', c);
    assert.ok(contrast(h.b, c) < 1.6, `${c} is still itself (${h.b})`);
  }
  for (const c of ['#f5b301', '#ffd60a', '#a3e635', '#e39a02']) {
    const h = heroColors(c);
    assert.equal(h.on, INK_ON, `${c}: dark words, not a brown card`);
    assert.ok(contrast(h.b, c) < 1.3, `${c} keeps its light (${h.b})`);
  }
  for (const c of ['#16a34a', '#06b6d4', '#ec4899', '#64748b']) assert.ok(contrast(heroColors(c).b, c) < 1.6, `${c} stays itself, whichever words it takes`);
  assert.equal(onColor('#ffd60a'), INK_ON);
  assert.equal(onColor('#1d4ed8'), '#ffffff');
  assert.equal(heroColors('not a colour'), null);
});

test('every app has a hero colour whose words read, the same in light and dark', () => {
  for (const id of Object.keys(BRANDS)) {
    const h = appHero(id);
    assert.ok(h, id);
    assert.ok(contrast(h.b, h.on) >= 4.5 && quiet(h.a, h.on) >= 4.5, id);
    assert.ok(hexOf(accentOf(id)) && hexOf(accentOf(id, true)), `${id} has its light and dark colour`);
  }
});
