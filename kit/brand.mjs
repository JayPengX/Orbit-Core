// The brand: one family, Orbit, and its apps: one source for the names, the
// colours, the lines that describe them and the marks (SVG strings). The kit
// reads it (APPS, the Pass's app list, the loading screen); brand/generate.mjs
// draws every icon and share card from it. Every app's icon is a planet with
// its ring and a moon, the app's symbol on the planet.
//
// `id` stays what the apps and the pass store under (stock, match,
// vocab…); only the names and looks are the brand's.

import { SITE, HOME, onDomain, TRIAL_ROOT } from './domain.mjs';

// Jay's tools beside the family, on his homepage (not Orbit apps: no notices, no Pass sheet of
// their own), by the address their icon is at. Absolute: the admin panel is on a host of its own
// (admin.<domain>), where /apply/… is nothing (大學選系's icon was a broken picture, 12-10).
export const SIDE_APPS = { apply: { zh: '大學選系', icon: `${HOME}/apply/favicon.svg` } };

export const GOLD = '#f5c451';
export const FAMILY = { name: 'Orbit', from: '#312e81', to: '#020617', ink: '#1e1b4b', accent: '#a5b4fc', tag: { zh: '每天用得到的 App，一個 Orbit Pass', en: 'Everyday apps, one Orbit Pass' } };

// repo: the GitHub repo (and Pages path) each app lives at.
// In the order the family shows its apps everywhere (Pass, family page,
// milestones, medals, help): the everyday ones first: Sports, Transit,
// Weather, Class, Money, News; then Words, Beats, Law; Securities, the
// play-money game, last (Jay 2026-10-27; News, new 2026-11-10, with the
// everyday ones). APP_ORDER is that order; anything listing
// the apps follows it.
export const BRANDS = {
  match: { name: 'Orbit Sports', short: 'Sports', repo: 'Orbit-Sports', slug: 'sports', from: '#fdba74', to: '#9a3412', ink: '#c2410c', color: '#ea580c', paint: ['#fdba74', '#f97316', '#9a3412'], spot: '#fff', pitch: { zh: '每場比賽，即時比分', en: 'Every game, live' }, role: { zh: '賽程與比分', en: 'Scores and schedules' }, tag: { zh: '所有運動的賽程、比分與數據', en: 'Every sport, every match, every stat' } },
  transit: { name: 'Orbit Transit', short: 'Transit', repo: 'Orbit-Transit', slug: 'transit', from: '#6ee7b7', to: '#064e3b', ink: '#047857', color: '#10b981', paint: ['#86efac', '#16a34a', '#14532d'], spot: '#fde047', pitch: { zh: '公車、火車、YouBike', en: 'Bus, train and bike' }, role: { zh: '大眾運輸', en: 'Public transport' }, tag: { zh: '全台公車、火車、捷運與 YouBike，一次規劃', en: 'Buses, trains, metros and bikes across Taiwan' } },
  weather: { name: 'Orbit Weather', short: 'Weather', repo: 'Orbit-Weather', slug: 'weather', from: '#a5b4fc', to: '#312e81', ink: '#4338ca', color: '#6366f1', paint: ['#93c5fd', '#2563eb', '#1e3a8a'], spot: '#fcd34d', pitch: { zh: '一個答案的天氣', en: 'One clear forecast' }, role: { zh: '天氣', en: 'Weather' }, tag: { zh: '一個答案的天氣：降雨、紫外線、空氣，跟著你的行程', en: 'One clear forecast for wherever you’ll be' } },
  orbit: { name: 'Orbit Class', short: 'Class', repo: 'Orbit-Class', slug: 'class', from: '#7dd3fc', to: '#0c4a6e', ink: '#0369a1', color: '#0ea5e9', paint: ['#67e8f9', '#0891b2', '#164e63'], spot: '#fde047', pitch: { zh: '今天的課，一眼看懂', en: 'Today’s classes at a glance' }, role: { zh: '課表', en: 'Class schedule' }, tag: { zh: '即時課表：現在、下一節與倒數', en: 'Your class schedule, live' } },
  money: { name: 'Orbit Money', short: 'Money', repo: 'Orbit-Money', slug: 'money', from: '#fde047', to: '#713f12', ink: '#a16207', color: '#ca8a04', paint: ['#facc15', '#ca8a04', '#713f12'], spot: GOLD, pitch: { zh: '每一筆，記得清楚', en: 'Every dollar, in its place' }, role: { zh: '記帳', en: 'Money tracker' }, tag: { zh: '記帳：月曆一眼看每天花多少，帳戶、悠遊卡、信用卡一起算，收據拍一下就記好', en: 'Your spending by day, every account and card, any receipt snapped in' } },
  news: { name: 'Orbit News', short: 'News', repo: 'Orbit-News', slug: 'news', from: '#c4b5fd', to: '#3b0764', ink: '#6d28d9', color: '#7c3aed', paint: ['#a78bfa', '#7c3aed', '#3b0764'], spot: GOLD, pitch: { zh: '同一則新聞，各家怎麼報', en: 'One story, every side' }, role: { zh: '新聞', en: 'News' }, tag: { zh: '同一則新聞，偏綠、偏藍、中間的媒體各怎麼報，誰沒報一眼就知道', en: 'Each story as outlets of every side tell it, and who left it out' } },
  vocab: { name: 'Orbit Words', short: 'Words', repo: 'Orbit-Words', slug: 'words', from: '#f9a8d4', to: '#831843', ink: '#be185d', color: '#db2777', paint: ['#fda4af', '#e11d48', '#881337'], spot: '#fde047', pitch: { zh: '背得住的英文單字', en: 'Words that stay' }, role: { zh: '英文單字', en: 'English words' }, tag: { zh: '背得住的英文單字：大考 6000 字，真人發音', en: 'English words that stay with you' } },
  beats: { name: 'Orbit Beats', short: 'Beats', repo: 'Orbit-Beats', slug: 'beats', from: '#f0abfc', to: '#701a75', ink: '#a21caf', color: '#c026d3', paint: ['#f0abfc', '#c026d3', '#581c87'], spot: '#fde047', pitch: { zh: '做出你的節拍', en: 'Make your own beats' }, role: { zh: '節拍作曲', en: 'Beat maker' }, tag: { zh: '把你的節拍片段，排成一首首新歌', en: 'Your beat pieces, arranged into new songs' } },
  law: { name: 'Orbit Law', short: 'Law', repo: 'Orbit-Law', slug: 'law', from: '#a5b4fc', to: '#1e1b4b', ink: '#4338ca', color: '#4f46e5', paint: ['#6366f1', '#3730a3', '#1e1b4b'], spot: '#fcd34d', pitch: { zh: '法規、裁判、立法', en: 'Laws, rulings, bills' }, role: { zh: '法規與法案', en: 'Laws and bills' }, tag: { zh: '台灣的法規，每個條號都能點；立法院的法案，走到哪一步一眼就懂。', en: 'Taiwan\'s laws with linked references, and bills in the Legislative Yuan by stage' } },
  stock: { name: 'Orbit Securities', short: 'Securities', repo: 'Orbit-Securities', slug: 'securities', from: '#2dd4bf', to: '#0f3d5c', ink: '#0f766e', color: '#0d9488', paint: ['#5eead4', '#0d9488', '#134e4a'], spot: '#fde047', pitch: { zh: '全球股市，模擬投資', en: 'Invest worldwide, risk-free' }, role: { zh: '投資與理財', en: 'Invest and grow' }, tag: { zh: '全球股市模擬投資：真實報價、換匯與融資', en: 'Invest in markets worldwide with play money' } }
};
export const APP_ORDER = Object.keys(BRANDS);
export const SITE_URL = SITE;
// An app's folder: /<slug>/ on the family's domain, /<repo>/ in a local
// preview (tools/preview.mjs serves each repo at its own folder). pathOf: as
// the page it runs on has it.
export const repoPathOf = id => (BRANDS[id] ? `/${BRANDS[id].repo}/` : '/');
export const shortPathOf = id => (BRANDS[id] ? `/${BRANDS[id].slug}/` : '/');
// Only the separately built development kit uses the alternate app folders.
// Only reviewed builds can run with a Pass. A wallet value is never a URL.
export const BUILDS = Object.freeze({ 'design/orbit-ui': '/__dev', 'development': TRIAL_ROOT });
// One shared 開發版 (Jay 12-26: "留一台共用"): any branch, deployed by hand (development.yml, Run workflow:
// the branch and its name), takes the place of the one before. The setting shows the name it was given
// (release.json `name`) in both languages, never a round number; this one when it was given none.
// ('development' above and in release.json `branch` is only the build's inner id; the branch is `git`.)
export const TRIAL = Object.freeze({ zh: '開發版', en: 'Development' });
// 開發版 comes in rounds, numbered (#1, #2, …): one batch of experiments, from its first push ahead of
// main until it is merged (Jay 12-18: "name out development or serialize it"). The Pass's switch
// (devBuild) keeps the round it was turned on for, `development#7`; once that round is merged or a new
// one starts, the choice does nothing (the device and the Pass go back to 穩定版) and the next round
// is turned on afresh. → { on, round }; anything else, a bare 'development' of an older kit included, is off.
export const buildChoice = value => {
  const m = /^development#([1-9][0-9]{0,5})$/.exec(typeof value === 'string' ? value : '');
  return m ? { on: true, round: Number(m[1]) } : { on: false, round: 0 };
};
export const buildRoot = path => Object.values(BUILDS).findLast(base => path?.startsWith(base + '/')) || '';
const currentRoot = buildRoot(globalThis.location?.pathname);
export const pathOf = id => currentRoot + (onDomain ? shortPathOf(id) : repoPathOf(id));
// Where an app lives, for its links shared outside (a QR code, a share card, a notice).
export const homeOf = id => `${SITE_URL}${shortPathOf(id)}`;
// The apps' folders on orbit.<domain>, by their short name. (The showcase is
// on the bare domain: site.js.)
export const SHORT = Object.fromEntries(Object.values(BRANDS).map(b => [b.slug, b.repo]));

// The Orbit Pass: the account, in every app's top-right.
export const PASS = { name: 'Orbit Pass', short: 'Pass', from: '#334155', to: '#020617', ink: '#0f172a', paint: ['#64748b', '#1e293b', '#020617'], spot: GOLD, pitch: { zh: '一組通行碼，所有 App', en: 'One pass, every app' }, tag: { zh: '一組通行碼，所有 App 共用', en: 'One pass for every app' } };

// Each app's symbol in a 128×128 box, drawn in `c` (white on the icons),
// its second colour `a` (the app's `spot`) where it has one, `d` the app's
// own deep colour (a bus's windows).
export const GLYPHS = {
  // A rising line and its arrow, a turn on it lit.
  stock: (c, a = GOLD) => `<path d="M18 98 L48 66 L70 82 L104 44" fill="none" stroke="${c}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M78 40 L108 38 L106 68" fill="none" stroke="${c}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="66" r="9" fill="${a}"/>`,
  // The day's timetable: a page with its top bar, the period now lit.
  orbit: (c, a = GOLD) => `<rect x="20" y="18" width="88" height="94" rx="18" fill="none" stroke="${c}" stroke-width="11"/><path d="M20 44 H108" stroke="${c}" stroke-width="11"/><path d="M42 12 V26 M86 12 V26" stroke="${c}" stroke-width="11" stroke-linecap="round"/><rect x="36" y="58" width="56" height="16" rx="8" fill="${a}"/><path d="M42 92 H74" stroke="${c}" stroke-width="10" stroke-linecap="round"/>`,
  // The sun behind a cloud.
  weather: (c, a = GOLD) => `<circle cx="80" cy="44" r="24" fill="${a}"/><path d="M30 102 H88 A20 20 0 0 0 88 62 A28 28 0 0 0 36 64 A19 19 0 0 0 30 102 Z" fill="${c}"/>`,
  // A bus, from the front, its lights on.
  transit: (c, a = GOLD, d = '#14532d') => `<rect x="26" y="14" width="76" height="86" rx="20" fill="${c}"/><rect x="38" y="28" width="52" height="30" rx="7" fill="${d}"/><circle cx="45" cy="80" r="7" fill="${a}"/><circle cx="83" cy="80" r="7" fill="${a}"/><path d="M42 100 V112 M86 100 V112" stroke="${c}" stroke-width="12" stroke-linecap="round"/>`,
  // A ball and its seams.
  match: c => `<circle cx="64" cy="64" r="44" fill="none" stroke="${c}" stroke-width="11"/><path d="M64 20 V108 M20 64 H108" stroke="${c}" stroke-width="9"/><path d="M33 33 C48 48 48 80 33 95 M95 33 C80 48 80 80 95 95" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`,
  // An open book, a bookmark in it.
  vocab: (c, a = GOLD) => `<path d="M64 36 C52 26 32 24 14 28 V100 C32 96 52 98 64 108 C76 98 96 96 114 100 V28 C96 24 76 26 64 36 Z" fill="none" stroke="${c}" stroke-width="11" stroke-linejoin="round"/><path d="M64 36 V106" stroke="${c}" stroke-width="11" stroke-linecap="round"/><path d="M82 30 V62 L90 55 L98 62 V27" fill="${a}"/>`,
  // A waveform: five bars, the middle one tallest, a beat lit on it.
  beats: (c, a = GOLD) => `<path d="M22 52 V76 M43 36 V92 M64 18 V110 M85 36 V92 M106 52 V76" stroke="${c}" stroke-width="13" stroke-linecap="round"/><circle cx="64" cy="64" r="10" fill="${a}"/>`,
  // A pair of scales: a post, a beam, two gold pans.
  law: (c, a = GOLD) => `<path d="M64 20 V102 M42 108 H86 M26 34 H102" fill="none" stroke="${c}" stroke-width="11" stroke-linecap="round"/><circle cx="64" cy="22" r="8" fill="${c}"/><path d="M26 34 L12 70 M26 34 L40 70 M102 34 L88 70 M102 34 L116 70" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/><path d="M10 70 A16 16 0 0 0 42 70 Z M86 70 A16 16 0 0 0 118 70 Z" fill="${a}" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>`,
  // A folded paper, its headline lit.
  news: (c, a = GOLD) => `<rect x="16" y="20" width="80" height="88" rx="14" fill="none" stroke="${c}" stroke-width="11"/><path d="M96 44 H104 A8 8 0 0 1 112 52 V94 A14 14 0 0 1 98 108 H82" fill="none" stroke="${c}" stroke-width="11" stroke-linejoin="round"/><rect x="32" y="38" width="48" height="20" rx="7" fill="${a}"/><path d="M33 76 H79 M33 92 H63" stroke="${c}" stroke-width="10" stroke-linecap="round"/>`,
  // A wallet, its clasp lit.
  money: (c, a = GOLD) => `<path d="M30 34 L82 16 L90 34" fill="none" stroke="${c}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/><rect x="14" y="34" width="100" height="72" rx="18" fill="none" stroke="${c}" stroke-width="11"/><rect x="70" y="56" width="44" height="28" rx="12" fill="${c}"/><circle cx="88" cy="70" r="7" fill="${a}"/>`,
  // The pass: a card with its chip.
  pass: (c, a = GOLD) => `<rect x="12" y="28" width="104" height="72" rx="14" fill="none" stroke="${c}" stroke-width="11"/><rect x="28" y="48" width="26" height="20" rx="5" fill="${a}"/><path d="M28 82 H76" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`
};

const of = id => (id === 'pass' ? PASS : BRANDS[id]);
// The app's colour, bright at the top to deep at the foot, lit from the top left.
const bg = (id, a, { shape }) => {
  const r = shape === 'rounded' ? 116 : 0;
  const [hi, mid, lo] = a.paint || [a.from, a.ink, a.to];
  return `<defs><linearGradient id="${id}-bg" x1="0.15" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient><radialGradient id="${id}-hl" cx="0.2" cy="0.05" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><filter id="${id}-sh" filterUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.3"/></filter></defs><rect width="512" height="512" rx="${r}" fill="url(#${id}-bg)"/><rect width="512" height="512" rx="${r}" fill="url(#${id}-hl)"/>`;
};
// The family's sign behind every symbol (Jay 2026-11-14, with Orbit's own
// mark: ten moons): the ten apps as moons in a ring, this app's moon lit at
// its place in the family's order, the others faint. The symbol itself big
// and white inside it, so it reads at a home screen's size. Inside `s` (1
// full size, less for a maskable icon's safe zone), centred on 256.
// (crisp: the glyph's shadow drawn as a dark copy under it, not an SVG filter:
// Safari draws a filtered part of an <img>'s SVG at one pixel a point, the
// glyph blurred on an iPhone at every size in a page. Jay 2026-11-14.)
const ringArc = (r, a0, a1) => {
  const p = d => [256 + r * Math.cos((d * Math.PI) / 180), 256 + r * Math.sin((d * Math.PI) / 180)].map(n => n.toFixed(2)).join(' ');
  return `M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}`;
};
const GLYPH_SCALE = 2;
const glyphAt = g => `<g transform="translate(${256 - 64 * GLYPH_SCALE} ${256 - 64 * GLYPH_SCALE}) scale(${GLYPH_SCALE})">${g}</g>`;
const moonRing = id => {
  const n = APP_ORDER.length;
  const step = 360 / n;
  const at = APP_ORDER.indexOf(id);
  return APP_ORDER.map((_, j) => `<path d="${ringArc(196, -90 + j * step + 11, -90 + (j + 1) * step - 11)}" fill="none" stroke="#fff" stroke-opacity="${j === at ? 1 : 0.28}" stroke-width="26" stroke-linecap="round"/>`).join('');
};
const orbitFace = (id, a, s, crisp = false) => `<g transform="translate(${256 - 256 * s} ${256 - 256 * s}) scale(${s})">${moonRing(id)}${crisp ? `<g transform="translate(0 6)" opacity="0.18">${glyphAt(GLYPHS[id]('#000', '#000', '#000'))}</g>${glyphAt(GLYPHS[id]('#fff', a.spot, a.paint?.[1]))}` : `<g filter="url(#${id}-sh)">${glyphAt(GLYPHS[id]('#fff', a.spot, a.paint?.[1]))}</g>`}</g>`;

// An app's icon (512×512). shape: 'rounded' (a favicon, a picture in a
// page), 'square' (a home-screen icon: the phone rounds it) or 'maskable'
// (Android's adaptive icon: the sign inside the middle 80%).
// crisp: for an icon drawn in a page (no SVG filter; see orbitFace).
export function appIcon(id, { shape = 'rounded', crisp = false } = {}) {
  const a = of(id);
  const s = shape === 'maskable' ? 0.8 : 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${bg(id, a, { shape })}${orbitFace(id, a, s, crisp)}</svg>`;
}

// Orbit's own mark (2026-11-14; Jay picked it over three others, the old
// pale planet being "ugly and weak"): every app as a moon in its own colour,
// all ten around one white planet: every app in one. Every Orbit icon is
// this mark in a look (LOOKS): a palette and a style, the moons in the apps'
// colours or all white (the planet gold then). An Orbit can also wear an
// app's own icon (look 'app-<id>', a one-app Orbit's default).
//   bg     the tile, bright at the top to deep at the foot
//   light  a pale tile (the planet and white moons drawn dark)
export const ORBIT_PALETTES = [
  { id: 'space', zh: '太空', en: 'Space', bg: ['#334155', '#0f172a', '#020617'] },
  { id: 'night', zh: '夜空', en: 'Night', bg: ['#4f46e5', '#2e1f86', '#0c0a33'] },
  { id: 'dusk', zh: '黃昏', en: 'Dusk', bg: ['#d946ef', '#6d28d9', '#1e1048'] },
  { id: 'ocean', zh: '海洋', en: 'Ocean', bg: ['#38bdf8', '#1d4ed8', '#0b1e4f'] },
  { id: 'aurora', zh: '極光', en: 'Aurora', bg: ['#2dd4bf', '#0f766e', '#082f3a'] },
  { id: 'sunset', zh: '夕陽', en: 'Sunset', bg: ['#fb923c', '#e11d48', '#4c0519'] },
  { id: 'forest', zh: '森林', en: 'Forest', bg: ['#4ade80', '#15803d', '#052e16'] },
  { id: 'rose', zh: '玫瑰', en: 'Rose', bg: ['#f9a8d4', '#db2777', '#500724'] },
  { id: 'gold', zh: '金色', en: 'Gold', bg: ['#fde047', '#ca8a04', '#422006'] },
  { id: 'sky', zh: '晴空', en: 'Sky', bg: ['#bae6fd', '#3b82f6', '#1e3a8a'] },
  { id: 'black', zh: '純黑', en: 'Black', bg: ['#27272a', '#0a0a0a', '#000000'] },
  { id: 'light', zh: '純白', en: 'White', bg: ['#ffffff', '#f4f4f8', '#e4e4ee'], light: true }
];
const PAL = Object.fromEntries(ORBIT_PALETTES.map(p => [p.id, p]));
// Every look an Orbit can wear, in the order setup shows them: coloured
// moons in each palette, white moons in each, then each app's own icon.
export const LOOKS = [...ORBIT_PALETTES.map(p => p.id), ...ORBIT_PALETTES.map(p => `${p.id}-white`), ...APP_ORDER.map(id => `app-${id}`)];
export const DEFAULT_LOOK = 'space';
export const isLook = look => LOOKS.includes(look);
// A look's own app ('app-match' → 'match'), or null.
export const lookApp = look => (/^app-/.test(look || '') && BRANDS[look.slice(4)] ? look.slice(4) : null);
const palOf = look => PAL[String(look).replace(/-white$/, '')] || PAL[DEFAULT_LOOK];
// What a look is called (setup's label for it).
export function lookName(look, lang = 'zh') {
  const app = lookApp(look);
  if (app) return BRANDS[app].short;
  return palOf(look)[lang === 'en' ? 'en' : 'zh'];
}
// The colour behind a look (an Orbit's loading screen, setup's preview).
export const lookColor = look => (lookApp(look) ? BRANDS[lookApp(look)].color : palOf(look).bg[1]);

const C0 = 256;
const MOON = { r: 150, width: 46, gap: 10 };
// The mark alone, inside 512×512 (scale s about the middle; ids prefixed `k`).
function orbitMarkOf(p, white, k, s = 1) {
  const n = APP_ORDER.length;
  const step = 360 / n;
  const ink = p.light ? '#1e1b4b' : '#fff';
  const moons = APP_ORDER.map((id, i) => {
    const c = white ? ink : BRANDS[id].paint?.[1] || BRANDS[id].color;
    return `<path d="${ringArc(MOON.r, -90 + i * step + MOON.gap, -90 + (i + 1) * step - MOON.gap)}" fill="none" stroke="${c}" stroke-width="${MOON.width}" stroke-linecap="round"/>`;
  }).join('');
  // (The planet lit a little from the top left; gold among white moons.)
  const [hi, lo] = white ? ['#fde68a', '#f5b83d'] : p.light ? ['#4338ca', '#1e1b4b'] : ['#ffffff', '#dfe3ee'];
  const planet = `<defs><radialGradient id="${k}-pl" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></radialGradient></defs><circle cx="${C0}" cy="${C0}" r="72" fill="url(#${k}-pl)"/>`;
  const body = moons + planet;
  return s === 1 ? body : `<g transform="translate(${C0 - C0 * s} ${C0 - C0 * s}) scale(${s})">${body}</g>`;
}
// An Orbit's icon (512×512) in a look. shape: 'rounded' (in a page, a
// favicon), 'square' (a home-screen icon: the phone rounds it) or 'maskable'
// (Android's adaptive icon: the mark inside the middle 80%). plain: the mark
// with no tile.
export function orbitIcon(look = DEFAULT_LOOK, { shape = 'rounded', plain = false } = {}) {
  const app = lookApp(look);
  if (app) return appIcon(app, { shape, crisp: true });
  const white = /-white$/.test(look);
  const p = palOf(look);
  const k = `ob-${p.id}${white ? '-w' : ''}-${shape[0]}`;
  const r = shape === 'rounded' ? 116 : 0;
  const tile = plain
    ? ''
    : `<defs><linearGradient id="${k}-bg" x1="0.1" y1="0" x2="0.7" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="0.5" stop-color="${p.bg[1]}"/><stop offset="1" stop-color="${p.bg[2]}"/></linearGradient><radialGradient id="${k}-hl" cx="0.18" cy="0.04" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="${p.light ? 0 : 0.2}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" rx="${r}" fill="url(#${k}-bg)"/><rect width="512" height="512" rx="${r}" fill="url(#${k}-hl)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${tile}${orbitMarkOf(p, white, k, shape === 'maskable' ? 0.8 : 1)}</svg>`;
}

// The family's own mark: Orbit's, in its first look.
export function familyMark({ shape = 'rounded', plain = false } = {}) {
  return orbitIcon(DEFAULT_LOOK, { shape, plain });
}

// The developer settings (the admin panel's 開發): how fast live data is
// read again, by the apps and by the sports proxy, and the switches. Kept
// on the Worker (POST /eco admin 'config-set', GET /config for everyone);
// each app and the proxy read them, a missing or bad value its default.
//
// The defaults chase the sources' own speed, the worst case cut too: ESPN
// changes a live game about every 10 seconds and asking past its CDN gains
// nothing (2026-10-11: live games polled each second, plain and cache-busted,
// the plain one at most a second behind), so what's ours is kept small:
// the proxy 2 s, the phone 2 s, an open game read every 3 s (at most ~5 s
// behind ESPN). F1's feed is a fresh connection each read: every 4 s.
export const DEV = {
  proxyLive: { def: 2, min: 0, max: 60, unit: 's', group: 'proxy', zh: '代理保留即時資料', en: 'Proxy keeps live data', note: '越短越即時；0 = 跟著來源（ESPN 說可以保留多久的一半，2–5 秒）' },
  proxyFinalH: { def: 24, min: 1, max: 72, unit: 'h', group: 'proxy', zh: '代理保留已結束的比賽', en: 'Proxy keeps a game over', note: '比賽結束、整天都結束後，第一個人讀到就給所有人用這麼久' },
  sportsGame: { def: 3, min: 2, max: 120, unit: 's', group: 'sports', zh: '比賽頁重新讀取', en: 'Game sheet refresh', note: 'Orbit Sports 打開一場進行中的比賽時' },
  sportsList: { def: 5, min: 3, max: 120, unit: 's', group: 'sports', zh: '列表重新讀取', en: 'Lists refresh', note: '首頁、轉播、追蹤有比賽進行中時' },
  f1Feed: { def: 10, min: 4, max: 120, unit: 's', group: 'f1', zh: 'F1 即時計時（全 App）', en: 'F1 live timing, app-wide', note: '首頁卡片和誰在場上' },
  f1Board: { def: 4, min: 2, max: 60, unit: 's', group: 'f1', zh: 'F1 即時看板', en: 'F1 live board', note: '賽事頁打開進行中的一節（F1 的來源每 4 秒一次）' },
  f1Laps: { def: 15, min: 5, max: 120, unit: 's', group: 'f1', zh: 'F1 每圈資料', en: 'F1 laps', note: '數據的車手比較與圈速' },
  // Orbit Transit (TDX, measured 2026-10-11 by its own update times): bus
  // arrivals and the metro's board change every 30 s, trains' every 20-30,
  // YouBike every 60. Kept a third of that on the Worker, read as often.
  tdxLive: { def: 15, min: 5, max: 60, unit: 's', group: 'transit', zh: 'Worker 保留即時交通資料', en: 'Worker keeps live TDX', note: '公車到站、捷運與台鐵看板（TDX 每 30 秒更新）' },
  tdxBike: { def: 30, min: 10, max: 120, unit: 's', group: 'transit', zh: 'Worker 保留 YouBike', en: 'Worker keeps YouBike', note: 'TDX 每 60 秒更新' },
  transitLive: { def: 20, min: 5, max: 120, unit: 's', group: 'transit', zh: '交通卡片重新讀取', en: 'Transit cards refresh', note: '公車、捷運、台鐵、行程中（資料每 30 秒更新）' },
  transitBike: { def: 60, min: 15, max: 300, unit: 's', group: 'transit', zh: 'YouBike 重新讀取', en: 'YouBike refresh', note: '地圖上附近的車位（資料每 60 秒更新）' },
  // capacity.js: the live refreshes above slowed together when the people
  // expected in 30 days would run past Cloudflare's $5 plan (checked every
  // 6 hours); the numbers above stay the owner's own, the floor.
  autoScale: { def: false, group: 'scale', zh: '依人數自動調整', en: 'Scale with people', note: '人數預估會超過 Cloudflare 的額度時，上面的即時更新一起放慢（每 6 小時檢查）；有空間就回到上面的設定' },
  // Orbit, every app in one (kit/suite.mjs): offered in the separate apps at a hop to another app.
  // Set by the Worker, never in 設定 (no group shown there): whether the Pass's
  // recovery email can mail anyone (pass-mail.js; worker.js devBody).
  passMail: { def: false, group: 'worker', zh: '救援信箱能寄信', en: 'Recovery email can send' },
  // Orbit Passes anyone makes for themselves in an app (eco.js ecoCreate), everyone together a Taiwan day; 0 closes it.
  passNewDay: { def: 200, min: 0, max: 5000, unit: '個', group: 'pass', zh: '每天可自己建立的 Orbit Pass', en: 'Orbit Passes people can make a day', note: '在 App 的登入畫面自己建立，是基本等級（沒有 AI）；0 = 不開放' },
  // Orbit's mails a day, everyone together (pass-mail.js): codes to new
  // addresses stop at 60% of it, recovery's go on to 95% (Resend free: 100 a
  // day, mail.js stops at 90; the owner's alerts need a few).
  mailDay: { def: 80, min: 0, max: 50000, unit: '封', group: 'pass', zh: '每天寄信上限', en: 'Mails a day', note: '驗證碼和通知一起算；新信箱用到 60% 就停，找回帳戶留到 95%。照寄信服務的方案設（Resend 免費每天 100，留一些給管理通知）' },
  mirror: { def: true, group: 'data', zh: '使用每晚的資料副本', en: 'Use the nightly copies', note: '關掉：所有 App 都直接問代理（除錯用）' },
  // Orbit's AI in one mechanism (Jay 12-28: "好好整理所有的限制重新訂一個新的…有些是個人有些是共用"):
  // a person's own taps take their points (ai-allow.js), shared work never does; every AI call,
  // both kinds, counts toward one day's money (ai-day.js). Three groups below:
  // - aiMoney: the whole family's AI a Taiwan day, in NT$ (by each call's tokens at its model's
  //   price, as the AI 錢包 counts them); reached, taps say so and shared work shows the original.
  aiMoneyDay: { def: 30, min: 0, max: 3000, unit: 'NT$', group: 'aiMoney', zh: '全站 AI 每天花費上限', en: 'All AI a day, at most', note: '個人提問和共用工作加起來；到了就停到明天（個人提問說今天全站 AI 用完了，共用的先顯示原文）；0 = 全部暫停' },
  // - aiShared: work done once for everyone (never a person's points, never needs points to start):
  //   each a safety ceiling of calls a day that normal use never meets; 0 pauses it.
  aiNewsEdit: { def: 500, min: 0, max: 5000, unit: '次', group: 'aiShared', ai: ['news-edit'], zh: '新聞 AI 編輯（News）', en: 'News AI editor', note: '有人打開 News 時，把新的和長大的新聞寫成標題和重點，每則只寫一次；保險上限，平常用不到；0 = 暫停' },
  aiClassNews: { def: 200, min: 0, max: 3000, unit: '次', group: 'aiShared', ai: ['class-news'], zh: '學校公告（Class）', en: 'School notices', note: '每小時只寫新公告，同一所學校大家共用；保險上限；0 = 暫停' },
  aiLawWeekly: { def: 50, min: 0, max: 1000, unit: '次', group: 'aiShared', ai: ['law-weekly'], zh: '法案週報（Law）', en: 'Bills weekly', note: '每週建置時寫一次；保險上限；0 = 暫停' },
  aiSecurities: { def: 300, min: 0, max: 3000, unit: '次', group: 'aiShared', ai: ['sec-filing'], zh: '重大訊息白話（Securities）', en: 'Filings in plain words', note: '同一則重大訊息寫好大家共用，不扣點數；保險上限；0 = 暫停' },
  // - aiApps: each app's own AI taps (a person's points pay for them): on or off.
  aiClassPhoto: { def: true, group: 'aiApps', ai: ['gemini'], zh: '課表照片匯入（Class）', en: 'Class photo import' },
  aiClassEdit: { def: true, group: 'aiApps', ai: ['nl-edit'], zh: '課表 AI 修改（Class）', en: 'Class AI edit' },
  aiClassAsk: { def: true, group: 'aiApps', ai: ['class-ask'], zh: '問課表（Class）', en: 'Ask your timetable' },
  aiLaw: { def: true, group: 'aiApps', ai: ['law-ask', 'law-chat'], zh: '法律 AI（Law）', en: 'Law AI', note: '白話解釋、問法律' },
  aiLawDoc: { def: true, group: 'aiApps', ai: ['law-doc-read'], zh: '附上文件（Law）', en: 'Law documents' },
  aiMoneyRead: { def: true, group: 'aiApps', ai: ['money-read'], zh: '拍照記帳（Money）', en: 'Money photo entries' },
  aiMoneyMore: { def: true, group: 'aiApps', ai: ['money-say', 'money-ask', 'money-sort'], zh: '記帳 AI（Money）', en: 'Money AI', note: '用說的記帳、問我的帳、幫我分' },
  aiWords: { def: true, group: 'aiApps', ai: ['words-check', 'words-photo', 'words-chat'], zh: '單字 AI（Words）', en: 'Words AI', note: '檢查句子、拍照、用新字聊天' },
  aiSports: { def: true, group: 'aiApps', ai: ['sports-ask'], zh: '比賽 AI（Sports）', en: 'Sports AI', note: '問比賽' },
  aiTransit: { def: true, group: 'aiApps', ai: ['transit-say'], zh: '交通 AI（Transit）', en: 'Transit AI', note: '用說的查路線' },
  aiWeather: { def: true, group: 'aiApps', ai: ['weather-ask'], zh: '天氣 AI（Weather）', en: 'Weather AI', note: '問天氣（程式讀不懂時）' },
  aiBeats: { def: true, group: 'aiApps', ai: ['beats-say'], zh: '節奏 AI（Beats）', en: 'Beats AI', note: '用說的做節奏（程式讀不懂時）' },
  aiApply: { def: true, group: 'aiApps', ai: ['apply-grade', 'apply-ask'], zh: '大學選系 AI', en: 'Apply AI', note: '非選擇題批改、升學顧問' },
  aiFamily: { def: true, group: 'aiApps', ai: ['showcase-ask'], zh: '全家 AI', en: 'Family AI', note: 'Showcase 問答' },
  aiMail: { def: true, group: 'aiApps', ai: ['mail-write'], zh: '信箱 AI', en: 'Mailbox AI', note: '信箱裡的 AI 寫信、回信（只有管理員）' }
};
export const DEV_GROUPS = { proxy: '代理（sports-proxy）', sports: 'Orbit Sports', f1: 'F1', transit: 'Orbit Transit（TDX）', scale: '容量', data: '資料', orbit: 'Orbit（全部 App 合一）', pass: 'Orbit Pass', aiMoney: 'AI 全站花費上限', aiShared: 'AI 共用功能保險上限（不扣個人點數）', aiApps: 'AI 各 App 開關（扣個人點數）' };
// The setting that caps a Gemini feature ('law-chat' → 'aiLaw').
// …and what it lets through a day as a number: an app's taps on (Infinity) or off (0), a shared
// feature's ceiling ('law-chat', its setting's value as saved or the default).
export const capOf = (v, def) => (typeof def === 'boolean' ? ((typeof v === 'boolean' ? v : def) ? Infinity : 0) : Number.isFinite(v) ? v : def);
export const aiSettingOf = feature => Object.keys(DEV).find(k => DEV[k].ai?.includes(feature)) || null;

// Settings as stored: each known key, in range, else its default.
export function cleanDev(x = {}) {
  const out = {};
  for (const [k, s] of Object.entries(DEV)) {
    const v = x?.[k];
    if (typeof s.def === 'boolean') out[k] = typeof v === 'boolean' ? v : s.def;
    else {
      const n = Number(v);
      out[k] = Number.isFinite(n) && v !== '' && v != null ? Math.min(s.max, Math.max(s.min, Math.round(n))) : s.def;
    }
  }
  return out;
}


// Each app's colour as orbit.css sets it under <html data-app="id"> (the
// block between app-colours markers; tools/accent-css.mjs writes it): the
// brand colour in light, halfway to its lighter `from` in dark. At no
// specificity, so an app's own :root { --q-accent } still wins.
// Orbit 2 (Jay 12-21, "calm premium"): each app's colour tuned in OKLCH to one
// lightness (light 0.56, dark 0.655, deep enough for white words; Money's amber a step up so it stays amber),
// so the apps sit together; the brand colour stays the icon's.
const UI_ACCENT = {
  match: ['#bd4d00', '#de6b30'],
  transit: ['#038a5a', '#00ab71'],
  weather: ['#5569d1', '#7087f1'],
  orbit: ['#037eaf', '#049cd8'],
  money: ['#bb7e05', '#e39a02'],
  news: ['#7d5cc7', '#9979e7'],
  vocab: ['#b84379', '#d96196'],
  beats: ['#9e4eab', '#bd6bca'],
  law: ['#3d70d1', '#588df1'],
  stock: ['#04877c', '#0ba79a']
};
const mix = (a, b) => `#${[1, 3, 5].map(i => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0')).join('')}`;
export const accentOf = (id, dark = false) => UI_ACCENT[id]?.[dark ? 1 : 0] || (dark ? mix(BRANDS[id].color || BRANDS[id].ink, BRANDS[id].from) : BRANDS[id].color || BRANDS[id].ink);
// ---- Words on colour (DESIGN.md §3) ----
// contrast(a, b): WCAG's ratio of two colours (#rgb, #rrggbb, rrggbb or
// rgb(r, g, b)). heroColors(c): a hero's start (b), its deep foot (a) and its
// words (on), so even its quiet line (the words at 88 %, QUIET) reads 4.5:1
// or better wherever it sits: always white, on the colour deepened in its own
// hue as far as it needs (below). null for what isn't a colour.
export const INK_ON = '#111318';
export const QUIET = 0.88;
export function hexOf(c) {
  const s = String(c ?? '').trim();
  let m = /^#?([0-9a-f]{3})$/i.exec(s);
  if (m) return `#${[...m[1]].map(x => x + x).join('')}`.toLowerCase();
  if ((m = /^#?([0-9a-f]{6})$/i.exec(s))) return `#${m[1]}`.toLowerCase();
  if ((m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s))) return toHex(m.slice(1, 4).map(Number));
  return null;
}
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const mixHex = (a, b, t) => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const lum = h => {
  const [r, g, b] = rgbOf(h).map(c => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const x = hexOf(a);
  const y = hexOf(b);
  if (!x || !y) return 0;
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}
const reads = (b, on) => contrast(mixHex(b, on, QUIET), b) >= 4.5;
// A well on the card (a field, a pill, a choice; orbit.css --q-hc-well): the
// foot a step toward white, as far as the quiet words still read on it. Near-
// black words take a bigger step: a darker well under dark words read 3.6:1.
const lift = (a, on, want) => {
  for (let t = want; t > 0.005; t -= 0.02) if (reads(mixHex(a, '#ffffff', t), on)) return Math.round(t * 100) / 100;
  return 0;
};
const withWell = c => ({ ...c, lift: lift(c.a, c.on, c.on === '#ffffff' ? 0.14 : 0.26) });
// OKLCH (lightness 0-1, chroma, hue in degrees) and back, for deepening a
// colour in its own hue: darker with its chroma kept, never greyed to brown.
const lin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const oklchOf = h => {
  const [r, g, b] = rgbOf(h).map(lin);
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
};
const rgbOfOklch = (L, C, H) => {
  const [A, B] = [C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)];
  const [l, m, s] = [L + 0.3963377774 * A + 0.2158037573 * B, L - 0.1055613458 * A - 0.0638541728 * B, L - 0.0894841775 * A - 1.291485548 * B].map(v => v ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam);
};
// The colour at that lightness, its chroma cut only as far as the screen can show it.
const deepen = (L, C, H) => {
  for (let c = C; c > 0.002; c *= 0.94) {
    const rgb = rgbOfOklch(L, c, H);
    if (rgb.every(v => v >= -0.5 && v <= 255.5)) return toHex(rgb);
  }
  return toHex(rgbOfOklch(L, 0, H));
};
// Words on colour (Jay 12-23: near-black words on a bright card, "hard to
// read"): always white, on the colour deepened in its own hue (OKLCH, its
// chroma kept) just far enough that even the quiet line reads; the foot a
// step deeper. Amber goes burnt orange, sky blue a true blue: never brown.
export function heroColors(color) {
  const c = hexOf(color);
  if (!c) return null;
  const [L0, C, H] = oklchOf(c);
  // (Amber and yellow lean to orange as they deepen, the way a dark gold does: straight down they go olive.)
  const warm = H > 60 && H < 115 ? Math.min(25, (H - 55) * 0.6) : 0;
  const hueAt = L => H - warm * Math.min(1, Math.max(0, (L0 - L) / 0.25));
  let b = c;
  let h = H;
  for (let L = Math.min(L0, 0.75); !reads(b, '#ffffff') && L > 0.1; L -= 0.01) b = deepen(L, C, (h = hueAt(L)));
  const [Lb, Cb] = oklchOf(b);
  return withWell({ b, a: deepen(Math.max(0, Lb - 0.07), Cb, h), on: '#ffffff' });
}
export const onColor = color => heroColors(color)?.on || '#ffffff';
// An app's hero: its own colour.
export const appHero = id => heroColors(accentOf(id));

export function accentCss() {
  const ids = Object.keys(BRANDS);
  // (The hero, and the glow drawn from it: one colour in light and dark.)
  const hero = id => {
    const { b, a, on, lift: up } = appHero(id);
    return `\n  --q-hero-b: ${b};\n  --q-hero-a: ${a};\n  --q-hero-on: ${on};\n  --q-hero-lift: ${Math.round(up * 100)}%;`;
  };
  const rules = dark => ids.map(id => `:where(:root[data-app='${id}']${dark}) {\n  --q-accent: ${accentOf(id, Boolean(dark))};${dark ? '' : hero(id)}\n}`).join('\n');
  return `${rules('')}\n@media (prefers-color-scheme: dark) {\n${rules(":not([data-theme='light'])").replace(/^/gm, '  ')}\n}\n${rules("[data-theme='dark']")}`;
}

// <html data-app="id">: the app's colour from the first paint (orbit.css).
export function withApp(html, id) {
  return html.replace(/<html\b([^>]*)>/i, (tag, attrs) => (/\sdata-app=/.test(attrs) ? tag.replace(/\sdata-app=(["'])[^"']*\1/, ` data-app="${id}"`) : `<html${attrs} data-app="${id}">`));
}

// ---- Avatars ----------------------------------------------------------------------------
//
// Orbit's avatars: little planets with faces, drawn here as SVG (never
// emoji). Each is a colour (the palette: body, shade and sky) and a feature
// (a ring, bands, craters, a moon, a storm spot or a sparkle), with a face
// that changes along the list so neighbours never look alike. The planet and
// its tilted ring are the family mark's (familyMark, above).
//
// AVATARS: { id, zh, en } for every pairing; avatarSvg(id) the drawing;
// avatarSrc(id) a data: URL for an <img> (a picture keeps each drawing's
// gradients to itself, so many on one page never clash).

const PALETTES = [
  ['indigo', '靛藍', 'Indigo', '#eef2ff', '#a5b4fc', '#4338ca', '#0b1026'],
  ['mint', '薄荷', 'Mint', '#ecfdf5', '#6ee7b7', '#047857', '#022c22'],
  ['peach', '蜜桃', 'Peach', '#fff7ed', '#fdba74', '#c2410c', '#431407'],
  ['sakura', '櫻花', 'Sakura', '#fdf2f8', '#f9a8d4', '#be185d', '#500724'],
  ['sky', '晴空', 'Sky', '#f0f9ff', '#7dd3fc', '#0369a1', '#082f49'],
  ['orchid', '蘭紫', 'Orchid', '#fdf4ff', '#f0abfc', '#a21caf', '#4a044e'],
  ['lemon', '檸檬', 'Lemon', '#fefce8', '#fde047', '#a16207', '#422006'],
  ['teal', '湖水', 'Teal', '#f0fdfa', '#5eead4', '#0f766e', '#042f2e'],
  ['coral', '珊瑚', 'Coral', '#fff1f2', '#fda4af', '#be123c', '#4c0519'],
  ['matcha', '抹茶', 'Matcha', '#f7fee7', '#bef264', '#4d7c0f', '#1a2e05'],
  ['milktea', '奶茶', 'Milk tea', '#fffbeb', '#e7c9a0', '#92400e', '#2b1406'],
  ['violet', '紫羅蘭', 'Violet', '#f5f3ff', '#c4b5fd', '#6d28d9', '#2e1065'],
  ['moon', '月白', 'Moon', '#f8fafc', '#cbd5e1', '#475569', '#020617'],
  ['ocean', '海洋', 'Ocean', '#eff6ff', '#93c5fd', '#1d4ed8', '#172554'],
  ['amber', '琥珀', 'Amber', '#fffbeb', '#fbbf24', '#b45309', '#451a03'],
  ['lava', '熔岩', 'Lava', '#fef2f2', '#fca5a5', '#b91c1c', '#1c0a0a']
].map(([id, zh, en, light, body, deep, night]) => ({ id, zh, en, light, body, deep, night }));

const FEATURES = [
  ['ring', '光環', 'ring'],
  ['bands', '條紋', 'stripes'],
  ['craters', '隕石坑', 'craters'],
  ['moon', '小衛星', 'moon'],
  ['storm', '風暴', 'storm'],
  ['spark', '星光', 'stars']
].map(([id, zh, en]) => ({ id, zh, en }));

export const AVATARS = PALETTES.flatMap((p, i) => FEATURES.map((f, j) => ({ id: `${p.id}-${f.id}`, zh: `${p.zh}${f.zh}`, en: `${p.en} ${f.en}`, p: i, f: j })));
// Who hasn't picked one (or wore one that no longer exists) wears this.
export const DEFAULT_AVATAR = AVATARS[0].id;

const INK = '#1e1b4b';
const PLANET = { x: 32, y: 33, r: 20 };

// The faces: eyes near 29, the mouth near 37.
const FACES = [
  // Smile.
  () => `<circle cx="26" cy="30" r="2.2" fill="${INK}"/><circle cx="38" cy="30" r="2.2" fill="${INK}"/><path d="M27.5 35.5q4.5 4 9 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,
  // Happy (closed eyes), blushing.
  () => `<path d="M23.5 31q2.5-3.2 5 0M35.5 31q2.5-3.2 5 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><circle cx="22.5" cy="35" r="2.4" fill="#fb7185" opacity=".45"/><circle cx="41.5" cy="35" r="2.4" fill="#fb7185" opacity=".45"/><path d="M28 35q4 4 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,
  // Grin.
  () => `<circle cx="26" cy="29.5" r="2.2" fill="${INK}"/><circle cx="38" cy="29.5" r="2.2" fill="${INK}"/><path d="M26.5 34.5h11q-1 5.5-5.5 5.5t-5.5-5.5z" fill="${INK}"/><path d="M29 38.2q3 1.6 6 0" fill="none" stroke="#fb7185" stroke-width="1.6" stroke-linecap="round"/>`,
  // Wink.
  () => `<circle cx="26" cy="30" r="2.2" fill="${INK}"/><path d="M35.5 30.5q2.5-2.4 5 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M28 35.5q4 3.6 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,
  // Wow: big bright eyes, a small round mouth.
  () => `<circle cx="26" cy="29.5" r="3" fill="${INK}"/><circle cx="38" cy="29.5" r="3" fill="${INK}"/><circle cx="27" cy="28.5" r="1" fill="#fff"/><circle cx="39" cy="28.5" r="1" fill="#fff"/><ellipse cx="32" cy="37" rx="2" ry="2.4" fill="${INK}"/>`,
  // Cool: sunglasses and a half smile.
  () => `<path d="M21.5 27.5h21v1.6h-1.4q-.4 4.4-4.6 4.4t-4.3-4.2h-.4q-.1 4.2-4.3 4.2t-4.6-4.4h-1.4z" fill="${INK}"/><path d="M24.5 29.5l2-1.4" stroke="#fff" stroke-opacity=".7" stroke-width="1.1" stroke-linecap="round"/><path d="M29 37q3.5 1.8 7-1" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,
  // Sleepy.
  () => `<path d="M23.5 30q2.5 2.6 5 0M35.5 30q2.5 2.6 5 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><ellipse cx="32" cy="36.5" rx="1.6" ry="1.2" fill="${INK}"/><path d="M44 19h4l-4 4h4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`,
  // Cheeky: a smile with its tongue out.
  () => `<circle cx="26" cy="30" r="2.2" fill="${INK}"/><circle cx="38" cy="30" r="2.2" fill="${INK}"/><path d="M27 35q5 3.4 10 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M32.4 36.6h3.4v1.6a1.7 1.7 0 0 1-3.4 0z" fill="#fb7185"/>`
];

// The features: what's drawn behind the planet, on it, and in front of it.
const FEAT = {
  ring: p => ({
    back: `<g transform="rotate(-18 32 41)"><path d="M5 41a27 7.5 0 0 1 54 0" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/></g>`,
    front: `<g transform="rotate(-18 32 41)"><path d="M5 41a27 7.5 0 0 0 54 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`,
    sky: `<circle cx="51" cy="14" r="2" fill="#fff" opacity=".8"/>`
  }),
  bands: p => ({
    on: `<path d="M10 19h44v3.4H10zM10 43h44v3.6H10zM10 49h44v2.2H10z" fill="${p.deep}" opacity=".4"/>`,
    sky: `<circle cx="12" cy="15" r="1.4" fill="#fff" opacity=".7"/><circle cx="52" cy="50" r="1.2" fill="#fff" opacity=".6"/>`
  }),
  craters: p => ({
    on: `<circle cx="20" cy="40" r="3.4" fill="${p.deep}" opacity=".34"/><circle cx="43.5" cy="41.5" r="2.4" fill="${p.deep}" opacity=".34"/><circle cx="40" cy="20" r="2" fill="${p.deep}" opacity=".24"/><circle cx="33" cy="46.5" r="1.5" fill="${p.deep}" opacity=".24"/>`,
    sky: `<circle cx="11" cy="17" r="1.3" fill="#fff" opacity=".7"/>`
  }),
  moon: p => ({
    back: `<path d="M8 22a25 9 -20 0 1 48-6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="2 2.4"/>`,
    front: `<circle cx="52" cy="13" r="5" fill="${p.light}"/><circle cx="50.6" cy="12" r="1.2" fill="${p.deep}" opacity=".3"/>`
  }),
  storm: p => ({
    on: `<ellipse cx="40" cy="43" rx="6" ry="3.2" fill="${p.deep}" opacity=".35"/><ellipse cx="40" cy="43" rx="3" ry="1.5" fill="${p.deep}" opacity=".35"/><path d="M14 23q8-3 16 0t20 0" fill="none" stroke="${p.deep}" stroke-opacity=".25" stroke-width="2.4" stroke-linecap="round"/>`,
    sky: `<circle cx="53" cy="18" r="1.3" fill="#fff" opacity=".75"/>`
  }),
  spark: () => ({
    sky: `<path d="M51 7l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5zM11 45l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#fff"/><circle cx="13" cy="14" r="1.4" fill="#fff" opacity=".8"/><circle cx="54" cy="44" r="1" fill="#fff" opacity=".7"/>`
  })
};

const svgs = new Map();
export function avatarSvg(id) {
  if (svgs.has(id)) return svgs.get(id);
  const a = AVATARS.find(x => x.id === id) || AVATARS[0];
  const p = PALETTES[a.p];
  const f = FEAT[FEATURES[a.f].id](p);
  const face = FACES[(a.p * 3 + a.f * 5) % FACES.length]();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="s" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="${p.deep}"/><stop offset="1" stop-color="${p.night}"/></radialGradient><radialGradient id="b" cx=".34" cy=".28" r=".8"><stop offset="0" stop-color="${p.light}"/><stop offset=".55" stop-color="${p.body}"/><stop offset="1" stop-color="${p.deep}" stop-opacity=".9"/></radialGradient><clipPath id="c"><circle cx="${PLANET.x}" cy="${PLANET.y}" r="${PLANET.r}"/></clipPath></defs><rect width="64" height="64" fill="url(#s)"/>${f.sky || ''}${f.back || ''}<circle cx="${PLANET.x}" cy="${PLANET.y}" r="${PLANET.r}" fill="url(#b)"/><g clip-path="url(#c)">${f.on || ''}<ellipse cx="25" cy="21" rx="6" ry="3.4" fill="#fff" opacity=".45" transform="rotate(-28 25 21)"/></g>${face}${f.front || ''}</svg>`;
  svgs.set(id, svg);
  return svg;
}
// Earned ones (orbit.mjs MILESTONES): one for each app and one for the
// family, `ms-<app>.<tier>`, a planet in the app's colours ringed in the
// tier's metal (0 none yet, 1 bronze, 2 silver, 3 gold; a bare `ms-<app>`
// is gold), the app's sign on a medal of that metal, a star for each tier.
// The medal sits inside the circle the picture is shown in (r 32), whole.
const MEDAL = { pass: { body: '#a5b4fc', deep: '#4338ca', night: '#1e1b4b' } };
const METALS = [
  ['#e2e8f0', '#94a3b8', '#475569'],
  ['#fed7aa', '#d97706', '#7c2d12'],
  ['#f8fafc', '#cbd5e1', '#64748b'],
  ['#fef3c7', '#fbbf24', '#b45309']
];
const STARS = ['M51 6l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z', 'M12 9l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z', 'M57 25l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z'];
export const MEDAL_AVATARS = ['pass', ...Object.keys(BRANDS)].map(app => ({ id: `ms-${app}`, app }));
function medalSvg(app, tier = 3) {
  const b = BRANDS[app];
  const p = MEDAL[app] || { body: b.from, deep: b.ink, night: b.to };
  const [hi, mid, lo] = METALS[tier];
  const ring = (d, o) => `<g transform="rotate(-18 32 41)"><path d="M3 41a29 8 0 0 ${d} 58 0" fill="none" stroke="url(#g)" stroke-width="3.4" stroke-linecap="round" opacity="${o}"/></g>`;
  const stars = STARS.slice(0, tier).map(d => `<path d="${d}" fill="${hi}"/>`).join('') || '<circle cx="51" cy="10" r="1.3" fill="#fff" opacity=".6"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="s" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="${p.deep}"/><stop offset="1" stop-color="${p.night}"/></radialGradient><radialGradient id="b" cx=".34" cy=".28" r=".8"><stop offset="0" stop-color="#f8fafc"/><stop offset=".5" stop-color="${p.body}"/><stop offset="1" stop-color="${p.deep}"/></radialGradient><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs><rect width="64" height="64" fill="url(#s)"/>${stars}${ring(1, 0.55)}<circle cx="${PLANET.x}" cy="${PLANET.y}" r="${PLANET.r}" fill="url(#b)"/><ellipse cx="25" cy="21" rx="6" ry="3.4" fill="#fff" opacity=".4" transform="rotate(-28 25 21)"/>${FACES[1]()}${ring(0, 1)}<circle cx="45.5" cy="45.5" r="10" fill="url(#g)" stroke="${p.night}" stroke-width="1.5"/><g transform="translate(37.8 37.8) scale(.12)">${GLYPHS[app](p.night, '#fff')}</g></svg>`;
}
const medalOf = id => {
  const [, app, tier] = /^ms-(\w+)(?:\.([0-3]))?$/.exec(id) || [];
  return app && MEDAL_AVATARS.some(m => m.app === app) ? medalSvg(app, tier == null ? 3 : Number(tier)) : null;
};
export const avatarSrc = id => `data:image/svg+xml,${encodeURIComponent(medalOf(id) || avatarSvg(id))}`;
