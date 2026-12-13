// Players' photo lists, for the kit's photos.mjs: each football league's own
// studio photos (builders/official-photos.js; the Premier League's here),
// TheSportsDB's cutouts for whoever's left. Built
// by the proxy (builders/run.js) into the family's data (R2).
//
// Lean: squads change with transfers, so each day's run refreshes a few
// lists in turn (every list about weekly), not every list every night;
// ESPN's squads (for matching names club by club) come through the data
// proxy's route and its cache; cutouts are looked up a few each hour at
// TheSportsDB's pace. A list that can't be read keeps the last one.
// NBA.com refuses servers (GitHub's, Cloudflare's): its list stays as it is
// (the owner's call, 2026-10-13).
//
// → sports/<league>/photos.json ({ built, players: [[name, url]…] }),
// sports/cutouts/photos.json ({ built, players, none }) and
// sports/cutouts/pending.json ({ built, names }).

import { CATALOG, ESPN_SITE as SITE } from '../kit/catalog.mjs';
import { OFFICIAL, photoList, clubFits, nameKey, CUTOUT_LEAGUES, pendingNames, cutouts } from './official-photos.js';
import { within } from './within.js';


// The Premier League's own photos (ESPN has none for footballers: its soccer
// headshots answer 404). The league's API lists this season's players with
// their Opta ids; a photo is on its current path, or its older one ('o').
// Each player under every name ESPN may use (the display name, first and
// last, with the middle name too), so the kit finds them by ESPN's.
const PL_API = 'https://footballapi.pulselive.com/football';
const PL_HEADERS = { Origin: 'https://www.premierleague.com', Referer: 'https://www.premierleague.com/', 'User-Agent': 'Mozilla/5.0 (orbit-mirror)' };
export const PL_PHOTO = (id, old) => (old ? `https://resources.premierleague.com/premierleague/photos/players/250x250/p${id}.png` : `https://resources.premierleague.com/premierleague25/photos/players/110x140/${id}.png`);
export function plNames(list, clubs = new Set()) {
  const out = [];
  for (const x of list || []) {
    const id = String(x?.altIds?.opta || '').replace(/^p/, '');
    const n = x?.name || {};
    if (!/^\d+$/.test(id) || /trialist/i.test(n.display || '')) continue;
    const full = [n.first, n.last].filter(Boolean).join(' ').trim();
    const words = full.split(/\s+/);
    const names = new Set([n.display, full, [n.first, n.middle, n.last].filter(Boolean).join(' '), words.length > 2 ? `${words[0]} ${words.at(-1)}` : ''].map(v => String(v || '').trim()).filter(Boolean));
    const here = clubs.has(x?.currentTeam?.name);
    for (const name of names) out.push([name, Number(id), here]);
  }
  // A name two players share: the one at a club in the league this season
  // (the list keeps players who've left); still two ("Gabriel"), neither: no
  // face is better than a wrong one.
  const ids = new Map();
  for (const [name, id, here] of out) {
    const k = name.toLowerCase();
    if (!ids.has(k)) ids.set(k, { all: new Set(), here: new Set() });
    ids.get(k).all.add(id);
    if (here) ids.get(k).here.add(id);
  }
  const pick = k => (ids.get(k).all.size === 1 ? [...ids.get(k).all][0] : ids.get(k).here.size === 1 ? [...ids.get(k).here][0] : null);
  const seen = new Set();
  return out.filter(([name, id]) => pick(name.toLowerCase()) === id && !seen.has(`${name}|${id}`) && seen.add(`${name}|${id}`)).map(([name, id]) => [name, id]);
}
async function plJson(path) {
  return within(30_000, async signal => {
    const res = await fetch(`${PL_API}${path}`, { headers: PL_HEADERS, signal });
    return res.ok ? res.json() : null;
  }).catch(() => null);
}
// The Premier League's list ([[name, id, 'o'?]…]), or null when it can't be read whole.
export async function plPhotos() {
  const season = (await plJson('/competitions/1/compseasons?page=0&pageSize=1'))?.content?.[0]?.id;
  if (!season) return null;
  // Each club's squad this season (the league's paged list of players stops short of its own count).
  const teams = (await plJson(`/teams?pageSize=40&compSeasons=${season}&comps=1&page=0`))?.content || [];
  if (teams.length < 18) return null;
  const squads = await Promise.all(teams.map(t => plJson(`/teams/${Number(t.id)}/compseasons/${season}/staff?pageSize=100&altIds=true&type=player`)));
  if (squads.some(x => !x?.players)) return null;
  const all = squads.flatMap((x, i) => x.players.map(p => ({ ...p, currentTeam: { name: teams[i].name } })));
  const named = plNames(all, new Set(teams.map(t => t.name)));
  const ids = [...new Set(named.map(([, id]) => id))];
  const status = async u => (await within(15_000, signal => fetch(u, { method: 'HEAD', signal })).catch(() => null))?.status || 0;
  // Which path has each photo: 'n' (current), 'o' (older), '' none; a failed read (0) keeps the current.
  const where = new Map();
  let next = 0;
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const now = await status(PL_PHOTO(id));
        where.set(id, now === 200 || now === 0 ? 'n' : (await status(PL_PHOTO(id, true))) === 200 ? 'o' : '');
      }
    })
  );
  const players = named.filter(([, id]) => where.get(id)).map(([name, id]) => (where.get(id) === 'o' ? [name, id, 'o'] : [name, id]));
  return ids.length < 400 ? null : players;
}

// Two names for one player (Pio Esposito, Francesco Pio Esposito; Matt,
// Matthew; Bremer, Gleison Bremer; Laurtaro, Lautaro): a league's own list
// against ESPN's, club by club (official-photos.js clubFits).
const editsApart = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
export function sameNameish(a, b) {
  const A = a.split(' ');
  const B = b.split(' ');
  if (A.length === 1 || B.length === 1) {
    const [one, many] = A.length === 1 ? [A[0], B] : [B[0], A];
    return one.length >= 4 && many.length > 1 && many.includes(one);
  }
  const [short, long] = A.length <= B.length ? [A, B] : [B, A];
  if (short.every(w => long.includes(w))) return true;
  if (A.at(-1) === B.at(-1) && Math.min(A[0].length, B[0].length) >= 3 && (A[0].startsWith(B[0]) || B[0].startsWith(A[0]))) return true;
  return Math.min(a.length, b.length) >= 8 && editsApart(a, b) <= 2;
}
// ESPN's squads of a league: [[`${key}:${team id}`, [names]]…], through the
// data proxy's route (rosters trimmed, cached). `proxy(url, trim)`.
async function espnSquads(key, proxy) {
  const l = CATALOG[key];
  if (!l?.espn) return [];
  const list = await proxy(`${SITE}/${l.espn}/teams?limit=1000`).catch(() => null);
  const ids = (list?.sports?.[0]?.leagues?.[0]?.teams || []).map(t => String(t.team?.id ?? '')).filter(Boolean);
  const out = [];
  for (const id of ids) {
    const r = await proxy(`${SITE}/${l.espn}/teams/${id}/roster`, 'espn-roster').catch(() => null);
    const names = (r?.athletes || []).flatMap(x => (Array.isArray(x?.items) ? x.items : [x])).map(a => a?.displayName).filter(Boolean);
    if (names.length) out.push([`${key}:${id}`, names]);
  }
  return out;
}

// Every list, in the order the days take them (a few a day).
export const PHOTO_JOBS = ['epl', ...Object.keys(OFFICIAL), 'cutouts:names'];
export const PHOTOS_HOUR = 18;
export const PER_DAY = 4;
const dayNo = now => Math.floor(now / 86_400_000);
export const jobsOf = now => Array.from({ length: PER_DAY }, (_, i) => PHOTO_JOBS[(dayNo(now) * PER_DAY + i) % PHOTO_JOBS.length]);

// The day's lists (`jobs`), each written when it could be read whole.
export async function runPhotos({ store, proxy, now = Date.now(), jobs = jobsOf(now), sleep }) {
  const built = new Date(now).toISOString().slice(0, 10);
  const done = {};
  const squads = new Map();
  const espnOf = async key => (squads.has(key) ? squads.get(key) : squads.set(key, await espnSquads(key, proxy)).get(key));
  for (const job of jobs) {
    try {
      if (job === 'epl') {
        const players = await plPhotos();
        if (players) await store.put('sports/epl/photos.json', { built, players });
        done[job] = players ? players.length : 'kept';
      } else if (OFFICIAL[job]) {
        const people = await OFFICIAL[job]().catch(() => null);
        const players = people ? photoList(people) : [];
        if (people) {
          const taken = new Set(players.map(([n]) => nameKey(n)));
          const clubs = (await espnOf(job)).map(([, names]) => names);
          for (const [name, url] of clubFits(people.filter(p => !/\/default|defaultAssets/i.test(p.url || '')), clubs, sameNameish)) if (!taken.has(nameKey(name))) taken.add(nameKey(name)) && players.push([name, url]);
        }
        if (players.length >= 300) await store.put(`sports/${job}/photos.json`, { built, players });
        done[job] = players.length >= 300 ? players.length : 'kept';
      } else if (job === 'cutouts:names') {
        // Whose cutouts to look up: the cups' squads without an official photo.
        const covered = new Set();
        for (const k of ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1', 'mls']) for (const [n] of (await store.json(`sports/${k}/photos.json`))?.players || []) covered.add(nameKey(n));
        const espn = new Map();
        for (const k of CUTOUT_LEAGUES) for (const [id, names] of await espnOf(k)) espn.set(id, names);
        const carried = (await store.json('sports/cutouts/photos.json')) || {};
        const names = pendingNames({ espn, covered, carried, now });
        await store.put('sports/cutouts/pending.json', { built, names });
        done[job] = names.length;
      }
    } catch (e) {
      done[job] = `failed: ${String(e?.message || e).slice(0, 80)}`;
    }
  }
  return done;
}

// Every hour: a few cutouts looked up (TheSportsDB's free key: one every 2.1 s).
export const CUTOUTS_PER_HOUR = 20;
// Turned away (TheSportsDB's 429, as every run 11-14: two minutes of the Runner's time an hour
// waiting for nothing): the run ends at once and the next waits CUTOUTS_REST.
export const CUTOUTS_REST = 6 * 3_600_000;
export async function runCutouts({ store, now = Date.now(), sleep, search }) {
  const doc = await store.json('sports/cutouts/pending.json');
  const pending = doc?.names || [];
  if (!pending.length) return { left: 0 };
  if (doc.rest > now) return { resting: true, left: pending.length };
  const kept = (await store.json('sports/cutouts/photos.json')) || {};
  const got = await cutouts({ names: pending, carried: kept, budget: CUTOUTS_PER_HOUR, now, waitOnLimit: false, ...(sleep ? { sleep } : {}), ...(search ? { search } : {}) });
  await store.put('sports/cutouts/photos.json', { built: new Date(now).toISOString().slice(0, 10), players: got.players, none: got.none });
  await store.put('sports/cutouts/pending.json', { built: new Date(now).toISOString().slice(0, 10), names: got.left, ...(got.limited ? { rest: now + CUTOUTS_REST } : {}) });
  return { asked: got.asked, left: got.left.length, ...(got.limited ? { limited: true } : {}) };
}
