// ---- Orbit News (新聞) ---------------------------------------------------------------
import { TPE, DAY, dayOf, text, obj, fail, schema, S, N, B, RO, RW } from './common.js';
import { TOPICS, OUTLETS, outletOf } from '../kit/news-outlets.mjs';

export function newsTools({ current, pub, view, edit }) {
  const topicOf = id => TOPICS.find(t => t.id === id) || null;
  const followed = v => Object.entries(obj(v.follow)).filter(([, m]) => m > 0);
  const shownFollow = k => (k.startsWith('t:') ? { kind: 'topic', id: k.slice(2), name: topicOf(k.slice(2))?.zh || k.slice(2) } : k.startsWith('o:') ? { kind: 'outlet', id: k.slice(2), name: outletOf(k.slice(2))?.zh || k.slice(2) } : { kind: 'words', id: k.slice(2), name: k.slice(2) });
  // The day's stories as the app lists them (builders/news.js news/index.json in the family's data).
  // (`note`: the editor's title and points, builders/news-edit.js: the story's own or one just written for this ask.)
  const storyOf = (x, mine, note = x.ai) => {
    const items = (x.items || []).map(([o, title, url, at]) => ({ outlet: outletOf(o)?.zh || o, id: o, title, url, at }));
    const own = items.find(i => mine.has(`o:${i.id}`));
    return {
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
      description: 'The stories on Orbit News now (Taiwan, or the world with intl): each story’s title (the editor’s plain one, with its points, written now where it had none) and the outlets’ own, its summary, how many outlets carry it, when, its topics, whether it’s breaking or one-sided (單邊), and a few outlets’ headlines with links; the person’s followed words, topics and outlets put first. `topic` (id or 中文, e.g. pol 政治) or `words` narrow it.',
      inputSchema: schema({ intl: B('World news instead of Taiwan’s'), topic: S('A topic id or name'), words: S('Words in the story’s headlines'), limit: N('At most this many (default 15, max 40)') }),
      annotations: RO,
      run: async (a, ctx) => {
        const data = await pub(ctx, 'dataJson', 'news/index.json');
        if (!data) fail('The news can’t be read just now; try again in a minute.');
        const { value } = await current(ctx, 'news').catch(() => ({ value: null }));
        const mine = new Set(value ? followed(value).map(([k]) => k) : []);
        const want = a.topic ? TOPICS.find(t => t.id === a.topic || t.zh === a.topic || t.zh.includes(a.topic)) || fail(`No topic "${a.topic}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`) : null;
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
      description: 'Follow (on: true) or stop following (on: false) in Orbit News: words (any words to watch for, ≤40 characters, e.g. 學測 or 竹東), a topic (its id, see news_follows with choices) or an outlet (its id, e.g. cna).',
      inputSchema: schema({ kind: S('words | topic | outlet', { enum: ['words', 'topic', 'outlet'] }), id: S('The words, or the topic’s or outlet’s id'), on: B('true to follow, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'news', (v, now) => {
          const id = text(a.id, 40);
          if (!id) fail('id is needed.');
          if (a.kind === 'topic' && !topicOf(id)) fail(`No topic "${id}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`);
          if (a.kind === 'outlet' && !outletOf(id)) fail(`No outlet "${id}".`);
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
