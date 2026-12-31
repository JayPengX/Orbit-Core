// The family's own tools for an AI app that doesn't know Orbit: what it can ask (orbit_guide), and
// one search over every app (orbit_search).
import { fail, schema, S, RO } from './common.js';
import { GUIDE, APP_ALIAS } from './guide.js';

const APPS = Object.keys(GUIDE);
const SEARCH_MS = 9000;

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
          keys.map(k => {
            let timer;
            const late = new Promise((_, no) => (timer = setTimeout(() => no(new Error('late')), SEARCH_MS)));
            return Promise.race([Promise.resolve().then(() => finders.get(k)(q, ctx)), late])
              .then(hits => (hits || []).slice(0, only ? 20 : 6).map(h => ({ app: k, ...h })))
              .catch(() => (unread.push(k), []))
              .finally(() => clearTimeout(timer));
          })
        );
        const hits = lists.flat();
        return { query: q, hits, ...(unread.length ? { couldNotSearch: unread } : {}), ...(hits.length ? {} : { note: unread.length ? 'Nothing found in the apps that could be read.' : 'Nothing by that name. Try the full name, or the other language.' }) };
      }
    }
  ];
}
