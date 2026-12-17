// Adaptive's flat look (Jay 12-17: "glassy is a bit out of fashion"; then the
// Sports 下一場 card "lost its background" in dark). Every card is one opaque
// fill, light and dark, set by the system or by the person; nothing floating
// blurs what is behind it; the days sit in a flat track, the chosen one a solid tile; only a primary button keeps a raised edge.
// Drawn in a real page (Chromium) with the kit's stylesheet and Sports' look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}

const kit = readFileSync(new URL('../kit/orbit.css', import.meta.url), 'utf8');
const look = new URL('../../Orbit-Sports/public/look.css', import.meta.url);

test('Adaptive cards are opaque and flat, toasts never blur, primary buttons keep an edge', { skip: !chromium && 'no browser here' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [scheme, theme] of [['dark', 'dark'], ['dark', null], ['light', 'light'], ['light', null]]) {
      const page = await browser.newPage({ colorScheme: scheme });
      await page.setContent(`<!doctype html><html lang="zh-Hant" data-app="match" data-look="native"${theme ? ` data-theme="${theme}"` : ''}><body>
        <button class="q-hero-card hero-game"><div class="hc-side" style="--tc:#c8102e">湖人</div></button>
        <div class="q-card">卡</div><div class="q-band" style="--band:#1d428a">線</div>
        <dialog class="q-sheet" open><div class="q-sheet-head"><h2>NBA</h2></div><div class="q-card">卡</div></dialog>
        <div class="q-toast">好</div><nav class="q-tabbar"></nav><div class="q-day-bar"><div class="q-day-strip-wrap"><div class="q-chips q-day-strip"><button class="q-chip day" aria-pressed="true"><span>明天</span><small>12/18</small></button></div></div></div><button class="q-btn primary">記一筆</button><button class="q-btn">取消</button></body></html>`);
      await page.addStyleTag({ content: kit });
      if (existsSync(look)) await page.addStyleTag({ content: readFileSync(look, 'utf8') });
      const got = await page.evaluate(() => {
        const st = s => getComputedStyle(document.querySelector(s));
        const card = s => ({ color: st(s).backgroundColor, image: st(s).backgroundImage });
        return {
          hero: card('.hero-game'), card: card('body > .q-card'), onSheet: card('.q-sheet .q-card'),
          side: card('.hc-side'), track: card('.q-day-strip-wrap'), day: card('.q-chip.day'), band: card('.q-band'),
          toast: st('.q-toast').backdropFilter, cardEdge: st('body > .q-card').boxShadow, heroEdge: st('.hero-game').boxShadow, tabbar: st('.q-tabbar').backdropFilter, sheet: st('.q-sheet').backgroundColor, sheetImg: st('.q-sheet').backgroundImage, head: st('.q-sheet-head').backgroundColor, headLine: st('.q-sheet-head').borderBottomWidth, primary: st('.q-btn.primary').boxShadow, plain: st('.q-btn:not(.primary)').boxShadow
        };
      });
      const where = `${scheme}, theme ${theme || 'from the system'}`;
      for (const k of ['hero', 'card', 'onSheet', 'side', 'band', 'track', 'day']) {
        assert.equal(got[k].image, 'none', `${k} is one flat colour (${where})`);
        assert.match(got[k].color, /^(rgb\([^/]*\)|color\(srgb [\d. ]+\))$/, `${k} has an opaque fill, not ${got[k].color} (${where})`);
      }
      if (scheme === 'dark') assert.notEqual(got.onSheet.color, got.card.color, `in dark a card on a sheet is a shade lighter (${where})`);
      assert.equal(got.cardEdge, 'none', `a card has no rim or glow (${where})`);
      assert.equal(got.heroEdge, 'none', `the lead card has no rim or glow (${where})`);
      assert.equal(got.tabbar, 'none', `the tab bar does not blur (${where})`);
      assert.equal(got.head, got.sheet, `a sheet's head is the sheet's own colour (${where})`);
      assert.equal(got.sheetImg, 'none', `a sheet has no tint (${where})`);
      assert.equal(got.headLine, '0px', `no line under a sheet's head (${where})`);
      assert.equal(got.toast, 'none', `a toast does not blur (${where})`);
      assert.notEqual(got.primary, 'none', `a primary button keeps its edge (${where})`);
      assert.equal(got.plain, 'none', `a plain button is flat (${where})`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

// Weather's 今日數據 and Class's day row (Jay 12-17: "abandon the line design or
// dot"): readings are tiles two to a row that never pass the card's edge (a
// <div> tile once grew by its padding), with no track or knob; the sky card's
// next hours have no line or dots; Class's classes are blocks, not dots.
const weather = new URL('../../Orbit-Weather/public/weather.css', import.meta.url);
const classLook = new URL('../../Orbit-Class/css/look.css', import.meta.url);
test('Weather tiles fit two to a row with no dots; Class shows blocks, not dots', { skip: (!chromium && 'no browser here') || (!existsSync(weather) && 'no Weather beside this repo') }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, colorScheme: 'dark' });
    const tile = (tag, kind, sub) => `<${tag} class="ot-g k-${kind}"><span class="ot-g-ic"></span><span class="ot-g-name">風</span><b class="ot-g-v">3<small>級</small></b><small class="ot-g-sub">${sub}</small><span class="ot-gt" style="--a:0%;--p:40%;--c:red"><i></i><b></b></span></${tag}>`;
    await page.setContent(`<!doctype html><html lang="zh-Hant" data-app="weather" data-look="native"><body style="margin:0;padding:0 16px">
      <section class="ot-part ot-reads"><div class="ot-card">${tile('button', 'uv', '13時最高')}${tile('div', 'humidity', '露點 18°')}${tile('div', 'wind', '東北風 14 km/h · 陣風 27 · 很長的一行字')}${tile('div', 'feels', '氣溫 21°')}</div></section>
      <ol class="ot-day" style="--n:2"><li class="ot-stop is-now"><i class="ot-dot"></i><small>現在</small></li><li class="ot-stop"><i class="ot-dot"></i><small>17:07</small></li></ol>
      <div class="nv-line"><button class="nv-stop" style="--subject:#e04040"><i class="nv-dot"></i><small>國文</small></button><i class="nv-seg"></i><button class="nv-stop is-now" style="--subject:#4060e0"><i class="nv-dot"></i><small>數學</small></button></div></body></html>`);
    await page.addStyleTag({ content: kit });
    await page.addStyleTag({ content: readFileSync(weather, 'utf8') });
    if (existsSync(classLook)) await page.addStyleTag({ content: readFileSync(classLook, 'utf8') });
    const got = await page.evaluate(() => {
      const card = document.querySelector('.ot-reads > .ot-card').getBoundingClientRect();
      const tiles = [...document.querySelectorAll('.ot-g')].map(t => t.getBoundingClientRect());
      const shown = s => [...document.querySelectorAll(s)].some(x => x.getClientRects().length && getComputedStyle(x).display !== 'none');
      const stop = document.querySelector('.nv-stop');
      return {
        inside: tiles.every(r => r.left >= card.left - 0.5 && r.right <= card.right + 0.5),
        widths: [...new Set(tiles.map(r => Math.round(r.width)))],
        perRow: new Set(tiles.map(r => Math.round(r.top))).size,
        track: shown('.ot-gt'), dot: shown('.ot-dot'), classDot: shown('.nv-dot'),
        block: getComputedStyle(stop).backgroundColor
      };
    });
    assert.ok(got.inside, 'every tile inside the card');
    assert.equal(got.widths.length, 1, `the tiles are one width (${got.widths})`);
    assert.equal(got.perRow, 2, 'four tiles, two rows');
    assert.ok(!got.track && !got.dot, 'no tracks, knobs or dots in Weather');
    if (existsSync(classLook)) {
      assert.ok(!got.classDot, 'no dots in Class’s day row');
      assert.notEqual(got.block, 'rgba(0, 0, 0, 0)', 'a class is a solid block');
    }
  } finally {
    await browser.close();
  }
});

// Sports on Adaptive (Jay 12-17, "notice them yourself"): 完賽 a small word beside the score, a team's
// head solid on its colour (no wash), a game's leaders on the box score's own card, no team stripes.
const sportsCss = new URL('../../Orbit-Sports/public/styles.css', import.meta.url);
test('Sports: small 完賽, solid team heads, one card colour in a game sheet, no stripes', { skip: (!chromium && 'no browser here') || (!existsSync(sportsCss) && 'no Sports beside this repo') }, async () => {
  const browser = await chromium.launch();
  try {
    for (const scheme of ['dark', 'light']) {
      const page = await browser.newPage({ colorScheme: scheme });
      await page.setContent(`<!doctype html><html lang="zh-Hant" data-app="match" data-look="native"><body>
        <span class="event-status post">完賽</span>
        <div class="team-hero tinted" style="--hero:#552583"><h3>湖人</h3><p class="muted">西區</p></div>
        <dialog class="q-sheet" open><table class="linescore"><tr><td>1</td></tr></table><div class="live-panel">得分王</div></dialog>
        <div class="tm-row" style="--tc:#552583">湖人</div></body></html>`);
      await page.addStyleTag({ content: kit });
      await page.addStyleTag({ content: readFileSync(sportsCss, 'utf8') });
      await page.addStyleTag({ content: readFileSync(look, 'utf8') });
      const got = await page.evaluate(() => {
        const st = (s, p) => getComputedStyle(document.querySelector(s), p);
        return { done: parseFloat(st('.event-status.post').fontSize), head: st('.team-hero').backgroundImage, headFill: st('.team-hero').backgroundColor, name: st('.team-hero h3').color, panel: st('.live-panel').backgroundColor, box: st('.linescore').backgroundColor, stripe: st('.tm-row', '::after').display };
      });
      assert.ok(got.done <= 13, `完賽 is small (${got.done}px, ${scheme})`);
      assert.equal(got.head, 'none', `a team's head is no wash (${scheme})`);
      assert.match(got.headFill, /^(rgb|color|oklab)\([^/]*\)$/, `a team's head is one solid colour (${scheme})`);
      assert.equal(got.name, 'rgb(255, 255, 255)', `white over it (${scheme})`);
      assert.equal(got.panel, got.box, `the leaders sit on the box score's own card colour (${scheme})`);
      assert.equal(got.stripe, 'none', `no team stripe (${scheme})`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

// Every app's Adaptive rules (Jay 12-17: "glassy is out", no lines, dots or orbits): no wash of a tint
// fading into the card, no glow, no ring drawn with a conic gradient; the shared depth and rim are none.
const adaptiveCss = ['Orbit-Sports/public/look.css', 'Orbit-Transit/public/transit.css', 'Orbit-Money/public/money.css', 'Orbit-News/public/news.css', 'Orbit-Words/public/styles.css', 'Orbit-Beats/public/look.css', 'Orbit-Law/public/law.css', 'Orbit-Securities/public/styles.css', 'Orbit-Class/css/look.css', 'Orbit-Weather/public/weather.css'];
test('no app washes, glows or rings on Adaptive', () => {
  const kitTokens = /--a-depth: none;[\s\S]*?--a-rim: none;[\s\S]*?--a-line: transparent;/.test(kit);
  assert.ok(kitTokens, 'the kit sets the shared depth, rim and hairline to none');
  for (const f of adaptiveCss) {
    const file = new URL(`../../${f}`, import.meta.url);
    if (!existsSync(file)) continue;
    const css = readFileSync(file, 'utf8');
    const at = css.indexOf('/* Adaptive */');
    if (at < 0) continue;
    const body = css.slice(at).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(body, /radial-gradient|linear-gradient\([^;{}]*(--a-tint|var\(--q-surface\)( \d+%)?\))/, `${f}: no tint washed into the card, no glow`);
    assert.doesNotMatch(body, /conic-gradient/, `${f}: no ring`);
    assert.doesNotMatch(body, /border:[^;{}]*dashed/, `${f}: no dashed outline`);
    assert.doesNotMatch(body, /box-shadow:[^;{}]*-?\d+px -\d+px[^;{}]*(#0|rgb|var\(--(accent|subject|q-accent)\))/, `${f}: no glow under anything`);
  }
});

const lawCss = new URL('../../Orbit-Law/public/look.css', import.meta.url);
const secCss = new URL('../../Orbit-Securities/public/look.css', import.meta.url);
test('Securities rows have no edge stripe; Law has no outlined key', { skip: (!chromium && 'no browser here') || ((!existsSync(lawCss) || !existsSync(secCss)) && 'no Law or Securities beside this repo') }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html data-app="law" data-look="native"><body><div class="sc-row up">台積電</div><button class="nv-way is-contract">拍合約幫你看</button></body></html>`);
    await page.addStyleTag({ content: kit });
    for (const f of ['Orbit-Securities/public/look.css', 'Orbit-Securities/public/styles.css', 'Orbit-Law/public/look.css', 'Orbit-Law/public/law.css']) await page.addStyleTag({ content: readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8') });
    const got = await page.evaluate(() => ({ stripe: getComputedStyle(document.querySelector('.sc-row'), '::after').display, key: getComputedStyle(document.querySelector('.is-contract')).boxShadow }));
    assert.equal(got.stripe, 'none', 'no stripe on a holding');
    assert.equal(got.key, 'none', '拍合約幫你看 is filled, not outlined');
  } finally {
    await browser.close();
  }
});

const moneyCss = new URL('../../Orbit-Money/public/money.css', import.meta.url);
const moneyEntry = new URL('../../Orbit-Money/public/views/entry.mjs', import.meta.url);
test('Money 記一筆 keeps one layout: amount and category in one row, so the sheet fits one screen', { skip: !existsSync(moneyEntry) && 'no Money beside this repo' }, () => {
  // A tall amount card over its own tray pushed 常用 under 儲存 on a phone.
  for (const f of [moneyCss, moneyEntry]) assert.doesNotMatch(readFileSync(f, 'utf8'), /mn-adaptive-entry|收起分類/, f.pathname);
});

// Weather's 今日數據 (Jay 12-17: the grey tiles were "ugly and a bit plain"): each reading a solid
// tile in its own colour with white over it, UV and air in their level's colour, and a last tile
// alone on its row takes the whole row (no hole beside it).
test('Weather readings are coloured tiles, white text, no hole at the end', { skip: (!chromium && 'no browser here') || (!existsSync(weather) && 'no Weather beside this repo') }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 1200 } });
    const tile = (kind, c = 'red') => `<div class="ot-g k-${kind}"><span class="ot-g-ic"></span><span class="ot-g-name">x</span><b class="ot-g-v">3</b><small class="ot-g-sub">y</small><span class="ot-gt" style="--c:var(--q-${c})"><i></i><b></b></span></div>`;
    await page.setContent(`<!doctype html><html lang="zh-Hant" data-app="weather" data-look="native"><body style="margin:0;padding:0 16px">
      <section class="ot-part ot-reads"><div class="ot-card" id="a">${tile('rain')}${tile('uv', 'green')}${tile('air', 'red')}${tile('humidity')}${tile('wind')}${tile('sun')}${tile('feels')}${tile('vis')}</div></section>
      <section class="ot-part ot-reads"><div class="ot-card" id="b">${tile('humidity')}${tile('wind')}${tile('feels')}</div></section></body></html>`);
    await page.addStyleTag({ content: kit });
    await page.addStyleTag({ content: readFileSync(weather, 'utf8') });
    const got = await page.evaluate(() => {
      const w = s => Math.round(document.querySelector(s).getBoundingClientRect().width);
      const bg = s => getComputedStyle(document.querySelector(s)).backgroundColor;
      return {
        card: w('#a'), lastA: w('#a > :last-child'), lastB: w('#b > :last-child'), cardB: w('#b'),
        colours: new Set([...document.querySelectorAll('#a > .ot-g')].map(t => getComputedStyle(t).backgroundColor)).size,
        uv: bg('#a .k-uv'), air: bg('#a .k-air'),
        text: getComputedStyle(document.querySelector('#a .k-wind .ot-g-v')).color
      };
    });
    assert.equal(got.lastA, got.card, 'after 降雨, a seventh tile alone takes the whole row');
    assert.equal(got.lastB, got.cardB, 'a third tile alone takes the whole row');
    assert.ok(got.colours >= 6, `each reading its own colour (${got.colours})`);
    assert.notEqual(got.uv, got.air, 'UV and air take their level’s colour');
    assert.equal(got.text, 'rgb(255, 255, 255)', 'white over the tile');
  } finally {
    await browser.close();
  }
});

// The last stripes and tracks (Jay 12-17, "abandon the line design or dot"): a Transit trip's way is
// two names, not a dot, a line and a pin; Law's topic rows have no colour bar and its 為你推薦 covers
// no band on top; Class's 倒數 is a solid block in its event's colour, no band on top.
const transitCss = new URL('../../Orbit-Transit/public/transit.css', import.meta.url);
const classCss = new URL('../../Orbit-Class/css/look.css', import.meta.url);
test('no stripes or tracks: Transit trip, Law topics and covers, Class countdown', { skip: (!chromium && 'no browser here') || ([transitCss, lawCss, classCss].some(f => !existsSync(f)) && 'an app is missing beside this repo') }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html data-app="law" data-look="native"><body>
      <span class="ot-tl"><span class="ot-tl-route"><i class="ot-tl-line"></i></span><span class="ot-tl-names"><span>目前位置</span><span>Big City遠東巨城購物中心</span></span></span>
      <a class="nv-topic" style="--t:red"><i></i><span>勞動</span></a><a class="lw-cover" style="--t:#c50"><span class="lw-cover-art"><b>勞退條例</b></span></a>
      <button class="cx-cd" style="--subject:#06c"><strong>116 學測</strong></button></body></html>`);
    await page.addStyleTag({ content: kit });
    for (const f of ['Orbit-Transit/public/board.css', 'Orbit-Transit/public/transit.css', 'Orbit-Law/public/look.css', 'Orbit-Law/public/law.css', 'Orbit-Class/css/look.css']) await page.addStyleTag({ content: readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8') });
    const got = await page.evaluate(() => {
      const cs = (s, p) => getComputedStyle(document.querySelector(s), p);
      return { route: cs('.ot-tl-route').display, bar: cs('.nv-topic i').display, cover: cs('.lw-cover-art').boxShadow, cd: cs('.cx-cd', '::before').display, cdBg: cs('.cx-cd').backgroundColor };
    });
    assert.equal(got.route, 'none', 'a trip is two names, no track');
    assert.equal(got.bar, 'none', 'no colour bar on a topic');
    assert.equal(got.cover, 'none', 'no band on a cover');
    assert.equal(got.cd, 'none', 'no band on a countdown');
    assert.notEqual(got.cdBg, 'rgba(0, 0, 0, 0)', 'a countdown is a solid block');
  } finally {
    await browser.close();
  }
});
