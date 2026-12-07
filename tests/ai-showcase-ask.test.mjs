// The showcase's 問 Orbit ('showcase-ask'):
// the AI only picks cards it was given and says a line whose numbers are theirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES } from '../ai-features.js';

test('showcase-ask: the showcase’s own pass, the cards given only', () => {
  const f = FEATURES['showcase-ask'];
  assert.equal(f.app, 'showcase');
  assert.deepEqual(f.models, ['haiku', 'luna', 'lite']);
  const i = f.input({ q: '怎麼做到不花錢', cards: [{ id: 'cheap', title: '不花錢', text: '免費額度內 10 萬次' }, { id: 'team', title: '怎麼做', text: 'Jay 決定' }], lang: 'zh' });
  assert.deepEqual(f.clean({ line: '都在免費額度內（10 萬次）。', ids: ['cheap', 'x'] }, i), { line: '都在免費額度內（10 萬次）。', points: [], ids: ['cheap'] });
  assert.deepEqual(f.clean({ line: '一個月 50 萬次。', ids: ['cheap'] }, i), { line: '', points: [], ids: ['cheap'] });
  assert.equal(f.clean({ line: '', ids: [] }, i), null);
  // (Its facts: a point with a number the cards don't hold is left out; a repo's card, `r:…`, is read from, never opened.)
  const j = f.input({ q: '什麼時候決定的', cards: [{ id: 'cheap', title: '不花錢', text: '免費額度內 10 萬次' }, { id: 'r:Orbit-Core:3', title: 'rule, 2026-11-13', text: '11-13 Orbit pays only for its domain' }], lang: 'zh' });
  assert.deepEqual(f.clean({ line: 'Jay 在 11-13 決定只付網域的錢。', points: ['免費額度內 10 萬次。', '一年省下 900 元。'], ids: ['cheap', 'r:Orbit-Core:3'] }, j), { line: 'Jay 在 11-13 決定只付網域的錢。', points: ['免費額度內 10 萬次。'], ids: ['cheap'] });
});

// (Jay 12-07: "how can I use the apps" got "not written in the books". It reads far more now, a
// start card and every app's own help among them, and answers a how-to with its steps.)
test('showcase-ask: two dozen long cards read, a how-to answered with steps, never "the cards don’t say" while one relates', () => {
  const f = FEATURES['showcase-ask'];
  const cards = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, title: `t${i}`, text: 'x'.repeat(1600) }));
  const i = f.input({ q: 'how can I use the apps', cards, lang: 'en' });
  assert.equal(i.cards.length, 24);
  assert.equal(i.cards[0].text.length, 1500);
  const prompt = [].concat(f.parts(i)).map(p => p.text || '').join('\n');
  assert.match(prompt, /how-to question/);
  assert.match(prompt, /Never answer "the cards don't say" while any card is related/);
  assert.doesNotMatch(prompt, /卡片沒有提到這件事/);
  assert.ok(f.maxIn >= 40000);
  const out = f.clean({ line: 'Open orbit.jaypengx.com/app/ and add it to your home screen.', points: ['Tap Make a new Orbit Pass.', 'Every app opens with a short guide.'], ids: [] }, { q: 'how', cards: [{ id: 'start', title: 'Start', text: 'orbit.jaypengx.com/app/' }], en: true });
  assert.equal(out.points.length, 2);
});
