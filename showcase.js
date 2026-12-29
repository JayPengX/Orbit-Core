// The showcase's live demos (jaypengx.com/showcase, Jay 2026-10-30): the real
// apps on today's data, without an Orbit Pass, and never a way round it.
//
// The showcase page asks POST /showcase/pass for a showcase pass: a token of
// its own kind ('show', orbit-token.js), so no route that wants a real Pass
// session ('ses') ever takes it. It is good for SHOW_MS, only from the
// showcase's address, and only from the address it was given to (its IP's
// block or an IPv4 /24, placeOf). It opens reads: Transit and Weather
// (worker.js) and the data proxy's reads for Sports and Securities
// (sports.js); and the apps' quick AI (Jay 12-07: "make showcase work exactly
// like the real app"): the showcase's own 問 Orbit, each demo's AI box
// (showAiOk) and Orbit Law's 問法律 (worker.js /ai, /law-chat). The Pass,
// wallets, orders, notices and every write still want a real Pass.
//
// No cap on visitors (Jay 12-14: "No need to limit it cause we already allow account
// creation why should we limit it"): any number of passes and reads, each pass held to an
// account's own asks a minute (the callers' limiters). Only what costs money keeps its day,
// as every account's does (RULEBOOK 10-27, 11-05): the AI's points for everyone and each
// address (showAi: by the AI money left, Jay 12-08, ai-allow.js publicDay), each feature's own
// caps, and Transit's paid Google asks out of their own monthly share (transit.js
// CAPS.showcasePaid). Past one of those, that answer says so, as it would in the app.
import { signToken, readToken, tokenSecret } from './orbit-token.js';
import { ipBucket } from './http.js';
import { addOne, countOf } from './law.js';

// Where the showcase runs (an Origin is only text: the caps below are the real bound).
export const SHOWCASE_ORIGINS = new Set(['https://jaypengx.com']);
export const SHOW_KIND = 'show';
export const SHOW_MS = 30 * 60_000;
// Asks a minute a pass may make, per app (the callers count them) (session-limits.js holds an account's).
export const SHOW_PER_MIN = 90;
// The apps' AI a showcase pass may ask on /ai: a tap's feature whose first
// model is a quick one (Haiku, Luna); never a paper or a photo read (Flash,
// Sonnet), nor a build's.
export const showAiOk = f => Boolean(f?.tap) && ['haiku', 'luna'].includes(f.models?.[0]);

// The address a pass is bound to: an IPv6 block (/64, http.js ipBucket), or
// an IPv4 address's /24 (a phone's carrier, or an office, moves its outgoing
// address around within one, request by request).
export const placeOf = ip => {
  const b = ipBucket(ip);
  return b.includes(':') ? b : b.split('.').slice(0, 3).join('.') + '.0/24';
};

const twDay = now => new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);

// POST /showcase/pass → { qt, e }, or 403 from anywhere but the showcase.
export async function handleShowcasePass(request, env, headers, { ip = '', origin = '', now = Date.now() } = {}) {
  const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return send({ code: 'POST_ONLY' }, 405);
  if (!SHOWCASE_ORIGINS.has(origin)) return send({ code: 'FORBIDDEN_ORIGIN' }, 403);
  const who = placeOf(ip);
  const secret = await tokenSecret(env);
  if (!secret) return send({ code: 'NO_SECRET' }, 503);
  const e = now + SHOW_MS;
  const qt = await signToken(secret, { k: SHOW_KIND, s: `show:${who}`, ip: who, e });
  return send({ qt, e });
}

// The showcase pass a request carries (`qt=`), from the showcase's address
// and the address it was given to, as a session ({ s, place, showcase: true });
// else null.
export async function showcaseOf(request, env, { ip = '', origin = '', now = Date.now() } = {}) {
  if (!SHOWCASE_ORIGINS.has(origin)) return null;
  const qt = new URL(request.url).searchParams.get('qt');
  if (!qt) return null;
  const claims = await readToken(await tokenSecret(env), qt, SHOW_KIND, now);
  if (!claims || claims.ip !== placeOf(ip)) return null;
  return { s: claims.s, place: claims.ip, showcase: true };
}

// One AI ask of a showcase pass (`weight`: the points held, ai.js holdOf), taken from the
// address's day and everyone's (`limits`: today's { show, place }, ai-allow.js
// publicToday): true, or why not ('place' | 'day'). Counted before the call; a count
// that can't be read is a full one (addOne's Infinity).
export async function showAi(env, show, weight = 1, limits = { show: 0, place: 0 }, now = Date.now()) {
  const day = twDay(now);
  const mine = `show:ai:${show?.place || show?.s || '?'}`;
  if ((await countOf(env, mine, day)) + weight > limits.place) return 'place';
  if ((await addOne(env, 'show:ai', day, weight)) > limits.show) return 'day';
  await addOne(env, mine, day, weight);
  return true;
}
// …and settled by what its tokens cost (ai.js pointsOf; 0: nothing asked, or no answer).
export async function showSettle(env, show, held, points, now = Date.now()) {
  if (points === held) return;
  const day = twDay(now);
  await addOne(env, 'show:ai', day, points - held);
  await addOne(env, `show:ai:${show?.place || show?.s || '?'}`, day, points - held);
}
