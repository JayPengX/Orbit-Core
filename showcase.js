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
// The limits (Jay 12-07: "a daily limit of server request and AI request
// shared by all and prevent abuse"): a few passes an hour per address,
// SHOW_DAY_CAP passes a day for everyone (a KV count by Taiwan's day); the
// proxy's reads a day for everyone (SHOW_DAY.reads, showRead); the AI's asks a
// day for everyone and for each address (SHOW_DAY.ai, SHOW_AI_PER_PLACE,
// showAi), each feature's own caps as well; each pass's asks a minute (the
// callers' limiters), and Transit's paid Google asks out of their own monthly
// share (transit.js CAPS.showcasePaid). Past any of them the showcase plays
// its recording instead.
import { signToken, readToken, tokenSecret, sessionLimited } from './orbit-token.js';
import { ipBucket } from './http.js';
import { addOne, countOf } from './law.js';

// Where the showcase runs (an Origin is only text: the caps below are the real bound).
export const SHOWCASE_ORIGINS = new Set(['https://jaypengx.com']);
export const SHOW_KIND = 'show';
export const SHOW_MS = 30 * 60_000;
// Passes an address may take an hour (a /24 can be a carrier's many phones).
export const SHOW_PER_HOUR = 30;
// Passes a day, everyone together.
export const SHOW_DAY_CAP = 2_000;
// Asks a minute a pass may make, per app (the callers count them).
export const SHOW_PER_MIN = 60;
// A day, everyone together: the proxy's reads, and the AI's asks (問法律's
// counted as SHOW_AI_WEIGHT['law-chat'] each: Flash on long law texts).
export const SHOW_DAY = { reads: 30_000, ai: 400 };
// An address's AI asks a day, every app's together.
export const SHOW_AI_PER_PLACE = 25;
export const SHOW_AI_WEIGHT = { 'law-chat': 3 };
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
const dayKey = now => `showcase:passes:${twDay(now)}`;

// POST /showcase/pass → { qt, e } or 403 / 429 (the showcase then plays its recording).
export async function handleShowcasePass(request, env, headers, { ip = '', origin = '', now = Date.now(), ctx = null } = {}) {
  const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return send({ code: 'POST_ONLY' }, 405);
  if (!SHOWCASE_ORIGINS.has(origin)) return send({ code: 'FORBIDDEN_ORIGIN' }, 403);
  const who = placeOf(ip);
  if (sessionLimited(`show:mint:${who}`, SHOW_PER_HOUR, 3_600_000, now)) return send({ code: 'RATE_LIMITED' }, 429);
  const kv = env.RATE_LIMIT_KV;
  const used = Number((await kv?.get(dayKey(now)).catch(() => null)) || 0);
  if (used >= SHOW_DAY_CAP) return send({ code: 'DAY_CAP' }, 429);
  const secret = await tokenSecret(env);
  if (!secret) return send({ code: 'NO_SECRET' }, 503);
  const put = kv?.put(dayKey(now), String(used + 1), { expirationTtl: 2 * 86_400 }).catch(() => {});
  if (put) ctx?.waitUntil ? ctx.waitUntil(put) : await put;
  const e = now + SHOW_MS;
  const qt = await signToken(secret, { k: SHOW_KIND, s: `show:${who}`, ip: who, e });
  return send({ qt, e });
}

// The showcase pass a request carries (`qt=`), from the showcase's address
// and the address it was given to, as a session ({ s, place, showcase: true });
// else null. Each one is a read of the day's (showRead) unless `read` is false
// (the AI's, counted by showAi); past the day's reads, null.
export async function showcaseOf(request, env, { ip = '', origin = '', now = Date.now(), ctx = null, read = true } = {}) {
  if (!SHOWCASE_ORIGINS.has(origin)) return null;
  const qt = new URL(request.url).searchParams.get('qt');
  if (!qt) return null;
  const claims = await readToken(await tokenSecret(env), qt, SHOW_KIND, now);
  if (!claims || claims.ip !== placeOf(ip)) return null;
  if (read && !(await showRead(env, ctx, now))) return null;
  return { s: claims.s, place: claims.ip, showcase: true };
}

// The day's reads, everyone's (D1, law.js addOne by Taiwan's day): counted in
// this copy's memory and added a few at a time (a write a read would spend
// the database's own free day), so every copy stops within a few of the cap.
// (A count that can't be written isn't a reason to stop: reads cost little.)
const meter = { day: '', n: 0, at: 0, total: 0 };
export const resetShowMeter = () => Object.assign(meter, { day: '', n: 0, at: 0, total: 0 });
export async function showRead(env, ctx = null, now = Date.now()) {
  const day = twDay(now);
  if (meter.day !== day) {
    const t = await countOf(env, 'show:reads', day);
    Object.assign(meter, { day, n: 0, at: now, total: Number.isFinite(t) ? t : 0 });
  }
  if (meter.total + meter.n >= SHOW_DAY.reads) return false;
  meter.n++;
  if (meter.n >= 20 || now - meter.at > 60_000) {
    const by = meter.n;
    meter.n = 0;
    meter.at = now;
    const p = addOne(env, 'show:reads', day, by).then(t => {
      if (Number.isFinite(t)) meter.total = t;
    });
    if (ctx?.waitUntil) ctx.waitUntil(p);
    else await p;
  }
  return true;
}

// One AI ask of a showcase pass (`weight`: what it counts as), taken from the
// address's day and everyone's: true, or why not ('place' | 'day'). Counted
// before the call; a count that can't be read is a full one (addOne's Infinity).
export async function showAi(env, show, weight = 1, now = Date.now()) {
  const day = twDay(now);
  const mine = `show:ai:${show?.place || show?.s || '?'}`;
  if ((await countOf(env, mine, day)) + weight > SHOW_AI_PER_PLACE) return 'place';
  if ((await addOne(env, 'show:ai', day, weight)) > SHOW_DAY.ai) return 'day';
  await addOne(env, mine, day, weight);
  return true;
}
