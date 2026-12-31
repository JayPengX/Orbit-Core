// ---- Orbit Law (法律) ----------------------------------------------------------------
// What's looked up is Orbit Law's own code's answer (its ask.mjs, asked through ctx.deps.ask); what
// the person follows and bookmarks is read and changed here, as the app does.
import { dayOf, obj, text, fail, schema, S, N, B, L, RO, RW, askFor, dayArg } from './common.js';

export function lawTools({ pub, view, edit, finder }) {
  const ask = (ctx, q, args) => askFor(ctx, 'law', 'law', q, Object.fromEntries(Object.entries(args).filter(([, v]) => v != null && v !== '')));
  const SEARCH = ['law', 'article', 'agency', 'local', 'bill', 'ruling', 'legislator'];
  const PARTS = ['text', 'history', 'changes', 'regulations', 'rulings', 'bills', 'english', 'summary', 'votes'];
  const NOW = ['week', 'agenda', 'passed', 'bills', 'votes', 'vote', 'amended', 'notices', 'budget', 'councils'];
  const last = (d, now) => (a => (a ? dayArg(a, now) : undefined))(d);
  finder('law', async (q, ctx) => {
    const r = await ask(ctx, 'search', { q, limit: 4 });
    const law = r.law ? [{ kind: 'law', name: r.law.name, about: r.law.level, open: { tool: 'law_read', args: { law: r.law.law } } }] : [];
    const art = r.article ? [{ kind: 'article', name: `${r.article.name} ${r.article.article}`, open: { tool: 'law_read', args: { law: r.article.law, articles: [r.article.article] } } }] : [];
    return [
      ...art,
      ...law,
      ...(r.laws || []).slice(0, 3).map(x => ({ kind: 'law', name: x.name, about: x.level, open: { tool: 'law_read', args: { law: x.law } } })),
      ...(r.bills || []).slice(0, 2).map(x => ({ kind: 'bill', name: x.name, about: x.stage, open: { tool: 'law_read', args: { bill: x.id } } })),
      ...(r.legislators || []).slice(0, 2).map(x => ({ kind: 'legislator', name: x.name, about: [x.party, x.district].filter(Boolean).join('，'), open: { tool: 'law_now', args: { who: x.name } } }))
    ];
  });
  // (Orbit-Law: laws { pcode: day }, items { bill: day }, people { legislator id: day }, cc { 'code:name': day }, the newer `t` winning.)
  const LAW_KINDS = { law: 'laws', bill: 'items', legislator: 'people', councillor: 'cc' };
  // A bookmark as the app keeps it ({ p: pcode, k: article }), a followed thing by its id or its name.
  const markOf = m => (m && typeof m === 'object' ? [String(m.p || ''), String(m.k || '')] : String(m).split(':'));
  const meant = async (kind, said, ctx) => {
    const one = text(said, 80) || fail('id is needed.');
    if (kind === 'article') {
      const r = await ask(ctx, 'search', { q: one, kind: 'article', limit: 1 });
      const key = r.article && new URLSearchParams(r.article.url.split('#')[1]).get('a');
      return key ? { id: `${r.article.law}:${key}`, name: `${r.article.name} ${r.article.article}` } : fail(`Which article is “${one}”? Give the law and its number, e.g. 民法184.`);
    }
    if (kind === 'law') {
      if (/^[A-Z]\d{7}$/.test(one)) return { id: one };
      const r = await ask(ctx, 'law', { law: one, part: 'text', articles: ['1'] });
      return /^[A-Z]\d{7}$/.test(r.law) ? { id: r.law, name: r.name } : fail('Only national laws can be followed, not a city’s or an agency’s rules.');
    }
    if (/^\d+$/.test(one) || (/^[\w-]+:.+/.test(one) && kind !== 'legislator')) return { id: one };
    const r = kind === 'bill' ? await ask(ctx, 'bill', { id: one }) : await ask(ctx, kind === 'legislator' ? 'person' : 'council', { name: one });
    if (r?.id && (kind !== 'councillor' || String(r.id).includes(':'))) return { id: String(r.id), name: r.name };
    return fail(r?.found > 1 || r?.people?.length > 1 ? `More than one matches “${one}”: give the full name.` : `No ${kind} by the name “${one}”.`);
  };
  const law = [
    {
      name: 'law_search',
      title: 'Law: search laws, articles, rulings, bills and legislators',
      description:
        'Search Taiwan’s law, as Orbit Law’s search does: in everyday words (房東不退押金, 特休, “overtime pay”) or by name (勞基法, 民法184). Finds the articles that answer it with their text and link, laws and regulations, cities’ own rules (臺中市 停車), agencies’ rules and interpretations, bills now in 立法院, court rulings, legislators. Search first, then answer from the articles’ words; law_read opens any of them in full. For “房東可以扣押金嗎”, “How many days of annual leave do I get?”.',
      inputSchema: schema({ query: S('What it’s about in everyday words, or a law’s name or article'), kind: S('Only one kind: article, law, agency (機關的函釋與規定), local (縣市自治法規), bill, ruling, legislator', { enum: SEARCH }), limit: N('At most this many of each (default 6)') }, ['query']),
      annotations: RO,
      run: (a, ctx) => ask(ctx, 'search', { q: text(a.query, 120) || fail('query is what to look for.'), kind: a.kind, limit: a.limit })
    },
    {
      name: 'law_read',
      title: 'Law: read a law, a court ruling or a bill',
      description:
        'One law, ruling or bill in full. `law` (a name or id): its articles (`articles` picks some: 184, 12-15; `find` those about a word), or its `part`: history (沿革), changes (what the last amendment changed, before and after), regulations (子法), rulings on it, bills to change it, english. `ruling` (釋字748, 111憲判1, 110台上1234 or an id): the question, outcome and reasons. `bill` (a law’s name or id): where it stands, why, its versions; part changes (對照表) or votes (who voted how). For “民法第184條”, “勞基法最近改了什麼”, “囤房稅修法到哪了”.',
      inputSchema: schema({ law: S('A law’s name, short name or id'), articles: L('Articles: 184, 184-1, 12-15'), find: S('Only the articles with these words'), ruling: S('A ruling’s number or id'), bill: S('A bill: the law’s name, or its id'), part: S('Law: text (default), history, changes, regulations, rulings, bills, english. Bill: summary (default), changes, votes', { enum: PARTS }), limit: N('At most this many entries') }),
      annotations: RO,
      run: (a, ctx) => {
        if (a.ruling) return ask(ctx, 'ruling', { id: text(a.ruling, 80), limit: a.limit });
        if (a.bill) return ask(ctx, 'bill', { id: text(a.bill, 120), part: a.part, limit: a.limit });
        if (!a.law) fail('Give law, ruling or bill: what to read.');
        return ask(ctx, 'law', { law: text(a.law, 120), articles: a.articles, find: a.find && text(a.find, 40), part: a.part, limit: a.limit });
      }
    },
    {
      name: 'law_now',
      title: 'Law: 立法院 and the councils now, and who represents where',
      description:
        'What Taiwan’s legislature and councils are doing: this week (default), the agenda (議程) by day, laws passed, bills moving, votes (and one vote by party and name: what vote, q its id), laws just amended, drafts open for comment (預告), 預算, the councils’ sessions, court rulings by subject. `who` a legislator, a councillor, a council, a 鄉鎮市 or an electoral place: their party, district, bills, votes, attendance, or who sits there. For “這週立法院通過了什麼”, “新竹縣的立委是誰”, “How did 某立委 vote?”.',
      inputSchema: schema({ what: S('week (default), agenda, passed, bills, votes, vote, amended, notices, budget, councils, rulings', { enum: [...NOW, 'rulings'] }), who: S('A legislator, councillor, council (桃園市議會), township (竹東鎮) or district (新竹縣)'), about: S('With who: only their bills and votes about this'), query: S('Only about these words; for vote, the vote’s id'), court: S('For rulings: one court, e.g. 新竹地院'), date: S('One day (agenda): YYYY-MM-DD, today, tomorrow'), limit: N('At most this many') }),
      annotations: RO,
      run: async (a, ctx) => {
        if (a.who) {
          const who = text(a.who, 60);
          const more = { name: who, about: a.about && text(a.about, 40), limit: a.limit };
          const local = /[市縣鄉鎮區]$|議會|議員|代表/.test(who);
          const [person, council] = await Promise.all([ask(ctx, 'person', more), local || who.length <= 4 ? ask(ctx, 'council', more).catch(() => null) : null]);
          if (!person && !council) fail(`Nobody and no council by “${who}”. Give a full name, a 縣市 or a 鄉鎮市.`);
          return person && council ? { legislators: person, council } : person || council;
        }
        const q = a.query && text(a.query, 80);
        if (a.what === 'rulings') return ask(ctx, 'rulings', { q, court: a.court && text(a.court, 20), limit: a.limit });
        return ask(ctx, 'now', { what: a.what || 'week', q, date: last(a.date, ctx.deps.now()), limit: a.limit });
      }
    },
    {
      name: 'law_mine',
      title: 'Orbit Law: what is followed',
      description: 'Orbit Law (法律): what the person follows, by name: laws (name, 全國法規資料庫 pcode, last amended), bills (name and where it stands: 一讀, 委員會, 三讀…), legislators (name, party, district, how many bills), councillors, with the day each was followed, and their bookmarked articles (law and 條).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'law', async v => {
          const list = col => Object.entries(obj(v[col])).map(([id, day]) => ({ id, since: day }));
          const laws = list('laws').slice(0, 40);
          const marks = (v.marks || []).slice(0, 100).map(markOf);
          const codes = [...new Set([...laws.map(x => x.id), ...marks.map(m => m[0])])].filter(c => /^[A-Z]\d{7}$/.test(c)).slice(0, 40);
          const [people, bills, ...lawDocs] = await Promise.all([
            list('people').length ? pub(ctx, 'lawData', 'ly/people.json') : null,
            list('items').length ? pub(ctx, 'lawData', 'bills/items.json') : null,
            ...codes.map(c => pub(ctx, 'lawData', `law/${c}.json`))
          ]);
          const lawName = new Map(codes.map((c, i) => [c, lawDocs[i] ? { n: String(lawDocs[i].n || ''), m: lawDocs[i].m } : null]));
          const person = new Map((people?.people || []).map(p => [String(p.id), p]));
          const bill = new Map((bills?.items || []).map(b => [String(b.k), b]));
          const STAGES = ['提案', '一讀', '委員會審查', '審查完畢', '黨團協商', '二讀', '三讀', '總統公布'];
          return {
            laws: laws.map(x => ({ ...x, name: lawName.get(x.id)?.n || null, ...(lawName.get(x.id)?.m ? { amended: lawName.get(x.id).m } : {}) })),
            bills: list('items').map(x => {
              const b = bill.get(x.id);
              return { ...x, name: b?.n || null, ...(b ? { stage: b.dropped ? '已撤回或屆期不續審' : STAGES[b.stage] || null, ...(b.held ? { held: true } : {}) } : {}) };
            }),
            legislators: list('people').map(x => {
              const p = person.get(x.id);
              return { ...x, name: p?.n || null, ...(p ? { party: p.party || '無黨籍', district: p.area || '', ...(p.counts ? { bills: p.counts.bills, cosigned: p.counts.cosign, votes: p.counts.votes } : {}) } : {}) };
            }),
            councillors: list('cc').map(x => ({ ...x, name: x.id.includes(':') ? x.id.slice(x.id.indexOf(':') + 1) : x.id })),
            bookmarks: marks.map(([c, key]) => {
              return { id: `${c}:${key}`, law: lawName.get(c)?.n || c, article: key ? `第 ${key.replace('-', ' 條之 ')} 條`.replace(/ 條之 (\d+) 條$/, ' 條之 $1') : null };
            }),
            ...(list('people').length && !people ? { note: 'Legislators’ names couldn’t be read just now.' } : {})
          };
        })
    },
    {
      name: 'law_follow',
      title: 'Orbit Law: follow, or bookmark an article',
      description: 'Follow (on: true) or stop following (on: false) in Orbit Law, which then tells the person when it changes: a law (勞基法), a bill (the law it changes), a legislator, a councillor; or bookmark an article (民法184). By name, or by an id from law_mine or another law tool.',
      inputSchema: schema({ kind: S('law | bill | legislator | councillor | article', { enum: [...Object.keys(LAW_KINDS), 'article'] }), id: S('Its name or id: 勞基法, 民法184, a person’s full name'), on: B('true to follow or bookmark, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: async (a, ctx) => {
        const col = LAW_KINDS[a.kind] || (a.kind === 'article' ? 'marks' : fail('kind is law, bill, legislator, councillor or article.'));
        const { id, name } = await meant(a.kind, a.id, ctx);
        return edit(ctx, 'law', (v, now) => {
          if (col === 'marks') {
            const rest = (v.marks || []).filter(m => markOf(m).join(':') !== id);
            if (!a.on && rest.length === (v.marks || []).length) fail(`${name || id} isn’t bookmarked.`);
            const [p, k] = id.split(':');
            v.marks = a.on ? [{ p, k }, ...rest] : rest;
          } else {
            v[col] = { ...obj(v[col]) };
            if (a.on) v[col][id] = dayOf(now);
            else if (id in v[col]) delete v[col][id];
            else fail(`Not following ${name || id}.`);
          }
          v.t = now;
          return { value: v, result: { kind: a.kind, id, ...(name ? { name } : {}), following: Boolean(a.on) } };
        });
      }
    }
  ];
  return law;
}
