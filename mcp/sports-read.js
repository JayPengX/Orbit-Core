// A day of Orbit Sports for the person: the games Orbit Sports' own code reads (its ask.mjs `games`:
// names in Chinese, Taiwan times, scores, the channels), each marked as the app marks it (推薦, 追蹤)
// from the person's own data, which stays here.
import { LEAGUES } from '../kit/sports-espn.mjs';
import { DAY, TPE, dayOf } from './common.js';

export const addDays = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) - TPE + n * DAY);
export const leagueName = k => LEAGUES[k]?.zh || k;

// The person's Orbit Sports data (the Pass's `match`): what's shown, followed, picked.
export function followsOf(v) {
  const leagues = Array.isArray(v?.leagues) ? v.leagues.filter(k => LEAGUES[k]) : [];
  const follows = (Array.isArray(v?.follows) ? v.follows : []).filter(f => f && LEAGUES[f.league]);
  const games = (Array.isArray(v?.games) ? v.games : []).filter(g => g && typeof g === 'object');
  const teamLeagues = new Set(follows.map(f => f.league));
  return { leagues, follows, games, watched: leagues.filter(k => !teamLeagues.has(k)), picks: v?.picks && typeof v.picks === 'object' ? v.picks : {} };
}
// A day's record of one league (pickRecord.get): { chosen: Set } or null. ('@<ms>', when the list
// was written (Orbit Sports lib/pickrecord.mjs), is no game.)
export function recordOf(picks, day, league) {
  const list = picks?.[day]?.[league];
  if (!Array.isArray(list)) return null;
  return { chosen: new Set(list.filter(x => typeof x === 'string' && x.startsWith('*')).map(x => x.slice(1))) };
}

// The channels of a game's row, the person's own services first and marked.
export function yours(row, services) {
  const mark = r => {
    if (Array.isArray(r?.channels)) r.channels = r.channels.map(({ svc, ...c }) => ({ ...c, ...(services?.includes(svc) ? { yours: true } : {}) })).sort((a, b) => Number(b.yours || 0) - Number(a.yours || 0));
    r?.sessions?.forEach(mark);
    return r;
  };
  return mark(row);
}

// `ask(leagues, day)`: Sports' `games`. `leagues`: which leagues (default: the ones shown and those followed).
export async function sportsDay({ day, data, leagues = null, ask }) {
  const mine = followsOf(data);
  const keys = (leagues?.length ? leagues : [...new Set([...mine.leagues, ...mine.follows.map(f => f.league), ...mine.games.map(g => g.league)])]).filter(k => LEAGUES[k]);
  const got = keys.length ? await ask(keys, day) : { leagues: [], couldNotRead: [] };
  const picks = [];
  for (const l of got.leagues) {
    const rec = recordOf(mine.picks, day, l.key);
    for (const g of l.games) {
      yours(g, data?.services);
      if (!g.home) continue;
      const team = mine.follows.find(f => f.league === l.key && !f.athlete && (String(f.id) === g.home.id || String(f.id) === g.away?.id));
      const followed = mine.games.some(x => x.league === l.key && String(x.id) === g.id);
      const chosen = rec?.chosen.has(g.id) && mine.watched.includes(l.key);
      if (!team && !followed && !chosen) continue;
      g.pick = true;
      g.why = team ? `你追蹤的 ${[g.home, g.away].find(s => s?.id === String(team.id))?.name || team.name}` : followed ? '你追蹤的比賽' : rec.chosen.size > 1 ? '這個時段的推薦' : '今日推薦';
      picks.push(g);
    }
  }
  picks.sort((a, b) => a.start.localeCompare(b.start));
  const picked = new Set(picks);
  return {
    date: day,
    picks,
    ...(mine.picks[day] ? {} : { picksNote: 'Orbit Sports 這天沒有存下推薦（App 沒在這天打開過），推薦只算追蹤的球隊與比賽。' }),
    // (A pick is said once, above.)
    leagues: got.leagues.map(l => ({ ...l, games: l.games.filter(g => !picked.has(g)) })).filter(l => l.games.length),
    ...(got.couldNotRead?.length ? { couldNotRead: got.couldNotRead } : {})
  };
}
