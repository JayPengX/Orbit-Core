// ---- dev-api-worker.js: 開發版's own server (orbit-api-dev), at /__dev/api/ on the apps' host ----
//
// 12-22, "Add a thin dev proxy": the development build's pages reach the proxy at /__dev/api/
// (kit/domain.mjs), and this Worker answers there (wrangler.api-dev.toml, deployed from the branch on
// trial by api-dev.yml, never from main). A route in OWN runs the trial's own code (worker.js, in this
// Worker's own Runner, so a heavy route keeps the Runner's time as on the proxy). Every other request
// goes on to the live proxy over a service binding, as the phone's own request (the path's /__dev
// taken off): so this Worker needs none of the keys only Cloudflare holds (Gemini, Maps, TDX, CWA,
// MOENV), and a route that needs one stays the live proxy's until main has its change.
// The same D1, R2 and KV (the Pass's own data, as 開發版 already uses) and the same Pass secret
// (api-dev.yml checks it is the proxy's); no crons, no mail.
import proxy, { Runner } from './worker.js';

// The Runner Durable Object, this Worker's own (wrangler.api-dev.toml): a heavy trial route runs in it.
export { Runner };

// The routes the trial answers itself: each one whose change is on trial (MAP.md §4). A route goes
// back to the live proxy by leaving this list (or for one request, with the LIVE header: timing both).
export const OWN = ['/trial-limits'];
export const LIVE = 'x-orbit-live';

export function devFront({ own = OWN, trial = proxy } = {}) {
  const owns = path => own.some(r => path === r || path.startsWith(`${r}/`));
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/__dev\/api(?=\/|$)/, '');
      if (path === url.pathname) return new Response('Not found', { status: 404 });
      url.pathname = `/api${path || '/'}`;
      // (The phone's own request at the proxy's own address: method, headers, body and its cf.)
      const req = new Request(url.toString(), request);
      const mine = owns(path || '/') && !request.headers.has(LIVE);
      const res = mine ? await trial.fetch(req, env, ctx) : await env.PROXY.fetch(req);
      if (res.status === 101 || res.webSocket) return res;
      // (Which server answered, for the speed tool and a look in the browser: trial or live.)
      const out = new Response(res.body, res);
      out.headers.set('X-Orbit-Server', mine ? 'trial' : 'live');
      return out;
    }
  };
}

export default devFront();
