// Football's season numbers, every player's and every club's, from ESPN's
// core API (sports.core.api.espn.com: its season statistics, the same
// numbers its own match centre shows), for Orbit Sports' 數據 (Jay 12-13:
// FotMob locked its API; "replace it", free sources only). Built in GitHub
// Actions (tools/football-stats.mjs, football.yml: a read a player, about
// seven thousand a run, past what a Worker may ask) into the family's data:
// sports/<league>/stats.json.
//
// What ESPN has that FotMob had: goals, assists, minutes, shots, on target,
// chances created (its shot assists), big chances created, accurate passes
// and long balls, tackles, interceptions, clearances, recoveries, clean
// sheets, saves and the goals behind them, cards; a club's xG and xG against,
// possession, corners. What it hasn't: a rating, a player's xG and xA,
// dribbles, goals prevented, set-piece goals.

// A player's numbers kept, in the pack's column order (ESPN's names).
export const PLAYER_COLS = ['appearances', 'minutes', 'totalGoals', 'goalAssists', 'totalShots', 'shotsOnTarget', 'shotAssists', 'bigChanceCreated', 'accuratePasses', 'accurateLongBalls', 'totalTackles', 'interceptions', 'effectiveClearance', 'recoveries', 'cleanSheet', 'saves', 'goalsConceded', 'foulsSuffered', 'foulsCommitted', 'offsides', 'yellowCards', 'redCards', 'touchesInOppBox'];
// A club's.
export const TEAM_COLS = ['appearances', 'totalGoals', 'goalsConceded', 'possessionPct', 'avgExpectedGoals', 'avgExpectedGoalsConceded', 'shotsOnTarget', 'bigChanceCreated', 'accuratePasses', 'cleanSheet', 'totalTackles', 'interceptions', 'saves', 'wonCorners'];

// ESPN's statistics answer as { name: number } (each name's first, across its categories).
export function statsOf(data) {
  const out = {};
  for (const c of data?.splits?.categories || []) for (const s of c?.stats || []) if (!(s.name in out) && Number.isFinite(Number(s.value))) out[s.name] = Number(s.value);
  return out;
}
// A club's roster for the competition (ESPN's site API): its season, and each player who has played in it.
// (A roster with no numbers at all, MLS's in its playoffs: everyone, the core's own appearances to tell.)
export function rosterPlayers(data) {
  const all = (data?.athletes || []).flatMap(x => (Array.isArray(x?.items) ? x.items : [x])).filter(a => a?.id);
  const apps = a => {
    for (const c of a.statistics?.splits?.categories || []) for (const s of c.stats || []) if (s.name === 'appearances') return Number(s.value) || 0;
    return 0;
  };
  const counted = all.some(a => a.statistics);
  return {
    season: Number(data?.season?.year) || null,
    players: all.filter(a => !counted || apps(a) > 0).map(a => ({ id: String(a.id), name: a.displayName || a.fullName || '', pos: a.position?.abbreviation || '' }))
  };
}
const cols = (stats, names) => names.map(n => (Number.isFinite(stats?.[n]) ? Math.round(stats[n] * 1000) / 1000 : null));
// The file: { at, league, season, cols, players: [[id, team, name, pos, …cols]], tcols, teams: [[id, …tcols]],
// clubs: { id: [name, short, abbr, logo] } (ESPN's; TheSportsDB's badge where ESPN has none), badges: { id: url } (those).
export function footballPack({ league, season, at = Date.now(), players = [], teams = [], clubs = [], badges = {} }) {
  return {
    at,
    league,
    season,
    cols: PLAYER_COLS,
    players: players.filter(p => p.stats?.appearances > 0).map(p => [p.id, String(p.team), p.name, p.pos, ...cols(p.stats, PLAYER_COLS)]),
    tcols: TEAM_COLS,
    teams: teams.filter(t => t.stats).map(t => [String(t.id), ...cols(t.stats, TEAM_COLS)]),
    clubs: Object.fromEntries(clubs.map(t => [String(t.id), [t.displayName || '', t.shortDisplayName || t.displayName || '', t.abbreviation || '', t.logos?.[0]?.href || badges[t.id] || '']])),
    badges
  };
}
// A run's file kept only when it holds as much as the last (a run ESPN half turned away never
// replaces a whole one): the players and clubs it has, at least nine in ten of the last's.
export const wholeEnough = (next, last) => !last || (next.players.length >= 0.9 * (last.players?.length || 0) && next.teams.length >= 0.9 * (last.teams?.length || 0));
