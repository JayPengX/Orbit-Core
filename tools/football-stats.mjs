// ---- tools/football-stats.mjs: football's season numbers, built off Cloudflare ----
// Every player's and club's season in each of Orbit Sports' football leagues,
// from ESPN (builders/football.js): each club's roster for the competition
// (site API: who has played), then each of those players' season and the
// club's own (core API), a read each, six at a time. A cup's clubs ESPN has
// no badge for get TheSportsDB's (by name, its free key's pace). GitHub
// Actions runs it (.github/workflows/football.yml) and writes
//
//   sports/<league>/stats.json   builders/football.js footballPack
//
// to R2 through the proxy's /data/push (DATA_PUSH_SECRET). A league's file
// replaces the last only when it holds about as much (wholeEnough).
//
//   node tools/football-stats.mjs [--only epl,mls] [--dry] [--out dir] [--via-proxy]
//   (--dry: built and counted, nothing written; --out: the files written there too;
//   --via-proxy: ESPN's site API through the proxy's dev door, for a machine that can't reach it)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEAGUES } from '../kit/sports-espn.mjs';
import { statsOf, rosterPlayers, footballPack, wholeEnough } from '../builders/football.js';

const args = process.argv.slice(2);
const opt = name => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const API = (process.env.ORBIT_API || 'https://orbit-workers-proxy.pengzjay.workers.dev').replace(/\/$/, '');
const SECRET = process.env.DATA_PUSH_SECRET || '';
const DRY = Boolean(opt('dry'));
const OUT = typeof opt('out') === 'string' ? opt('out') : null;
const VIA = Boolean(opt('via-proxy'));
const ONLY = typeof opt('only') === 'string' ? opt('only').split(',') : null;
const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const CORE = 'https://sports.core.api.espn.com/v2/sports';
const TSDB = 'https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=';
const AT_ONCE = 6;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url, { tries = 3 } = {}) {
  const via = VIA && url.startsWith('https://site.api.espn.com/');
  const at = via ? `${API}/sports-proxy?url=${encodeURIComponent(url)}` : url;
  for (let k = 0; ; k++) {
    const r = await fetch(at, { headers: via ? { Origin: 'http://localhost:8080' } : { 'User-Agent': 'Mozilla/5.0 (orbit-football)' }, signal: AbortSignal.timeout(20_000) }).catch(e => ({ ok: false, status: String(e?.message || e) }));
    if (r.ok) return r.json();
    // (No stats for a player or a stage: ESPN's 404, nothing to ask again.)
    if (r.status === 404 || k >= tries - 1) return null;
    await sleep(1500 * (k + 1));
  }
}
// A queue: `n` at a time.
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}
let asked = 0;
const read = url => (asked++, getJson(url));

async function league(key) {
  const path = LEAGUES[key].espn;
  const slug = path.split('/')[1];
  const list = await read(`${SITE}/${path}/teams?limit=200`);
  const clubs = (list?.sports?.[0]?.leagues?.[0]?.teams || []).map(x => x.team).filter(t => t?.id);
  if (!clubs.length) return null;
  const rosters = await pool(clubs, AT_ONCE, t => read(`${SITE}/${path}/teams/${t.id}/roster`).then(rosterPlayers));
  const season = rosters.map(r => r?.season).find(Boolean);
  if (!season) return null;
  const base = `${CORE}/soccer/leagues/${slug}/seasons/${season}/types/1`;
  const teams = await pool(clubs, AT_ONCE, async t => ({ id: t.id, stats: statsOf(await read(`${base}/teams/${t.id}/statistics`)) }));
  const people = clubs.flatMap((t, i) => (rosters[i]?.players || []).map(p => ({ ...p, team: t.id })));
  const players = await pool(people, AT_ONCE, async p => {
    const stats = statsOf(await read(`${base}/athletes/${p.id}/statistics`));
    return Object.keys(stats).length ? { ...p, stats } : p;
  });
  // A cup's clubs without a badge on ESPN (the FA Cup's non-league sides): TheSportsDB's, by name, 2.1 s apart.
  const badges = {};
  if (LEAGUES[key].cup)
    for (const t of clubs.filter(t => !t.logos?.length)) {
      await sleep(2100);
      const hit = (await read(TSDB + encodeURIComponent(t.displayName)))?.teams?.find(x => x?.strSport === 'Soccer' && x.strBadge);
      if (hit) badges[t.id] = hit.strBadge;
    }
  return footballPack({ league: key, season, players, teams: teams.map(t => (Object.keys(t.stats).length ? t : { id: t.id })), clubs, badges });
}

// data.js /data/push: frames of [u32 path length][path][u32 size][bytes].
function frame(path, text) {
  const p = Buffer.from(path);
  const b = Buffer.from(text);
  const head = Buffer.alloc(8 + p.length);
  head.writeUInt32BE(p.length, 0);
  p.copy(head, 4);
  head.writeUInt32BE(b.length, 4 + p.length);
  return Buffer.concat([head, b]);
}
async function push(path, text) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(`${API}/data/push`, { method: 'POST', headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/octet-stream' }, body: frame(path, text) }).catch(e => ({ ok: false, status: String(e) }));
    if (r.ok) return true;
    if (tries >= 3) return console.log(`::warning::football: ${path} push ${r.status}`), false;
    await sleep(3000 * (tries + 1));
  }
}

const keys = Object.keys(LEAGUES).filter(k => LEAGUES[k].sport === 'soccer' && LEAGUES[k].espn && (!ONLY || ONLY.includes(k)));
if (!DRY && !SECRET) {
  console.error('football: no DATA_PUSH_SECRET');
  process.exit(1);
}
let failed = 0;
for (const key of keys) {
  const t0 = Date.now();
  const n0 = asked;
  const pack = await league(key).catch(e => (console.log(`::warning::football: ${key} ${e?.message || e}`), null));
  const path = `sports/${key}/stats.json`;
  if (!pack) {
    failed++;
    console.log(`${key}: not built`);
    continue;
  }
  const last = await fetch(`${API}/data/${path}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const text = JSON.stringify(pack);
  console.log(`${key}: ${pack.players.length} players, ${pack.teams.length} clubs, ${Object.keys(pack.badges).length} badges, season ${pack.season}; ${asked - n0} reads, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${(text.length / 1024).toFixed(0)} KB`);
  if (OUT) mkdirSync(OUT, { recursive: true }), writeFileSync(join(OUT, `${key}.json`), text);
  if (DRY) continue;
  if (!wholeEnough(pack, last)) {
    console.log(`::warning::football: ${key} kept the last (${pack.players.length} players against ${last.players.length})`);
    continue;
  }
  if (!(await push(path, text))) failed++;
}
// (A league or two not built ends the run green with a warning: the next run tries again; all of them, red.)
if (failed && failed === keys.length) process.exit(1);
