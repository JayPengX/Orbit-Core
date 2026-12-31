// ---- Orbit Sports (運動) -------------------------------------------------------------
import { isDay, fail, schema, S, N, B, RO, RW, DEL } from './common.js';
import { LEAGUES } from '../kit/sports-espn.mjs';
import { sportsDay, leagueDay, parseStandings, standingsUrl, addDays, weekdayOf, twDayOf } from './sports-read.js';

export function sportsTools({ current, view, edit }) {
  const leagueName = k => LEAGUES[k]?.zh || k;
  const sportsEdit = (ctx, fn) =>
    edit(ctx, 'match', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  // Scores and schedules read as the app reads them (sports-read.js), through the data proxy.
  const sportsRead = ctx => url => (ctx.deps.sportsRead ? ctx.deps.sportsRead(ctx.env, url) : fail('Scores can’t be read here.'));
  const leagueKey = k => {
    const s = String(k || '').trim();
    const found = LEAGUES[s.toLowerCase()] ? s.toLowerCase() : Object.keys(LEAGUES).find(x => LEAGUES[x].zh === s || LEAGUES[x].en.toLowerCase() === s.toLowerCase() || LEAGUES[x].zh.includes(s));
    return found || fail(`No league "${s}". Keys: ${Object.keys(LEAGUES).join(', ')}.`);
  };
  const dayArg = (d, now) => (d == null || d === '' || d === 'today' ? twDayOf(now) : d === 'tomorrow' ? addDays(twDayOf(now), 1) : d === 'yesterday' ? addDays(twDayOf(now), -1) : isDay(d) ? d : fail('date is YYYY-MM-DD (Taiwan), or today / tomorrow / yesterday.'));
  const sports = [
    {
      name: 'sports_day',
      title: 'Orbit Sports: a day’s games and today’s picks',
      description:
        'Orbit Sports (運動) for one Taiwan day (default today): the games the app recommends (推薦 `picks`: each league’s chosen game as the app saved it, and every game of a team or game the person follows), then every game of the leagues they show, each with the two teams in Chinese, the start in Taiwan time, how it stands (未開始, 進行中, 終場), the score and the winner, and whether it’s on TV in Taiwan. Use this for “今天推薦的球賽”, tonight’s games, last night’s results. `leagues` picks other leagues (keys or names: nba, mlb, cpbl 中職, tpbl, epl 英超, ucl 歐冠, f1…).',
      inputSchema: schema({ date: S('YYYY-MM-DD in Taiwan, or today / tomorrow / yesterday (default today)'), leagues: { type: 'array', items: { type: 'string' }, description: 'League keys or names instead of the person’s own' } }),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        const day = dayArg(a.date, now);
        const { value } = await current(ctx, 'match');
        const leagues = (a.leagues || []).map(leagueKey);
        const out = await sportsDay({ day, data: value || {}, leagues, read: sportsRead(ctx), now });
        if (!value && !leagues.length) out.note = 'Orbit Sports has nothing saved on this Pass yet: these are no one’s picks. Pass leagues to see a league’s games.';
        return out;
      }
    },
    {
      name: 'sports_games',
      title: 'Orbit Sports: a league’s schedule and scores',
      description: 'One league’s games over up to 14 Taiwan days (default: today and the next 6), each with the teams in Chinese, the start in Taiwan time, how it stands and the score; `team` keeps only that team’s (Chinese or English name, part of it). For a team’s next game or recent results, a week’s fixtures, a past day’s scores.',
      inputSchema: schema({ league: S('League key or name: nba, mlb, cpbl, tpbl, epl, laliga, ucl, f1…'), from: S('First day, YYYY-MM-DD in Taiwan, or today / yesterday (default today)'), days: N('How many days (1–14, default 7)'), team: S('Only this team’s games') }, ['league']),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        const league = leagueKey(a.league);
        const from = dayArg(a.from, now);
        const n = Math.max(1, Math.min(14, Math.round(Number(a.days) || 7)));
        const days = Array.from({ length: n }, (_, i) => addDays(from, i));
        const read = sportsRead(ctx);
        const lists = await Promise.all(days.map(d => leagueDay(league, d, read, now)));
        const t = String(a.team || '').trim().toLowerCase();
        const hit = g => !t || [g.home?.name, g.home?.en, g.away?.name, g.away?.en, g.name].some(x => String(x || '').toLowerCase().includes(t));
        const out = days.map((d, i) => ({ date: d, weekday: weekdayOf(d), ...(lists[i] == null ? { couldNotRead: true } : { games: lists[i].filter(hit) }) })).filter(x => x.couldNotRead || x.games.length);
        return { league, leagueName: LEAGUES[league].zh, from, to: days[days.length - 1], days: out, ...(out.length ? {} : { note: t ? `No ${a.team} games in these days.` : 'No games in these days.' }) };
      }
    },
    {
      name: 'sports_standings',
      title: 'Orbit Sports: a league’s table',
      description: 'A league’s standings now (each conference, division or group): rank, team in Chinese, and the numbers that matter for its sport (勝 敗 勝率 勝差 for basketball and baseball; 場 勝 和 敗 淨勝 積分 for football; F1 points). Not for the TPBL or CPBL.',
      inputSchema: schema({ league: S('League key or name: nba, mlb, epl, laliga, ucl, f1…') }, ['league']),
      annotations: RO,
      run: async (a, ctx) => {
        const league = leagueKey(a.league);
        if (!LEAGUES[league].espn) fail(`${LEAGUES[league].zh}’s table isn’t read here.`);
        const data = await sportsRead(ctx)(standingsUrl(league));
        if (!data) fail('The table couldn’t be read just now; try again in a minute.');
        const groups = parseStandings(league, data);
        return { league, leagueName: LEAGUES[league].zh, groups, ...(groups.length ? {} : { note: 'No table yet (the season hasn’t started).' }) };
      }
    },
    {
      name: 'sports_follows',
      title: 'Orbit Sports: what is followed',
      description: 'Orbit Sports (運動): the leagues shown (MLB, 中職, NBA, 英超, F1…), the teams and players followed, and the games followed. With choices: every league that can be shown, by key.',
      inputSchema: schema({ choices: B('Also list every league that can be added') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'match', v => ({
          leagues: (v.leagues || []).map(k => ({ key: k, name: leagueName(k) })),
          following: (v.follows || []).map(f => ({ league: f.league, leagueName: leagueName(f.league), id: f.id, name: f.name, ...(f.athlete ? { player: true } : {}) })),
          games: (v.games || []).map(g => (typeof g === 'object' ? { id: g.id, league: g.league, name: g.name || g.title || '' } : { id: g })),
          ...(a.choices ? { canAdd: Object.entries(LEAGUES).map(([k, l]) => ({ key: k, name: l.zh })) } : {})
        }))
    },
    {
      name: 'sports_leagues',
      title: 'Orbit Sports: add or remove leagues',
      description: 'Add or remove leagues shown in Orbit Sports, by key (see sports_follows with choices: mlb, cpbl 中職, nba, tpbl, nfl, epl 英超, laliga, ucl, f1…). Following a team is done in the app (it needs the team’s pick there).',
      inputSchema: schema({ add: { type: 'array', items: { type: 'string' }, description: 'League keys to add' }, remove: { type: 'array', items: { type: 'string' }, description: 'League keys to remove' } }),
      annotations: RW,
      run: (a, ctx) =>
        sportsEdit(ctx, v => {
          const list = new Set(Array.isArray(v.leagues) ? v.leagues : []);
          for (const k of a.add || []) (LEAGUES[k] ? list.add(k) : fail(`No league "${k}". Call sports_follows with choices.`));
          for (const k of a.remove || []) list.delete(k);
          v.leagues = Object.keys(LEAGUES).filter(k => list.has(k)).concat([...list].filter(k => !LEAGUES[k]));
          return { value: v, result: { leagues: v.leagues.map(k => ({ key: k, name: leagueName(k) })) } };
        })
    },
    {
      name: 'sports_unfollow',
      title: 'Orbit Sports: stop following a team, player or game',
      description: 'Stop following a team or player (its league and id from sports_follows), or a followed game (game: its id) in Orbit Sports.',
      inputSchema: schema({ league: S('The team’s or player’s league key'), id: S('The team’s or player’s id'), game: S('A followed game’s id') }),
      annotations: DEL,
      run: (a, ctx) =>
        sportsEdit(ctx, v => {
          if (a.game) {
            const before = (v.games || []).length;
            v.games = (v.games || []).filter(g => String(typeof g === 'object' ? g.id : g) !== String(a.game));
            if (v.games.length === before) fail(`No followed game ${a.game}.`);
            return { value: v, result: { unfollowedGame: a.game } };
          }
          const f = (v.follows || []).find(x => String(x.id) === String(a.id) && (!a.league || x.league === a.league)) || fail('No such team or player followed. Call sports_follows.');
          v.follows = v.follows.filter(x => x !== f);
          return { value: v, result: { unfollowed: f.name, league: leagueName(f.league) } };
        })
    }
  ];
  return sports;
}
