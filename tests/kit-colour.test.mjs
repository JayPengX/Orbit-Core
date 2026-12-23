// Words on colour (kit/brand.mjs, DESIGN.md §3): whatever colour a hero, a
// button or a tile is given, its words read 4.5:1 or better, its quiet line
// too, and the colour stays itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, heroColors, onColor, hexOf, mixHex, QUIET, appHero, accentOf, BRANDS } from '../kit/brand.mjs';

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

test('words on colour are always white; the colour keeps its hue, deepened, never greyed to brown (Jay 12-23)', () => {
  const hue = c => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0 };
  };
  for (const c of ['#2563eb', '#e5484d', '#15803d', '#7c3aed', '#f2811d', '#3d9cf5', '#16a34a', '#06b6d4', '#ec4899']) {
    const h = heroColors(c);
    assert.equal(h.on, '#ffffff', c);
    const [x, y] = [hue(c), hue(h.b)];
    assert.ok(Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h)) < 14, `${c} keeps its hue (${h.b})`);
    assert.ok(y.s > x.s * 0.8, `${c} keeps its colour, not brown or grey (${h.b})`);
  }
  // (Amber and yellow lean to orange as they go deep, never olive or brown: a strong colour still.)
  for (const c of ['#e39a02', '#ffd60a', '#f5b301']) {
    const y = hue(heroColors(c).b);
    assert.ok(y.h > 18 && y.h < 45 && y.s > 0.85, `${c} goes a deep orange-gold (${heroColors(c).b})`);
  }
  // (One that already reads stays as it is.)
  assert.equal(heroColors('#1d4ed8').b, '#1d4ed8');
  assert.equal(onColor('#ffd60a'), '#ffffff');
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
