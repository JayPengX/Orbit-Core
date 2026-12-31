// An app's own code, answering the AI apps' door (mcp.js, Jay 12-31: "I want Orbit MCP to have all
// features a app does"). A repo with an `ask.mjs` (its public questions, by name) gets a Worker of
// its own beside its site, orbit-ask-<slug> (deploy/cf-ask.mjs), with no address on the internet:
// only the door calls it, through a service binding, so an answer here is the app's own answer, made
// by the same files at the same version.
//
//   the door → POST https://ask/<question>  { its arguments }  (X-Orbit-Ask: a data token)
//            ← { ok: true, data } or { ok: false, error }
//
// Never anyone's account: a question is only what it's about (two points, a team's name), and what
// this keeps in memory is public data (timetables, scores).
//
// It runs in a Durable Object near the family: 30 s of CPU, not a Worker's 10 ms (runner.js), and
// the apps' own readers keep a read on its way and hand it to whoever asks next, which one Worker
// request may not do for another and one object's requests may. The app's code is loaded at the
// first question, never while the Worker starts (no timer or read may run then). No page here: no
// localStorage, no Cache Storage, no beats.
//
// The Free plan gives an invocation 50 outside calls, a binding's among them (a trip planned makes
// a hundred): past DIRECT of them each goes through a relay, an object of the same class making
// that one call, which counts as an inside call here (runner.js does the same for the proxy).
import { AsyncLocalStorage } from 'node:async_hooks';
import { DOMAIN } from '../kit/domain.mjs';

const API_HOST = `api.${DOMAIN}`;
const SITE_HOST = `orbit.${DOMAIN}`;
export const ASK_MS = 28_000;
export const DIRECT = 40;
const RELAYS = 8;
const RELAY_MARK = 'x-orbit-ask-relay';
const HINT = { locationHint: 'apac' };
// The question being answered: its token, and how many outside calls it has made.
const now = new AsyncLocalStorage();

// Where a call the app's code makes really goes: 'proxy' (the family's proxy, its data), 'site'
// (the app's own published files) through their bindings, a Worker can't fetch its own zone's
// routes; 'out' anywhere else. The proxy's asks are signed with the token the question came with.
export function whereTo(input, slug, app = '', token = '') {
  const raw = typeof input === 'string' ? input : input?.url || String(input);
  const url = new URL(raw, `https://${SITE_HOST}/${slug}/`);
  const page = url.hostname === SITE_HOST || url.hostname === DOMAIN;
  if (url.hostname === API_HOST || (page && url.pathname.startsWith('/api/'))) {
    if (page) url.pathname = url.pathname.slice(4);
    url.hostname = API_HOST;
    if (!url.pathname.startsWith('/data/')) {
      // (An app that signs its own asks has only a stand-in for a token here.)
      if (token) url.searchParams.set('qt', token);
      if (app && !url.searchParams.has('app')) url.searchParams.set('app', app);
    }
    return { to: 'proxy', url: url.href };
  }
  return { to: page ? 'site' : 'out', url: url.href };
}
const direct = (real, env, to, url, init) => (to === 'proxy' ? env.PROXY.fetch(url, init) : to === 'site' ? env.SITE.fetch(url, init) : real(url, init));

export function askFetch(real, env, slug, app) {
  let turn = 0;
  return (input, init = {}) => {
    const ask = now.getStore();
    const { to, url } = whereTo(input, slug, app, ask?.token);
    // (What a browser's fetch takes and a Worker's doesn't.)
    const { cache, credentials, mode, keepalive, priority, referrerPolicy, ...rest } = init || {};
    if (!ask || ask.calls++ < DIRECT) return direct(real, env, to, url, rest);
    const headers = new Headers(rest.headers);
    headers.set(RELAY_MARK, to);
    return env.ASK.get(env.ASK.idFromName(`relay:${turn++ % RELAYS}`), HINT).fetch(url, { ...rest, headers });
  };
}

// `load()`: the app's questions (its ask.mjs's default: { name: async args => data }); `app`: its
// id at the proxy (kit/brand.mjs), whose asks a minute are counted apart.
export function makeAsk(load, slug, app = '') {
  const real = globalThis.fetch.bind(globalThis);
  let ready = null;
  const boot = env => {
    if (ready) return ready;
    globalThis.fetch = askFetch(real, env, slug, app);
    // (A page's beats: nothing here is shown, so nothing is asked again on its own.)
    globalThis.setInterval = () => 0;
    try {
      Object.defineProperty(globalThis, 'caches', { value: undefined, configurable: true });
    } catch {}
    return (ready = load().then(
      m => m.default,
      error => ((ready = null), Promise.reject(error))
    ));
  };
  class Ask {
    constructor(state, env) {
      this.env = env;
    }
    async fetch(request) {
      const via = request.headers.get(RELAY_MARK);
      if (via) {
        const headers = new Headers(request.headers);
        headers.delete(RELAY_MARK);
        return direct(real, this.env, via, request.url, { method: request.method, headers, ...(request.body ? { body: await request.arrayBuffer() } : {}) });
      }
      const say = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      const name = new URL(request.url).pathname.slice(1);
      try {
        const asks = await boot(this.env);
        if (!Object.hasOwn(asks, name)) return say({ ok: false, error: `No question "${name}".` }, 404);
        const args = await request.json().catch(() => ({}));
        let timer;
        const late = new Promise((_, no) => (timer = setTimeout(() => no(Object.assign(new Error('That took too long to read just now; try again in a moment.'), { say: true })), ASK_MS)));
        const data = await now.run({ token: request.headers.get('X-Orbit-Ask') || '', calls: 0 }, () => Promise.race([asks[name](args), late])).finally(() => clearTimeout(timer));
        return say({ ok: true, data: data ?? null });
      } catch (error) {
        // (`say`: a sentence made for the person; anything else is a fault, named in the log.)
        if (!error?.say) console.log('ask failed', slug, name, String(error?.stack || error).slice(0, 600));
        return say({ ok: false, error: String(error?.message || error).slice(0, 300), ...(error?.say ? { say: true } : {}) });
      }
    }
  }
  // (Only the door reaches this, by its binding; a relay's mark from outside means nothing.)
  const worker = {
    fetch(request, env) {
      const headers = new Headers(request.headers);
      headers.delete(RELAY_MARK);
      return env.ASK.get(env.ASK.idFromName('ask:0'), HINT).fetch(new Request(request, { headers }));
    }
  };
  return { worker, Ask };
}
