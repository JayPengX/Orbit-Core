// ---- dev-mcp-worker.js: the development build's own server for the AI apps' door (Jay 12-18) ----
//
// Jay: "如果開發版需要一個worker就給他". The door (mcp.js) on a Worker of its own,
// orbit-mcp-dev at mcp-dev.<domain> (wrangler.mcp-dev.toml, deployed from the `development`
// branch by mcp-dev.yml), so the development build's changes to the door can be tried with a real AI app
// before main has them (mcp.<domain> is the proxy's since the door went live).
// Only the door: no other route, no crons, no Durable Objects.
// The same D1 (the Pass's own data) and the same ECO_TOKEN_SECRET (a Pass's sign-in
// is the one the apps already have), so it changes what the door changes and nothing
// else. Its page is the development build's (site/app/mcp/ under /__dev/b/development/);
// like the door itself it is open to every Pass, each account reaching only its own data.
import { handleMcp, isMcpPath } from './mcp.js';
import { corsHeaders, sha256Hex } from './http.js';
import { docStore } from './doc-store.js';
import { WALLET_COLLECTION, ECO_APPS } from './eco.js';
import { ASIA_HOST, asiaBaseballResponse } from './asia-baseball.js';
import { readGround } from './law-ground.js';
import { useLawSite } from './law.js';
import { townships } from './weather.js';
import { SITE, HOME, DOMAIN } from './kit/domain.mjs';

const DOCS = docStore({ keep: new Set([WALLET_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)]) });
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
// A pass typed on the page counts as a sign-in's try (eco.js proven): a few an hour a network, in memory.
const tries = new Map();
const rateLimitResponse = (env, ip, feature, limit, headers) => {
  const hour = Math.floor(Date.now() / 3_600_000);
  const k = `${feature}|${ip}|${hour}`;
  if (tries.size > 5000) tries.clear();
  const n = (tries.get(k) || 0) + 1;
  tries.set(k, n);
  return n > (limit?.max ?? limit ?? 10) ? json({ error: { code: 'RATE_LIMITED' } }, 429, headers) : null;
};
// Prices for the Securities tools (mcp-apps.js quoteFor): Yahoo's and TWSE's own, read straight
// (this Worker has no data proxy; the live one reads them through its own).
const stockRead = async (env, url) => {
  const host = new URL(url).hostname;
  if (!/(^|\.)finance\.yahoo\.com$|^mis\.twse\.com\.tw$/.test(host)) throw new Error('not read here');
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OrbitPass/1.0)', Accept: 'application/json' }, cf: { cacheTtl: 20 } });
  if (!res.ok) throw new Error(`prices ${res.status}`);
  return res.json();
};
// Scores and schedules for the Sports tools (mcp/sports-read.js): ESPN's own pages, and the TPBL's and
// CPBL's months built here as the proxy builds them (asia-baseball.js), read straight.
const sportsRead = async (env, url) => {
  const u = new URL(url);
  const res = u.hostname === ASIA_HOST ? await asiaBaseballResponse(u) : u.hostname === 'site.api.espn.com' ? await fetch(u, { headers: { Accept: 'application/json' }, cf: { cacheTtl: 30 } }) : null;
  if (!res?.ok) return null;
  return res.json().catch(() => null);
};
// The family's public data and the apps' files, read as any phone reads them (this Worker has no R2
// or weather store: the forecast is the live server's alone).
const getJson = async url => {
  const res = await fetch(url, { cf: { cacheTtl: 300 }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  return res?.ok ? res.json().catch(() => null) : null;
};
// One of the apps' published files (the AI apps' door: mcp-apps.js), through the app's own Worker (a route on
// our own zone can't be fetched from a Worker, as Orbit Law's can't): 大學選系 on the homepage, the rest on
// the apps' host. null when it can't be read.
const siteFile = async (env, path) => {
  const home = path.startsWith('apply/');
  const url = `${home ? HOME : SITE}/${path}`;
  const via = home ? env.HOME_SITE : { words: env.WORDS_SITE }[path.split('/')[0]];
  const init = { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(8000) };
  const res = await (via ? via.fetch(url, init) : fetch(url, init)).catch(() => null);
  return res?.ok ? res : null;
};
const DEPS = {
  json,
  errorJson: (code, status, headers) => json({ error: { code, message: code } }, status, headers),
  rateLimitResponse,
  stockRead,
  sportsRead,
  weatherTowns: () => townships(),
  lawData: (env, path) => readGround(path),
  dataJson: (env, path) => getJson(`https://api.${DOMAIN}/data/${path}`),
  siteJson: async (env, path) => (await siteFile(env, path))?.json() ?? null,
  siteText: async (env, path) => (await siteFile(env, path))?.text() ?? null,
  fsGet: DOCS.get,
  fsWrite: DOCS.write,
  fsDelete: DOCS.delete,
  store: DOCS,
  sha256Hex,
  now: () => Date.now()
};

export default {
  async fetch(request, env) {
    useLawSite(env.LAW_SITE);
    const headers = corsHeaders(request.headers.get('Origin') || '', request.cf?.colo);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (!isMcpPath(url.pathname, url.hostname)) return json({ error: { code: 'NOT_FOUND' } }, 404, headers);
    return handleMcp(request, env, headers, request.headers.get('CF-Connecting-IP') || '', DEPS);
  }
};
