// The family's own tools for an AI app that doesn't know Orbit: what it can ask (orbit_guide), one
// search over every app (orbit_search), and the person's day out of all of them (orbit_today).
import { fail, schema, S, L, RO, dayArg, dayOf, DAY } from './common.js';
import { GUIDE, APP_ALIAS } from './guide.js';

const APPS = Object.keys(GUIDE);
const SEARCH_MS = 9000;
const TODAY_MS = 15_000;
const within = (ms, make) => {
  let timer;
  const late = new Promise((_, no) => (timer = setTimeout(() => no(new Error('late')), ms)));
  return Promise.race([Promise.resolve().then(make), late]).finally(() => clearTimeout(timer));
};
// The day, a part an app: each its own tool's answer, cut to what a day needs. `of` gives nothing
// (undefined) when the app has nothing for that day, so an app the person doesn't use isn't named.
const has = list => (list?.length ? list : undefined);
const TODAY = {
  class: {
    tools: day => [['class_timetable', { date: day }], ['class_todos', {}]],
    of: ([t, d], day) => {
      if (t.note && !t.lessons) return undefined;
      const soon = new Date(Date.parse(day) + 2 * DAY).toISOString().slice(0, 10);
      const out = {
        ...(t.dayOff ? { dayOff: t.dayOff } : {}),
        ...(t.offFrom ? { note: t.note } : {}),
        lessons: has((t.lessons || []).map(l => [l.time, l.subject, l.room, l.swappedFrom && '調課'].filter(Boolean).join(' '))),
        due: has((d.todos || []).filter(x => x.due && x.due <= soon).slice(0, 8).map(x => ({ what: [x.subject, x.text].filter(Boolean).join(' '), kind: x.kindName, due: x.due }))),
        countdowns: has((d.countdowns || []).filter(c => c.daysLeft >= 0 && c.daysLeft <= 60).slice(0, 3).map(c => `${c.name}: ${c.daysLeft} 天`))
      };
      return out.lessons || out.due || out.countdowns || (out.dayOff && d.todos) ? out : undefined;
    }
  },
  weather: {
    tools: (day, today) => [['weather_forecast', day === today ? { hours: 0 } : { date: day }]],
    of: ([w]) => (w.summary || w.day ? { for: w.for, summary: w.summary, ...(w.now ? { now: `${w.now.temp}° ${w.now.sky}` } : {}), rainNext2h: w.rainNext2h, ...(w.day ? Object.fromEntries(['high', 'low', 'rain', 'sky'].filter(k => w.day[k] != null).map(k => [k, w.day[k]])) : {}), ...(w.warnings?.length ? { warnings: w.warnings } : {}), ...(w.dayOff ? { dayOff: w.dayOff } : {}), advice: has((w.advice || []).slice(0, 3)) } : undefined)
  },
  sports: {
    tools: day => [['sports_day', { date: day }], ['sports_follows', {}]],
    of: ([d, f]) => {
      const mine = new Set((f.following || []).filter(x => !x.player).map(x => `${x.league}:${x.id}`));
      const theirs = g => [g.home, g.away].some(t => t?.id && mine.has(`${g.league}:${t.id}`));
      const all = (d.leagues || []).flatMap(l => l.games || []);
      const games = (d.picks?.length ? d.picks : all.filter(theirs)).slice(0, 5);
      return has(games.map(g => ({ time: g.time, game: g.name || `${g.away?.name} @ ${g.home?.name}`, league: g.leagueName, status: g.status, ...(g.score ? { score: g.score } : {}), ...(g.why ? { why: g.why } : {}), channels: has((g.channels || []).slice(0, 3).map(c => `${c.service || c.channel}${c.yours ? '（你有）' : ''}`)), link: g.link })));
    }
  },
  transit: {
    tools: () => [['transit_saved', {}]],
    of: ([t], day) => {
      const wd = `星期${'日一二三四五六'[new Date(`${day}T00:00:00Z`).getUTCDay()]}`;
      return has((t.trips || []).filter(x => (x.date ? x.date === day : x.days?.includes(wd))).map(x => ({ trip: x.name || `${x.from} → ${x.to}`, ...(x.time ? { time: x.time, by: x.by } : {}) })));
    }
  },
  money: {
    tools: () => [['money_summary', {}]],
    only: true,
    of: ([m]) => {
      if (m.spending == null) return undefined;
      const coming = Object.fromEntries(Object.entries(m.coming || {}).filter(([, v]) => v?.length).map(([k, v]) => [k, v.slice(0, 3)]));
      return m.spends || Object.keys(coming).length ? { spentThisMonth: m.spending, ...(m.usualMonth?.byToday ? { usuallyByNow: m.usualMonth.byToday } : {}), ...(Object.keys(coming).length ? { coming } : {}) } : undefined;
    }
  },
  words: {
    only: true,
    tools: () => [['words_progress', {}]],
    of: ([w]) => (w.dueToday || w.streakDays || w.answersToday ? { dueToday: w.dueToday, answersToday: w.answersToday, dailyGoal: w.dailyGoal, streakDays: w.streakDays } : undefined)
  }
};

export function orbitTools({ tools, finders }) {
  const appKey = v => {
    const s = String(v || '').trim().toLowerCase();
    return (GUIDE[s] ? s : APP_ALIAS[s]) || APPS.find(k => GUIDE[k].name.toLowerCase().includes(s)) || fail(`No app "${v}". One of: ${APPS.join(', ')}.`);
  };
  return [
    {
      name: 'orbit_guide',
      title: 'How to use Orbit: what to ask, and which tool',
      description: `What Orbit can answer and change, with real questions and the tool for each. Call it first if you haven’t used Orbit before, or when no tool seems to fit. \`app\` for one app in full: ${APPS.join(', ')}.`,
      inputSchema: schema({ app: S('One app in full (default: all, briefly)') }),
      annotations: RO,
      run: a => {
        const all = tools();
        if (!a.app) return { apps: APPS.map(k => ({ app: k, name: GUIDE[k].name, what: GUIDE[k].what, ask: GUIDE[k].ask.slice(0, 3).map(([q, tool]) => ({ question: q, tool })) })), search: 'orbit_search finds anything by name', undo: 'orbit_history and orbit_restore undo a change' };
        const k = appKey(a.app);
        const g = GUIDE[k];
        return {
          app: k,
          name: g.name,
          what: g.what,
          ask: g.ask.map(([q, tool]) => ({ question: q, tool })),
          tools: all.filter(t => t.name.startsWith(`${k}_`)).map(t => ({ tool: t.name, does: t.title.replace(/^[^:]+: /, ''), changesData: !t.annotations.readOnlyHint })),
          ...(g.app ? { onlyInTheApp: g.app } : {})
        };
      }
    },
    {
      name: 'orbit_today',
      title: 'The person’s day, from every app',
      description: `The person’s day in one answer, from the apps they use: classes and homework due, the weather at home, their teams’ games with channels, trips planned, this month’s spending and bills coming, words to review. Use for “我今天要幹嘛”, “明天有什麼事”, “good morning”, “what’s on today”. Only what there is that day; for more on any part, use that app’s own tools.`,
      inputSchema: schema({ date: S('YYYY-MM-DD, or today (default) / tomorrow'), apps: L('Only these parts', { enum: Object.keys(TODAY) }) }),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        const today = dayOf(now);
        const day = dayArg(a.date, now);
        const all = tools();
        // (`only`: the parts that are about now, spending and words to review, left out of another day.)
        const keys = (a.apps?.length ? a.apps.filter(k => TODAY[k]) : Object.keys(TODAY)).filter(k => day === today || !TODAY[k].only);
        const unread = [];
        const parts = await Promise.all(
          keys.map(async k => {
            try {
              const got = await within(TODAY_MS, () => Promise.all(TODAY[k].tools(day, today).map(([name, args]) => all.find(t => t.name === name).run(args, ctx))));
              const out = TODAY[k].of(got, day);
              return out === undefined ? null : [k, out];
            } catch (e) {
              // (No home pinned, nothing saved: not theirs to hear about. Slow or down: said.)
              if (!/^(No place is pinned|Nothing saved)/.test(e.message)) unread.push(k);
              return null;
            }
          })
        );
        const said = Object.fromEntries(parts.filter(Boolean));
        return { date: day, weekday: `星期${'日一二三四五六'[new Date(`${day}T00:00:00Z`).getUTCDay()]}`, ...(day === today ? { now: new Date(now + 8 * 3_600_000).toISOString().slice(11, 16) } : {}), ...said, ...(unread.length ? { couldNotRead: unread } : {}), ...(Object.keys(said).length ? {} : { note: 'Nothing is kept for this day in the apps this person uses.' }), link: 'https://orbit.jaypengx.com/app/' };
      }
    },
    {
      name: 'orbit_search',
      title: 'Search Orbit by name',
      description: `Find something by name across Orbit: a team, player or league, a law, bill or legislator, a news story, an English word, a stock, a bus route or saved place, a university department. Each hit says which tool opens it, with its arguments. Use when it isn’t clear which app a name belongs to. \`app\` keeps to one of: ${[...finders.keys()].join(', ')}.`,
      inputSchema: schema({ query: S('A name, in Chinese or English'), app: S('Only this app') }, ['query']),
      annotations: RO,
      run: async (a, ctx) => {
        const q = String(a.query || '').trim().slice(0, 80) || fail('query is what to look for.');
        const only = a.app ? appKey(a.app) : '';
        if (only && !finders.has(only)) fail(`${GUIDE[only].name} has nothing to search by name; orbit_guide says what it answers.`);
        const keys = only ? [only] : [...finders.keys()];
        const unread = [];
        const lists = await Promise.all(
          keys.map(k =>
            within(SEARCH_MS, () => finders.get(k)(q, ctx))
              .then(hits => (hits || []).slice(0, only ? 20 : 6).map(h => ({ app: k, ...h })))
              .catch(() => (unread.push(k), []))
          )
        );
        const hits = lists.flat();
        return { query: q, hits, ...(unread.length ? { couldNotSearch: unread } : {}), ...(hits.length ? {} : { note: unread.length ? 'Nothing found in the apps that could be read.' : 'Nothing by that name. Try the full name, or the other language.' }) };
      }
    }
  ];
}

// ---- Ready-made asks, in the AI app's own menu (MCP prompts) ----
// What each puts to the AI is a person's own words, with the tool to use.
const arg = (name, description, required = false) => ({ name, description, required });
export const PROMPTS = [
  { name: 'today', title: '今天 My day', description: '課表、天氣、比賽、要繳的錢，一次看完', arguments: [arg('date', '哪一天（today、tomorrow 或 YYYY-MM-DD）')], say: a => `用 Orbit 的 orbit_today 看我${a.date ? ` ${a.date} ` : '今天'}有什麼事，幾行說完：先說最快到的、最需要準備的。` },
  { name: 'watch_tonight', title: '今晚看什麼 What to watch tonight', description: '今天值得看的比賽和台灣的轉播', arguments: [arg('team', '只看這一隊')], say: a => (a.team ? `用 Orbit 的 sports_game 看「${a.team}」的比賽幾點、哪裡看，還有賽前重點。` : '用 Orbit 的 sports_day 看今天的比賽，挑最值得看的一到三場，說幾點、哪個台或平台、為什麼。') },
  { name: 'get_there', title: '怎麼去 How to get there', description: '大眾運輸怎麼走，現在的班次', arguments: [arg('to', '要去哪裡', true), arg('from', '從哪裡出發'), arg('arrive_by', '幾點前要到（HH:MM）')], say: a => `用 Orbit 的 transit_plan，幫我找${a.from ? `從「${a.from}」` : ''}去「${a.to}」的走法${a.arrive_by ? `，${a.arrive_by} 前要到` : ''}。說最好的一個：幾點出門、搭什麼、在哪裡轉、幾點到；有更省錢或更少轉乘的再補一句。${a.from ? '' : '不知道我從哪裡出發就先問我。'}` },
  { name: 'review_words', title: '複習單字 Review words', description: '考我今天該複習的單字，答完會記到 Orbit', arguments: [arg('count', '幾個字（預設 10）')], say: a => `用 Orbit 的 words_quiz 考我 ${Number(a.count) || 10} 個單字，一次問一題，等我回答再用 words_answer 記下來並告訴我對錯；答錯的教我怎麼記。最後說我這次對幾題。` },
  { name: 'month_spending', title: '這個月花費 This month’s spending', description: '花了多少、花在哪、跟平常比', arguments: [arg('month', '哪個月（YYYY-MM）')], say: a => `用 Orbit 的 money_summary 看我${a.month ? ` ${a.month} ` : '這個月'}花了多少、主要花在哪、跟平常比怎樣、接下來有什麼要付。幾行就好。` }
];
export function promptOf(name, args = {}) {
  const p = PROMPTS.find(x => x.name === name) || fail(`Unknown prompt: ${name}`);
  const a = Object.fromEntries(p.arguments.map(x => [x.name, String(args?.[x.name] ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)]));
  for (const x of p.arguments) if (x.required && !a[x.name]) fail(`${x.name} is needed.`);
  return { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.say(a) } }] };
}
