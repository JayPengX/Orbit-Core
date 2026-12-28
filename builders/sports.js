// Every league's season from ESPN, for Orbit Sports: a
// season's games come from here, not through the data proxy (a season's page
// is 6 MB: parsing them froze phones). Built each night by the proxy
// (builders/run.js, 16:17 UTC: midnight in Taiwan) into the family's data
// (R2).
//
// Lean: a league-year's months already over are kept from its last pack, ESPN
// read only from the month ten days back (and any earlier month with a game
// not over); one league at a time (a pack's whole season in memory); each
// file written only when it changed (builders/store.js).
//
// → sports/<league>/<year>.json ({ leagues: [the league, its calendar],
// events }, slimmed); sports/<league>/days.json (the kept season's game days,
// Taiwan's, and its askable bounds); sports/index.json; sports/bounds.json
// (every league's askable days, Asia's from their months).
//
// A league-year with a month that can't be read isn't written (the last
// pack stays). A year no longer kept goes.

import { CATALOG, ESPN_SITE as SITE, asiaMonthUrl } from '../kit/catalog.mjs';
import { BROADCAST } from '../kit/sports-broadcast.mjs';
import { mirrorPath } from '../kit/mirror.mjs';
import { twDay } from '../kit/format.mjs';
import { startOf } from '../kit/sports-espn.mjs';
import { asiaBaseballResponse } from '../asia-baseball.js';
import { keptFrom, seasonBounds, seasonState, yearSeason } from './season.js';
import { within } from './within.js';

const DAY = 86_400_000;

// What no app reads of a scoreboard (the heavy part of it). A pack is read
// by the kit's parseScoreboard and the builders (watch.js, winprob.js,
// season.js); tests/builders-slim.test.mjs checks they read a slim pack as
// the whole one. (2026-11-05: probables, featuredAthletes, linescores'
// copies, every record but the one read, a goal's details on a game not on
// now: MLB's 13.9 MB pack to 6.6 MB, the family's 41 MB to 22 MB, 46% less
// to a phone.)
const DROP = new Set(['links', 'logos', 'leaders', 'statistics', 'headlines', 'odds', 'tickets', 'geoBroadcasts', 'uid', '$ref', 'guid', 'format', 'situation', 'recent', 'alternateIds', 'playByPlayAvailable', 'wasSuspended', 'highlights', 'featuredAthletes', 'probables', 'projections']);
// Of a side's team, of a game's ground and of a channel: what's never read.
const DROP_IN = { team: new Set(['location', 'logoDark', 'venue', 'isActive']), venue: new Set(['address']), broadcasts: new Set(['market']) };
// A period's score: only its text is read (lines: displayValue, else value).
const lineOf = l => (l && typeof l === 'object' ? (l.displayValue != null ? { displayValue: l.displayValue } : 'value' in l ? { value: l.value } : {}) : l);
// A side's records: the season's (the one read: type total or overall), and the first.
const recordsOf = list => {
  const keep = r => (r && typeof r === 'object' ? Object.fromEntries(['type', 'name', 'summary'].filter(k => r[k] != null).map(k => [k, r[k]])) : r);
  const total = list.find(r => r?.type === 'total' || r?.name === 'overall');
  return [...new Set([list[0], total].filter(r => r !== undefined))].map(keep);
};
export function slim(x, inside = '') {
  if (Array.isArray(x)) return x.map(v => slim(v, inside));
  if (!x || typeof x !== 'object') return x;
  const out = {};
  const drop = DROP_IN[inside];
  for (const [k, v] of Object.entries(x)) {
    if (DROP.has(k) || drop?.has(k)) continue;
    out[k] = k === 'linescores' && Array.isArray(v) ? v.map(lineOf) : k === 'records' && Array.isArray(v) ? recordsOf(v) : slim(v, k);
  }
  // A game's goals and cards are read only while it's on (the kit's liveOf).
  if (Array.isArray(x.competitors) && 'details' in out && x.status?.type?.state !== 'in') delete out.details;
  // A team's logo kept as the one the apps use (logo, else the first of logos).
  if (!out.logo && Array.isArray(x.logos) && x.logos[0]?.href) out.logo = x.logos[0].href;
  return out;
}

// The years a league's packs cover now: this one and the next; and the last
// while the league's season began in it (the NBA's, Europe's football's:
// Sports counts a matchweek from the season's start), or while last season
// is kept (season.mjs, the owner's rule: until a game of this one
// is played, preseason too; `lastKept`). `start`: the season's start (ESPN's scoreboard),
// unknown → until July as before.
export function yearsAt(now = new Date(), start = NaN, lastKept = false) {
  const y = now.getUTCFullYear();
  const last = lastKept || (Number.isFinite(start) ? start < Date.UTC(y, 0, 1) : now.getUTCMonth() < 6);
  return [...(last ? [y - 1] : []), y, y + 1];
}

// The first month (1-12) to read again: the one ten days back, or an earlier
// one with a game not over (put back, or yet to be played). 1 without a pack.
export function firstUnsettled(old, year, now = Date.now()) {
  if (!old?.events) return 1;
  const recent = new Date(now - 10 * DAY);
  let first = recent.getUTCFullYear() > year ? 13 : recent.getUTCFullYear() < year ? 1 : recent.getUTCMonth() + 1;
  for (const e of old.events) {
    const state = e.status?.type?.state || e.competitions?.[0]?.status?.type?.state;
    const d = new Date(e.date);
    if (state !== 'post' && d.getUTCFullYear() === year) first = Math.min(first, d.getUTCMonth() + 1);
  }
  return first;
}

// (ESPN answering an empty object or an error's JSON with a 200 is a failed
// read: the year stays as last night's, never written as a season of no games.)
const notScoreboard = url => new Error(`${url}: not a scoreboard`);
async function leagueYear(page, espn, year, old = null, now = Date.now()) {
  const head = await page(`${SITE}/${espn}/scoreboard?dates=${year}&limit=1`);
  if (!Array.isArray(head?.leagues) && !Array.isArray(head?.events)) throw notScoreboard(espn);
  const seen = new Map();
  const from = firstUnsettled(old, year, now);
  for (let m = from; m <= 12; m++) {
    const data = await page(`${SITE}/${espn}/scoreboard?dates=${year}${String(m).padStart(2, '0')}&limit=1000`);
    if (!Array.isArray(data?.events)) throw notScoreboard(`${espn} ${year}-${m}`);
    for (const e of data.events) if (!seen.has(e.id)) seen.set(e.id, slim(e));
  }
  // ESPN groups late US games with Dec 31. Their UTC timestamps belong
  // in January's pack, even after the prior year has been retired.
  if (from === 1) {
    const dec = await page(`${SITE}/${espn}/scoreboard?dates=${year - 1}12&limit=1000`);
    if (!Array.isArray(dec?.events)) throw notScoreboard(`${espn} December ${year - 1}`);
    for (const e of dec.events) if (String(e.date).startsWith(`${year}-01-01`) && !seen.has(e.id)) seen.set(e.id, slim(e));
  }
  // Keep the first UTC day too for the same reason.
  const carryTo = from > 12 ? Infinity : Date.UTC(year, from - 1, 2);
  let carried = 0;
  // (Slimmed again: a pack from before a field was dropped sheds it too; slim(slim(e)) is slim(e).)
  if (from > 1) for (const e of old.events) if (!seen.has(e.id) && Date.parse(e.date) < carryTo) seen.set(e.id, slim(e)), carried++;
  const events = [...seen.values()].filter(e => String(e.date || '').startsWith(String(year)) || !e.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // (A year that had games read as none at all: ESPN's pages emptied, not the season. Last night's stays.)
  if (!events.length && old?.events?.length) throw new Error(`${espn} ${year}: read as no games`);
  return { leagues: slim((head.leagues || []).slice(0, 1)), events, carried, read: Math.max(0, 13 - from) };
}

// The kept seasons' game days as Taipei dates ('YYYY-MM-DD'), from `start`
// (season.mjs keptFrom; unknown: every day given); a game called off left out.
export function seasonDays(events, start = NaN) {
  const from = Number.isFinite(start) ? start - DAY : -Infinity;
  const days = new Set();
  for (const e of events) {
    // (A game whose hour isn't set yet by the day the app files it under: ESPN stamps it at US Eastern midnight,
    // a day early in Taiwan, and MLB's spring opened on an empty 2/19, Jay 11-26. kit sports-espn.mjs startOf.)
    const t = Date.parse(startOf(e.date || '', e.competitions?.[0]).start || '');
    const state = e.status?.type || e.competitions?.[0]?.status?.type || {};
    if (!Number.isFinite(t) || t < from || /postponed|canceled|cancelled|abandoned/i.test(state.name || state.description || '')) continue;
    days.add(twDay(t));
  }
  return [...days].sort();
}

// Where a season's last games can fall before they're scheduled: a league
// with playoffs (America's, MLS too) ESPN's season end; a cup its final's
// (the calendar's last stage); a football league or F1, its schedule is
// whole (NaN: its last game).
export function lastPossible(l, board) {
  const L = board?.leagues?.[0];
  const stage = (L?.calendar || []).flatMap(c => (c && typeof c === 'object' ? c.entries || [] : [])).at(-1);
  if (stage?.startDate) return Date.parse(stage.startDate);
  if (l.espn.startsWith('racing/') || (l.espn.startsWith('soccer/') && l.espn !== 'soccer/usa.1')) return NaN;
  return Date.parse(L?.season?.endDate || '');
}
// Asia's leagues' askable days (their own month lists, no ESPN): from the
// kept year's first game (season.mjs yearSeason: this year's once begun),
// to this year's last game listed, the end of November at the earliest
// (its playoffs are listed as they're set); before a game of this year's is
// listed, last year's. Unread: March of the kept year on.
export async function asiaBounds(league, asiaMonth, now = Date.now()) {
  const pad = m => String(m).padStart(2, '0');
  const month = async (yy, m) => ((await asiaMonth(league, `${yy}-${pad(m)}`)) || []).filter(g => g.state !== 'void' && Date.parse(g.start));
  // TPBL's season runs autumn to spring (Jay 11-30: read as the calendar year, it was its last
  // quarter in November and led 賽事): from its first game in autumn to its last in spring (the
  // end of May at the earliest, its finals listed as they're set).
  if (league === 'tpbl') {
    const tw = new Date(now + 8 * 3_600_000);
    const y0 = tw.getUTCMonth() >= 7 ? tw.getUTCFullYear() : tw.getUTCFullYear() - 1;
    let from = NaN;
    for (let m = 8; m <= 12 && !Number.isFinite(from); m++) {
      const games = await month(y0, m);
      if (games.length) from = Math.min(...games.map(g => Date.parse(g.start)));
    }
    let last = Date.UTC(y0 + 1, 4, 31);
    for (let m = 7; m >= 4; m--) {
      const games = await month(y0 + 1, m);
      if (games.length) {
        last = Math.max(last, ...games.map(g => Date.parse(g.start)));
        break;
      }
    }
    // August changes the season label before the opener. Keep the
    // previous season accessible until the new games actually start.
    if (!(from <= now)) {
      for (let m = 8; m <= 12; m++) {
        const prior = await month(y0 - 1, m);
        if (prior.length) {
          if (!Number.isFinite(from)) {
            last = Date.UTC(y0, 4, 31);
            for (let k = 7; k >= 6; k--) {
              const finals = await month(y0, k);
              if (finals.length) last = Math.max(last, ...finals.map(g => Date.parse(g.start)));
            }
          }
          from = Math.min(...prior.map(g => Date.parse(g.start)));
          break;
        }
      }
    }
    return { from: Number.isFinite(from) ? twDay(from) : `${y0}-10-01`, to: twDay(last) };
  }
  // A year's first game (its opening is in spring) and its last (autumn's), a month at a time.
  const firstOf = async yy => {
    for (let m = 1; m <= 6; m++) {
      const games = await month(yy, m);
      if (games.length) return { games, t: Math.min(...games.map(g => Date.parse(g.start))) };
    }
    return { games: [], t: NaN };
  };
  const y = new Date(now + 8 * 3_600_000).getUTCFullYear();
  const now0 = await firstOf(y);
  const begun = yearSeason(now0.games, now).begun;
  const from = begun ? now0.t : (await firstOf(y - 1)).t;
  // (Ends with last year's season until a game of this year's is listed: from New Year it ran to
  // this November's end with nothing listed, and an over 中華職棒 read as in season to April.)
  const ends = begun || now0.games.length ? y : y - 1;
  let last = Date.UTC(ends, 10, 30);
  for (let m = 12; m >= 9; m--) {
    const games = await month(ends, m);
    if (games.length) {
      last = Math.max(last, ...games.map(g => Date.parse(g.start)));
      break;
    }
  }
  if (Number.isFinite(from)) return { from: twDay(from), to: twDay(last) };
  // Its lists unread from here (CPBL's site turns servers away): the
  // calendar's, from March of the kept year (no season opens earlier).
  return { from: `${yearSeason([], now).begun ? y : y - 1}-03-01`, to: twDay(last) };
}

export const SPORTS_HOUR = 16;
export async function runSports({ store, get = fetch, now = Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)), only = [] }) {
  const page = async url => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await within(60_000, async signal => {
          const res = await get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (orbit-sports-pack)' }, signal });
          if (res.status === 200) return res.json();
          throw new Error(`HTTP ${res.status}`);
        });
      } catch (error) {
        if (attempt >= 3) throw new Error(`${url}: ${error.message}`);
        await sleep(2000 * (attempt + 1));
      }
    }
  };
  // Asia's months: the whole copy kept in R2 (builders/asia.js), else the route's.
  const asiaMonth = async (league, ym) => {
    const url = asiaMonthUrl(league, ym);
    const copy = await store.json(`${mirrorPath(url, '')}.gz`).catch(() => null);
    if (copy?.data?.games) return copy.data.games;
    return (await (await asiaBaseballResponse(new URL(url))).json().catch(() => null))?.games || [];
  };
  // (Only the leagues Orbit Sports shows: kit BROADCAST, those on no TV here too.)
  const leagues = Object.entries(CATALOG).filter(([key, l]) => BROADCAST[key] && l.data === 'espn' && l.espn && (!only.length || only.includes(key)));
  const built = new Date(now).toISOString();
  const old = (await store.json('sports/index.json')) || { leagues: {} };
  const index = { built, leagues: {} };
  const failed = [];
  const y = new Date(now).getUTCFullYear();
  for (const [key, l] of leagues) {
    const entry = (index.leagues[key] = { espn: l.espn, years: {} });
    const all = [];
    const board = await page(`${SITE}/${l.espn}/scoreboard?limit=1`).catch(() => null);
    const start = Date.parse(board?.leagues?.[0]?.season?.startDate || '');
    const end = Date.parse(board?.leagues?.[0]?.season?.endDate || '');
    // Last season kept while no game of this one is played (by the packs; unknown: kept).
    const packs = new Map();
    const pack = year => (packs.has(year) ? packs.get(year) : packs.set(year, store.json(`sports/${key}/${year}.json`).catch(() => null)).get(year));
    const events = (await Promise.all([y - 1, y, y + 1].map(pack))).flatMap(p => p?.events || []);
    const season = seasonState(board, events, now);
    const years = yearsAt(new Date(now), start, season.begun !== true);
    // (A race series' season is over with its last race, not ESPN's year end: F1's next year went
    // unread for most of a December with its season done, Jay 12-07.)
    const lastRace = l.espn.startsWith('racing/') ? Math.max(-Infinity, ...((await pack(y))?.events || []).map(e => Date.parse(e.date) || -Infinity)) : NaN;
    const over = Number.isFinite(lastRace) ? lastRace + 3 * DAY : end;
    for (const year of years) {
      try {
        // Next season's schedule: read once this season's last possible day
        // has passed; before that a year wholly after it is an empty pack.
        if (Date.UTC(year, 0, 1) > over && now < over && !(await pack(year))?.events?.length) {
          await store.put(`sports/${key}/${year}.json`, { leagues: [], events: [], from: new Date(over).toISOString() });
          entry.years[year] = { events: 0, bytes: 0, from: new Date(over).toISOString() };
          continue;
        }
        const { carried: _c, read: _r, ...fresh } = await leagueYear(page, l.espn, year, await pack(year), now);
        const text = JSON.stringify(fresh);
        await store.put(`sports/${key}/${year}.json`, text);
        entry.years[year] = { events: fresh.events.length, bytes: text.length };
        all.push(...fresh.events);
      } catch {
        failed.push(`${key} ${year}`);
        // (Unread: last night's stays, and is still counted.)
        const had = old.leagues?.[key]?.years?.[year];
        if (had) (entry.years[year] = had), all.push(...((await pack(year))?.events || []));
      }
      packs.delete(year);
    }
    // A year no longer kept: gone.
    for (const year of Object.keys(old.leagues?.[key]?.years || {})) if (!(year in entry.years)) await store.delete(`sports/${key}/${year}.json`);
    const bounds = seasonBounds(all, season, lastPossible(l, board), now);
    if (bounds.from && bounds.to) entry.bounds = bounds;
    const gameDays = seasonDays(all, keptFrom(season)).filter(d => !bounds.to || d <= bounds.to);
    // (Dated by the day: the same days, the same file.)
    if (gameDays.length) await store.put(`sports/${key}/days.json`, { built: built.slice(0, 10), start: Number.isFinite(start) ? new Date(start).toISOString() : null, ...bounds, days: gameDays });
  }
  // Most of it missing: something's wrong (ESPN down): the index as it was.
  if (failed.length > leagues.length) return { failed };
  // (Every night, changed or not: its date is the builder's heartbeat, which the admin's 健康 reads.)
  await store.put('sports/index.json', index, { always: true });
  if (!only.length) {
    const askable = Object.fromEntries(Object.entries(index.leagues).filter(([, v]) => v.bounds).map(([k, v]) => [k, v.bounds]));
    for (const [key, l] of Object.entries(CATALOG).filter(([k, l]) => BROADCAST[k] && l.asia)) {
      const b = await asiaBounds(l.asia, asiaMonth, now).catch(() => null);
      if (b) askable[key] = b;
    }
    await store.put('sports/bounds.json', { built: built.slice(0, 10), leagues: askable });
  }
  return { leagues: leagues.length, failed };
}
