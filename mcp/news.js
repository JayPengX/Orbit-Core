// ---- Orbit News (新聞) ---------------------------------------------------------------
// Today's list, the follows and the reading are read here; a story in full, the search, the app's picks
// and the outlets are Orbit News' own code's answers (its ask.mjs, asked through ctx.deps.ask).
import { TPE, DAY, dayOf, text, obj, fail, schema, S, N, B, RO, RW, askFor } from './common.js';
import { TOPICS, OUTLETS, outletOf } from '../kit/news-outlets.mjs';

export function newsTools({ current, pub, view, edit, finder }) {
  const ask = (ctx, q, args) => askFor(ctx, 'news', 'news', q, Object.fromEntries(Object.entries(args).filter(([, v]) => v != null && v !== '')));
  const topicOf = id => TOPICS.find(t => [t.id, t.zh, t.en?.toLowerCase()].includes(String(id).toLowerCase())) || null;
  const outletBy = id => outletOf(id) || Object.values(OUTLETS).find(o => o.zh === id || o.en?.toLowerCase() === String(id).toLowerCase()) || null;
  const PICKS = ['five', 'missed', 'follows', 'breaking', 'video', 'topics'];
  finder('news', async (q, ctx) => {
    const r = await ask(ctx, 'search', { q, limit: 3 });
    return [...(r.outlets || []).slice(0, 2).map(o => ({ kind: 'news outlet', name: o.name, open: { tool: 'news_search', args: { outlet: o.id } } })), ...r.stories.map(x => ({ kind: 'story', name: x.title, about: `${x.updated}, ${x.outlets} outlets`, open: { tool: 'news_story', args: { id: x.id } } }))];
  });
  const followed = v => Object.entries(obj(v.follow)).filter(([, m]) => m > 0);
  const shownFollow = k => (k.startsWith('t:') ? { kind: 'topic', id: k.slice(2), name: topicOf(k.slice(2))?.zh || k.slice(2) } : k.startsWith('o:') ? { kind: 'outlet', id: k.slice(2), name: outletOf(k.slice(2))?.zh || k.slice(2) } : { kind: 'words', id: k.slice(2), name: k.slice(2) });
  // The day's stories as the app lists them (builders/news.js news/index.json in the family's data).
  // (`note`: the editor's title and points, builders/news-edit.js: the story's own or one just written for this ask.)
  const storyOf = (x, mine, note = x.ai) => {
    const items = (x.items || []).map(([o, title, url, at]) => ({ outlet: outletOf(o)?.zh || o, id: o, title, url, at }));
    const own = items.find(i => mine.has(`o:${i.id}`));
    return {
      id: x.id,
      title: note?.t || x.title,
      ...(note?.t ? { points: note.p || [], outletsTitle: x.title } : {}),
      ...(note?.tz ? { titleZh: note.tz, pointsZh: note.pz || [] } : {}),
      ...(x.sum ? { summary: x.sum } : {}),
      outlets: x.n,
      when: x.at ? `${dayOf(x.at)} ${new Date(x.at + TPE).toISOString().slice(11, 16)}` : null,
      ...(x.live ? { breaking: true } : {}),
      topics: (x.topics || []).map(t => topicOf(t)?.zh || t),
      ...(x.blind ? { oneSided: true } : {}),
      headlines: items.slice(0, 4).map(({ outlet, title, url }) => ({ outlet, title, url })),
      ...(own ? { yourOutlet: { outlet: own.outlet, title: own.title, url: own.url } } : {})
    };
  };
  const news = [
    {
      name: 'news_headlines',
      title: 'Orbit News: today’s stories',
      description: 'The news now, as Orbit News lists it (Taiwan, or the world with intl): each story’s plain title and points, how many outlets carry it, when, its topics, whether it’s breaking or one-sided (單邊), a few headlines with links; what the person follows first. `topic` (politics, 科技…) or `words` narrow it. `pick` gives one of the app’s own lists instead: five (今天五則), missed (你可能錯過: what the side they mostly read leaves out, with their reading by side), follows (new on what they follow), breaking, video, topics. For “今天有什麼新聞”, “What’s in the news?”; news_story opens one in full.',
      inputSchema: schema({ pick: S('One of the app’s own lists', { enum: PICKS }), intl: B('World news instead of Taiwan’s'), topic: S('A topic id or name'), words: S('Words in the story’s headlines'), limit: N('At most this many (default 15, max 40)') }),
      annotations: RO,
      run: async (a, ctx) => {
        if (a.pick) {
          const { value } = ['five', 'missed', 'follows'].includes(a.pick) ? await current(ctx, 'news').catch(() => ({ value: null })) : { value: null };
          // (What's followed and which outlets were opened, never whose: this app's own list is made from them.)
          return ask(ctx, 'pick', { what: a.pick, topic: a.topic, region: a.intl ? 'world' : a.intl === false ? 'Taiwan' : undefined, limit: a.limit, ...(value ? { follow: followed(value).map(([k]) => k), taps: obj(value.days), read: Object.keys(obj(value.read)).slice(-200) } : {}) });
        }
        const data = await pub(ctx, 'dataJson', 'news/index.json');
        if (!data) fail('The news can’t be read just now; try again in a minute.');
        const { value } = await current(ctx, 'news').catch(() => ({ value: null }));
        const mine = new Set(value ? followed(value).map(([k]) => k) : []);
        const want = a.topic ? (topicOf(a.topic) || TOPICS.find(t => t.zh.includes(a.topic))) || fail(`No topic "${a.topic}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`) : null;
        const w = String(a.words || '').trim();
        let list = (a.intl ? data.intl : data.tw) || [];
        if (want) list = list.filter(x => (x.topics || []).includes(want.id));
        if (w) list = list.filter(x => [x.title, x.sum, ...(x.items || []).map(i => i[1])].some(t => String(t || '').includes(w)));
        const score = x => [...mine].reduce((n, k) => n + (k.startsWith('t:') && (x.topics || []).includes(k.slice(2)) ? 1 : k.startsWith('o:') && (x.items || []).some(i => i[0] === k.slice(2)) ? 1 : k.startsWith('w:') && [x.title, ...(x.items || []).map(i => i[1])].some(t => String(t || '').includes(k.slice(2))) ? 2 : 0), 0);
        const ranked = list.map((x, i) => ({ x, i, s: score(x) })).sort((p, q) => (q.s > 0) - (p.s > 0) || p.i - q.i);
        const n = Math.max(1, Math.min(40, Number(a.limit) || 15));
        // Read here is read (Jay 12-28 "允許連接器觸發"): the stories listed with no editor's note yet
        // written now, as a phone's screen has them, eight an ask, the asks at once.
        const shown = ranked.slice(0, n);
        // (A world story with an English note only, from before 12-28: its Chinese asked for too.)
        const bare = shown.filter(({ x }) => !x.ai || (a.intl && !x.ai.tz)).map(({ x }) => x.id);
        const asks = [];
        for (let i = 0; i < bare.length; i += 8) asks.push(pub(ctx, 'newsEdit', bare.slice(i, i + 8)));
        const notes = Object.assign({}, ...(await Promise.all(asks)).map(r => r?.edits || {}));
        const kept = shown.filter(({ x }) => !notes[x.id]?.x);
        return { built: data.built ? `${dayOf(data.built)} ${new Date(data.built + TPE).toISOString().slice(11, 16)}` : null, count: list.length, stories: kept.map(({ x, s }) => ({ ...storyOf(x, mine, notes[x.id]?.t ? notes[x.id] : x.ai), ...(s ? { followed: true } : {}) })) };
      }
    },
    {
      name: 'news_story',
      title: 'News: one story in full, every outlet side by side',
      description: 'One news story in full: its points and summary, how many outlets of each side carry it (偏綠 · 中間 · 偏藍; abroad left · centre · right), their headlines side by side with links, who leaves it out, how it went over the days (來龍去脈), clips, related stories. By its id from news_headlines or news_search, or by a few words. For “藍綠媒體怎麼報這件事”, “How is the left covering it?”. Orbit has headlines and summaries, not whole articles: give the links.',
      inputSchema: schema({ id: S('The story’s id'), words: S('Or words in it: the best match opens'), limit: N('Headlines a side (default 8)') }),
      annotations: RO,
      run: (a, ctx) => (a.id || a.words ? ask(ctx, 'story', { id: a.id && text(a.id, 40), q: a.words && text(a.words, 80), limit: a.limit }) : fail('Give the story’s id, or a few words in it.'))
    },
    {
      name: 'news_search',
      title: 'News: search stories, or look up an outlet',
      description: 'Search the news of the last 3 days and the biggest older stories by any words (in any outlet’s headline, in Chinese or English), a topic, or both, newest and biggest first. Or `outlet`: who owns it, where it stands (藍綠, 統獨, left–right) and by which study, and what it carries now; “all” for every outlet by where it stands. For “最近有台積電的新聞嗎”, “What happened with the tariffs?”, “三立偏哪一邊？”.',
      inputSchema: schema({ query: S('Words to find; several words must all be there'), topic: S('Only a topic: politics 政治, tech 科技, sport 運動…'), region: S('Taiwan or world (default both)', { enum: ['Taiwan', 'world'] }), outlet: S('Instead: an outlet’s name (自由時報, BBC), or all'), limit: N('At most this many (default 10)') }),
      annotations: RO,
      run: (a, ctx) => {
        if (a.outlet) return ask(ctx, 'outlet', { name: /^(all|全部)$/i.test(a.outlet) ? '' : text(a.outlet, 40), region: a.region, limit: a.limit });
        if (!a.query && !a.topic) fail('Give query (words), topic or outlet.');
        return ask(ctx, 'search', { q: a.query && text(a.query, 80), topic: a.topic && (topicOf(a.topic)?.id || text(a.topic, 20)), region: a.region, limit: a.limit });
      }
    },
    {
      name: 'news_follows',
      title: 'Orbit News: what is followed',
      description: 'Orbit News (新聞): the words, topics and outlets the person follows, and the topics and outlets there are to follow (ids for news_follow).',
      inputSchema: schema({ choices: B('Also list every topic and outlet that can be followed') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'news', v => ({
          following: followed(v).sort((x, y) => y[1] - x[1]).map(([k]) => shownFollow(k)),
          ...(a.choices ? { topics: TOPICS.map(t => ({ id: t.id, name: t.zh })), outlets: Object.values(OUTLETS).map(o => ({ id: o.id, name: o.zh })) } : {})
        }))
    },
    {
      name: 'news_follow',
      title: 'Orbit News: follow or stop following',
      description: 'Follow (on: true) or stop following (on: false) in Orbit News: words (any words to watch for, ≤40 characters, e.g. 學測 or 竹東), a topic (政治, tech) or an outlet (中央社, BBC). Followed stories come first in the app and in news_headlines.',
      inputSchema: schema({ kind: S('words | topic | outlet', { enum: ['words', 'topic', 'outlet'] }), id: S('The words, the topic or the outlet, by name or id'), on: B('true to follow, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'news', (v, now) => {
          const said = text(a.id, 40) || fail('id is needed.');
          const id = a.kind === 'topic' ? topicOf(said)?.id : a.kind === 'outlet' ? outletBy(said)?.id : said;
          if (a.kind === 'topic' && !id) fail(`No topic "${said}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`);
          if (a.kind === 'outlet' && !id) fail(`No outlet "${said}". news_search with outlet: all lists them.`);
          const key = `${a.kind === 'topic' ? 't' : a.kind === 'outlet' ? 'o' : 'w'}:${id}`;
          const min = Math.floor(now / 60_000);
          v.follow = { ...obj(v.follow), [key]: a.on ? min : -min };
          return { value: v, result: { ...shownFollow(key), following: Boolean(a.on) } };
        })
    },
    {
      name: 'news_reading',
      title: 'Orbit News: reading habits',
      description: 'What the person read in Orbit News lately: stories opened and which outlets they tapped, by day (last 14 days).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'news', (v, now) => {
          const since = dayOf(now - 14 * DAY);
          const days = Object.entries(obj(v.days)).filter(([d]) => d >= since).sort().map(([d, o]) => ({ date: d, outlets: Object.entries(obj(o)).map(([id, n]) => ({ outlet: outletOf(id)?.zh || id, taps: n })) }));
          return { storiesRead: Object.keys(obj(v.read)).length, days };
        })
    }
  ];
  return news;
}
