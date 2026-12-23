// CPBL's months whole, for Orbit Sports (its 賽事 and the season archive),
// the builders (watch, win probability, season bounds) and the data proxy.
// cpbl.com.tw answers no server (GitHub's in the US, nor the proxy's in
// Taiwan, 2026-10-13), and the proxy's route reads TheSportsDB's 16 days
// nearest now; so each day this reads every day of the month from
// TheSportsDB one at a time (cpblMonthWhole, ~45 s) and keeps the month
// whole in R2, at the mirror's address, which the data proxy answers from
// (sports.js readKept) until the month's next game begins. A month over is
// kept for good; the season's months ahead are read in turn (aheadOf).

import { CATALOG, asiaMonthUrl, asiaMonthOf, TSDB_DAY, TSDB_CPBL, parseTsdbDay } from '../kit/catalog.mjs';
import { mirrorPath } from '../kit/mirror.mjs';
import { FOREVER } from '../sports.js';
import { cpblOff } from '../asia-baseball.js';
import { within } from './within.js';

// CPBL's month ('2026-09') whole: TheSportsDB's list of every day in it,
// one day at a time `gap` apart (66 games on 26 days for September, none
// refused at 1.5 s). A day refused (429) waits and is asked again; a day
// never read leaves the month not `whole` (read again next run).
export async function cpblMonthWhole(ym, { day, league, parse, now = Date.now(), gap = 1500, wait = 30_000, sleep = ms => new Promise(r => setTimeout(r, ms)), get = url => within(30_000, signal => fetch(url, { signal, headers: { 'User-Agent': 'Orbit/1.0 (https://github.com/JayPengX/Orbit-Core)' } })) } = {}) {
  const [y, m] = ym.split('-').map(Number);
  const days = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const games = [];
  const read = [];
  let whole = true;
  for (const d of days) {
    let list = null;
    for (let attempt = 0; attempt < 3 && !list; attempt++) {
      try {
        const res = await get(`${day}?d=${d}&l=${league}`);
        if (res.ok) list = parse(await res.json(), now);
        else if (res.status === 429) await sleep(wait);
        else await sleep(gap * 2);
      } catch {
        await sleep(gap * 2);
      }
    }
    if (list) games.push(...list), read.push(d);
    else whole = false;
    await sleep(gap);
  }
  const seen = new Set();
  return {
    league: 'cpbl',
    month: ym,
    games: games.filter(g => !seen.has(g.id) && seen.add(g.id)).sort((a, b) => a.start.localeCompare(b.start)),
    // (Cut short, the days read: the data proxy counts the past ones as read, so a phone doesn't ask TheSportsDB for them again.)
    ...(whole ? { whole: 1 } : { read })
  };
}

export const ASIA_HOUR = 15;
// The season's months still to come (March to November: 台灣大賽 is over in
// early November), from next month; in December to February, the coming season's.
export function seasonAhead(now) {
  const [y, m] = asiaMonthOf(now).split('-').map(Number);
  const year = m >= 12 ? y + 1 : y;
  const out = [];
  for (let k = 3; k <= 11; k++) if (year > y || k > m) out.push(`${year}-${String(k).padStart(2, '0')}`);
  return out;
}
// Months ahead to read (CPBL put out 2027's dates on 2026-11-24; the route reads
// only two weeks ahead): the next one each run, and one more of the rest in
// turn (each about weekly), once TheSportsDB lists that season at all (one ask).
async function aheadOf(now, get = url => within(30_000, signal => fetch(url, { signal }))) {
  const ahead = seasonAhead(now);
  if (!ahead.length) return [];
  const listed = await get(`${TSDB_DAY.replace('eventsday', 'eventsseason')}?id=${TSDB_CPBL}&s=${ahead[0].slice(0, 4)}`)
    .then(r => (r.ok ? r.json() : null))
    .then(x => Boolean(x?.events?.length), () => false);
  if (!listed) return [];
  const rest = ahead.slice(1);
  return [ahead[0], ...(rest.length ? [rest[Math.floor(now / 86_400_000) % rest.length]] : [])];
}
// The month now (and, its first three days, the last one too: its last games' finals).
export async function runAsia({ store, now = Date.now(), get, sleep }) {
  if (!CATALOG.cpbl?.asia) return { off: true };
  // (December to February, none: each night read December's 31 empty days again, 12-23.)
  const months = [asiaMonthOf(now)];
  if (new Date(now + 8 * 3_600_000).getUTCDate() <= 3) months.unshift(asiaMonthOf(now - 4 * 86_400_000));
  for (let i = months.length - 1; i >= 0; i--) if (cpblOff(Number(months[i].slice(5)))) months.splice(i, 1);
  // Then one earlier month of the season not kept whole (a day refused, or
  // kept cut short by the route before only whole months settled), the
  // latest first: one a run (a month's days one at a time, with TheSportsDB's
  // waits, can take minutes).
  const [y, m] = asiaMonthOf(now).split('-').map(Number);
  for (let k = m - 1; k >= 3; k--) {
    const ym = `${y}-${String(k).padStart(2, '0')}`;
    if (months.includes(ym)) continue;
    if ((await store.json(`${mirrorPath(asiaMonthUrl(CATALOG.cpbl.asia, ym), '')}.gz`))?.data?.whole) continue;
    months.push(ym);
    break;
  }
  months.push(...(await aheadOf(now, get)));
  const out = {};
  const settled = g => g.state === 'post' || g.state === 'void' || (g.state === 'pre' && Date.parse(g.start) < now - 6 * 3_600_000);
  for (const ym of months) {
    const url = asiaMonthUrl(CATALOG.cpbl.asia, ym);
    const key = `${mirrorPath(url, '')}.gz`;
    const kept = (await store.json(key))?.data;
    let data = await cpblMonthWhole(ym, { day: TSDB_DAY, league: TSDB_CPBL, parse: parseTsdbDay, now, ...(get ? { get } : {}), ...(sleep ? { sleep } : {}) });
    // Days refused: the copy with more of the month.
    if (!data.whole && (kept?.games?.length || 0) > data.games.length) data = kept;
    if (!data?.games?.length) continue;
    const open = data.games.filter(g => !settled(g)).map(g => Date.parse(g.start)).filter(Number.isFinite);
    // Good until its next game begins (then the route's live list); a month all over, for good.
    const until = open.length ? Math.min(...open) : FOREVER;
    await store.put(key, { until, data });
    out[ym] = { games: data.games.length, whole: Boolean(data.whole) };
  }
  return out;
}
