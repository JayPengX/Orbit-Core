// ---- Orbit Sports (運動) -------------------------------------------------------------
// The games, channels, teams and players are Orbit Sports' own answers (its ask.mjs, asked through
// ctx.deps.ask); what the person follows is read and changed here.
import { fail, schema, S, N, B, L, RO, RW, DEL, askFor, dayArg } from './common.js';
import { LEAGUES, findLeagues } from '../kit/sports-espn.mjs';
import { sportsDay, followsOf, leagueName, yours } from './sports-read.js';

const SERVICES = { elta: '愛爾達 ELTA.tv', hami: 'Hami Video 電視運動館', cpbltv: 'Hami Video CPBLTV', appletv: 'Apple TV', netflix: 'Netflix', videoland: '緯來體育', dazn: 'DAZN', leaguepass: 'NBA League Pass', gamepass: 'DAZN NFL Game Pass', youtube: 'YouTube' };
const LEAGUE = 'League, by key or name in Chinese or English: nba, mlb, cpbl 中職, tpbl, nfl, epl 英超, laliga 西甲, ucl 歐冠, f1…';
const TEAM = 'Team name in Chinese or English, or part of it: 曼聯, Lakers';

export function sportsTools({ current, view, edit, finder }) {
  const ask = (ctx, q, args) => askFor(ctx, 'sports', 'match', q, args);
  const sportsEdit = (ctx, fn) =>
    edit(ctx, 'match', async (v, now) => {
      const out = await fn(v, now);
      out.value.t = now;
      return out;
    });
  const servicesOf = async ctx => (await current(ctx, 'match').catch(() => null))?.value?.services || ['elta', 'netflix', 'youtube'];
  const leagueKey = k => {
    const s = String(k || '').trim();
    const exact = Object.keys(LEAGUES).find(x => [x, LEAGUES[x].zh, LEAGUES[x].en].some(n => n.toLowerCase() === s.toLowerCase()));
    return exact || (s.length > 1 && findLeagues(s)[0]) || fail(`No league "${s}". Keys: ${Object.keys(LEAGUES).map(x => `${x} ${LEAGUES[x].zh}`).join(', ')}.`);
  };
  const serviceKey = k => {
    const s = String(k || '').trim().toLowerCase();
    return (SERVICES[s] ? s : s.length > 1 && Object.keys(SERVICES).find(x => SERVICES[x].toLowerCase().includes(s))) || fail(`No service "${k}". One of: ${Object.entries(SERVICES).map(([x, n]) => `${x} (${n})`).join(', ')}.`);
  };
  const optional = (args, key, fn) => (args[key] ? { [key]: fn(args[key]) } : {});

  finder('sports', async (q, ctx) => {
    const r = await ask(ctx, 'find', { q });
    return [
      ...(r.leagues || []).map(l => ({ kind: 'league', name: l.name, open: { tool: 'sports_games', args: { league: l.key } } })),
      ...(r.teams || []).map(t => ({ kind: 'team', name: t.name, about: t.leagueName, open: { tool: 'sports_team', args: { league: t.league, id: t.id } } })),
      ...(r.players || []).map(p => ({ kind: 'player', name: p.name, about: p.about || p.leagueName, open: { tool: 'sports_player', args: { league: p.league, id: p.id } } }))
    ];
  });

  return [
    {
      name: 'sports_day',
      title: 'Sports: one day’s games, picks and channels',
      description:
        'One Taiwan day of the leagues and teams the person follows (default today): `picks` first (推薦: their teams’ games and the app’s choices, with why), then the other games. Each has the teams, Taiwan time, status, score, and where to watch in Taiwan (`channels`; `yours` marks a service they have). Use for “今天有什麼比賽”, “what should I watch tonight”, “last night’s scores”. For someone with nothing saved, pass `leagues`.',
      inputSchema: schema({ date: S('YYYY-MM-DD in Taiwan, or today / tomorrow / yesterday (default today)'), leagues: L(`These leagues instead of theirs. ${LEAGUE}`) }),
      annotations: RO,
      run: async (a, ctx) => {
        const day = dayArg(a.date, ctx.deps.now());
        const { value } = await current(ctx, 'match');
        const leagues = (a.leagues || []).map(leagueKey);
        const out = await sportsDay({ day, data: value || {}, leagues, ask: (keys, from) => ask(ctx, 'games', { leagues: keys, from, days: 1 }) });
        if (!value && !leagues.length) out.note = 'Nothing is followed on this Pass yet. Pass leagues to see a league’s games.';
        return out;
      }
    },
    {
      name: 'sports_games',
      title: 'Sports: a league’s schedule, scores and channels',
      description: 'A league’s games over 1–14 Taiwan days (default: today and the next 6), with times, scores and channels; `team` keeps one team’s. Use for “這週英超賽程”, “NBA scores on Sunday”. For one team’s next game sports_team is quicker; for one game in full, sports_game.',
      inputSchema: schema({ league: S(LEAGUE), from: S('First day: YYYY-MM-DD, today, tomorrow, yesterday (default today)'), days: N('How many days, 1–14 (default 7)'), team: S('Only this team’s games') }, ['league']),
      annotations: RO,
      run: async (a, ctx) => {
        const league = leagueKey(a.league);
        const [out, services] = await Promise.all([ask(ctx, 'games', { leagues: [league], from: dayArg(a.from, ctx.deps.now()), days: Math.max(1, Math.min(14, Math.round(Number(a.days) || 7))) }), servicesOf(ctx)]);
        if (out.couldNotRead?.length) fail(`${leagueName(league)} can’t be read just now; try again in a minute.`);
        const t = String(a.team || '').trim().toLowerCase();
        const games = (out.leagues[0]?.games || []).filter(g => !t || [g.home?.name, g.home?.en, g.away?.name, g.away?.en, g.name].some(x => String(x || '').toLowerCase().includes(t))).map(g => yours(g, services));
        return { league, leagueName: leagueName(league), from: out.from, to: out.to, games, ...(games.length ? {} : { note: t ? `No ${a.team} games in these days; sports_team finds its next one.` : 'No games in these days.' }) };
      }
    },
    {
      name: 'sports_game',
      title: 'Sports: one game in full (channels, box score, line-ups)',
      description:
        'Everything about one game, by `team` (its game on now, else the one just over with `nextGame`, else the next; or on `date`) or by `league` and `id` from another tool. Before it: channels, win chance, line-ups, injuries, form, past meetings. During and after: score by period, goals or deciding plays, leaders, highlights video, replay. More with `parts`. Use for “曼聯今晚哪裡看”, “how did the Lakers win”, “湖人先發”. An F1 weekend: league f1, with `race` (a name, next or last): every session, channels, results, grid.',
      inputSchema: schema({ team: S(TEAM), date: S('That team’s game on this day, YYYY-MM-DD or today / tomorrow / yesterday'), league: S(LEAGUE), id: S('The game’s id'), race: S('F1 only: a grand prix’s name, next or last'), parts: L('More of it: boxscore, stats, lineups, plays, injuries, history, form; F1: season', { enum: ['boxscore', 'stats', 'lineups', 'plays', 'injuries', 'history', 'form', 'season'] }) }),
      annotations: RO,
      run: async (a, ctx) => {
        const league = a.league ? leagueKey(a.league) : '';
        if (!a.team && !a.id && league !== 'f1') fail('Give a team’s name, or a league and a game’s id (sports_day and sports_games list them).');
        if (a.id && !league) fail('A game’s id needs its league too.');
        const q = league === 'f1' ? ask(ctx, 'race', { id: a.id, race: a.race || a.team || '', parts: a.parts }) : ask(ctx, 'game', { league, id: a.id, team: a.team, ...optional(a, 'date', d => dayArg(d, ctx.deps.now())), parts: a.parts });
        const [out, services] = await Promise.all([q, servicesOf(ctx)]);
        if (out.nextGame) yours(out.nextGame, services);
        return yours(out, services);
      }
    },
    {
      name: 'sports_guide',
      title: 'Sports: the TV guide (節目表) in Taiwan',
      description: `What sport is on Taiwan’s TV and streaming services on a day (default today): each program’s time, teams, channel, commentary language and link. Use for “愛爾達今天播什麼”, “what’s on Netflix this week”, “現在有什麼直播”. Services: ${Object.keys(SERVICES).join(', ')}.`,
      inputSchema: schema({ date: S('YYYY-MM-DD, today, tomorrow (default today)'), service: S('One service: a key or its name (default all)'), league: S(`Only this league. ${LEAGUE}`) }),
      annotations: RO,
      run: async (a, ctx) => {
        const [out, services] = await Promise.all([ask(ctx, 'guide', { day: dayArg(a.date, ctx.deps.now()), ...optional(a, 'service', serviceKey), ...optional(a, 'league', leagueKey) }), servicesOf(ctx)]);
        out.services = (out.services || []).map(s => ({ ...s, ...(services.includes(s.service) ? { yours: true } : {}) })).sort((x, y) => Number(y.yours || 0) - Number(x.yours || 0));
        return out;
      }
    },
    {
      name: 'sports_team',
      title: 'Sports: a team’s page',
      description: 'One team: record and place, next games with channels, recent results, streak, injuries. With `parts`: roster, leaders, stats. Use for “曼聯下一場”, “when do the Lakers play next”, “勇士傷兵”.',
      inputSchema: schema({ team: S(TEAM), league: S(`Only if the name is shared. ${LEAGUE}`), id: S('Its id, with its league'), parts: L('roster, injuries, leaders, stats', { enum: ['roster', 'injuries', 'leaders', 'stats'] }), games: N('How many next and recent games (default 5, at most 40)') }),
      annotations: RO,
      run: async (a, ctx) => {
        if (!a.team && !a.id) fail('Give a team’s name.');
        const [out, services] = await Promise.all([ask(ctx, 'team', { ...a, ...optional(a, 'league', leagueKey) }), servicesOf(ctx)]);
        for (const g of [...(out.onNow || []), ...(out.next || [])]) yours(g, services);
        return out;
      }
    },
    {
      name: 'sports_player',
      title: 'Sports: a player’s page',
      description: 'One player or driver: team, position, age, injury, this season’s numbers with rank, last games, awards. With `parts`: games (a longer log), splits, career. Use for “Doncic 這季數據”, “is Haaland injured”. English full name; the TPBL’s in Chinese.',
      inputSchema: schema({ player: S('Name, e.g. Luka Doncic'), league: S(LEAGUE), id: S('Their id, with their league'), parts: L('games, splits, career', { enum: ['games', 'splits', 'career'] }) }),
      annotations: RO,
      run: (a, ctx) => (a.player || a.id ? ask(ctx, 'player', { ...a, ...optional(a, 'league', leagueKey) }) : fail('Give a player’s name.'))
    },
    {
      name: 'sports_standings',
      title: 'Sports: table, leaders, bracket and title odds',
      description: 'How a league stands. `view`: table (default: each group’s ranks and numbers), leaders (who leads each stat; `stat` one of them in full, `of` players or teams), bracket (playoffs or knock-outs), odds (title, relegation and award chances from Polymarket prices). Use for “英超排名”, “NBA scoring leaders”, “歐冠對戰表”, “誰會奪冠”.',
      inputSchema: schema({ league: S(LEAGUE), view: S('table, leaders, bracket or odds', { enum: ['table', 'leaders', 'bracket', 'odds'] }), stat: S('leaders: one stat, e.g. 得分, assists, 全壘打'), of: S('leaders: players (default) or teams', { enum: ['players', 'teams'] }), limit: N('leaders: how many for one stat (default 10)') }, ['league']),
      annotations: RO,
      run: (a, ctx) => {
        const league = leagueKey(a.league);
        if (a.view === 'leaders' || (!a.view && a.stat)) return ask(ctx, 'leaders', { league, stat: a.stat, of: a.of, limit: a.limit });
        return ask(ctx, { bracket: 'bracket', odds: 'odds' }[a.view] || 'table', { league });
      }
    },
    {
      name: 'sports_follows',
      title: 'Sports: what the person follows',
      description: 'The leagues shown (in their order), the teams, players and single games followed, the streaming services they have, and their notice hours. `choices` lists every league and service that can be added.',
      inputSchema: schema({ choices: B('Also list every league and service') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'match', v => {
          const mine = followsOf(v);
          return {
            leagues: mine.leagues.map(k => ({ key: k, name: leagueName(k) })),
            following: mine.follows.map(f => ({ league: f.league, leagueName: leagueName(f.league), id: String(f.id), name: f.name, ...(f.athlete ? { player: true } : {}) })),
            games: mine.games.map(g => ({ id: String(g.id), league: g.league, name: g.away && g.home ? `${g.away.name} vs ${g.home.name}` : g.name || '', ...(g.start ? { start: g.start } : {}) })),
            services: (v.services || ['elta', 'netflix', 'youtube']).map(k => ({ key: k, name: SERVICES[k] || k })),
            notices: { quietHours: v.quiet || 'the app’s own (late night)', followsAlsoInQuietHours: v.loud === true },
            ...(a.choices ? { allLeagues: Object.entries(LEAGUES).map(([k, l]) => ({ key: k, name: l.zh })), allServices: SERVICES } : {})
          };
        })
    },
    {
      name: 'sports_follow',
      title: 'Sports: follow a team, player or game',
      description: 'Follow one team or player by name, or one game by league and id: its games then lead the person’s day and their phone gets its notices. A team’s league is added too. Undo with sports_unfollow.',
      inputSchema: schema({ team: S(TEAM), player: S('A player’s name'), game: S('A game’s id, with its league'), league: S(`Needed for a game; else only if the name is shared. ${LEAGUE}`) }),
      annotations: RW,
      run: async (a, ctx) => {
        if ([a.team, a.player, a.game].filter(Boolean).length !== 1) fail('Give one of team, player or game.');
        const hit = await ask(ctx, 'follow', { ...a, ...optional(a, 'league', leagueKey) });
        return sportsEdit(ctx, v => {
          const f = hit.put;
          const list = hit.kind === 'game' ? 'games' : 'follows';
          v[list] = Array.isArray(v[list]) ? v[list] : [];
          if (v[list].some(x => x.league === f.league && String(x.id) === String(f.id))) fail(`Already followed: ${hit.name}.`);
          v[list].push(f);
          const added = hit.kind !== 'game' && !(v.leagues || []).includes(f.league);
          if (added) v.leagues = [...(v.leagues || []), f.league];
          return { value: v, result: { followed: hit.name, league: leagueName(f.league), id: String(f.id), ...(added ? { leagueAdded: leagueName(f.league) } : {}), ...(hit.others?.length ? { otherTeamsByThatName: hit.others } : {}) } };
        });
      }
    },
    {
      name: 'sports_unfollow',
      title: 'Sports: stop following a team, player or game',
      description: 'Stop following a team or player, by name or by league and id, or one game by its id (sports_follows lists them). Undo with sports_follow.',
      inputSchema: schema({ name: S('The team’s or player’s name'), league: S('Its league key'), id: S('Its id'), game: S('A followed game’s id') }),
      annotations: DEL,
      run: (a, ctx) =>
        sportsEdit(ctx, async v => {
          if (a.game) {
            const g = (v.games || []).find(x => String(x?.id ?? x) === String(a.game)) || fail(`No followed game ${a.game}. sports_follows lists them.`);
            v.games = v.games.filter(x => x !== g);
            return { value: v, result: { unfollowedGame: String(a.game) } };
          }
          const n = String(a.name || '').trim().toLowerCase();
          const league = a.league ? leagueKey(a.league) : '';
          const among = (v.follows || []).filter(x => !league || x.league === league);
          let f = a.id ? among.find(x => String(x.id) === String(a.id)) : n ? among.find(x => String(x.name).toLowerCase().includes(n)) : null;
          // (Kept by its English name: a Chinese one is looked up.)
          if (!f && n) {
            const r = await ask(ctx, 'find', { q: a.name, league }).catch(() => ({}));
            f = among.find(x => [...(r.teams || []), ...(r.players || [])].some(t => t.league === x.league && String(t.id) === String(x.id)));
          }
          if (!f) fail('No such team or player is followed. sports_follows lists them.');
          v.follows = v.follows.filter(x => x !== f);
          return { value: v, result: { unfollowed: f.name, league: leagueName(f.league) } };
        })
    },
    {
      name: 'sports_leagues',
      title: 'Sports: leagues, services and notice hours',
      description: 'Change what Orbit Sports shows: `add` or `remove` leagues, set their `order`, set the streaming `services` the person has (picks and channels go by them), the `quiet` hours without notices, and `loud` (true: followed teams notify in quiet hours too). Only what is given changes.',
      inputSchema: schema({ add: L(`Leagues to add. ${LEAGUE}`), remove: L('Leagues to remove'), order: L('Leagues to put first, in this order'), services: L(`All the services they have: ${Object.keys(SERVICES).join(', ')}`), quiet: { type: 'object', description: 'Hours without notices, 0–23: { from: 23, to: 7 }', properties: { from: { type: 'integer', minimum: 0, maximum: 23 }, to: { type: 'integer', minimum: 0, maximum: 23 } } }, loud: B('Followed teams’ notices in quiet hours too') }),
      annotations: RW,
      run: (a, ctx) =>
        sportsEdit(ctx, v => {
          if (!['add', 'remove', 'order', 'services', 'quiet', 'loud'].some(k => a[k] !== undefined)) fail('Nothing to change: give add, remove, order, services, quiet or loud.');
          const gone = new Set((a.remove || []).map(leagueKey));
          const list = [...new Set([...(a.order || []).map(leagueKey).filter(k => (v.leagues || []).includes(k) || (a.add || []).map(leagueKey).includes(k)), ...(v.leagues || []), ...(a.add || []).map(leagueKey)])];
          v.leagues = list.filter(k => !gone.has(k));
          if (a.services) v.services = Object.keys(SERVICES).filter(k => a.services.map(serviceKey).includes(k));
          if (a.quiet) {
            const ok = n => Number.isInteger(n) && n >= 0 && n < 24;
            if (!ok(a.quiet.from) || !ok(a.quiet.to)) fail('quiet is { from, to }, each an hour 0–23.');
            v.quiet = { from: a.quiet.from, to: a.quiet.to };
          }
          if (a.loud !== undefined) a.loud ? (v.loud = true) : delete v.loud;
          return { value: v, result: { leagues: v.leagues.map(k => ({ key: k, name: leagueName(k) })), services: (v.services || []).map(k => SERVICES[k] || k), ...(v.quiet ? { quiet: v.quiet } : {}), loud: v.loud === true } };
        })
    }
  ];
}
