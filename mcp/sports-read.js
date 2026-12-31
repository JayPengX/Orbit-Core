// The AI apps' door: Orbit Sports' games as a person reads them (Jay 12-20: the connector gave
// a day's 推薦 as bare ESPN ids, "make it actually useful"). Each game resolved here, the way
// the app shows it: the two sides in Chinese (the kit's names), the start in Taiwan time,
// how it stands, the score; each day's picks as the app saved them on the Pass.
//
// What a pick is (Orbit-Sports app.js pickRecord, the payload's `picks`): for each Taiwan day
// and league, the games on TV here by id, the league's chosen game of its hour marked '*'
// (picks.mjs leagueChoices), written by the phone while the day is today. 推薦 (pastPick) is a
// '*' game of a league followed as a league (no team of it followed: watchedLeagues), and every
// game of a followed team or a followed game. A day with no record (one the app wasn't opened
// on) has picks from follows alone.
//
// Reads: ESPN's scoreboards and standings, and the TPBL's and CPBL's months
// (asia-baseball.orbit), each through `read(url)` (the data proxy's own, sports.js readThrough;
// the development server reads them straight). Pure but for `read`.
import { LEAGUES, espnDaysOf, scoreboardUrl, eventsOfPages, localEvent, SITE } from '../kit/sports-espn.mjs';

const TPE = 8 * 3_600_000;
const WEEKDAY = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
export const twDayOf = ms => new Date(ms + TPE).toISOString().slice(0, 10);
const twClock = ms => new Date(ms + TPE).toISOString().slice(11, 16);
const twIso = ms => `${new Date(ms + TPE).toISOString().slice(0, 16)}+08:00`;
export const weekdayOf = day => WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()];
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const leagueName = k => LEAGUES[k]?.zh || k;

// A game's state in words: 未開始, 進行中 (with ESPN's own clock words), 終場, 延期/取消.
function stateWords(status) {
  if (status?.void) return { state: 'void', words: '延期或取消' };
  if (status?.state === 'post' || status?.completed) return { state: 'post', words: /OT|overtime|延長/i.test(status?.detail || '') ? `終場（${status.detail}）` : '終場' };
  if (status?.state === 'in') return { state: 'in', words: `進行中${status?.detail ? `（${status.detail}）` : ''}` };
  return { state: 'pre', words: status?.delayed ? '延後開賽' : '未開始' };
}
const side = s => (s ? { name: s.name || s.en || '', ...(s.en && s.en !== s.name ? { en: s.en } : {}), ...(s.id ? { id: String(s.id) } : {}), ...(s.record ? { record: s.record } : {}) } : null);

// One ESPN match (kit parseScoreboard's shape, localEvent'd) as a line a person reads.
export function espnGame(e) {
  const start = Date.parse(e.start);
  const st = stateWords(e.status);
  const scored = st.state !== 'pre' && e.home?.score !== '' && e.away?.score !== '';
  const out = {
    league: e.league,
    leagueName: leagueName(e.league),
    id: String(e.id),
    time: e.timeTbd ? '時間未定' : twClock(start),
    start: twIso(start),
    away: side(e.away),
    home: side(e.home),
    matchup: `${e.away?.name || '?'} vs ${e.home?.name || '?'}`,
    status: st.words,
    state: st.state,
    ...(scored ? { score: `${e.away.name} ${e.away.score} – ${e.home.score} ${e.home.name}`, ...(st.state === 'post' ? { winner: e.home.winner ? e.home.name : e.away.winner ? e.away.name : '平手' } : {}) } : {}),
    ...(e.venue ? { venue: e.venue } : {}),
    ...(e.note ? { note: e.note } : {}),
    ...(e.series?.summary ? { series: e.series.summary } : {}),
    ...(e.stage?.zh && e.stage.key !== 'regular' ? { stage: e.stage.zh } : {})
  };
  return out;
}
// A race weekend (F1): each session in Taiwan time, the top three of a finished one.
export function espnRace(e) {
  return {
    league: e.league,
    leagueName: leagueName(e.league),
    id: String(e.id),
    name: e.name,
    ...(e.venue ? { venue: e.venue } : {}),
    sessions: (e.sessions || []).map(x => {
      const st = stateWords(x.status);
      const ms = Date.parse(x.start);
      return { session: x.name || x.abbr, time: twClock(ms), date: twDayOf(ms), start: twIso(ms), status: st.words, ...(st.state === 'post' ? { top3: (x.field || []).slice(0, 3).map(s => s.name) } : {}) };
    })
  };
}
// One TPBL / CPBL game (asia-baseball.js tpblGame / cpbl shape) the same way.
export function asiaGame(league, g) {
  const start = Date.parse(g.start);
  const words = { pre: '未開始', in: '進行中', post: '終場', void: '延期或取消' }[g.state] || '未開始';
  const scored = (g.state === 'post' || g.state === 'in') && g.homeScore != null && g.awayScore != null;
  const name = s => s?.zh || s?.en || '?';
  return {
    league,
    leagueName: leagueName(league),
    id: String(g.id),
    time: twClock(start),
    start: twIso(start),
    away: { name: name(g.away), ...(g.away?.en ? { en: g.away.en } : {}) },
    home: { name: name(g.home), ...(g.home?.en ? { en: g.home.en } : {}) },
    matchup: `${name(g.away)} vs ${name(g.home)}`,
    status: words,
    state: g.state || 'pre',
    ...(scored ? { score: `${name(g.away)} ${g.awayScore} – ${g.homeScore} ${name(g.home)}`, ...(g.state === 'post' ? { winner: g.homeScore > g.awayScore ? name(g.home) : g.awayScore > g.homeScore ? name(g.away) : '平手' } : {}) } : {}),
    ...(g.venue ? { venue: g.venue } : {}),
    ...(g.watch ? { watch: g.watch } : {})
  };
}

const monthsOf = day => {
  const start = Date.parse(`${day}T00:00:00+08:00`);
  return [...new Set([start, start + 86_399_000].map(t => new Date(t).toISOString().slice(0, 7)))];
};
// One league's games of a Taiwan day, read and resolved. null: not read (a failure, never "no games").
export async function leagueDay(league, day, read, now = Date.now()) {
  const l = LEAGUES[league];
  if (!l) return null;
  const safe = url => Promise.resolve(read(url)).catch(() => null);
  if (l.asia) {
    const pages = await Promise.all(monthsOf(day).map(m => safe(`https://asia-baseball.orbit/${l.asia}/${m}.json`)));
    if (!pages.some(p => Array.isArray(p?.games))) return null;
    const seen = new Set();
    return pages
      .flatMap(p => p?.games || [])
      .filter(g => g?.start && twDayOf(Date.parse(g.start)) === day && !seen.has(g.id) && seen.add(g.id))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
      .map(g => asiaGame(league, g));
  }
  if (!l.espn) return null;
  const dates = espnDaysOf(day);
  const pages = await Promise.all(dates.map(d => safe(scoreboardUrl(league, d))));
  const events = eventsOfPages(league, dates, pages);
  if (!events) return null;
  const local = events.map(e => localEvent(e, 'zh'));
  if (l.kind === 'field') return local.filter(e => (e.sessions || []).some(x => twDayOf(Date.parse(x.start)) === day)).map(espnRace);
  return local
    .filter(e => e.start && twDayOf(Date.parse(e.start)) === day)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(espnGame);
}

// The person's Orbit Sports data (the Pass's `match`): what's shown, followed, picked.
export function followsOf(v) {
  const leagues = Array.isArray(v?.leagues) ? v.leagues.filter(k => LEAGUES[k]) : [];
  const follows = (Array.isArray(v?.follows) ? v.follows : []).filter(f => f && LEAGUES[f.league]);
  const games = (Array.isArray(v?.games) ? v.games : []).filter(g => g && typeof g === 'object');
  const teamLeagues = new Set(follows.map(f => f.league));
  return { leagues, follows, games, watched: leagues.filter(k => !teamLeagues.has(k)), picks: v?.picks && typeof v.picks === 'object' ? v.picks : {} };
}
// A day's record of one league (pickRecord.get): { chosen: Set, tv: Set } or null. ('@<ms>',
// when the list was written (Orbit Sports lib/pickrecord.mjs), is no game.)
export function recordOf(picks, day, league) {
  const list = picks?.[day]?.[league];
  if (!Array.isArray(list)) return null;
  const ids = list.filter(x => typeof x === 'string' && !x.startsWith('@'));
  return { chosen: new Set(ids.filter(x => x.startsWith('*')).map(x => x.slice(1))), tv: new Set(ids.map(x => x.replace(/^\*/, ''))) };
}

// A day of games for the person: each league's games, every game marked as the app marks it
// (pick: 推薦, why; onTv: 台灣有轉播, from the app's record), the picks gathered first.
// `leagues`: which leagues (default: the ones shown and those of the teams followed).
export async function sportsDay({ day, data, leagues = null, read, now = Date.now() }) {
  const mine = followsOf(data);
  const keys = (leagues?.length ? leagues : [...new Set([...mine.leagues, ...mine.follows.map(f => f.league), ...mine.games.map(g => g.league)])]).filter(k => LEAGUES[k]);
  const byLeague = {};
  const missed = [];
  await Promise.all(
    keys.map(async k => {
      const list = await leagueDay(k, day, read, now);
      if (list == null) missed.push(k);
      else byLeague[k] = list;
    })
  );
  const picks = [];
  const recorded = Boolean(mine.picks[day]);
  for (const k of keys) {
    const rec = recordOf(mine.picks, day, k);
    for (const g of byLeague[k] || []) {
      if (!g.home) continue;
      const team = mine.follows.find(f => f.league === k && !f.athlete && (String(f.id) === g.home.id || String(f.id) === g.away.id));
      const followedGame = mine.games.some(x => x.league === k && String(x.id) === g.id);
      const chosen = rec?.chosen.has(g.id) && mine.watched.includes(k);
      if (rec?.tv.has(g.id)) g.onTv = true;
      if (team || followedGame || chosen) {
        g.pick = true;
        g.why = team ? `你追蹤的 ${team.name}` : followedGame ? '你追蹤的比賽' : rec?.chosen.size > 1 ? '這個時段的推薦' : '今日推薦';
        picks.push(g);
      }
    }
  }
  picks.sort((a, b) => a.start.localeCompare(b.start));
  const order = keys.filter(k => byLeague[k]);
  return {
    date: day,
    weekday: weekdayOf(day),
    picks,
    ...(recorded ? {} : { picksNote: 'Orbit Sports 這天沒有存下推薦（App 沒在這天打開過），推薦只算追蹤的球隊與比賽。' }),
    leagues: order.map(k => ({ key: k, name: leagueName(k), games: byLeague[k] })),
    ...(missed.length ? { couldNotRead: missed.map(k => ({ key: k, name: leagueName(k) })) } : {})
  };
}

// A league's table (ESPN's standings: a league's whole table or each group's).
export const standingsUrl = league => `${SITE.replace('/apis/site/v2/sports', '/apis/v2/sports')}/${LEAGUES[league].espn}/standings`;
const STAT_NAMES = { wins: '勝', losses: '敗', ties: '和', points: '積分', gamesPlayed: '場', winPercent: '勝率', gamesBehind: '勝差', pointDifferential: '淨勝', streak: '連', overtimeLosses: '延敗' };
export function parseStandings(league, data) {
  const groups = [];
  const walk = (node, name) => {
    const entries = node?.standings?.entries;
    if (Array.isArray(entries) && entries.length) groups.push({ name: node.name || name || '', entries });
    for (const c of node?.children || []) walk(c, c.name);
  };
  walk(data, data?.name);
  const sport = LEAGUES[league]?.sport;
  const want = sport === 'soccer' ? ['gamesPlayed', 'wins', 'ties', 'losses', 'pointDifferential', 'points'] : sport === 'racing' ? ['points'] : ['wins', 'losses', 'winPercent', 'gamesBehind', 'streak'];
  return groups.map(g => {
    const rows = g.entries.map(en => {
      const stats = Object.fromEntries((en.stats || []).map(s => [s.name || s.type, s.displayValue ?? s.value]));
      const team = en.team || en.athlete || {};
      const local = localEvent({ kind: 'match', league, home: { id: String(team.id ?? ''), name: team.displayName || team.name || '', en: team.displayName || team.name || '' }, away: null }, 'zh').home;
      const rank = Number(stats.rank ?? stats.playoffSeed ?? 0) || null;
      return { ...(rank ? { rank } : {}), team: local?.name || team.displayName || '', ...Object.fromEntries(want.filter(k => stats[k] != null && stats[k] !== '').map(k => [STAT_NAMES[k], stats[k]])) };
    });
    const sorted = rows.some(r => r.rank) ? rows.sort((a, b) => (a.rank || 99) - (b.rank || 99)) : rows;
    return { group: g.name, table: sorted };
  });
}
