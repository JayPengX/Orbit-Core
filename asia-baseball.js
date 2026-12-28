// The CPBL's schedules and scores, as one shape for Orbit Sports. Kambi only
// lists a game a day or so ahead and drops it after, and ESPN doesn't carry
// it, so without this Orbit Sports had "no recent games" mid-season.
//
//   CPBL  TheSportsDB's day lists (CPBL's own site turns addresses outside Taiwan away)
//   TPBL  its own site's API (`watch`: a game's YouTube live)
//
// Served by the sports proxy as if from `https://asia-baseball.orbit/<league>/<YYYY-MM>.json`,
// so the apps read it through proxyJson like any other list:
//   { league, month, games: [{ id, start, home: { en, zh }, away, homeScore,
//     awayScore, state: 'pre' | 'in' | 'post' | 'void', venue }] }
// `start` is UTC. A game "in" is one past its start and not yet marked over.

import { parseTsdbDay, TSDB_DAY, TSDB_CPBL } from './kit/catalog.mjs';

export const ASIA_HOST = 'asia-baseball.orbit';

const HOUR = 3_600_000;
// ---- Fetching ----------------------------------------------------------------------

const UA = 'Mozilla/5.0 (compatible; Orbit-Sports/1.0; +https://github.com/JayPengX/Orbit-Sports)';
const TIMEOUT = 10_000;

// CPBL's site turns a bot's user agent away (a 404) and sends a new reader
// round its cookie check a few times: a browser's user agent, the redirects
// followed by hand with the cookies kept. -> { page, html, cookie }.
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
async function cpblPage(at) {
  const jar = new Map();
  const keep = res => (res.headers.getSetCookie?.() || [res.headers.get('Set-Cookie') || '']).map(c => c.split(';')[0]).filter(c => c.includes('=')).forEach(c => jar.set(c.slice(0, c.indexOf('=')), c));
  const cookie = () => [...jar.values()].join('; ');
  let url = at;
  let page;
  for (let hop = 0; hop < 6; hop++) {
    page = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8', Cookie: cookie() }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT) });
    keep(page);
    const next = page.status >= 300 && page.status < 400 && page.headers.get('Location');
    if (!next) break;
    url = new URL(next, url).href;
  }
  return { page, html: page.ok ? await page.text() : '', cookie: cookie() };
}

// TheSportsDB's day lists (its free key answers 3 games a request, CPBL's most in a day). Each day of the
// month up to two weeks ahead.
// The day lists and their parsing are the kit's (shared with the apps, which
// read them straight from the device when this proxy can't).
export { parseTsdbDay };
const TSDB = TSDB_DAY;

// The days of the month from `from` up to two weeks ahead, each day's list
// kept 10 minutes at Cloudflare's edge (TheSportsDB's free key is rate-limited).
// At most TSDB_DAYS of them, the nearest to now first: TheSportsDB's free
// key turns a burst away, and a batch asks for three months at once (on the
// free plan its 50 fetches a call set this too; the $5 plan's 10,000 don't,
// and two days back to two weeks ahead, all CPBL's own list ever lacks, fit). A day over (two back) is kept a week at the edge, not 10 minutes.
const TSDB_DAYS = 16;
// `work` on each item, `n` at a time; the answers in the items' order.
async function inTurns(items, n, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i]);
    }
  }));
  return out;
}
const TSDB_TIMEOUT = 5_000;
async function fetchCpblTsdb(year, month, { from = Date.UTC(year, month - 1, 1), now = Date.now() } = {}) {
  let days = [];
  const last = Math.min(Date.UTC(year, month, 0), now + 14 * 24 * HOUR);
  for (let t = Math.floor(from / (24 * HOUR)) * 24 * HOUR; t <= last; t += 24 * HOUR) days.push(new Date(t).toISOString().slice(0, 10));
  days = days.sort((a, b) => Math.abs(Date.parse(a) - now) - Math.abs(Date.parse(b) - now)).slice(0, TSDB_DAYS);
  const over = new Date(now - 2 * 24 * HOUR).toISOString().slice(0, 10);
  // A day that fails counts as empty, but every day failing is a failure
  // (reason kept): never an empty month served and cached as if the league
  // had no games (TheSportsDB can refuse this Worker's requests).
  const failures = [];
  // Two at a time, a refusal not asked again (the phones read it then; a
  // Worker call keeps only six connections open, and a batch needs some).
  const day = d =>
    fetch(`${TSDB}?d=${d}&l=${TSDB_CPBL}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TSDB_TIMEOUT), cf: { cacheTtl: d < over ? 7 * 86_400 : 600, cacheEverything: true } }).then(async r => {
      if (!r.ok) throw new Error(`tsdb ${r.status}`);
      return parseTsdbDay(await r.json());
    });
  // A day TheSportsDB turns away asked again through the relay pinned to Taiwan (as cpblDay does).
  const read = [];
  const lists = await inTurns(days, 2, d =>
    day(d)
      .catch(error => (relay ? relay.fetch(`https://relay/?to=${encodeURIComponent(`${TSDB}?d=${d}&l=${TSDB_CPBL}`)}`, { signal: AbortSignal.timeout(TSDB_TIMEOUT) }).then(async r => (r.ok ? parseTsdbDay(await r.json()) : Promise.reject(error)), () => Promise.reject(error)) : Promise.reject(error)))
      .then(list => (read.push(d), list))
      .catch(error => (failures.push(String(error.message || error)), []))
  );
  if (days.length && failures.length === days.length) throw new Error(`${failures[0]} (every day)`);
  // The days read (a day missing is never "no games": the data proxy fills
  // it from the nightly whole copy), and whether that's every day of the month.
  const all = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { games: lists.flat(), read: read.sort(), ...(read.length === all ? { whole: 1 } : {}) };
}
// CPBL's month from TheSportsDB's day lists: CPBL's own site turns every
// address outside Taiwan away (Cloudflare's too), and TheSportsDB's free key
// often refuses Cloudflare: then a quick 502, and the phones read TheSportsDB
// themselves (kit catalog asiaMonth). Owner's call 2026-10-18: no paid key.
// December to February: no CPBL games (the season opens in March, 台灣大賽
// is over by early November), nothing to ask for.
export const cpblOff = month => month === 12 || month <= 2;
async function cpbl(year, month, now = Date.now()) {
  if (cpblOff(month)) return { games: [], read: [], whole: 1 };
  return fetchCpblTsdb(year, month, { now });
}
// ---- TPBL (Taiwan's basketball league): its own site's API, the season's
// games at once (with each game's YouTube live when it's set). -----------------
export const TPBL_API = 'https://api.tpbl.basketball/api';
export const TPBL_CLUBS = { aquas: ['Kaohsiung Aquas', '高雄全家海神', '海神'], dea: ['New Taipei CTBC DEA', '新北中信特攻', '特攻'], dreamers: ['Formosa Dreamers', '福爾摩沙夢想家', '夢想家'], kings: ['New Taipei Kings', '新北國王', '國王'], leopards: ['Taoyuan Taiwan Beer Leopards', '桃園台啤永豐雲豹', '雲豹'], lioneers: ['Hsinchu Toplus Lioneers', '新竹御嵿攻城獅', '攻城獅'], mars: ['Taipei Taishin Mars', '臺北台新戰神', '戰神'] };
// A game of its list in the shape above (`watch`: its YouTube live; `logo` each side's).
export function tpblGame(g) {
  const side = (t, score) => {
    const slug = t?.meta?.alt_name || '';
    const [en, zh, short] = TPBL_CLUBS[slug] || [t?.name || slug, t?.name || slug, t?.name || slug];
    // (No logo of its site's: it refuses other sites; the kit keeps the clubs', logos.mjs teamBadge.)
    return { side: { en, zh, short }, score };
  };
  const live = g.is_live || /LIVE|IN_PROGRESS|PLAYING/.test(g.status || '');
  const state = /CANCEL|POSTPON|VOID/.test(g.status || '') ? 'void' : g.status === 'COMPLETED' ? 'post' : live ? 'in' : 'pre';
  const h = side(g.home_team);
  const a = side(g.away_team);
  // (Its time is Taipei's.)
  const start = new Date(Date.parse(`${g.game_date}T${g.game_time || '00:00:00'}+08:00`)).toISOString();
  const scored = state === 'post' || state === 'in';
  return {
    id: `tpbl-${g.id}`,
    start,
    home: h.side,
    away: a.side,
    homeScore: scored ? (g.home_team?.won_score ?? null) : null,
    awayScore: scored ? (g.away_team?.won_score ?? null) : null,
    state,
    venue: g.venue || '',
    ...(g.meta?.live_stream_url ? { watch: g.meta.live_stream_url } : {}),
    // (Its own recap on YouTube, once it's up: the game's highlights.)
    ...(state === 'post' && /youtu/.test(g.meta?.recap || '') ? { recap: g.meta.recap } : {})
  };
}
// The play-offs of a season's list (Jay 11-30: "TPBL has playoff"), by its
// divisions (their ids are each season's own): the regular season the one
// with the most games; after its last day, a division of two pairings the
// semifinals (AG1…, BG1…), one before them the 季後挑戰賽 (4 v 5, best of
// three, 4 a win given: its list starts at G2), one after them the finals.
// -> Map(game id -> { playoff, best, given?: the side's en name })
export function tpblPlayoffs(games) {
  const by = new Map();
  for (const g of games || []) (by.get(g.division_id) || by.set(g.division_id, []).get(g.division_id)).push(g);
  const divs = [...by.values()].map(list => ({ list, from: Math.min(...list.map(g => Date.parse(g.game_date))), to: Math.max(...list.map(g => Date.parse(g.game_date))) }));
  const regular = divs.sort((a, b) => b.list.length - a.list.length)[0];
  if (!regular) return new Map();
  const pairs = d => new Set(d.list.map(g => [g.home_team?.id, g.away_team?.id].sort().join('|'))).size;
  const post = divs.filter(d => d !== regular && d.from > regular.to).sort((a, b) => a.from - b.from);
  const semis = post.find(d => pairs(d) >= 2);
  const out = new Map();
  for (const d of post) {
    const no = g => Number(/\d+/.exec(g.code || '')?.[0]) || 0;
    const first = [...d.list].sort((a, b) => no(a) - no(b))[0];
    // (No semifinals yet: a list from G2 is the 季後挑戰賽's.)
    const kind = d === semis ? 'semis' : semis ? (d.from < semis.from ? 'playin' : 'final') : no(first) === 2 ? 'playin' : 'final';
    const best = kind === 'playin' ? 3 : kind === 'semis' ? 5 : 7;
    // The 季後挑戰賽's first game not played: the 4 seed's given win (its home side in G2).
    const given = kind === 'playin' && Number(/\d+/.exec(first?.code)?.[0]) === 2 ? (TPBL_CLUBS[first.home_team?.meta?.alt_name]?.[0] || first.home_team?.name) : '';
    for (const g of d.list) out.set(g.id, { playoff: kind, best, ...(given ? { given } : {}) });
  }
  return out;
}
// A new season may be published before its closing date is known.
export function tpblSeasonsFor(seasons, year, month) {
  const first = Date.UTC(year, month - 1, 1);
  const last = Date.UTC(year, month, 1);
  const day = 86_400_000;
  return seasons.filter(x => {
    const start = Date.parse(x?.started_at?.slice(0, 10));
    const end = Date.parse(x?.ended_at?.slice(0, 10));
    return x?.id != null && start - 31 * day < last && (Number.isFinite(end) ? end : start + 366 * day) + 31 * day >= first;
  });
}
async function tpbl(year, month) {
  const seasons = await tpblJson('/seasons', 6 * 3600);
  const on = tpblSeasonsFor(seasons, year, month);
  const games = [];
  for (const x of on) {
    const r = await fetch(`${TPBL_API}/seasons/${x.id}/games`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT), cf: { cacheTtl: 120 } });
    if (!r.ok) throw new Error(`tpbl ${r.status}`);
    const all = await r.json();
    const post = tpblPlayoffs(all);
    for (const g of all) if (g.game_date?.startsWith(`${year}-${String(month).padStart(2, '0')}`)) games.push({ ...tpblGame(g), ...(post.get(g.id) || {}) });
  }
  return { games, whole: 1 };
}
const FETCHERS = { cpbl, tpbl };

// ---- A TPBL game's box score (its site's own: /games/<id>/stats) ------------------
//
// `/tpbl/box/<id>.json` -> { home: { lines: [points a quarter], totals: { …team
// numbers }, players: [{ name, no, pos, starter, min, pts, fg, tp, ft, reb, oreb,
// dreb, ast, stl, blk, to, pf, pm }] }, away, plays } (an overtime a line more).
export const tpblBoxTarget = url => {
  const m = /^\/tpbl\/box\/(\d{1,7})\.json$/.exec(url.pathname);
  return m ? { id: Number(m[1]) } : null;
};
const POS = { PointGuard: 'PG', ShootingGuard: 'SG', SmallForward: 'SF', PowerForward: 'PF', Center: 'C', Guard: 'G', Forward: 'F' };
export function parseTpblBox(data, photos = new Map()) {
  const side = t => {
    const rounds = t?.teams?.rounds || {};
    const lines = Object.keys(rounds).map(Number).sort((a, b) => a - b).map(k => Number(rounds[k].won_score) || 0);
    const x = t?.teams?.total || {};
    const players = Object.values(t?.players?.total || {}).map(p => ({
      // (His id and face: his page opens from the box score, as an NBA player's does; Jay 12-06.)
      id: String(p.id ?? ''), photo: photos.get(String(p.id)) || '',
      name: p.name || '', no: String(p.number ?? ''), pos: String(p.positions || '').split(/[,\s]+/).map(q => POS[q] || '').filter(Boolean).join('/'),
      starter: Boolean(p.is_starting), min: Math.round((Number(p.time_on_court) || 0) / 60), pts: Number(p.score) || 0,
      fg: p.field_goals || '0/0', tp: p.three_pointers || '0/0', ft: p.free_throws || '0/0', reb: p.rebounds || 0, oreb: p.offensive_rebounds || 0, dreb: p.defensive_rebounds || 0,
      ast: p.assists || 0, stl: p.steals || 0, blk: p.blocks || 0, to: p.turnovers || 0, pf: p.personal_fouls || 0, pm: p.plus_minus ?? 0
    }));
    const keep = ['field_goals', 'field_goals_percentage', 'three_pointers', 'three_pointers_percentage', 'free_throws', 'free_throws_percentage', 'rebounds', 'offensive_rebounds', 'defensive_rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'personal_fouls', 'points_in_paint', 'second_chance_points', 'fast_break_points', 'points_off_turnovers'];
    return { lines, totals: Object.fromEntries(keep.filter(k => x[k] != null).map(k => [k, x[k]])), players };
  };
  return { home: side(data?.home_team), away: side(data?.away_team) };
}
// The game's plays (its /broadcasts, 2 MB with every player's whole record on each
// play), slim: [{ q, left: seconds left in the quarter, side: 'home' | 'away' | '',
// pid, name, type, out, shot, home, away: the score before it }] in order (each
// player's face is the box score's, by id). Jay 12-06: TPBL's live coverage "like
// NBA"; the app words them as ESPN's.
export function parseTpblPlays(data) {
  const all = (data?.rounds || []).flatMap(r => r.events || []);
  return all.map(e => {
    const cp = e.current_points || {};
    const tid = e.team?.id ?? e.player?.team?.id;
    const side = tid == null ? '' : tid === cp.home_team?.id ? 'home' : tid === cp.away_team?.id ? 'away' : '';
    return {
      q: Number(e.quarter) || 0, left: Math.round((Number(e.event_quarter_time) || 0) / 100) / 10, side,
      pid: e.player?.id != null ? String(e.player.id) : '', name: e.player?.name || '',
      type: e.event_type || '', out: e.event_outcome || '', shot: e.shoot_action || '',
      home: Number(cp.home_team?.points) || 0, away: Number(cp.away_team?.points) || 0
    };
  });
}
async function fetchTpblBox(id) {
  const r = await fetch(`${TPBL_API}/games/${id}/stats`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(`tpbl box ${r.status}`);
  const plays = fetch(`${TPBL_API}/games/${id}/broadcasts`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) })
    .then(x => (x.ok ? x.json() : null))
    .then(parseTpblPlays)
    .catch(() => []);
  const [data, photos, list] = await Promise.all([r.json(), tpblGamePhotos(id).catch(() => new Map()), plays]);
  return { ...parseTpblBox(data, photos), plays: list };
}
// ---- TPBL's players: each one's page, each club's list (its site's) -----------------
// (Jay 12-06: TPBL "need better coverage … 陣容, player image": the NBA's the benchmark.)
const tpblJson = (path, ttl) => fetch(`${TPBL_API}${path}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT), cf: { cacheTtl: ttl, cacheEverything: true } }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`tpbl ${r.status}`))));
export const tpblPhoto = (p, size = 'md') => (p?.images || []).find(i => i.key === size)?.url || p?.images?.[0]?.url || '';
const TPBL_POS = { PointGuard: 'PG', ShootingGuard: 'SG', SmallForward: 'SF', PowerForward: 'PF', Center: 'C', Guard: 'G', Forward: 'F', GuardAndForward: 'G/F', ForwardAndGuard: 'F/G', PowerForwardAndCenter: 'PF/C', ForwardAndCenter: 'F/C', SmallForwardAndPowerForward: 'SF/PF', PointGuardAndShootingGuard: 'PG/SG', ShootingGuardAndSmallForward: 'SG/SF' };
const tpblPos = v => TPBL_POS[v] || String(v || '').replace(/And/g, '/').replace(/PointGuard/g, 'PG').replace(/ShootingGuard/g, 'SG').replace(/SmallForward/g, 'SF').replace(/PowerForward/g, 'PF').replace(/Center/g, 'C').replace(/Guard/g, 'G').replace(/Forward/g, 'F');
// One player as the app reads him: who, his club (its slug), his face, his season so far.
export function slimTpblPlayer(p) {
  const m = p?.meta || {};
  const avg = p?.stats?.average_stats || {};
  const n = v => Math.round((Number(v) || 0) * 10) / 10;
  const pct = (made, tried) => (Number(tried) > 0 ? Math.round((Number(made) / Number(tried)) * 1000) / 10 : null);
  return {
    id: String(p?.id ?? ''),
    name: p?.name || '',
    en: m.alt_name || '',
    no: String(p?.number ?? ''),
    pos: tpblPos(m.position),
    club: p?.team?.meta?.alt_name || '',
    born: m.birthday || '',
    height: Number(m.height) || 0,
    weight: Number(m.weight) || 0,
    photo: tpblPhoto(p, 'md'),
    face: tpblPhoto(p, 'sm'),
    gp: Number(p?.stats?.game_count) || 0,
    avg: p?.stats?.game_count ? { min: n((Number(avg.time_on_court) || 0) / 60), pts: n(avg.score), reb: n(avg.rebounds), ast: n(avg.assists), stl: n(avg.steals), blk: n(avg.blocks), to: n(avg.turnovers), fg: pct(avg.field_goals_made, avg.field_goals_attempted), tp: pct(avg.three_pointers_made, avg.three_pointers_attempted), ft: pct(avg.free_throws_made, avg.free_throws_attempted), eff: n(avg.efficiency) } : null
  };
}
// The season's regular-season list (its division with the most games) and a game's own record.
export async function tpblRegular(read = tpblJson, now = Date.now()) {
  const seasons = await read('/seasons', 6 * 3600);
  const candidates = seasons.filter(x => x?.id != null && Date.parse(x.started_at) <= now)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  // Keep the preceding division until the new schedule is populated.
  for (const on of candidates.slice(0, 2)) {
    const games = await read(`/seasons/${on.id}/games`, 6 * 3600);
    const count = new Map();
    for (const g of games) if (g.division_id != null) count.set(g.division_id, (count.get(g.division_id) || 0) + 1);
    const division = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (division != null) return { division, games, year: Number(on.started_at.slice(0, 4)) };
  }
  return null;
}
async function tpblGamePhotos(id) {
  const game = await tpblJson(`/games/${id}`, 6 * 3600);
  const lists = await Promise.all([game.home_team?.id, game.away_team?.id].map(t => (t ? tpblJson(`/divisions/${game.division_id}/teams/${t}/players`, 6 * 3600).catch(() => []) : [])));
  return new Map(lists.flat().map(p => [String(p.id), tpblPhoto(p, 'sm')]).filter(([, u]) => u));
}
// `/tpbl/player/<id>.json`, `/tpbl/roster/<club slug>.json` (lioneers, dea, …).
export const tpblPlayerTarget = url => /^\/tpbl\/player\/(\d{1,7})\.json$/.exec(url.pathname)?.[1] || null;
export const tpblRosterTarget = url => {
  const slug = /^\/tpbl\/roster\/([a-z]{2,20})\.json$/.exec(url.pathname)?.[1];
  return slug && TPBL_CLUBS[slug] ? slug : null;
};
// `/tpbl/stats.json`: the regular season's players, each one's numbers (its site's
// /games/stats/players, 1 MB, slim): [{ id, name, club, face, g, min, pts, reb, ast,
// stl, blk, tpm: a game's; fgm, tpmTotal, ftm: the season's; fgp, tpp, ftp: per cent }],
// for the league's 數據 as the NBA's (Jay 12-06: the NBA's coverage the benchmark).
export const tpblStatsTarget = url => url.pathname === '/tpbl/stats.json';
export function slimTpblStats(list) {
  const r1 = v => Math.round((Number(v) || 0) * 10) / 10;
  return (Array.isArray(list) ? list : [])
    .filter(x => x?.player?.id != null && Number(x.game_count) > 0)
    .map(x => {
      const a = x.average_stats || {};
      const t = x.accumulated_stats || {};
      const pc = x.percentage_stats || {};
      return {
        id: String(x.player.id), name: x.player.name || '', club: x.team?.meta?.alt_name || x.player.team?.meta?.alt_name || '', face: tpblPhoto(x.player, 'sm'), g: Number(x.game_count) || 0,
        min: r1((Number(a.time_on_court) || 0) / 60), pts: r1(a.score), reb: r1(a.rebounds), ast: r1(a.assists), stl: r1(a.steals), blk: r1(a.blocks), tpm: r1(a.three_pointers_made),
        fgm: Number(t.field_goals_made) || 0, tpmTotal: Number(t.three_pointers_made) || 0, ftm: Number(t.free_throws_made) || 0,
        fgp: r1(pc.field_goals_percentage), tpp: r1(pc.three_pointers_percentage), ftp: r1(pc.free_throws_percentage)
      };
    });
}
async function fetchTpblStats() {
  const reg = await tpblRegular();
  if (!reg) throw new Error('tpbl no season');
  return { year: reg.year, players: slimTpblStats(await tpblJson(`/games/stats/players?division_id=${reg.division}`, 1800)) };
}
async function fetchTpblRoster(slug) {
  const reg = await tpblRegular();
  if (!reg) throw new Error('tpbl no season');
  const g = (reg.games || []).find(x => x.home_team?.meta?.alt_name === slug || x.away_team?.meta?.alt_name === slug);
  const team = g ? (g.home_team?.meta?.alt_name === slug ? g.home_team : g.away_team) : null;
  if (!team) throw new Error('tpbl no club');
  const list = await tpblJson(`/divisions/${reg.division}/teams/${team.id}/players`, 6 * 3600);
  return { club: slug, players: (list || []).filter(p => p.is_listing !== false).map(slimTpblPlayer) };
}

// ---- A CPBL game's box score (the league's own: its box page's getlive) -----------
//
// `/cpbl/box/<year>-<gameSno>.json` (a regular season game) ->
//   { year, sno, state: 'pre' | 'in' | 'post', status, away: { zh, score,
//     lines: [runs an inning], hits, errors }, home, batting: [{ side, id,
//     name, no, order, pos, starter, ab, r, h, rbi, d2, d3, hr, bb, ibb, hbp,
//     k, sb, cs, sh, sf, gidp, lob }], pitching: [{ side, id, name, no, role,
//     decision: 'W' | 'L' | 'S' | 'H' | '', outs, bf, pc, st, h, hr, bb, hbp, k,
//     wp, bk, r, er, top }], plays: [{ inning, half, order, batter, pitcher,
//     text, result, away, home, scoring, outs }] } (each at-bat's last pitch).
// (`<year>-E3`: a play-off game, its kind and number.)
export function cpblBoxTarget(url) {
  const m = /^\/cpbl\/box\/(\d{4})-([CE]?)(\d{1,4})\.json$/.exec(url.pathname);
  return m ? { year: Number(m[1]), sno: Number(m[3]), kind: m[2] || 'A' } : null;
}
const sideOfType = t => (String(t) === '2' ? 'home' : 'away');
const parseJson = t => {
  try {
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
};
export function parseCpblBox(data, year, sno) {
  const detail = parseJson(data?.CurtGameDetailJson) || {};
  const board = parseJson(data?.ScoreboardJson) || [];
  const log = parseJson(data?.LiveLogJson) || [];
  const bats = parseJson(data?.BattingJson) || [];
  const arms = parseJson(data?.PitchingJson) || [];
  // GameStatus: 1 on, 2 on (between innings), 8 suspended, 3 over; else to come.
  const code = Number(detail.GameStatus);
  const state = code === 3 ? 'post' : code === 1 || code === 2 || code === 8 ? 'in' : 'pre';
  const side = key => {
    const rows = board.filter(x => sideOfType(x.VisitingHomeType) === key).sort((a, b) => a.InningSeq - b.InningSeq);
    const lines = [];
    for (const x of rows) lines[Number(x.InningSeq) - 1] = String(Number(x.ScoreCnt) || 0);
    return {
      zh: key === 'home' ? detail.HomeTeamName || '' : detail.VisitingTeamName || '',
      score: Number(key === 'home' ? detail.HomeTotalScore : detail.VisitingTotalScore) || 0,
      lines: Array.from(lines, v => v ?? ''),
      hits: rows.reduce((n, x) => n + (Number(x.HittingCnt) || 0), 0),
      errors: rows.reduce((n, x) => n + (Number(x.ErrorCnt) || 0), 0)
    };
  };
  // Each batter's place in the order and position: from the play-by-play (the box lists don't say).
  const where = new Map();
  for (const x of log) if (x.HitterAcnt && !where.has(x.HitterAcnt)) where.set(x.HitterAcnt, { order: Number(x.HitterLineup) || 99, pos: x.DefendStationCode || '' });
  const n = v => Number(v) || 0;
  const batting = bats
    .map((x, i) => ({
      side: sideOfType(x.VisitingHomeType), id: String(x.HitterAcnt || ''), name: x.HitterName || '', no: x.HitterUniformNo || '',
      order: where.get(x.HitterAcnt)?.order ?? 99, pos: where.get(x.HitterAcnt)?.pos || '', starter: x.RoleType === '先發', seq: i,
      ab: n(x.HitCnt), r: n(x.ScoreCnt), h: n(x.HittingCnt), rbi: n(x.RunBattedINCnt), d2: n(x.TwoBaseHitCnt), d3: n(x.ThreeBaseHitCnt), hr: n(x.HomeRunCnt),
      bb: n(x.BasesONBallsCnt), ibb: n(x.IntentionalBasesONBallsCnt), hbp: n(x.HitBYPitchCnt), k: n(x.StrikeOutCnt), sb: n(x.StealBaseOKCnt), cs: n(x.StealBaseFailCnt),
      sh: n(x.SacrificeHitCnt), sf: n(x.SacrificeFlyCnt), gidp: n(x.DoublePlayBatCnt), lob: n(x.Lobs)
    }))
    .sort((a, b) => a.side.localeCompare(b.side) || a.order - b.order || b.starter - a.starter || a.seq - b.seq)
    .map(({ seq, ...x }) => x);
  const decision = x => (x.GameResult === '勝' ? 'W' : x.GameResult === '敗' ? 'L' : x.IsSaveOK === '1' ? 'S' : n(x.ReliefPointCnt) > 0 ? 'H' : '');
  const pitching = arms.map(x => ({
    side: sideOfType(x.VisitingHomeType), id: String(x.PitcherAcnt || ''), name: x.PitcherName || '', no: x.PitcherUniformNo || '', role: x.RoleType || '', decision: decision(x),
    outs: n(x.InningPitchedCnt) * 3 + n(x.InningPitchedDiv3Cnt), bf: n(x.PlateAppearances), pc: n(x.PitchCnt), st: n(x.StrikeCnt), h: n(x.HittingCnt), hr: n(x.HomeRunCnt),
    bb: n(x.BasesONBallsCnt), hbp: n(x.HitBYPitchCnt), k: n(x.StrikeOutCnt), wp: n(x.WildPitchCnt), bk: n(x.BalkCnt), r: n(x.RunCnt), er: n(x.EarnedRunCnt), top: n(x.GameHigherSpeedPitch)
  }));
  // Each at-bat's last pitch (the log is a row a pitch, in the game's order): what came of it.
  // The score after each: the runs its words say came home (a home run's batter too),
  // the league's own score where it's ahead (its rows sometimes lag a play: an RBI
  // single at 0-0 not marked as scoring).
  const plays = [];
  const run = { away: 0, home: 0 };
  log.forEach((x, i) => {
    const next = log[i + 1];
    const text = String(x.Content || '').trim();
    if (!x.HitterAcnt || !text || text === '比賽結束') return;
    if (next && next.HitterAcnt === x.HitterAcnt && next.InningSeq === x.InningSeq && next.VisitingHomeType === x.VisitingHomeType && String(next.Content || '').trim() !== '比賽結束') return;
    const bat = sideOfType(x.VisitingHomeType);
    const runs = (text.match(/回本壘得分/g) || []).length + (x.BattingActionName === '全打' ? 1 : 0);
    const before = run[bat];
    run[bat] += runs;
    run.away = Math.max(run.away, n(x.VisitingScore));
    run.home = Math.max(run.home, n(x.HomeScore));
    plays.push({ inning: n(x.InningSeq), half: bat === 'away' ? 'top' : 'bottom', order: n(x.HitterLineup), batter: x.HitterName || '', batterId: String(x.HitterAcnt), pitcher: x.PitcherName || '', text, result: x.BattingActionName || '', away: run.away, home: run.home, scoring: runs > 0 || x.IsScoreCnt === '1' || run[bat] > before, outs: n(x.OutCnt) });
  });
  return { year, sno, state, status: detail.GameStatusChi || '', away: side('away'), home: side('home'), batting, pitching, plays };
}
async function fetchCpblBox(year, sno, kind = 'A') {
  const at = `https://www.cpbl.com.tw/box?year=${year}&kindCode=${kind}&gameSno=${sno}`;
  const { page, html, cookie } = await cpblPage(at);
  if (!page.ok) throw new Error(`cpbl box page ${page.status}`);
  const token = /name="__RequestVerificationToken" type="hidden" value="([^"]+)"/.exec(html)?.[1];
  const cookies = cookie;
  if (!token) throw new Error('cpbl box token');
  const res = await fetch('https://www.cpbl.com.tw/box/getlive', {
    method: 'POST',
    headers: { 'User-Agent': BROWSER_UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Cookie: cookies, Referer: at, Origin: 'https://www.cpbl.com.tw' },
    body: `__RequestVerificationToken=${encodeURIComponent(token)}&GameSno=${sno}&KindCode=${kind}&Year=${year}&PrevOrNext=&PresentStatus=`,
    signal: AbortSignal.timeout(TIMEOUT)
  });
  if (!res.ok) throw new Error(`cpbl box ${res.status}`);
  const data = await res.json();
  if (!data?.Success) throw new Error('cpbl box answer');
  return parseCpblBox(data, year, sno);
}

// ---- One CPBL day from TheSportsDB, for a game's final (push.js) ----------------
//
// `/cpbl/day/<YYYY-MM-DD>.json` -> { via: 'direct' | 'relay', events } (the
// day list's own events). TheSportsDB's free key turns this Worker's shared
// addresses away (429) most of the time: then the same address through
// orbit-relay, a Worker of its own pinned to Taiwan (cpbl.com.tw itself
// answers only its home page to either: 404 for every list and box, 2026-10-22).
let relay = null;
export const useCpblRelay = binding => void (relay ||= binding || null);
export async function cpblDay(day, via = relay) {
  const url = `${TSDB_DAY}?d=${day}&l=${TSDB_CPBL}`;
  let res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TSDB_TIMEOUT), cf: { cacheTtl: 60, cacheEverything: true } }).catch(() => null);
  let how = 'direct';
  if (!res?.ok && via) (res = await via.fetch(`https://relay/?to=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(TSDB_TIMEOUT) }).catch(() => null)), (how = 'relay');
  if (!res?.ok) throw new Error(`tsdb ${res?.status ?? 'no answer'} (${how})`);
  return { via: how, events: (await res.json())?.events || [] };
}

// `/<league>/<YYYY-MM>.json` -> { league, month } or null.
export function asiaTarget(url) {
  const m = /^\/(cpbl|tpbl)\/(\d{4})-(\d{2})\.json$/.exec(url.pathname);
  if (!m) return null;
  const month = Number(m[3]);
  return month >= 1 && month <= 12 ? { league: m[1], year: Number(m[2]), month } : null;
}

// The month's games as a Response (JSON), or an error Response.
export async function asiaBaseballResponse(url) {
  const day = /^\/cpbl\/day\/(\d{4}-\d{2}-\d{2})\.json$/.exec(url.pathname)?.[1];
  if (day) {
    try {
      return new Response(JSON.stringify(await cpblDay(day)), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error.message || error) }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const tplayer = tpblPlayerTarget(url);
  const troster = tpblRosterTarget(url);
  const tstats = tpblStatsTarget(url);
  if (tplayer || troster || tstats) {
    try {
      const got = tstats ? await fetchTpblStats() : tplayer ? slimTpblPlayer(await tpblJson(`/players/${tplayer}`, 1800)) : await fetchTpblRoster(troster);
      return new Response(JSON.stringify(got), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error.message || error) }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const tbox = tpblBoxTarget(url);
  if (tbox) {
    try {
      return new Response(JSON.stringify(await fetchTpblBox(tbox.id)), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error.message || error) }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const box = cpblBoxTarget(url);
  if (box) {
    try {
      return new Response(JSON.stringify(await fetchCpblBox(box.year, box.sno, box.kind)), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error.message || error) }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const target = asiaTarget(url);
  if (!target) return new Response('{"error":"unknown"}', { status: 404, headers: { 'Content-Type': 'application/json' } });
  try {
    const got = await FETCHERS[target.league](target.year, target.month);
    const { games, ...more } = Array.isArray(got) ? { games: got } : got;
    return new Response(JSON.stringify({ league: target.league, month: `${target.year}-${String(target.month).padStart(2, '0')}`, games: games.sort((a, b) => a.start.localeCompare(b.start)), ...more }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error.message || error) }), { status: 502, headers: { 'Content-Type': 'application/json' } });
  }
}
