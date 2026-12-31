// ---- worker.js ----
// orbit-workers-proxy: the one proxy, every app's server side (Orbit
// Securities, Orbit Sports, Transit, Weather, Words and Class).
// Routed by path, each route's work in its own file:
//
//   GET/POST/PATCH/DELETE /eco   the Orbit Pass: one account and one NT$
//                                money pool for every Orbit app, and each
//                                app's data (eco.js)
//   POST  /gemini                Orbit Class's AI schedule-photo import
//   POST  /nl-edit               Orbit Class's natural-language edits
//   POST  /law-ask               Orbit Law's questions on a law's articles (law.js)
//   POST  /law-chat              Orbit Law's 問法律, answered from the articles it finds (law-chat.js)
//   GET   /law-page              A government page (gov.tw) read inside Orbit Law (law-page.js)
//   POST  /law-judicial          司法院's open data for Law's rulings build, from Taiwan (its key only; law-page.js)
//   GET   /law-audio             A 代表會's recording on Google Drive, its right type, for Safari (law-audio.js)
//   POST  /bite/photo            A shop's own photo, for its card in Bite (bite-photo.js)
//   GET   /law-live              What 立法院's IVOD streams now, for Orbit Law's 議程 (law-live.js)
//   GET   /class-news            Orbit Class's 學校公告: a school's own list, worded once an hour (class-news.js)
//   POST  /news-edit             Orbit News' editor, as someone reads: the screen's stories (builders/news-edit.js)
//   GET/POST /push/…             notices while an app is closed (push.js)
//   GET   /weather/…             Orbit Weather's blended forecast (weather.js)
//   GET   /transit/…             Orbit Transit's map, places, routes and TDX data (transit.js)
//   POST  /stock                 Orbit Securities' orders filled at the proxy's own quote (stock-fill.js)
//   GET   /sports-proxy          the data proxy for Sports and Securities (sports.js)
//   GET   /sports-today          Orbit Sports' day of scoreboards in one answer, built on demand (sports-today.js)
//   GET   /data/…                the family's data in R2: packs, the mirror, bus packs (data.js)
//   GET   /config                the developer settings
//
// The crons (scheduled, below): notices, the weather's scoring
// on the even minutes; F1's laps each minute Thursday to Monday;
// the family's data (builders/: hourly or daily). Every route but /eco's sign-in needs a
// Orbit Pass session (`qt=`); CORS and JSON answers come from http.js. It
// runs in Taiwan ([placement], wrangler.toml), where the people and most
// sources are. The Orbit Pass is the only way anything is saved.

// (First: the outside calls counted, sources.js, before anything keeps a fetch of its own.)
import { watchRelay, flushSources, asSourceCall, pruneSources, takeBeacon, readSources } from './sources.js';
import { takeUsage, flushUsage, pruneUsage, topErrors } from './usage.js';
import { pruneReports } from './rec-report.js';
import { mailIn, moveAccountThreads, dropAccountThreads, emptyTrash } from './inbox.js';
import { SOURCES, freshAt, sourceState } from './kit/sources.mjs';
import { handleLawAsk, useLawSite, addOne, countOf, twDay } from './law.js';
import { handleLawChat, lawChatTimes, lawCompare, COMPARE_QS } from './law-chat.js';
import { otherAnswer, streamOther, makerOf, modelsOf } from './ai-other.js';
import { DEV, aiSettingOf, capOf } from './kit/brand.mjs';
import { handleLawPage, handleLawJudicial } from './law-page.js';
import { handleLawAudio, AUDIO_GRACE_MS } from './law-audio.js';
import { handleLawLive } from './law-live.js';
import en from './locales/en.js';
import zhTW from './locales/zh-TW.js';
import { handleEcoRequest, LOCK_SINCE, ECO_APPS, WALLET_COLLECTION, INBOX_COLLECTION, sealSweep, rekeyAccount, restorePlain } from './eco.js';
import { aiHold, aiSettle, moveUse, publicToday } from './ai-allow.js';
import { checkStock, VERIFIED_COLLECTION } from './stock-check.js';
import { stockRound, stockIncome, INCOME_HOURS, incomeSlot } from './stock-auto.js';
import { readToken, tokenSecret, signToken, sessionLimited, minuteLeft, READ_GRACE_MS } from './orbit-token.js';
import { handleShowcasePass, showcaseOf, showAi, showSettle, showAiOk, SHOW_PER_MIN } from './showcase.js';
import { handlePush, sendDue, offWatched, movePushes, forgetPushes, keepDevices, pushLate, notifyNow } from './push.js';
import { handleWeather, cellForecast, townships } from './weather.js';
import { readGround } from './law-ground.js';
import { SITE, HOME } from './kit/domain.mjs';
import { weatherCron, skillReport } from './weather-skill.js';
import { radarCron } from './weather-radar.js';
import { handleTransit, tally, warmBikes, mirrorMeter, MIRROR_EVERY } from './transit.js';
import { readDev, CONFIG_COLLECTION, ADMIN_TOOLS, tidyNightly } from './eco-admin.js';
import { PASSKEY_COLLECTION } from './passkey.js';
import { MAIL_COLLECTION, mailReady, mailPage } from './pass-mail.js';
import { backupStore } from './store-backup.js';
import { applyScale, paceOf } from './pace.js';
import { beat, systemReport, countFolders, FOLDERS_KEY, startFreeWatch, startShowcaseLook, startApplySite } from './ops.js';
import { keepWorkflows } from './github-keep.js';
import { liveGeminiUrl, checkModels } from './ai-models.js';
import { mailAlerts, gather as alertsNow, keepWatchReport, alertState } from './mail-alerts.js';
import { mailSettings, sendMail, mailLog } from './mail.js';
import { sweepKept, keptText } from './kept-store.js';
import { withDataFallback, sweepDataFiles } from './data-fallback.js';
import { handleSports, sportsCron, f1Mark, F1_LIVE_KEY, useDevSettings, readThrough } from './sports.js';
import { handleToday } from './sports-today.js';
import { handleBitePhoto } from './bite-photo.js';
import { isAllowedOrigin, corsHeaders, json, LOCAL_ORIGIN, bodyText, sha256Hex, ipBucket, LOCKED, bearerOk } from './http.js';
import { handleMcp, isMcpPath } from './mcp.js';
import { handleData } from './data.js';
import { handleStock, moveBook } from './stock-fill.js';
import { runBuilders, SLOTS as BUILD_SLOTS } from './builders/run.js';
import { docStore, storeReady } from './doc-store.js';
import { handleMoneyRead } from './money-read.js';
import { logCall, meterOn, callsSince, reliability, spendOf, lastFailed } from './gemini-use.js';
import { useAiDay, aiDayNow, aiDayOut } from './ai-day.js';
import { handleAi, handleAiBuild, aiTry, MODELS, PRICES, AI_BODY_MAX, BUILD_BODY_MAX, buildKeyIn, holdOf, pointsOf } from './ai.js';
import { storyTr, batchTr } from './builders/news-tr.js';
import { editOnOpen, editTryExamples } from './builders/news-edit.js';
import { handleTr } from './translate.js';
import { r2Store } from './builders/store.js';
import { handleClassNews, classNewsTry, classNewsPeek, classNewsRead } from './class-news.js';
import { FEATURES } from './ai-features.js';
import { handleFlight, keepPool } from './flight.js';
import { STATE_KEY as GUARD_STATE } from './guard.js';
// The F1 lap log's Durable Object (f1-live.js), bound as F1_LOG.
export { F1Log } from './f1-live.js';
// The door's Durable Object (door.js), bound as DOOR: who gets in when too many come at once.
export { Door } from './door.js';
import { doorOf, doorSlow, graceShut, fullBody } from './door.js';
import { overLimit } from './session-limits.js';
import { makeRunner, runsInRunner, toRunner, tickRunner, partOf, cronObject, countedEnv, CRON_PARTS, SHARDS, RELAYS } from './runner.js';
import { handleOrbitManifest } from './orbit-manifest.js';

// ---- Bilingual error responses ----------------------------------------
//
// Every error this Worker returns used to be a plain, fixed-language
// `message` string - some written in English, some in Traditional Chinese,
// picked ad hoc by whoever wrote that call site rather than by any
// consistent rule. That made the response impossible for a caller to
// localize (an English-reading Match Find-style consumer would see raw
// Chinese with no way to tell what it meant) and impossible to branch on
// reliably (matching against message text breaks the moment the wording is
// tweaked).
//
// The fix: every error carries a stable, never-translated `code` (for a
// caller that wants to render its own UI string) alongside a `message` that
// is picked at response time from ERROR_MESSAGES based on the request's
// `Accept-Language` header (for a caller that just wants to display
// something reasonable as-is, same as before).
//
// Each language's actual text lives in its own file under locales/ (see
// locales/en.js, locales/zh-TW.js, imported at the top of this file) -
// ERROR_MESSAGES below just zips them together by code, so errorJson() can
// keep doing `ERROR_MESSAGES[code][locale]`. Adding a third language later:
// copy locales/en.js to locales/<code>.js (every code `en` has should exist
// there too), import it above, add one line below, and add a branch to
// pickLocale().
//
// `en` is treated as authoritative for the codes that were already English
// before bilingual support existed (POST_ONLY, INVALID_JSON, etc.) - the
// zh-TW text next to them is a later translation, not a change to English
// callers' behavior. The codes that were already Chinese (RATE_LIMITED,
// DAILY_QUOTA_EXCEEDED, MISSING_API_KEY) keep their
// original zh-TW wording byte-for-byte, with English added alongside.
const ERROR_MESSAGES = Object.fromEntries(
  Object.keys(en).map((code) => [code, { en: en[code], 'zh-TW': zhTW[code] }])
);

// Defaults to zh-TW whenever the header is absent or doesn't clearly prefer
// English, to preserve current behavior for callers that don't send this
// header - only a request that
// actually says English first (`en`, `en-US`, `..., en;q=...`, etc.) gets
// English back.
function pickLocale(request) {
  const header = (request.headers.get('Accept-Language') || '').trim();
  if (/^en\b/i.test(header) || /,\s*en\b/i.test(header)) return 'en';
  return 'zh-TW';
}

// Every static, fixed-wording error goes through this - looks up `code` in
// ERROR_MESSAGES and picks the response language from the request's
// Accept-Language header. The response shape (`{ error: { code, message } }`)
// keeps the pre-existing `message` field so callers that just display
// `error.message` raw keep working unchanged.
function errorJson(code, status, headers, request) {
  const msgs = ERROR_MESSAGES[code] || {};
  const message = msgs[pickLocale(request)] ?? msgs['zh-TW'] ?? code;
  // (A session's minute used up: how long till the next, which the kit waits, never a flat minute.)
  return json({ error: { code, message } }, status, code === 'RATE_LIMITED' && status === 429 ? { ...headers, 'Retry-After': String(minuteLeft()) } : headers);
}

// A body with an object where text belongs that names its own toString or valueOf ({"toString":null}, which
// JSON allows): String() of it throws. The caller's mistake, never the Worker failing: a 400, and not counted.
// (It was a 500 or 502 from /eco, /ai and /push for anyone who sent one, no sign-in needed; a route's 100 of
// those in a day turn the admin's 錯誤 red and mail the owner.)
const badShape = error => error instanceof TypeError && /Cannot convert object to primitive value/.test(error.message || '');
const badShapeAnswer = headers => json({ error: { code: 'INVALID_JSON', message: zhTW.INVALID_JSON } }, 400, headers);

// The one error whose message is dynamic (the upstream's own error text),
// so it can't come from ERROR_MESSAGES.
function upstreamFailed(error, headers) {
  if (badShape(error)) return badShapeAnswer(headers);
  return json({ error: { code: 'UPSTREAM_FAILED', message: error.message || 'Upstream request failed' } }, 502, headers);
}

// A body parses to any JSON value, `null` included, so a failed parse needs
// a sentinel of its own: `(await readJsonBody(request)) === INVALID_BODY`
// means the caller should answer INVALID_JSON. So does one past `max` bytes
// (http.js bodyText): an app's save is at most a few MB, a photo import 18.
const INVALID_BODY = Symbol('invalid body');
const BODY_MAX = 8_000_000;
// /news-tr's body: a story's own texts, or a list's 30 stories' titles (builders/news-tr.js BATCH_MAX).
const NEWS_TR_MAX = 1_000_000;
async function readJsonBody(request, max = BODY_MAX) {
  try {
    const text = await bodyText(request, max);
    return text == null ? INVALID_BODY : JSON.parse(text);
  } catch {
    return INVALID_BODY;
  }
}

// ---- Shared rate limiting (in memory, never KV) ----
//
// Counted in each isolate's memory, one counter per feature and IP an hour.
// It used to be counted in Workers KV so every isolate saw the same count,
// but that cost a KV write per busy minute per IP and kept running the
// account into KV's free-tier daily caps (1,000 writes, 100,000 reads),
// which emailed the owner and broke every feature that stores in KV.
// The guard that matters is the Orbit Pass: the routes worth abusing need
// one, and those count per session (orbit-token.js sessionLimited).
// Under that, a per-isolate count still stops a single client's flood, and
// Cloudflare's own daily request cap is the backstop.
const RATE_WINDOW_MS = 60 * 60 * 1000;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

const requestLog = new Map();
export function isRateLimitedInMemory(bucketKey, limit, windowMs = RATE_WINDOW_MS, now = Date.now()) {
  const bucket = Math.floor(now / windowMs);
  const c = requestLog.get(bucketKey);
  if (!c || c.bucket !== bucket) {
    // Full: drop the past windows' counts, then per-client ones; never the
    // global daily caps (a spray of new addresses mustn't reset them).
    if (requestLog.size > 20000) {
      for (const [k, v] of requestLog) if (v.bucket !== Math.floor(now / (k.startsWith('daily-cap:') ? DAY_WINDOW_MS : windowMs))) requestLog.delete(k);
      if (requestLog.size > 20000) for (const k of requestLog.keys()) if (!k.startsWith('daily-cap:')) requestLog.delete(k);
    }
    requestLog.set(bucketKey, { bucket, n: 1 });
    return 1 > limit;
  }
  c.n++;
  return c.n > limit;
}

// `feature` keys the counter (e.g. 'gemini', 'sync:read', 'sync:write') so
// every call site's limit is tracked apart from every other's.
// (An IPv6 address is counted by its /64: one home or phone holds 2^64 of
// them, so a guesser changing address every try would have counted as new.)
function isRateLimited(env, ip, feature, limit, windowMs = RATE_WINDOW_MS) {
  return isRateLimitedInMemory(`${feature}:${ipBucket(ip)}`, limit, windowMs);
}

// Charges one request against `feature`'s per-IP hourly counter and returns
// the 429 response to send if it's over `limit`, else null.
// X-RateLimit-Backend says which limiter ran (diagnostic only).
async function rateLimitResponse(env, ip, feature, limit, headers, request) {
  headers['X-RateLimit-Backend'] = 'memory';
  return isRateLimited(env, ip, feature, limit) ? errorJson('RATE_LIMITED', 429, headers, request) : null;
}

// A billed Gemini route switched off in the admin panel's 設定 (aiCap), or the family's AI money a
// day spent (ai-day.js); a shared feature's ceiling a day across every caller: one count a feature and
// Taiwan's day in D1 (law.js addOne, the table Law's and Money's caps use),
// so it holds whichever Worker answers (it was counted in each isolate's
// memory, a cap per running copy: the owner, 2026-11-05, never a cent
// past what he set). Counted before the call; unreadable, it's capped.
export async function isDailyCapped(env, ctx, feature) {
  const cap = await aiCap(env, ctx, feature);
  if (!(cap > 0) || (await aiDayOut(env))) return true;
  if (cap === Infinity) return false;
  return (await addOne(env, `${feature}:g`, twDay())) > cap;
}
// A 5xx counted by its route ('/transit/tdx' → '/transit') and Taiwan's day:
// the admin panel's 錯誤 (one tally in the usage meter, flushed with it).
function countError(env, ctx, request) {
  const route = `/${new URL(request.url).pathname.split('/')[1] || ''}`.slice(0, 40);
  const day = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  ctx.waitUntil(tally(env, `err:${route}:${day}`, 1, Date.now(), ctx).catch(() => {}));
}
// Each AI feature's setting, as the admin panel's 設定 has it (kit/brand.mjs DEV `ai*`, read a
// minute at a time with the other settings): an app's taps on (Infinity: a person's points and the
// family's money a day bound them, ai-allow.js, ai-day.js) or off (0); shared work's safety
// ceiling a day (0 pauses it).
async function aiCap(env, ctx, feature) {
  const k = aiSettingOf(feature);
  if (!k) return 0;
  try {
    return capOf(JSON.parse(await devBody(env, ctx))[k], DEV[k].def);
  } catch {
    return capOf(undefined, DEV[k].def);
  }
}
// The family's AI money a day (ai-day.js): 設定's NT$ and the day's rate on the ai-money doc (ai.js freshRate).
let aiRate = { at: 0, v: 32 };
useAiDay(async env => {
  const ctx = { waitUntil() {} };
  const twd = capOf(JSON.parse(await devBody(env, ctx).catch(() => '{}')).aiMoneyDay, DEV.aiMoneyDay.def);
  if (Date.now() - aiRate.at > 600_000) {
    const doc = await ECO_DEPS.fsGet(env, 'orbit-config', 'ai-money').catch(() => null);
    let rate = null;
    try {
      rate = doc?.exists ? Number(JSON.parse(doc.payload)?.rate) : null;
    } catch {}
    aiRate = { at: Date.now(), v: rate >= 20 && rate <= 50 ? rate : aiRate.v };
  }
  return { twd, rate: aiRate.v };
});

// ---- Origin gate for every route that calls the real, billed Gemini API ---
//
// On its own, `isAllowedOrigin` only feeds corsHeaders - purely ADVISORY, since CORS is a browser-side
// promise, not a server-side one: it stops a well-behaved BROWSER from
// reading a disallowed page's response, but the request itself was always
// fully processed (including the real, billed Gemini call) before that
// browser was ever told no. A direct curl/script call doesn't send or care
// about CORS at all, so every one of these routes was, in practice,
// callable by anyone who simply knew the URL - exactly the exposure a
// public GitHub repo whose client source contains that same URL creates.
//
// GEMINI_BILLED_PATHS makes the check an actual, enforced GATE instead: reject before
// EVER reaching a billed handler if Origin is missing or not in
// ALLOWED_ORIGINS. This costs every real caller nothing - every route this
// applies to is a POST with a JSON body, which browsers always treat as a
// CORS "non-simple" request and always attach a real Origin header to,
// preflight included - so a legitimate call from Orbit Words' own
// already-working pages is completely unaffected; only a bare
// script/curl call (no Origin at all) or a request from some OTHER site
// embedding a fetch to this Worker (a real Origin, just not an allowed
// one) is newly rejected.
//
// HONEST LIMIT: an Origin header is just text a non-browser client can set
// to whatever it wants - a targeted attacker who reads this file (this is
// a public, open-source repo) can trivially copy the allowed Origin value
// verbatim. This gate stops opportunistic/naive abuse (URL scanners,
// another site's page silently spending your quota through its visitors'
// browsers) and, combined with isDailyCapped above, hard-bounds the
// worst case even against someone who does spoof it. It is NOT real
// authentication - this app has no user accounts to authenticate, and no
// client-side secret can ever be genuinely secret in a fully public static
// site's own source. Real lock-down would need a backend with real user
// identity, which is a materially bigger change than this route currently
// has any other reason to need.
const GEMINI_BILLED_PATHS = new Set(['/gemini', '/nl-edit', '/news-edit']);

// ==== /gemini - AI schedule-photo import ====================================

// Taiwan is UTC+8 with no DST, so a fixed offset gives the exact local
// calendar date - no timezone database needed for a Worker that otherwise
// runs in UTC. Used to anchor buildGeminiPrompt's year-less-date rule to "today"
// from this app's users' own point of view, not the server's.
function todayIsoInTaipei() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Exact copy of the prompt that used to live in src/gemini-ocr.js's
// AIVisionProcessor.buildPrompt() - kept here now instead, since the whole
// point of moving it server-side is that the client no longer sends it.
//
// Single-file, and self-classifying, deliberately: an earlier version split
// this into two separate fixed prompts (a "timetable" one and a
// "registration" one) and had the CLIENT decide, purely from upload order,
// which file went to which - file 1 was always assumed to be the timetable,
// every file after it a registration record. That broke completely the
// moment someone picked the files in the other order: the registration form
// got read as if it were a timetable grid (producing garbage), and the
// actual timetable photo got read as if it were a course list (finding
// nothing to extract). There is no reliable signal in upload order - a file
// picker doesn't know or care what's in the files - so the model has to
// determine this itself instead of trusting how the files arrived. Every
// file now gets exactly this one prompt, and "documentKind" is the model's
// own answer to "what am I looking at", read back by
// src/gemini-ocr.js's recognizeAndMerge to route each file's result
// correctly regardless of what order it was uploaded in.
//
// This does cost a little more per call than the two-separate-prompts
// version did (every call now carries both rule sets, not just the one that
// turned out to matter) - a fixed, modest, worthwhile trade for a bug class
// this is not: getting the whole import right no matter what order the
// files came in, rather than getting it cheaply and only when they came in
// the order the code silently assumed.
// A function of "today" rather than a plain constant: countdownEvents below
// needs a reference date so the model can resolve a year-less calendar date
// (e.g. a poster showing only "1/22", no year) to the correct year itself,
// instead of guessing one with no anchor at all - which in practice skewed
// toward whatever year the model's training data made it default to, often
// landing the "countdown" in the past. Computed fresh per request rather
// than once at module load, since a Worker instance can stay warm across
// requests spanning a real date change.
function buildGeminiPrompt(todayIso) {
  return `Look at the attached file and decide what kind of document it is, then extract accordingly. Return a single JSON object matching this exact schema:
{
  "documentKind": "timetable",
  "bellTimes": [],
  "breakTimes": [{"name":"午休","start":"12:00","end":"13:00"}],
  "classes": [{"key":"c1","subject":"國文","teacher":"陳老師","location":"A101"}, {"key":"c2","subject":"英文","teacher":"王老師","location":"B202"}],
  "weeklySchedule": {"1": ["c1","c2",null], "2": [], "3": [], "4": [], "5": []},
  "reverseWeek": false,
  "courses": [{"subject":"多媒體音樂 I","teacher":"徐蓉莉","location":"","day":1,"periods":[3,4]}],
  "countdownEvents": [{"name":"116 學測","startDate":"2027-01-22","endDate":"2027-01-24"}]
}

First, set "documentKind" to exactly one of:
- "timetable" - the file shows a weekly class schedule grid: a table with days as one axis and periods as the other, each cell showing a subject (and often a teacher/room) for a whole week.
- "registration" - the file is a course-registration confirmation, enrollment list, or similar record: a list or table where each row names one specific course a student is actually taking, generally alongside which day and period(s) it meets. It does NOT show a full weekly grid.
- "other" - neither of the above (an unrelated photo, a notice with no course rows or grid, etc).

Then extract only the fields that match the documentKind you chose, and leave every other field at its empty default (empty array, empty object, or false) rather than guessing or leaving it inconsistent with documentKind. countdownEvents is the one exception - check for it regardless of documentKind, per its own rule below.

If documentKind is "timetable", fill in bellTimes/breakTimes/classes/weeklySchedule/reverseWeek (leave courses as an empty array):
- Read class period times from the image when available. Use 24-hour "HH:MM" strings, one entry per period in order, exactly as shown (either ["08:10","09:00"] or {"start":"08:10","end":"09:00"} is acceptable). Preserve the actual times; never invent, guess, or fall back to standard/default school times. If no class times are visible anywhere, return an empty bellTimes array.
- Identify visible subjects, teachers, classrooms, breaks, and other timetable information.
- classes: one entry per distinct subject actually visible in the photo — do not invent subjects that aren't shown. "key" is your own short identifier for that entry (e.g. "c1", "c2") — it is never shown to anyone, it only links weeklySchedule slots back to this entry, so make each one unique. "subject" is the full Chinese subject name. Use "" for teacher/location when that information is not readable.
- Every entry in classes MUST be placed at least once in weeklySchedule, at the exact day/period position where it visually appears in the grid. A subject you cannot place at a specific day and period is not a recognized class — leave it out of classes entirely rather than adding it unassigned. Do not stop at recognizing a subject's name; always also locate the cell(s) it occupies.
- weeklySchedule: keys "1" through "5" (Monday–Friday) are REQUIRED and must all be present, even as an empty array — never omit or truncate "5" (Friday) even if it is partially cut off in the photo. Add "6" (Saturday) and/or "0" (Sunday) ONLY if the photo actually shows a column for that day; otherwise omit them entirely. Keep each day's array aligned with the detected periods (one entry per bellTimes index). Use null when a slot is genuinely empty or cannot be identified — never fill a blank or unreadable cell by copying in a class from a different day or period just because a slot exists there; every non-null entry must be a "key" that exists in classes.
- If odd/even weeks contain alternatives in the same slot (shown as two stacked subject+teacher pairs, often marked 單/雙 or "odd/even"), read each alternative's subject and its own teacher as two separate pieces of text first, then combine same-role pieces with "/" — all subjects joined into one "/"-separated subject string, all teachers joined the same way into one "/"-separated teacher string, both in the same left-to-right order, as one shared classes entry for that slot. Never fold a teacher's name into the subject string, or vice versa: subject must end up containing only subject names, teacher only teacher names.
- Set reverseWeek to true only when the photo clearly indicates a reversed odd/even week orientation; otherwise false.
- Add breakTimes only for explicitly shown non-class periods such as lunch or cleaning — not empty/free periods.

If documentKind is "registration", fill in courses (leave bellTimes/breakTimes/classes/weeklySchedule empty, reverseWeek false):
- This kind of file's day/period information may be written out plainly, or packed together compactly — one shorthand seen often enough to call out explicitly: a single day character immediately followed by a run of digits with no separator, where each individual digit is its own period number (so a two-digit run like "34" means periods 3 AND 4, both occupied by that one row, never "period 34" or a "3 through 4" range). Whatever notation this file actually uses, decode it using the day-naming and period-numbering it establishes itself.
- courses: one entry per distinct course row actually shown — do not invent rows. "day" is an integer: 1 for Monday through 5 for Friday, 6 for Saturday, 0 for Sunday. "periods" is every period number that row's course occupies, as a plain array of integers in ascending order (e.g. a row spanning two consecutive periods is periods:[3,4], never a combined number like 34 or a string). Use "" for teacher/location when not given or not legible.

Regardless of documentKind:
- Add countdownEvents only for clearly visible events/exams with a readable calendar date, formatted as "YYYY-MM-DD". Set startDate and endDate to the same date for a single-day event; use the visible first and last dates for a multi-day event/exam period. Only include dates you can actually read the day and month of; otherwise return an empty array. A file can carry a countdown/exam notice with no timetable or course-list content at all (documentKind "other") - still report it.
- Today's date is ${todayIso}. If a countdown/exam date shows a day and month but no visible year, infer the year yourself so the resulting date is the nearest upcoming date on or after today: use this year unless that month/day has already passed this year, in which case use next year instead. Never infer a year that puts the event in the past. If a year is actually visible in the photo, always use that one instead, even if it looks like it's already past.
- Do not invent information. When uncertain, prefer an empty value, empty array, or null.
- Every field in the response schema you are given must be present, even when empty.
- Keep all fields internally consistent.
- Return ONLY the raw JSON object — no markdown fences, no comments, no extra text.`;
}

// Must match src/gemini-ocr.js's AIVisionProcessor.geminiModels exactly -
// this is the actual enforcement point that stops the model name from being
// an arbitrary passthrough to Gemini's API. Ordered fastest-first there and
// mirrored here; see that file for why the order flipped.
//
// gemini-2.5-flash, which used to close out this list, is gone rather than
// demoted: confirmed live against the real API (not assumed from a
// changelog) that it now 404s for every caller - "no longer available to
// new users" - so keeping it in the fallback chain would only ever waste a
// retry.
//
// gemini-3.6-flash is gone too, for a worse reason: run against this
// feature's actual prompt+schema+multi-file request shape (not just
// pinged), it reproduced two separate real failures, not a one-off - a
// single-file request that burned through 24576 output tokens over 94
// seconds before finally coming back truncated and unusable, and a
// multi-file request that came back fast but recognized just 1 of 12
// classes. Both look like the same underlying problem: this model version
// misbehaving specifically under schema-constrained decoding. A fallback
// that can silently cost 94 seconds and still fail is worse than having no
// fallback there at all, since the retry loop below waits through the full
// thing before ever trying the next model.
//
// gemini-3.8-flash, the newest release, was tried as a replacement and
// rejected for a different reason: three attempts with backoff all came
// back 503 "high demand" - it simply isn't reliably available yet, not a
// correctness problem. Worth reconsidering once it's out of that state.
//
// That leaves two, both verified correct and reasonably fast on repeated
// single- and multi-file live runs.
// 2026-11-06: 3.7 Flash and 3.8 Flash stopped answering this key (a tiny
// call hung past 20 s, /ops?check=gemini&model=…) once billing was
// unlinked and the key fell to the free tier; 3.6 Flash answered in 2.4 s.
// Orbit Law's answers ask for 3.6 by name (law-chat.js, law.js); 3.7 stays
// allowed for Orbit Class's phones, which name it as their fallback.
const GEMINI_ALLOWED_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.7-flash', 'gemini-3.6-flash'];

// Gemini from Taiwan: through the relay (relay.js, pinned there) when
// bound; this Worker runs near each caller, which Gemini may refuse (Hong Kong).
// (Past the family's AI money a day, ai-day.js: refused here, a 429 like Google's own.)
// (A model Google has retired: the successor the cron found, ai-models.js.)
const geminiFetch = async (env, url, init) => {
  if (await aiDayOut(env)) return new Response(JSON.stringify({ error: { message: 'day cap' } }), { status: 429, headers: { 'Content-Type': 'application/json' } });
  url = await liveGeminiUrl(env, url);
  return env.RELAY ? env.RELAY.fetch(`https://relay/?to=${encodeURIComponent(url)}`, init) : fetch(url, init);
};
function geminiUrl(model, env) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${env.GEMINI_API_KEY}`;
}
// One tiny Gemini call (a few tokens), the way Orbit Class's calls go: the
// key, the relay and the model answering (the admin panel's 系統, and /ops
// for the repo's workflow). Never the key or the URL in the answer.
async function geminiCheck(env, model = GEMINI_ALLOWED_MODELS[0]) {
  const t = Date.now();
  if (!env.GEMINI_API_KEY) return { ok: false, model, error: 'GEMINI_API_KEY not set' };
  try {
    const res = await geminiFetch(env, geminiUrl(model, env), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }], generationConfig: { maxOutputTokens: 256, thinkingConfig: buildGenerationConfig(model).thinkingConfig } }),
      signal: AbortSignal.timeout(20_000)
    });
    const j = await res.json().catch(() => null);
    // (A real call against Google's limits like any other: counted as the panel's check.)
    await logCall(env, { feature: 'check', model, status: res.status, usage: j?.usageMetadata, ms: Date.now() - t });
    const text = (j?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    return { ok: res.ok && !!text, status: res.status, model, via: env.RELAY ? 'relay (Taiwan)' : 'direct', ms: Date.now() - t, reply: text.slice(0, 20), tokens: j?.usageMetadata?.totalTokenCount ?? null, error: res.ok ? undefined : String(j?.error?.message || '').slice(0, 160) };
  } catch (e) {
    return { ok: false, model, ms: Date.now() - t, error: String(e?.message || e).slice(0, 160) };
  }
}

// The exact shape src/gemini-ocr.js's normalizeAIOutput() reads back,
// handed to the model as a response schema rather than only described in
// prompt prose. Constrained decoding is the single biggest lever this proxy
// has on how long a request takes: the model can no longer spend output
// tokens on a markdown fence, a preamble, a trailing explanation or a
// differently-shaped object, so there are simply fewer tokens to generate,
// and the client's own fence-stripping/brace-hunting salvage path in
// parseResponse() stops being the normal case. It is not a substitute for
// the prompt - the prompt still says what to extract and what not to invent
// - only for the half of it that describes JSON punctuation.
//
// Deliberately loose in one place: bellTimes/breakTimes times stay plain
// strings (normalizeTime() already accepts and repairs several forms, and a
// stricter pattern would make the model drop a period it could otherwise
// half-read); weeklySchedule is a fixed set of seven arrays because a schema
// cannot express "these keys are required, the others optional".
//
// classes is an ARRAY of {key, subject, teacher, location} objects, not the
// free-form {subjectKey: [subject, teacher, location]} map an earlier
// version of this schema used. That map is impossible to describe here:
// Gemini's response_schema is the OpenAPI-3.0 subset Schema object, which -
// confirmed empirically against the real API, not just the docs - has no
// `additionalProperties`. A request that tried to schema-constrain a
// free-form map's values was rejected outright with a 400 before the model
// ever ran, for every model, every time; dropping the constraint down to a
// bare `type: 'object'` (so it was schema-legal but told the model nothing
// about what belonged inside it) made the model leave the field empty far
// more often than not - nothing about an undescribed nested object signals
// "you are still expected to fill this in". An array of fully-typed objects
// has neither problem: it is legal to describe field-by-field, and it gives
// the model exactly as much structure as the map version's prose used to.
// See src/gemini-ocr.js's normalizeAIOutput() for how "key" gets turned back
// into the app's own internal id.
const GEMINI_TIME_RANGE_SCHEMA = {
  type: 'object',
  properties: { start: { type: 'string' }, end: { type: 'string' } },
  required: ['start', 'end']
};
const GEMINI_DAY_SCHEMA = { type: 'array', items: { type: 'string', nullable: true } };
// Shared by GEMINI_RESPONSE_SCHEMA (/gemini, photo import) and
// NL_EDIT_RESPONSE_SCHEMA (/nl-edit, natural-language edits) below - both
// describe the exact same weeklySchedule/breakTimes shapes
// src/editor-backup.js's normalizeSettingsData expects, so there's one
// definition of each instead of two that could quietly drift apart. classes
// is the one exception (see NL_EDIT_CLASS_SCHEMA below) - the two endpoints
// need different `required` lists for the same fields.
const GEMINI_CLASS_PROPERTIES = {
  key: { type: 'string' },
  subject: { type: 'string' },
  teacher: { type: 'string' },
  location: { type: 'string' }
};
const GEMINI_CLASS_SCHEMA = {
  type: 'object',
  properties: GEMINI_CLASS_PROPERTIES,
  // teacher/location genuinely are optional here: a freshly scanned photo
  // legitimately may not show a room number or a name at all.
  required: ['key', 'subject']
};
// /nl-edit's own classes schema - same properties as GEMINI_CLASS_SCHEMA
// above, deliberately different `required`: unlike photo
// import, /nl-edit's prompt requires the model to echo every class it isn't
// touching back byte-for-byte from the given context, and under a schema
// where teacher/location are optional, Gemini would sometimes just omit
// them for an unmodified class instead of copying the value across -
// src/editor-nl-edit.js's applyNlEditResult then reads a missing field as
// "" and silently wipes that class's teacher/room, even though nothing
// about it was ever supposed to change. Marking all four fields required
// closes that loophole: the model has to put some value there, and with the
// unmodified value already sitting right there in context, it reliably
// copies it rather than inventing one.
const NL_EDIT_CLASS_SCHEMA = {
  type: 'object',
  properties: GEMINI_CLASS_PROPERTIES,
  required: ['key', 'subject', 'teacher', 'location']
};
const GEMINI_BREAK_TIME_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    start: { type: 'string' },
    end: { type: 'string' }
  },
  required: ['name', 'start', 'end']
};
const GEMINI_WEEKLY_SCHEDULE_SCHEMA = {
  type: 'object',
  properties: {
    0: GEMINI_DAY_SCHEMA,
    1: GEMINI_DAY_SCHEMA,
    2: GEMINI_DAY_SCHEMA,
    3: GEMINI_DAY_SCHEMA,
    4: GEMINI_DAY_SCHEMA,
    5: GEMINI_DAY_SCHEMA,
    6: GEMINI_DAY_SCHEMA
  },
  required: ['1', '2', '3', '4', '5']
};
const GEMINI_COUNTDOWN_EVENTS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      startDate: { type: 'string' },
      endDate: { type: 'string' }
    },
    required: ['name', 'startDate', 'endDate']
  }
};
// One shape covering everything buildGeminiPrompt's prompt can return, discriminated by
// "documentKind" - see that prompt's own comment for why this is one prompt
// and one schema now rather than two: which fields the model actually fills
// in depends on what it decided the file was, never on which request it
// happened to receive, so there is nothing for a separate schema-per-kind to
// buy here. src/gemini-ocr.js's parseResponse reads documentKind back to
// decide which normalizer applies to the rest of the object.
const GEMINI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    documentKind: { type: 'string', enum: ['timetable', 'registration', 'other'] },
    bellTimes: { type: 'array', items: GEMINI_TIME_RANGE_SCHEMA },
    breakTimes: { type: 'array', items: GEMINI_BREAK_TIME_SCHEMA },
    classes: { type: 'array', items: GEMINI_CLASS_SCHEMA },
    weeklySchedule: GEMINI_WEEKLY_SCHEDULE_SCHEMA,
    reverseWeek: { type: 'boolean' },
    // "day"/"periods" as plain integers (not the source document's own
    // notation) is what lets src/gemini-ocr.js's
    // mergeRegistrationIntoCandidate match a course straight onto
    // weeklySchedule's day keys and bellTimes indices without parsing
    // anything itself.
    courses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          teacher: { type: 'string' },
          location: { type: 'string' },
          day: { type: 'integer' },
          periods: { type: 'array', items: { type: 'integer' } }
        },
        required: ['subject', 'day', 'periods']
      }
    },
    countdownEvents: GEMINI_COUNTDOWN_EVENTS_SCHEMA
  },
  required: ['documentKind', 'bellTimes', 'classes', 'weeklySchedule', 'courses', 'countdownEvents']
};

// Same reasoning as AIVisionProcessor.buildGenerationConfig() (which this
// replaces client-side) - plain structured extraction gets no benefit from
// the models' default "thinking" pass, and different model families expose
// that knob differently.
//
// maxOutputTokens is 24576, not the 8192 an earlier version of this used -
// found by running this exact prompt+schema+model list against the real
// API with a synthetic two-file request: gemini-3.6-flash hit the 8192 cap
// under schema-constrained decoding (finishReason MAX_TOKENS), burned the
// full 31 seconds doing it, and handed back JSON truncated mid-string -
// silently unusable, and the single slowest, worst failure mode this whole
// feature can produce. The same request finished in 4 seconds using well
// under 1000 tokens once the cap was raised - the model was not trying to
// say more, it just needed headroom to reach the end without being cut off
// partway through a still-valid generation. A higher ceiling costs nothing
// when it isn't needed (it bounds worst case, it doesn't change target
// length), so it stays generous for every model and file count.
// temperature is 0, not the 0.1 an earlier version of this used - this is a
// read-what's-there extraction task with a schema-constrained output, never
// a creative one, so there is nothing for sampling randomness to buy: it
// only means the same two files can come back with a different merge result
// (e.g. which slots got a placeholder replaced) between otherwise-identical
// attempts, which is exactly the "inconsistent" failure mode this feature
// most needs to avoid.
function buildGenerationConfig(model, schema, thinking = null) {
  return {
    response_mime_type: 'application/json',
    response_schema: schema,
    temperature: 0,
    maxOutputTokens: 24576,
    thinkingConfig: /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: thinking || 'low' }
  };
}

// The shared upstream call for /gemini and /nl-edit. The response is piped
// straight through rather than parsed and re-serialized here: the body is
// JSON the client parses itself either way, and buffering the whole thing
// in the Worker first only adds the upstream's full download time to every
// request before a single byte reaches the browser.
// (timeoutMs: given up on after that long; Orbit Law's asks, a few seconds' work.)
async function proxyGeminiRequest(model, parts, schema, env, headers, ctx, feature, timeoutMs, thinking = null) {
  const t0 = Date.now();
  try {
    const upstream = await geminiFetch(env, geminiUrl(model, env), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: buildGenerationConfig(model, schema, thinking)
      }),
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined
    });
    let body = upstream.body;
    // (A call Google turned down counts too: a refusal (429) or a failure is still a call against its limits.)
    if (!upstream.ok && ctx) ctx.waitUntil(logCall(env, { feature, model, status: upstream.status, ms: Date.now() - t0 }));
    if (upstream.ok && body && ctx) {
      const [toClient, toLog] = body.tee();
      body = toClient;
      ctx.waitUntil(logGeminiUsage(toLog, feature, model, env, ctx, t0));
    }
    return new Response(body, {
      status: upstream.status,
      headers: { ...headers, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    // (Given up on, or the line failed: a failed call too, 504 in the log, so the panel and geminiAnswer see it.)
    if (ctx) ctx.waitUntil(logCall(env, { feature, model, status: 504, ms: Date.now() - t0 }));
    return upstreamFailed(error, headers);
  }
}

// The same call streamed (Gemini's streamGenerateContent, SSE): onText hears
// the reply's text so far as each piece comes, so a route can show the answer
// while it's still being written (/law-chat's verdict and answer). Returns the
// whole reply as the plain call's JSON, so callers read it the same way.
// (firstMs: given up on when no text has come by then, a model stuck in Google's line.)
async function streamGeminiRequest(model, parts, schema, env, headers, ctx, feature, timeoutMs, onText = null, thinking = null, firstMs = 0) {
  const t0 = Date.now();
  const stop = new AbortController();
  let text = '';
  const slow = firstMs ? setTimeout(() => text || stop.abort(new Error(`no answer from ${model} in ${firstMs / 1000} s`)), firstMs) : null;
  try {
    const url = geminiUrl(model, env).replace(':generateContent?', ':streamGenerateContent?alt=sse&');
    const upstream = await geminiFetch(env, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: buildGenerationConfig(model, schema, thinking) }),
      signal: timeoutMs ? AbortSignal.any([stop.signal, AbortSignal.timeout(timeoutMs)]) : stop.signal
    });
    if (!upstream.ok || !upstream.body) {
      if (ctx) ctx.waitUntil(logCall(env, { feature, model, status: upstream.status, ms: Date.now() - t0 }));
      return new Response(upstream.body, { status: upstream.status, headers: { ...headers, 'Content-Type': 'application/json' } });
    }
    const reader = upstream.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let usage = null;
    let finish = null;
    const take = line => {
      if (!line.startsWith('data:')) return;
      const j = JSON.parse(line.slice(5));
      const c = j?.candidates?.[0];
      const piece = (c?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join('');
      if (j?.usageMetadata) usage = j.usageMetadata;
      if (c?.finishReason) finish = c.finishReason;
      if (piece) {
        text += piece;
        try {
          onText?.(text);
        } catch {}
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      lines.forEach(take);
    }
    take(buf.trim());
    const body = JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: finish }], usageMetadata: usage || {} });
    if (ctx) ctx.waitUntil(logGeminiUsage(new Response(body).body, feature, model, env, ctx, t0));
    return new Response(body, { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
  } catch (error) {
    if (ctx) ctx.waitUntil(logCall(env, { feature, model, status: 504, ms: Date.now() - t0 }));
    return upstreamFailed(error, headers);
  } finally {
    clearTimeout(slow);
  }
}

// Every Gemini call of the family's, kept answering on the free tier, where
// (checked 11-10 through the relay) every Flash model sat in Google's line
// past 20 s while Flash-Lite answered in 2 s, and Flash-Lite itself now and
// then turned a call down 503 ("high demand"):
// - Flash asked for: tried only if its last call in 10 minutes didn't fail
//   (gemini-use.js lastFailed), and given FLASH_FIRST_MS to start writing;
//   failing, Flash-Lite answers instead (a plainer answer rather than none);
// - Flash-Lite turned down (5xx, or no answer): asked once more 1.5 s later.
// A 4xx is the ask's own fault and goes back as it is. The answer is
// Gemini's shape either way: { candidates: [{ content: { parts: [{ text }] } }] }.
// opts: timeoutMs (Flash's whole call), liteMs (Flash-Lite's), thinking, onText (streamed).
// Another maker's answer for a route (ai-other.js streamOther): 25 s to start
// writing (its thinking comes first), 45 s in all; every call a row in
// gemini_call by its model, as Gemini's are.
async function claudeAnswer(model, parts, schema, env, ctx, feature, { onText = null, effort = null } = {}) {
  const t0 = Date.now();
  const res = await streamOther(model, parts, schema, env, { onText, timeoutMs: 45_000, firstMs: 25_000, effort: ['low', 'medium', 'high'].includes(effort) ? effort : null });
  if (!res.ok) {
    ctx?.waitUntil?.(logCall(env, { feature, model, status: res.status, ms: Date.now() - t0 }));
    return res;
  }
  const body = await res.text();
  ctx?.waitUntil?.(logCall(env, { feature, model, status: 200, usage: JSON.parse(body).usageMetadata, ms: Date.now() - t0 }));
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
}

const FLASH_FIRST_MS = 12_000;
const FLASH_SICK_MS = 10 * 60_000;
const retryable = status => status >= 500 || status === 429;
// Gemini failing, at its day cap or out of credit (a prepaid balance at 0
// answers 429): the same ask to Claude's Haiku, then GPT's Luna, which read
// pictures and PDFs too (Jay 11-17, keeping all three makers: "nothing dies
// when a balance hits zero"). `backups: []` where the caller has its own
// next model (ai.js runFeature's chain).
const GEMINI_BACKUPS = [MODELS.haiku, MODELS.luna];
async function geminiAnswer(model, parts, schema, env, headers, ctx, feature, { backups = GEMINI_BACKUPS, onText = null, ...opts } = {}) {
  const res = await geminiOnly(model, parts, schema, env, headers, ctx, feature, { ...opts, onText });
  if (res.ok || !backups.length) return res;
  const failed = { status: res.status, body: await res.text().catch(() => '') };
  for (const m of backups) {
    if (!(makerOf(m) === 'anthropic' ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY) || (await lastFailed(env, m, FLASH_SICK_MS))) continue;
    const r = await claudeAnswer(m, parts, schema, env, ctx, feature, { onText });
    if (r.ok) return new Response(await r.text(), { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
    await r.body?.cancel().catch(() => {});
  }
  return new Response(failed.body, { status: failed.status, headers: { ...headers, 'Content-Type': 'application/json' } });
}
async function geminiOnly(model, parts, schema, env, headers, ctx, feature, { timeoutMs = 0, liteMs = timeoutMs, thinking = null, onText = null } = {}) {
  const lite = GEMINI_ALLOWED_MODELS[0];
  const once = m =>
    m === lite && !onText
      ? proxyGeminiRequest(m, parts, schema, env, headers, ctx, feature, liteMs, thinking)
      : streamGeminiRequest(m, parts, schema, env, headers, ctx, feature, m === lite ? liteMs : timeoutMs, onText, thinking, m === lite ? 0 : FLASH_FIRST_MS);
  if (model !== lite && !(await lastFailed(env, model, FLASH_SICK_MS))) {
    const res = await once(model);
    if (res.ok || !retryable(res.status)) return res;
    await res.body?.cancel().catch(() => {});
  }
  const res = await once(lite);
  if (res.ok || res.status === 429 || !retryable(res.status)) return res;
  await res.body?.cancel().catch(() => {});
  await new Promise(r => setTimeout(r, 1500));
  return once(lite);
}

// One log line per billed Gemini call, with the token counts Gemini itself
// reports (usageMetadata) - how many were read from the implicit cache and
// how many went to thinking are exactly the numbers needed to judge further
// cost tuning. Read off a tee of the upstream body after the client's copy
// is already streaming (see proxyGeminiRequest), so it adds no latency; see
// it with `wrangler tail` or the Cloudflare dashboard's Workers logs. Only
// counts are logged - never the prompt, the schedule, or the reply text.
// (t0: when the call was asked; its time is to the reply's last byte, 問法律's planning wait among them.)
async function logGeminiUsage(stream, feature, model, env = null, ctx = null, t0 = null) {
  let usage = {};
  try {
    usage = JSON.parse(await new Response(stream).text()).usageMetadata || {};
  } catch {}
  // Counted too, a row a call (gemini-use.js): the admin panel's AI 今天, Google's day and its bill.
  if (env) await logCall(env, { feature, model, status: 200, usage, ms: t0 == null ? null : Date.now() - t0 });
  try {
    console.log(
      JSON.stringify({
        event: 'gemini_usage',
        feature,
        model,
        prompt: usage.promptTokenCount ?? 0,
        cached: usage.cachedContentTokenCount ?? 0,
        thoughts: usage.thoughtsTokenCount ?? 0,
        output: usage.candidatesTokenCount ?? 0,
        total: usage.totalTokenCount ?? 0
      })
    );
  } catch {
    // Logging must never affect the request it describes.
  }
}

// What a single submitted file may be. Images and PDFs are the two things
// Gemini actually *looks at* rather than flattening to text (see its
// document-understanding docs), and between them they cover every way a
// student realistically has a timetable on their phone: a photo, a
// screenshot, an iPhone HEIC straight out of the camera roll, or the PDF
// the school published. Anything else is refused here rather than being
// forwarded and billed for.
const GEMINI_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
];
// A downscaled JPEG (see src/gemini-ocr.js's encodeCanvasAsJpeg) is
// realistically a few hundred KB base64-encoded; this caps well above that
// so a legitimate photo - or a pass-through PDF the browser could not
// re-encode - is never rejected, while still bounding how much upstream
// bandwidth/tokens one request can burn.
const MAX_FILE_BASE64_LENGTH = 10_000_000;
// Gemini's own inline-data ceiling for a whole request is 20MB; this stays
// under it with room for the prompt, and is what stops "send several files
// at once" from turning into an unbounded upload.
const MAX_TOTAL_BASE64_LENGTH = 18_000_000;
const MAX_FILES_PER_REQUEST = 6;

// One legitimate user action (one photo import, one NL-edit submission) can
// now cost up to 3 real requests against this same counter when it hits a
// location block - the initial attempt plus the 2 location-block retries in
// src/gemini-ocr.js/editor-nl-edit.js - so this stays roughly 3x what a
// "one request per action" budget would be, rather than leaving a run of
// bad luck (or a couple of manual retries on top of it) burn through a
// tighter limit for reasons that have nothing to do with actual abuse.
// A minute's asks (Jay 12-28, one mechanism: a person's points and the family's
// AI money a day bound the rest; it was 30 an hour).
const GEMINI_RATE_LIMIT = 10;

// Reads the `files: [{mime_type, data}, ...]` body. Returns a plain error
// string rather than throwing - every failure here is a 400 with that
// message.
function readGeminiFiles(body) {
  const files = Array.isArray(body?.files) ? body.files : null;
  if (!files || !files.length) return { error: 'Missing or invalid files' };
  if (files.length > MAX_FILES_PER_REQUEST) {
    return { error: `At most ${MAX_FILES_PER_REQUEST} files per request` };
  }
  let total = 0;
  for (const file of files) {
    if (
      !file ||
      typeof file.mime_type !== 'string' ||
      !GEMINI_ALLOWED_MIME_TYPES.includes(file.mime_type) ||
      typeof file.data !== 'string' ||
      !file.data ||
      file.data.length > MAX_FILE_BASE64_LENGTH
    ) {
      return { error: 'Missing or invalid files' };
    }
    total += file.data.length;
  }
  if (total > MAX_TOTAL_BASE64_LENGTH) return { error: 'Submitted files are too large' };
  return { files };
}

async function handleGeminiRequest(request, env, headers, ip, ctx, session = null) {
  // A warm-up ping, sent the moment the user opens the file picker (see
  // src/gemini-ocr.js's warmUpGeminiProxy) - long before there's anything
  // to actually send. It exists purely to pay the connection's setup cost
  // (DNS, TLS, and this Worker's own first-request initialization) while
  // the user is still choosing a file, instead of on the critical path
  // afterwards. Deliberately does no work, calls nothing upstream, and is
  // not rate-limited: it must stay far cheaper than the request it is
  // warming the path for, or it would be a worse denial-of-service target
  // than the real endpoint.
  if (request.method === 'GET') return json({ ok: true }, 200, headers);
  if (request.method !== 'POST') return errorJson('POST_ONLY', 405, headers, request);

  // Signed in with a Orbit Pass (required): counted per session in memory.
  if (!session) return errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`g:${session.s}`, GEMINI_RATE_LIMIT, 60_000)) return errorJson('RATE_LIMITED', 429, headers, request);
  if (await isDailyCapped(env, ctx, 'gemini')) return errorJson('DAILY_QUOTA_EXCEEDED', 429, headers, request);

  const body = await readJsonBody(request, MAX_TOTAL_BASE64_LENGTH + 1_000_000);
  if (body === INVALID_BODY) return errorJson('INVALID_JSON', 400, headers, request);
  const { model } = body || {};
  if (!GEMINI_ALLOWED_MODELS.includes(model)) {
    return errorJson('UNSUPPORTED_MODEL', 400, headers, request);
  }
  const parsedFiles = readGeminiFiles(body);
  if (parsedFiles.error) {
    return json({ error: { code: 'FILE_PARSE_ERROR', message: parsedFiles.error } }, 400, headers);
  }
  if (!env.GEMINI_API_KEY) {
    return errorJson('MISSING_API_KEY', 500, headers, request);
  }

  // Every submitted file goes into one part list, in the order the user
  // picked them. In practice src/gemini-ocr.js now sends exactly one file
  // per request (each classified and extracted independently - see
  // recognizeAndMerge for why), but this stays capable of taking several -
  // e.g. two photos of one physical page split across the frame. The prompt
  // leads, so the instructions are in context before the first file rather
  // than after the last.
  const parts = [
    { text: buildGeminiPrompt(todayIsoInTaipei()) },
    ...parsedFiles.files.map(file => ({
      inline_data: { mime_type: file.mime_type, data: file.data }
    }))
  ];
  return geminiAnswer(model, parts, GEMINI_RESPONSE_SCHEMA, env, headers, ctx, 'gemini');
}

// ==== /nl-edit - natural-language schedule edits ============================
//
// Same discipline as /gemini above: the client (src/editor-nl-edit.js) only
// ever sends {model, text, context} - a short instruction plus a small,
// already-typed snapshot of the caller's own current schedule. This Worker
// owns the actual prompt and response_schema, so the deployed proxy URL
// (public in the client bundle either way, same reasoning as /gemini) can
// only ever be used to run this one fixed "turn this instruction into one
// schedule edit" request, never an arbitrary free-form prompt.
//
// Reuses GEMINI_API_KEY and GEMINI_ALLOWED_MODELS rather than needing its
// own secret or its own model list - it's the same underlying Gemini access,
// just a different fixed prompt/schema pair.

// Deliberately tight: a real instruction ("把我週二第三節改成物理") is a
// handful of words. Anything dramatically longer than that is not a
// schedule-edit instruction this feature is meant to serve - refusing it
// here keeps a misuse attempt cheap to reject instead of costing a Gemini
// call.
const MAX_NL_EDIT_TEXT_LENGTH = 200;
// The context now includes everything editable via this feature - see
// buildNlEditContext in src/editor-nl-edit.js and NL_EDIT_RESPONSE_SCHEMA's
// own comment on why. Still just one school's own data (a few KB of JSON at
// most); this stays generous above that while still refusing something
// that's clearly not this shape (a client bug, or a request built by hand
// that skipped the real client entirely) before it ever reaches Gemini.
const MAX_NL_EDIT_CONTEXT_LENGTH = 40000;
// See GEMINI_RATE_LIMIT's own comment - same reasoning, same 3x headroom for
// the location-block retry's own worst case.
const NL_EDIT_RATE_LIMIT = 10;

// /nl-edit's own schedule-cell edit shape: one (day, period, key) triple -
// see NL_EDIT_RESPONSE_SCHEMA's own comment for why the response describes
// only the cells that actually change rather than every day's full array.
const NL_EDIT_SCHEDULE_EDIT_SCHEMA = {
  type: 'object',
  properties: {
    day: { type: 'integer' },
    period: { type: 'integer' },
    key: { type: 'string' }
  },
  required: ['day', 'period', 'key']
};

// One 調課: the class in period aPeriod on aDate and the one in bPeriod on
// bDate trade places, those two dates only (Orbit Class's classSwaps, as
// {a: {date, p}, b: {date, p}}).
const NL_EDIT_CLASS_SWAP_SCHEMA = {
  type: 'object',
  properties: {
    aDate: { type: 'string' },
    aPeriod: { type: 'integer' },
    bDate: { type: 'string' },
    bPeriod: { type: 'integer' }
  },
  required: ['aDate', 'aPeriod', 'bDate', 'bPeriod']
};
// A subject's icon: one of the context's iconChoices, or "" for the app's own pick.
const NL_EDIT_SUBJECT_ICON_SCHEMA = {
  type: 'object',
  properties: { subject: { type: 'string' }, icon: { type: 'string' } },
  required: ['subject', 'icon']
};

// Sparse patch, not full-state: an earlier revision of this schema had the
// model echo back the COMPLETE new value of every editable field - classes,
// weeklySchedule day-by-day, bellTimes, breakTimes, countdownEvents -
// including everything the instruction never asked to touch, copied back
// verbatim (see git history for that version, and its own comment on why it
// replaced an even earlier fixed-verb design). That put "reproduce a few
// dozen unrelated classes/schedule cells/times byte-for-byte, every single
// request" on the model's plate as real work in its own right, on top of
// actually figuring out the edit - and an LLM asked to copy a wall of JSON
// it has no reason to even be touching is exactly the kind of task where it
// occasionally drops or mis-types something, showing up as an unrelated,
// unexplained change in the diff the user is asked to confirm. The fix
// isn't a stricter prompt asking it to copy more carefully - it's not
// asking it to copy that data at all: classUpserts/deletedClassKeys/
// scheduleEdits below only ever contain the classes and schedule cells
// actually being added, changed, or removed; everything else is taken
// straight from the client's own current data (see
// src/editor-nl-edit.js's applyNlEditResult), never retyped by the model,
// so it is structurally impossible for an untouched class or cell to come
// back different. bellTimes/breakTimes/countdownEvents/reverseWeek stay
// whole-value fields (see their own *Changed booleans below) rather than
// getting the same sparse treatment - each is one short list/value already
// sitting fully in view (a handful of periods/breaks/events at most), not
// a few dozen scattered entries, so sparse-patching them would only add
// complexity without meaningfully lowering the same copy risk; the
// *Changed flag still means an untouched one is never even asked for.
// classUpserts reuses NL_EDIT_CLASS_SCHEMA (see that schema's own comment)
// - the other shapes mirror GEMINI_BREAK_TIME_SCHEMA/
// GEMINI_COUNTDOWN_EVENTS_SCHEMA above, both of which ultimately have to
// produce something src/editor-backup.js's normalizeSettingsData accepts,
// so there is one definition of each shape, not two that could drift
// apart. That function is also the real safety net on the client side once
// a patch comes back and gets applied on top of the current data - same as
// it already is for AI photo import and manual backup import - so this
// Worker still never has to parse or judge the content itself, only
// shape-check what's about to be embedded in the prompt (see
// readNlEditContext below).
const NL_EDIT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'unclear', 'not_found'] },
    reason: { type: 'string' },
    classUpserts: { type: 'array', items: NL_EDIT_CLASS_SCHEMA },
    deletedClassKeys: { type: 'array', items: { type: 'string' } },
    scheduleEdits: { type: 'array', items: NL_EDIT_SCHEDULE_EDIT_SCHEMA },
    bellTimesChanged: { type: 'boolean' },
    bellTimes: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
    breakTimesChanged: { type: 'boolean' },
    breakTimes: { type: 'array', items: GEMINI_BREAK_TIME_SCHEMA },
    countdownEventsChanged: { type: 'boolean' },
    countdownEvents: GEMINI_COUNTDOWN_EVENTS_SCHEMA,
    reverseWeekChanged: { type: 'boolean' },
    reverseWeek: { type: 'boolean' },
    // 調課 (one day's two periods traded, by date), the subjects' icons and
    // 自動刪除過期倒數: everything else the app itself can change (Jay
    // 2026-10-21: "AI settings has to be able to do anything the apps can").
    classSwapsChanged: { type: 'boolean' },
    classSwaps: { type: 'array', items: NL_EDIT_CLASS_SWAP_SCHEMA },
    subjectIconsChanged: { type: 'boolean' },
    subjectIcons: { type: 'array', items: NL_EDIT_SUBJECT_ICON_SCHEMA },
    pruneCountdownsChanged: { type: 'boolean' },
    pruneCountdowns: { type: 'boolean' }
  },
  required: [
    'status',
    'reason',
    'classUpserts',
    'deletedClassKeys',
    'scheduleEdits',
    'bellTimesChanged',
    'bellTimes',
    'breakTimesChanged',
    'breakTimes',
    'countdownEventsChanged',
    'countdownEvents',
    'reverseWeekChanged',
    'reverseWeek',
    'classSwapsChanged',
    'classSwaps',
    'subjectIconsChanged',
    'subjectIcons',
    'pruneCountdownsChanged',
    'pruneCountdowns'
  ]
};

// The fixed, server-owned prompt - the client never sends prompt text of
// its own (see the top-of-section comment). `context` is embedded directly
// rather than sent as a separate structured turn: a single-turn
// generateContent call has nowhere else to put it, and it's already small
// (see MAX_NL_EDIT_CONTEXT_LENGTH). Both go at the very END, after every
// fixed rule: Gemini's implicit caching discounts a request whose opening
// text matches a recent one, so keeping the ~3k-token fixed part as an
// identical prefix lets it be billed at the cached rate, instead of the
// per-user context splitting it in two.
function buildNlEditPrompt(text, context) {
  return `You read a Traditional Chinese natural-language instruction about a weekly class schedule and return ONLY a sparse patch describing the classes/schedule cells/settings that actually change - never the whole schedule, never anything the instruction didn't ask about. Return a single JSON object matching this exact schema:
{
  "status": "ok",
  "reason": "",
  "classUpserts": [{"key": "A", "subject": "物理", "teacher": "", "location": ""}],
  "deletedClassKeys": [],
  "scheduleEdits": [{"day": 1, "period": 2, "key": "A"}],
  "bellTimesChanged": false,
  "bellTimes": [],
  "breakTimesChanged": false,
  "breakTimes": [],
  "countdownEventsChanged": false,
  "countdownEvents": [],
  "reverseWeekChanged": false,
  "reverseWeek": false,
  "classSwapsChanged": false,
  "classSwaps": [],
  "subjectIconsChanged": false,
  "subjectIcons": [],
  "pruneCountdownsChanged": false,
  "pruneCountdowns": false
}

THE SINGLE MOST IMPORTANT RULE: this is a PATCH, not a copy of the schedule. List a class in "classUpserts" only if you are adding it or changing one of its fields; list a key in "deletedClassKeys" only if the instruction removes that class entirely; list an entry in "scheduleEdits" only for a (day, period) cell whose class actually changes. Never include a class, cell, break time, or countdown event just because it already exists - every one the instruction doesn't touch must be left out of the result entirely, never repeated back. This is also why "bellTimesChanged"/"breakTimesChanged"/"countdownEventsChanged"/"reverseWeekChanged" exist: leave the flag false (and its matching field empty/false) whenever the instruction doesn't touch that field at all; set the flag true, and only then fill in the field, when it does. The result is shown to the user as a diff against the current data before anything is saved, so anything you include here that the instruction didn't actually ask for shows up as a confusing, unwanted line in that diff.

Field shapes and meaning:
- "classUpserts": one entry per class being added or changed, as {key, subject, teacher, location} - all four fields are required on every entry you DO include (adding or changing a class replaces that whole entry, so if only the teacher changes, still repeat that same class's existing subject/location unchanged inside this one entry - never touch any other class just to do that). "key" is an internal id, not shown to the user - reuse a class's EXISTING key (from the context below) whenever you're changing that same course, even if you rename its subject/teacher/location, so "scheduleEdits" references to it stay valid. For a genuinely NEW course, invent a short new key not already used by any class in the context (e.g. "new1", "new2", ...); leave teacher/location as "" if the instruction didn't specify them. Defining a new course is a complete, valid request entirely on its own even when the instruction never says where to schedule it (e.g. "新增一個課程叫社團活動", "幫我建一個王老師教的數學課" with no day/period mentioned) - in that case just add it to "classUpserts" with a new key and leave "scheduleEdits" empty; never invent a day/period for it just because a course needs one eventually - the user places it into a slot themselves afterward.
- "deletedClassKeys": keys (from the context below) of classes the instruction removes entirely. Also add a "scheduleEdits" entry with "key": "" for every cell in the context that still references a deleted key, so nothing is left pointing at a class that no longer exists.
- "scheduleEdits": one entry per (day, period) cell whose class actually changes, as {day, period, key} - "key": "" clears that period (makes it free that day). Only list a cell here if the class it should now hold is different from what the context below already shows there. Moving a class is two entries (clear its old cell, set its new one); swapping two classes is two entries (each cell gets the other's key).
- "bellTimes"/"breakTimes"/"countdownEvents"/"reverseWeek": each has a matching *Changed boolean (see above). When the instruction adds, removes, or edits ANY period/break/event/the odd-even split, set that one flag true and give the COMPLETE new value of that whole field, in order (not a partial patch within it) - e.g. adding one bell period still means the complete "bellTimes" array including the new one; adding one break time still means the complete "breakTimes" array including the new one, and so on. "bellTimes" is the list of [start, end] 24-hour time strings ("HH:MM"), one per period, in the same order "scheduleEdits"' period numbers use. Adding a period means appending a new [start, end] pair; removing or reordering a period shifts every later period's index - when that happens, also add "scheduleEdits" entries for whatever classes sat in those later periods, moving each to its new index (and clearing its old one), so nothing silently ends up in the wrong period. "breakTimes" is named special/break times (e.g. 午休, 打掃時間, 就寢時間) as {name, start, end} - independent of "bellTimes"/the schedule, not tied to any period index. "countdownEvents" is named date-range events (e.g. 段考, 校慶) as {name, startDate, endDate} ("YYYY-MM-DD" each, the same day for a single-day event).

調課 (one-off period swaps on real dates), subject icons, and old countdowns:
- "classSwaps" (with "classSwapsChanged"): a 調課 trades the classes of two periods on specific calendar dates only, never the weekly schedule (e.g. "明天第三節跟後天第一節調課", "10/24 的數學跟 10/25 的英文對調", "取消下週一的調課"). Each entry is {aDate, aPeriod, bDate, bPeriod}: dates "YYYY-MM-DD", periods 0-based like everywhere else; the two may be the same date. Work out real dates from the context's "today" ("明天", "下週二", "這週五"), and the periods from the weekly schedule of each date's weekday (e.g. "週四的數學" is whichever period holds 數學 on that Thursday). When anything about 調課 changes, set "classSwapsChanged" true and give the COMPLETE new list: every swap already in the context's "classSwaps" that stays, plus the new ones, minus any removed. A 調課 request never touches "scheduleEdits" (that's the permanent weekly schedule).
- "subjectIcons" (with "subjectIconsChanged"): the icon shown for a subject (e.g. "數學的圖示換成計算機", "國文用羽毛筆"). Each entry is {subject, icon}: "subject" exactly as a class's subject is written in the context (one half of a "/" split counts as its own subject); "icon" one of the context's "iconChoices" keys that best matches what was asked, or "" to go back to the app's automatic icon. List only the subjects whose icon changes.
- "pruneCountdowns" (with "pruneCountdownsChanged"): the setting that deletes a countdown event automatically once it's over ("過期的倒數自動刪掉" true, "不要自動刪" false); the current value is the context's "pruneCountdowns".

單雙週分堂課 (odd/even-week split classes): ONE class entry can alternate between two different subject/teacher pairs depending on whether the real-world week is 單週 (odd) or 雙週 (even) - this is a single "classUpserts" entry (never two, and never two "scheduleEdits" cells) whose "subject" and/or "teacher" string is written as "單週內容/雙週內容", the two halves joined by a "/" (a full-width "／" means the same thing - normalize it to "/"). Example: {"subject": "國文/公民", "teacher": "李老師/陳老師"} is one slot that shows 國文 taught by 李老師 on 單週 weeks and 公民 taught by 陳老師 on 雙週 weeks; "location" is never split this way, it's the same room either week. Recognizing, creating, and editing these:
  - An existing class already has this split if its subject or teacher (in the context below) contains "/". The part before "/" is what shows on 單週, the part after is 雙週.
  - To turn an existing single-subject class into a split one (e.g. "週三第二節國文，改成單週上國文、雙週上公民" or "幫我把這堂課弄成單雙週，雙週改成地理" where only one side is named and the other should stay what it already was), add ONE "classUpserts" entry reusing that class's existing key, joining the 單週 content and 雙週 content with "/" in whichever of subject/teacher actually alternates - leave the other field its existing plain unsplit value if it doesn't alternate (e.g. same teacher both weeks).
  - To create a brand-new split class from scratch (e.g. "新增一節課，單週英文王老師、雙週美術林老師"), it works exactly like creating any new course (see "classUpserts" above), just with "/"-joined subject/teacher instead of plain ones.
  - To edit only one side of an already-split class (e.g. "雙週那半改成地理" or "單週的公民老師換成陳老師"), the "classUpserts" entry's untouched side must repeat that side's text exactly as it already was in context, only the named side actually changes - this is still "only change what's asked", just scoped to half of one field inside one entry rather than the whole field.
  - To un-split one back into a single subject/teacher for every week (e.g. "OO老師的課取消單雙週，都固定上物理"), the "classUpserts" entry replaces the whole "/"-joined string with the one value that now applies always.

Day numbering: 0 = 週日, 1 = 週一, 2 = 週二, 3 = 週三, 4 = 週四, 5 = 週五, 6 = 週六 (matches JavaScript's Date.getDay(), the same numbering the context's own weeklySchedule keys use).
Period numbering: 0-based, matching the index into a weeklySchedule day array and into bellTimes (period 0 is 第一節, period 1 is 第二節, and so on).
Numbers may be Chinese or Arabic, and several periods may be packed together ("二三節", "2、3節", "二到四節" all mean more than one period); always pick the reading where every day/period actually exists in the context.

Read the instruction the way a colleague would, not a compiler: it may be indirect, colloquial, or point at its target through context instead of naming it outright - e.g. "把國文課挪到早自習後面" means move it to whichever period immediately follows whatever's named/labeled 早自習 in the given context; "這兩堂對調" without the word "交換" still means swap them; "把雙週那半改掉" implicitly means the class in question already has a 單/雙週 split (see above) and only that half changes. Work out the concrete edit a reasonable teacher would mean from the wording and the context you were given, rather than requiring the instruction to spell out mechanics literally. This reasoning is about READING the instruction, not about inventing content: still never invent a day, period, subject, teacher, location, time, or event that neither the instruction nor the given context actually supports.

Decide "status":
- "ok": the instruction maps cleanly onto a change (or several - see below) to the data below, using only days/periods/classes/times that make sense given the context (and, for a multi-part instruction, given the effect of any earlier part already applied - e.g. moving a class out of a slot and then putting a different class into that now-empty slot is a perfectly ordinary two-part instruction, not a conflict). Fill in only whichever of "classUpserts"/"deletedClassKeys"/"scheduleEdits"/the *Changed fields the patch actually needs - leave every other field/flag empty/false.
- "unclear": after actually reasoning through the wording and context as above, the instruction (or any part of it, if it describes several changes) still has multiple equally plausible readings with nothing to prefer one over another, is contradictory, or does not describe an edit to this data at all. This is not the same as "phrased indirectly" - reserve "unclear" for genuine ambiguity, not for instructions that merely require a little inference to resolve. Leave every field/flag empty/false (i.e. no actual change). Briefly explain why in "reason" (Traditional Chinese, one short sentence).
- "not_found": the instruction is clear about what it wants, but names a day, period, class, break time, or countdown event that does not exist in the given context at the point it's referenced. Leave every field/flag empty/false. Briefly explain in "reason" (Traditional Chinese, one short sentence).

A single instruction may describe more than one distinct change (e.g. joined by "而且"/"然後"/"，"/"、", or a numbered/bulleted list) - apply all of them together in the one result you return (e.g. several "scheduleEdits" entries, or a "classUpserts" entry alongside a "scheduleEdits" entry), same as if each had been requested separately in order. If any one part is ambiguous or refers to something that doesn't exist, treat the WHOLE instruction as "unclear"/"not_found" rather than silently applying only the parts that made sense.

Return ONLY the raw JSON object — no markdown fences, no comments, no extra text.

The current data, given as read-only context so you know what already exists and can decide what to change - do NOT copy any of it back into your result, only refer to it by key/day/period:
${JSON.stringify(context)}

The instruction to translate: "${text}"`;
}

// Structural shape check only (mirrors readGeminiFiles' own level of
// strictness) - src/editor-nl-edit.js's validateNlEditResult()/
// applyNlEditResult() are what actually re-check and normalize the
// *response* once Gemini answers; this just makes sure what's about to be
// embedded in the prompt is the shape the prompt claims it is.
function readNlEditContext(context) {
  if (!context || typeof context !== 'object') return null;
  const { weeklySchedule, classes, bellTimes, breakTimes, countdownEvents, reverseWeek } = context;
  if (!weeklySchedule || typeof weeklySchedule !== 'object' || Array.isArray(weeklySchedule))
    return null;
  if (!Array.isArray(classes) || !Array.isArray(bellTimes)) return null;
  if (!Array.isArray(breakTimes) || !Array.isArray(countdownEvents)) return null;
  if (typeof reverseWeek !== 'boolean') return null;
  if (Object.values(weeklySchedule).some(day => !Array.isArray(day))) return null;
  if (
    classes.some(
      entry => !entry || typeof entry !== 'object' || typeof entry.key !== 'string' || typeof entry.subject !== 'string'
    )
  )
    return null;
  if (
    bellTimes.some(
      item => !Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string' || typeof item[1] !== 'string'
    )
  )
    return null;
  if (breakTimes.some(entry => !entry || typeof entry !== 'object')) return null;
  if (countdownEvents.some(entry => !entry || typeof entry !== 'object')) return null;
  const out = { weeklySchedule, classes, bellTimes, breakTimes, countdownEvents, reverseWeek };
  // Optional, for 調課, icons and the prune setting: passed through when they're the right shape.
  const { today, classSwaps, subjectIcons, iconChoices, pruneCountdowns } = context;
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) out.today = today;
  if (Array.isArray(classSwaps) && classSwaps.every(entry => entry && typeof entry === 'object')) out.classSwaps = classSwaps;
  if (subjectIcons && typeof subjectIcons === 'object' && !Array.isArray(subjectIcons) && Object.values(subjectIcons).every(v => typeof v === 'string')) out.subjectIcons = subjectIcons;
  if (Array.isArray(iconChoices) && iconChoices.every(v => typeof v === 'string')) out.iconChoices = iconChoices;
  if (typeof pruneCountdowns === 'boolean') out.pruneCountdowns = pruneCountdowns;
  return out;
}

async function handleNlEditRequest(request, env, headers, ip, ctx, session = null) {
  if (request.method !== 'POST') return errorJson('POST_ONLY', 405, headers, request);

  if (!session) return errorJson('ECO_TOKEN_INVALID', 401, headers, request);
  if (sessionLimited(`n:${session.s}`, NL_EDIT_RATE_LIMIT, 60_000)) return errorJson('RATE_LIMITED', 429, headers, request);
  if (await isDailyCapped(env, ctx, 'nl-edit')) return errorJson('DAILY_QUOTA_EXCEEDED', 429, headers, request);

  const body = await readJsonBody(request);
  if (body === INVALID_BODY) return errorJson('INVALID_JSON', 400, headers, request);
  const { model } = body || {};
  if (!GEMINI_ALLOWED_MODELS.includes(model)) {
    return errorJson('UNSUPPORTED_MODEL', 400, headers, request);
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > MAX_NL_EDIT_TEXT_LENGTH) {
    return errorJson('MISSING_TEXT', 400, headers, request);
  }
  const context = readNlEditContext(body?.context);
  if (!context) return errorJson('MISSING_CONTEXT', 400, headers, request);
  if (JSON.stringify(context).length > MAX_NL_EDIT_CONTEXT_LENGTH) {
    return errorJson('CONTEXT_TOO_LARGE', 400, headers, request);
  }
  if (!env.GEMINI_API_KEY) {
    return errorJson('MISSING_API_KEY', 500, headers, request);
  }

  return geminiAnswer(model, [{ text: buildNlEditPrompt(text, context) }], NL_EDIT_RESPONSE_SCHEMA, env, headers, ctx, 'nl-edit', { timeoutMs: 40_000, liteMs: 25_000 });
}

// ==== The Orbit Pass's store: D1 (doc-store.js) =============================
//
// Every document has one string field, `payload`; only this Worker reads or
// writes it.

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
// A random code (passes, session ids, keys): never 0, 1, O or I.
function generateCode(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

// Codes are random (never chosen by a person), so a plain SHA-256 is enough:
// a leak of the database never hands over a working pass.

// ---- /eco: the Orbit Pass (see eco.js) ------------------------------------
// The Pass's store (doc-store.js): D1. Every version these replace is kept
// (doc-store.js history): the wallets, each app's data, the inbox, the
// config and the books, and Securities' checked money and fills.
const DOCS = docStore({ keep: new Set([WALLET_COLLECTION, INBOX_COLLECTION, CONFIG_COLLECTION, PASSKEY_COLLECTION, MAIL_COLLECTION, 'stock-verified', 'stock-fills', ...Object.values(ECO_APPS).map(a => a.collection)]) });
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
const ECO_DEPS = {
  json,
  errorJson,
  upstreamFailed,
  readJsonBody,
  INVALID_BODY,
  rateLimitResponse,
  fsGet: DOCS.get,
  fsWrite: DOCS.write,
  fsDelete: DOCS.delete,
  fsList: DOCS.list,
  fsCollections: DOCS.collections,
  fsBatch: DOCS.batch,
  // Kept versions and the nightly copies (doc-store.js, store-backup.js): the admin panel's 備份.
  store: DOCS,
  sha256Hex,
  generateCode,
  now: () => Date.now(),
  // A count a Taiwan day in D1, everyone together (new passes a day, eco.js
  // ecoCreate; the Pass's mails, pass-mail.js), with the AI caps' counts.
  // (by 0: only read; addOne answers a count of 0 as unreadable.)
  dayCount: (env, k, day = twDay(), by = 1) => (by === 0 ? countOf(env, k, day) : addOne(env, k, day, by)),
  mailBudget: async env => (await readDev(env, ECO_DEPS)).mailDay,
  // The Pass's codes and notices (pass-mail.js), from pass@ the domain through mail.js (Resend for anyone's address).
  sendMail: (env, m) => sendMail(env, { to: m.to, subject: m.subject, html: mailPage(m), text: m.text, from: { name: 'Orbit Pass', user: 'pass' }, kind: 'pass' }),
  mailReady,
  // The admin panel's 系統 (ops.js): the store's collections.
  count: DOCS.count,
  // Securities' money counted here (stock-check.js), its market data read as the apps read it.
  // (The AI apps' Securities tools read prices as /stock does: mcp-apps.js quoteFor.)
  stockRead: (env, url) => stockReads(env)(url),
  // (The AI apps' Sports, Weather and Law tools read public data as the apps do: the data proxy's own cache, mcp/sports-read.js.)
  sportsRead: (env, url) => readThrough(env, { waitUntil: p => void Promise.resolve(p).catch(() => {}) }, url),
  weatherAt: (env, lat, lon) => cellForecast(env, { waitUntil: p => void Promise.resolve(p).catch(() => {}) }, lat, lon),
  weatherTowns: () => townships(),
  lawData: (env, path) => readGround(path),
  dataJson: async (env, path) => (await env.DATA?.get(path))?.json() ?? null,
  // (Orbit News' editor for the stories the AI apps' news_headlines lists, as for a phone's screen:
  // builders/news-edit.js editOnOpen, eight an ask; within the admin's 新聞 AI 編輯, never paced. Jay 12-28.)
  newsEdit: async (env, ids) => {
    if (!env.DATA) return null;
    const ctx = { waitUntil() {} };
    const cap = (await paceOf(env)).pace < 1 ? await aiCap(env, ctx, 'news-edit') : 0;
    return editOnOpen({ store: r2Store(env.DATA), env, ctx, cap, ids });
  },
  // An app's own published file (Words' list, 大學選系's page), as a phone reads it; kept at the edge an hour.
  siteJson: async (env, path) => (await siteFile(env, path))?.json() ?? null,
  siteText: async (env, path) => (await siteFile(env, path))?.text() ?? null,
  checkStock: (env, docId, payload, wallet) => checkStock(env, docId, payload, wallet, { read: url => stockReads(env)(url), fsGet: DOCS.get, fsWrite: DOCS.write }, LOCK_SINCE),
  // What this Worker keeps under an account's id beside its documents, to the id it goes on under. A pass merged
  // into another: Securities' order book (the fills it issued). A new pass for the same account (`whole`, eco.js
  // ecoRotate): also Securities' checked events (without both, every trade was counted again as one this Worker
  // never issued, at the worst price since), the account's notices and their switches, and its Orbit AI count.
  // Each can be done again: a second ask of the same rotate goes over them.
  moveRecords: async (env, from, to, now, { whole = false } = {}) => {
    const deps = { fsGet: DOCS.get, fsWrite: DOCS.write, fsDelete: DOCS.delete, fsList: DOCS.list, now: () => Date.now() };
    await moveBook(env, deps, from, to, now);
    // (Its 聯絡 Orbit threads: inbox.js.)
    await moveAccountThreads(env, deps, from, to);
    if (!whole) return;
    const checked = await DOCS.get(env, VERIFIED_COLLECTION, from);
    if (checked.exists) {
      await DOCS.write(env, VERIFIED_COLLECTION, to, checked.payload, { exists: false }).catch(e => (e.precondition ? null : Promise.reject(e)));
      await DOCS.delete(env, VERIFIED_COLLECTION, from);
    }
    await movePushes(env, from, to);
    await moveUse(env, from, to);
  },
  // An account gone: its notices with it (push.js forgetPushes), and its 聯絡 Orbit threads (inbox.js).
  dropRecords: async (env, id) => {
    await forgetPushes(env, id);
    await dropAccountThreads(env, { fsGet: DOCS.get, fsWrite: DOCS.write, fsDelete: DOCS.delete }, id);
  },
  // Jay's answer told to the account's phone (inbox.js box-reply).
  notifyNow: (env, account, app, kind, make, group) => notifyNow(env, account, app, kind, make, group),
  // Devices signed out by the Pass: only `keep` (the asking device's own) are sent its notices from now on (push.js keepDevices).
  keepDevices: (env, id, keep) => keepDevices(env, id, keep),
  // A new pass: the account's kept versions under its new id (doc-store.js moveKept).
  moveKept: (env, from, to) => DOCS.moveKept(env, from, to)
};

// (One short session of this Worker's own per app it reads for.)
const workerTokens = new Map();
async function sportsToken(env, app) {
  const had = workerTokens.get(app);
  if (had && had.until > Date.now() + 60_000) return had.value;
  const until = Date.now() + 10 * 60_000;
  const value = await signToken(await tokenSecret(env), { k: 'ses', s: `worker:${app}`, a: app, d: 'worker', g: 0, e: until });
  workerTokens.set(app, { value, until });
  return value;
}
// (The sports proxy is this Worker's own route: called in place, its cache
// writes kept within this call.)
const inPlace = { waitUntil: p => p?.catch?.(() => {}), passThroughOnException() {} };
// Securities' quotes read as the phone reads them: the data proxy's route in place (its cache).
const stockReads = env => async url => {
  const ask = `https://orbit-workers-proxy.orbit/sports-proxy?url=${encodeURIComponent(url)}&app=stock&qt=${encodeURIComponent(await sportsToken(env, 'stock'))}`;
  const res = await handleSports(new Request(ask), env, inPlace, {}, 'worker');
  if (!res.ok) throw new Error(`proxy ${res.status}`);
  return res.json();
};
// The builders' reads through the data proxy's route, as Orbit Sports' (its trims, its cache).
// (`why`: a refused read answered { error } with the proxy's reason, not null: builders/f1kept.js.)
const builderProxy = env => async (url, trim = '', { why = false } = {}) => {
  const ask = `https://orbit-workers-proxy.orbit/sports-proxy?url=${encodeURIComponent(url)}&app=match${trim ? `&trim=${encodeURIComponent(trim)}` : ''}&qt=${encodeURIComponent(await sportsToken(env, 'match'))}`;
  const res = await handleSports(new Request(ask), env, inPlace, {}, 'worker');
  if (res.ok) return res.json();
  return why ? { error: String((await res.json().catch(() => null))?.error || `HTTP ${res.status}`).slice(0, 120) } : null;
};
// A builder's AI cap for a feature (the admin panel's DEV ai*), as a route's is.
const builderCap = env => feature => aiCap(env, { waitUntil() {} }, feature);
// Each league's season bounds (sports/bounds.json in the family's data), read in place.
const seasonBounds = async env => {
  const res = await handleData(new Request('https://orbit-workers-proxy.orbit/data/sports/bounds.json'), env, inPlace, {}, 'worker', '/data/sports/bounds.json');
  return res.ok ? (await res.json()).leagues : null;
};

// ==== Routing ================================================================

// wrangler.toml's second cron.
const ODD_CRON = '1-59/2 * * * *';
// F1's lap log each minute Thursday to Monday (UTC), on both crons; the
// family's data built on the even minutes its jobs have (builders/run.js SLOTS); the
// bill's guard woken every ten minutes. (Crons of their own were registered
// on 2026-10-13 and never run.)
const F1_DAYS = new Set([0, 1, 4, 5, 6]);


// The developer settings as GET /config answers them: kept a minute in
// Cloudflare's cache (one read of the store a minute, however many ask).
async function devBody(env, ctx) {
  const key = new Request('https://orbit-config.orbit/dev');
  const hit = await caches.default.match(key);
  if (hit) return hit.text();
  // Paced by the bill's guard (pace.js): every live refresh `slow` times slower.
  const pace = await paceOf(env);
  // Or by the door (door.js) while too many are in at once: the larger of
  // the two, never both, so everyone in keeps the same steady baseline.
  const { state } = await doorOf(env);
  const slow = Math.max(pace.slow || 1, doorSlow(state));
  // (passMail: the Worker's own, whether the recovery email can mail anyone.)
  const dev = { ...(await readDev(env, ECO_DEPS)), passMail: mailReady(env) };
  const body = JSON.stringify(slow > 1 ? { ...applyScale(dev, slow), pace: pace.pace, ...(state !== 'open' ? { door: state } : {}) } : dev);
  ctx.waitUntil(caches.default.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } })));
  return body;
}
// …which the sports proxy's cache times follow (sports.js), read at most once a minute.
useDevSettings((env, ctx) => devBody(env, ctx).then(JSON.parse));

// The Orbit Pass session a request carries (`qt=`), or null. (`grace`: a
// session run out that long ago still counts: Weather's and Transit's public
// reads, as the data proxy's, orbit-token.js READ_GRACE_MS.)
async function sessionOf(request, env, grace = 0) {
  const qt = new URL(request.url).searchParams.get('qt');
  return qt ? readToken(await tokenSecret(env), qt, 'ses', Date.now() - grace) : null;
}

// POST /news-tr { id, to, texts } (a story's own texts) or { to, items: [{ id, texts }] } (a list's titles, one batch of up to 30): the reader's
// language (Google's free month, translate.js; each kept in news/tr/<id>.json).
// The stories read from R2 a minute at a time per isolate.
let newsPages = null;
async function handleNewsTr(request, env, headers, make = false) {
  if (!env.DATA) return json({ error: 'off' }, 503, headers);
  // (A list's 30 stories' two titles is a few KB: read no further, NEWS_TR_MAX.)
  const read = await readJsonBody(request, NEWS_TR_MAX);
  const body = read && read !== INVALID_BODY && typeof read === 'object' ? read : {};
  const store = r2Store(env.DATA);
  const now = Date.now();
  if (!newsPages || now - newsPages.at > 60_000) newsPages = { at: now, list: null, past: null };
  const find = async id => {
    const look = list => (list || []).find(s => s.id === id);
    newsPages.list ||= store.json('news/index.json').then(d => [...(d?.intl || []), ...(d?.tw || [])]).catch(() => []);
    const hit = look(await newsPages.list);
    if (hit) return hit;
    newsPages.past ||= store.json('news/past.json').then(d => [...(d?.intl || []), ...(d?.tw || [])]).catch(() => []);
    return look(await newsPages.past);
  };
  const out = Array.isArray(body.items) ? await batchTr({ store, env, items: body.items, to: String(body.to || ''), now, find, make }) : await storyTr({ store, env, id: String(body.id || ''), to: String(body.to || ''), texts: body.texts, now, find, make });
  return json(out, out.error ? 400 : 200, headers);
}

// Every route, by path (fetch below answers anything that throws).
async function route(request, env, ctx, headers, origin) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const path = new URL(request.url).pathname.replace(/\/+$/, '');

  // See GEMINI_BILLED_PATHS' own comment - a real, enforced reject, not
  // just the advisory CORS headers fetch computed.
  if (GEMINI_BILLED_PATHS.has(path) && !isAllowedOrigin(origin)) {
    return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
  }


  // What a pass may spend on AI is read from the account at each ask (ai-allow.js), so a
  // phone can't lift it and the admin panel's change holds at once.
  // Points follow the tokens (Jay 12-30): about what such an ask takes is held as it starts
  // (`spend()`: true | 'level' (none) | 'used' (none left now) | 'site' (everyone's is spent for
  // today)), and settled by its own calls' tokens once it ends (`paidFor`). The handler runs with
  // `spend.env` and `spend.ctx`, whose calls are metered (gemini-use.js meterOn). An answer already
  // kept for everyone asks no model, so it's free.
  const spendFor = (session, about = 1) => {
    const spend = async () => {
      if (spend.held) return true;
      const held = session ? await aiHold(env, ECO_DEPS, session, about) : 'level';
      if (typeof held === 'string') return held;
      spend.held = held;
      spend.settle = points => aiSettle(env, held, points);
      return true;
    };
    return Object.assign(spend, { about, meter: meterOn(env, ctx), failed: false });
  };
  // A showcase pass's: its hold was taken at the door (showAsk).
  const spendShown = (show, about, at = Date.now()) => Object.assign(async () => true, { about, meter: meterOn(env, ctx), failed: false, settle: points => showSettle(env, show, about, points, at) });
  // Nothing to pay with, or nothing to pay: shared work, another pass's door.
  const spendNone = why => Object.assign(async () => why, { about: 0, meter: { env, ctx }, failed: false });
  // An ask that came to nothing isn't the person's to pay for: refused as it came (a picture too
  // big, the minute's limit), the day's cap, every model down (`failed`: a streamed one, said so).
  // (The allowance was taken before the request was even read: a pass's five a month went on five refusals.)
  const paidFor = async (spend, answer) => {
    const res = await answer;
    const settle = async () => {
      if (res?.ok) await spend.meter.done();
      await spend.settle(res?.ok && !spend.failed ? pointsOf(spend.meter.calls, spend.about) : 0);
    };
    if (spend.settle) ctx.waitUntil(settle().catch(() => {}));
    return res;
  };
  // (Google's translations: any signed-in pass's live session makes new ones, Jay
  // 11-17: an English reader on a pass with no AI saw Chinese headlines, bills and stops.
  // The month's cap, under Google's free 500,000 characters (translate.js TR_MONTH,
  // TR_DAY_MAX), keeps it NT$0 whoever asks.)
  const refused = why => json({ error: why }, why === 'level' ? 403 : 429, headers);

  // Orbit Class's AI features need a Orbit Pass session (`qt=`).
  if (path === '/gemini' || path === '/nl-edit') {
    const session = await sessionOf(request, env);
    const spend = spendFor(session, holdOf(path.slice(1)));
    if (request.method === 'POST' && session && (await aiDayOut(env))) return errorJson('DAILY_QUOTA_EXCEEDED', 429, headers, request);
    const why = request.method === 'POST' && session ? await spend() : true;
    if (why !== true) return errorJson(why === 'level' ? 'PASS_LEVEL' : 'AI_USED', why === 'level' ? 403 : 429, headers, request);
    return paidFor(spend, path === '/gemini' ? handleGeminiRequest(request, spend.meter.env, headers, ip, spend.meter.ctx, session) : handleNlEditRequest(request, spend.meter.env, headers, ip, spend.meter.ctx, session));
  }
  // One Orbit's manifest, read from its tag (orbit-manifest.js): its name and icon at Add to Home Screen.
  if (path === '/orbit-manifest') return handleOrbitManifest(request, headers);
  if (path === '/eco') {
    const res = await handleEcoRequest(request, env, headers, ip, ECO_DEPS, p => ctx.waitUntil(p));
    // (A Pass that opened an app, counted: usage.js countPass.)
    flushUsage(env, ctx, { soon: true });
    return res;
  }
  // The door to a person's Orbit Pass for the AI apps they use (mcp.js): the MCP server at mcp.<domain> (and api.<domain>/mcp) and its
  // OAuth sign-in (`/mcp/…`, `/.well-known/oauth-…`), the Pass's page site/mcp/ approving it.
  if (isMcpPath(path, new URL(request.url).hostname)) return handleMcp(request, env, headers, ip, ECO_DEPS);
  // The data proxy for Sports and Securities (sports.js): its own
  // session gate and per-app limits.
  if (path === '/sports-proxy') return handleSports(request, env, ctx, headers, ip);
  // The showcase's live demos (showcase.js): a short pass for its reads, never a real Pass.
  if (path === '/showcase/pass') return handleShowcasePass(request, env, headers, { ip, origin, ctx });
  // Orbit Sports' day of scoreboards on one request (sports-today.js): public
  // scores, so no Pass, but a page of ours or a local one (the origin, as the
  // Gemini routes'); built on demand, kept 60 s at the edge, no cron.
  if (path === '/sports-today') {
    if (!isAllowedOrigin(origin)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    return handleToday(request, env, ctx, headers, ip, { bounds: () => seasonBounds(env) });
  }
  // Orbit Law's questions (law.js) and its 問法律 (law-chat.js): a Orbit
  // Pass of Orbit Law's, its origin only, a day's caps a Pass in D1.
  // (Gemini's first model, Flash-Lite: a few seconds' work.)
  // (/law-chat's answer asks for Flash by name: reasoning on the reader's facts, 40 s at most.)
  // (onText: streamed, hearing the reply as it's written, /law-chat's answer;
  // thinking: the model's thinking level, 'low' unless said.)
  // (A Claude model asked for by name, /law-chat's answer: streamed through the relay, logged as
  // Gemini's calls are; thinking is then its effort, 'low' | 'medium' | 'high'.)
  // (`env`, `ctx`: an ask's own, metered, where a person pays for it: spendFor.)
  const lawGemini = (feature, { backups, env: on = env, ctx: at = ctx } = {}) => (parts, schema, model = GEMINI_ALLOWED_MODELS[0], { onText = null, thinking = null } = {}) => {
    if (makerOf(model)) return claudeAnswer(model, parts, schema, on, at, feature, { onText, effort: thinking });
    const m = GEMINI_ALLOWED_MODELS.includes(model) ? model : GEMINI_ALLOWED_MODELS[0];
    const level = ['minimal', 'low', 'medium'].includes(thinking) ? thinking : null;
    // (Flash stuck or failing: Flash-Lite's answer instead, then Haiku's, then Luna's: geminiAnswer.)
    return geminiAnswer(m, parts, schema, on, headers, at, feature, { timeoutMs: 40_000, liteMs: 25_000, thinking: level, onText, backups });
  };
  // (A showcase demo's 問法律: its pass, out of the showcase's AI day, showcase.js showAi: the
  // ask's points held, ai.js holdOf, within today's points by the AI money left, ai-allow.js publicToday.)
  const showAsk = async (signed, app, feature = path.slice(1)) => {
    const show = !signed && request.method === 'POST' && (await showcaseOf(request, env, { ip, origin }));
    if (!show) return null;
    const why = await showAi(env, show, holdOf(feature), await publicToday(env, ECO_DEPS));
    return why === true ? { ...show, a: app, d: show.s } : why;
  };
  // (An address's share used: 'used', its own; everyone's for today: 'site'. kit/ai.mjs aiSays words each.)
  const showFull = why => json({ error: why === 'place' ? 'used' : 'site' }, 429, headers);
  if (path === '/law-ask' || path === '/law-chat') {
    const signed = await sessionOf(request, env);
    const show = path === '/law-chat' ? await showAsk(signed, 'law') : null;
    if (typeof show === 'string') return showFull(show);
    const session = signed || show;
    const about = holdOf(path.slice(1));
    const spend = show ? spendShown(show, about) : spendFor(session, about);
    // (問法律's every turn asks a model: taken here. A quick question may be kept: taken only when it isn't.)
    if (path === '/law-chat' && request.method === 'POST' && session) {
      if (await aiDayOut(env)) return refused('site');
      const why = await spend();
      if (why !== true) return refused(why);
    }
    const on = spend.meter;
    const failed = () => (spend.failed = true);
    return paidFor(spend, path === '/law-ask' ? handleLawAsk(request, on.env, on.ctx, headers, session, lawGemini('law-ask', on), await aiCap(env, ctx, 'law-ask'), spend) : handleLawChat(request, on.env, on.ctx, headers, session, lawGemini('law-chat', on), await aiCap(env, ctx, 'law-chat'), failed));
  }
  // …and government pages read inside the app (law-page.js): the same Pass, gov.tw only, nothing stored.
  if (path === '/law-page') return handleLawPage(request, env, ctx, headers, await sessionOf(request, env));
  if (path === '/law-judicial') return handleLawJudicial(request, env, headers);
  // …and a 代表會's recording on Drive, played in the app (law-audio.js): streamed, its type by its name.
  // (A Pass's session, a day's grace: a long recording plays on, law-audio.js AUDIO_GRACE_MS.)
  if (path === '/law-audio') return handleLawAudio(request, headers, fetch, { session: await sessionOf(request, env, AUDIO_GRACE_MS) });
  // Bite's shop photos (bite-photo.js): public, our pages only, so many a minute an address, 900 a month in all.
  if (path === '/bite/photo') {
    if (request.method !== 'POST' || !isAllowedOrigin(origin) || LOCAL_ORIGIN.test(origin)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    return handleBitePhoto(request, env, headers, { limited: () => overLimit('bite', ipBucket(ip)) });
  }
  // …and what IVOD streams now (law-live.js): public, our pages only, 60 s at the edge.
  if (path === '/law-live') {
    if (request.method !== 'GET' || !isAllowedOrigin(origin)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    return handleLawLive(ctx, headers);
  }
  // A phone's count of its own outside reads (kit/source-watch.mjs → sources.js):
  // a beacon from our own pages only (never a localhost one), one a minute an address.
  if (path === '/sources') {
    if (request.method !== 'POST' || !isAllowedOrigin(origin) || LOCAL_ORIGIN.test(origin)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    if (sessionLimited(`src:${ipBucket(ip)}`, 1)) return new Response(null, { status: 204, headers });
    const text = await bodyText(request, 8_192).catch(() => '');
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {}
    takeBeacon(body);
    flushSources(env, ctx, { soon: true });
    return new Response(null, { status: 204, headers });
  }
  // How the apps are used, as counts with no id (kit/usage.mjs → usage.js): a
  // beacon from our own pages only, a few a minute an address (never kept).
  if (path === '/usage') {
    if (request.method !== 'POST' || !isAllowedOrigin(origin) || LOCAL_ORIGIN.test(origin)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    if (sessionLimited(`use:${ipBucket(ip)}`, 12)) return new Response(null, { status: 204, headers });
    const text = await bodyText(request, 16_384).catch(() => '');
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {}
    if (takeUsage(body)) flushUsage(env, ctx, { soon: true });
    return new Response(null, { status: 204, headers });
  }
  // Orbit Money's 讀圖: a picture of purchases read by Gemini, on a tap only (money-read.js).
  // The family's AI door (ai.js): every app's AI taps by feature name, each with its fixed prompt and caps.
  // …and a build's built-once asks (Orbit Law's weekly build: 法案週報), with its key.
  // (Each body read once and only so far, the build's only after its key: read whole to find its
  // feature, a stranger's 100 MB body took the isolate down with every request in it, http.js bodyText.)
  const featureIn = text => {
    try {
      return String(JSON.parse(text)?.feature || '');
    } catch {
      return '';
    }
  };
  if (path === '/ai/build') {
    const text = request.method === 'POST' && buildKeyIn(request, env) ? await bodyText(request, BUILD_BODY_MAX) : undefined;
    const feature = text ? featureIn(text) : '';
    return handleAiBuild(request, env, ctx, headers, { text, cap: FEATURES[feature]?.build ? await aiCap(env, ctx, feature) : 0, gemini: lawGemini(feature || 'ai', { backups: [] }) });
  }
  if (path === '/ai') {
    const text = request.method === 'POST' ? await bodyText(request, AI_BODY_MAX) : undefined;
    const feature = text ? featureIn(text) : '';
    // (The showcase's 問 Orbit: its own pass, never a Pass session's door; a demo's AI box: a
    // showcase pass on the quick features, showcase.js showAiOk. Either out of the showcase's AI day.)
    const own = FEATURES[feature]?.app === 'showcase';
    const signed = own ? null : await sessionOf(request, env);
    const show = own || showAiOk(FEATURES[feature]) ? await showAsk(signed, FEATURES[feature]?.app, feature) : null;
    if (typeof show === 'string') return showFull(show);
    const session = own ? show && { s: show.s, place: show.place, showcase: true } : signed || show;
    // (Shared work never takes a person's points, Jay 12-28: a `shared` feature's answer is kept for
    // everyone, so whoever asks first would pay for all; its ceiling a day and the family's money bound it.)
    const spend = show ? spendShown(show, holdOf(feature)) : own ? spendNone('level') : FEATURES[feature]?.shared ? spendNone(true) : spendFor(session, holdOf(feature));
    const on = spend.meter;
    return paidFor(spend, handleAi(request, on.env, on.ctx, headers, session, { text, cap: FEATURES[feature] ? await aiCap(env, ctx, feature) : 0, gemini: lawGemini(feature || 'ai', { backups: [], env: on.env, ctx: on.ctx }), spend }));
  }
  // Orbit Class's 學校公告摘要 (class-news.js): a school's list read by code, worded once an hour by the AI, kept in R2.
  // Orbit News in one language: a story's own headlines and summary in the reader's, as it's opened (builders/news-tr.js).
  // (Kept ones to anyone; a new one, which Google bills, only for a 完整 pass's session.)
  if (path === '/news-tr' && request.method === 'POST') {
    const live = await sessionOf(request, env);
    return handleNewsTr(request, env, headers, Boolean(live));
  }
  // Orbit News' editor as someone reads (builders/news-edit.js editOnOpen, Jay 12-28, 12-31): the
  // story in front of the reader, one an ask (so many a minute). Kept notes to anyone; a new
  // one, which the AI bills, only for a live Pass session, within the admin's 新聞 AI 編輯 and
  // never while the proxy is paced.
  if (path === '/news-edit' && request.method === 'POST') {
    if (!env.DATA) return json({ error: 'off' }, 503, headers);
    const live = await sessionOf(request, env);
    if (live && sessionLimited(`news-edit:${live.s || ip}`, 60)) return json({ error: 'busy' }, 429, headers);
    const read = await readJsonBody(request, 20_000);
    const body = read && read !== INVALID_BODY && typeof read === 'object' ? read : {};
    const cap = live && (await paceOf(env)).pace < 1 ? await aiCap(env, ctx, 'news-edit') : 0;
    return json(await editOnOpen({ store: r2Store(env.DATA), env, ctx, cap, ids: Array.isArray(body.ids) ? body.ids : null }), 200, headers);
  }
  // Any app's own words in the reader's language (translate.js handleTr): a Pass's, short, each kept a month.
  // (A Pass session, or the dev door as Transit's, a few a minute: a localhost preview sees the English it will get.)
  if (path === '/tr') {
    const signed = await sessionOf(request, env, READ_GRACE_MS);
    const dev = !signed && LOCAL_ORIGIN.test(origin) && !sessionLimited(`tr:dev:${ip}`, 20);
    // (Kept ones to any Pass and the dev door, whose Origin anyone can send; a new one
    // for any Pass's live session, within the free month's cap.)
    const live = signed && (await sessionOf(request, env));
    return handleTr(request, env, headers, signed || (dev ? { s: 'dev' } : null), { make: Boolean(live) });
  }
  if (path === '/class-news') {
    const session = await sessionOf(request, env);
    // (Shared work: any signed-in Orbit words a school's new notices, never with points, Jay 12-28.)
    return handleClassNews(request, env, ctx, headers, session, { cap: await aiCap(env, ctx, 'class-news'), ai: true });
  }
  if (path === '/money-read') {
    const session = await sessionOf(request, env);
    const spend = spendFor(session, holdOf('money-read'));
    if (session && request.method === 'POST') {
      if (await aiDayOut(env)) return refused('site');
      const why = await spend();
      if (why !== true) return refused(why);
    }
    return paidFor(spend, handleMoneyRead(request, spend.meter.env, headers, session, lawGemini('money-read', spend.meter), await aiCap(env, ctx, 'money-read')));
  }
  // The bill's guard (guard.js), as it last read the bill: armed or not,
  // each count's share of the $5 plan, stopped or not. No key or token.
  if (path === '/guard' && request.method === 'GET') {
    const g = JSON.parse((await env.RATE_LIMIT_KV?.get(GUARD_STATE).catch(() => null)) || 'null');
    return json(g ? { at: g.at, armed: g.armed, free: !!g.free, error: g.error || null, partial: g.partial || null, cpuWay: g.cpuWay || null, stopAt: g.stopAt, share: g.share || null, stopped: g.stopped ? { at: g.stopped.at, why: g.stopped.why } : null, period: g.period || null, pace: g.pace || 0, paceTop: g.paceTop ?? null, forecast: g.forecast || null, alert: g.alert || 0, accountFound: !!g.account } : { ran: false }, 200, headers);
  }
  // The Pass's store (doc-store.js): each collection's count (no
  // document), from a localhost page (the dev door).
  if (path === '/store/check' && request.method === 'GET') {
    if (!LOCAL_ORIGIN.test(origin) || sessionLimited(`store:${ip}`, 2)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    if (!env.STORE) return json({ d1: false }, 200, headers);
    return json({ d1: true, collections: await DOCS.count(env) }, 200, headers);
  }
  // The repo's own checks (Orbit-Core's build.yml), Bearer DATA_PUSH_SECRET:
  // ?check=gemini (one tiny call through the relay), system (ops.js), …
  if (path === '/ops' && request.method === 'POST') {
    if (!bearerOk(request, env.DATA_PUSH_SECRET)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    const check = new URL(request.url).searchParams.get('check');
    if (check === 'gemini') {
      // (?model= any Gemini model by name: is it there, and on this key's tier?)
      const m = new URL(request.url).searchParams.get('model') || '';
      return json(await geminiCheck(env, /^gemini-[a-z0-9.-]{1,40}$/.test(m) ? m : undefined), 200, headers);
    }
    // 問法律's steps timed on real questions, nothing kept read or written (law-chat.js).
    if (check === 'law-chat') return json(await lawChatTimes(env, ctx, headers, lawGemini('law-chat'), new URL(request.url).searchParams.get('try') || ''), 200, headers);
    if (check === 'system') return json(await systemReport(env, ECO_DEPS), 200, headers);
    // The free plans' watch's findings (tools/free-watch.mjs), for the alert mail (mail-alerts.js watchIssues).
    // Notices sent over 5 minutes late or dropped unsent in the last day (push.js noticeLog): the free plans' watch.
    if (check === 'notices') return json({ late: await pushLate(env) }, 200, headers);
    if (check === 'watch-report') return json(await keepWatchReport(env, await request.json().catch(() => ({})), ECO_DEPS.now()), 200, headers);
    // What the alert mails would say now, and whether an address is set (never the address): mail-alerts.js.
    if (check === 'mail-check') {
      const set = await mailSettings(env, ECO_DEPS);
      // (The alert mails sent, newest first: when and the subject, never the address nor
      // another kind (a Pass's code is in its subject): the run's log is public.)
      const sent = (await mailLog(env)).filter(m => m.kind === 'alert').map(({ at, subject }) => ({ at: new Date(at).toISOString(), subject }));
      return json({ address: !!set.to, on: set.on, quiet: set.quiet, mail: !!env.MAIL, resend: !!env.RESEND_API_KEY, issues: await alertsNow(env, ECO_DEPS, ['fast', 'mid', 'slow']), open: await alertState(env), sent }, 200, headers);
    }
    // The paid makers' keys and their models' names (ai-other.js).
    if (check === 'ai-models') return json(await modelsOf(env), 200, headers);
    // 問法律's answer by each model named (?models=a,b,…; Gemini's or ai-other.js's) on the
    // same plan, articles and prompt; ?from=&n= the questions (law-chat.js COMPARE_QS).
    if (check === 'ai-compare') {
      const q = new URL(request.url).searchParams;
      const names = (q.get('models') || '').split(',').filter(m => /^[a-z0-9.-]{3,40}$/.test(m)).slice(0, 6);
      const calls = Object.fromEntries(
        names.map(m => [
          m,
          makerOf(m)
            ? (parts, schema) => otherAnswer(m, parts, schema, env, { effort: q.get('effort') || null })
            : (parts, schema) => streamGeminiRequest(m, parts, schema, env, headers, ctx, 'compare', 60_000)
        ])
      );
      const from = Math.max(0, Number(q.get('from')) || 0);
      const qs = COMPARE_QS.slice(from, from + Math.min(10, Math.max(1, Number(q.get('n')) || 3)));
      return json(await lawCompare(env, ctx, headers, lawGemini('compare'), calls, qs), 200, headers);
    }
    // A phone's own AI ask, run as one (?path=/ai|/law-ask|/law-chat|/class-news|/news-edit, ?body= its JSON,
    // base64; ?app=): the very answer a phone gets, for the store screenshots' saved answers
    // (Orbit-Core tools/shots/ai/). Counted as a pass's call ('ops-shots'), on the day's caps.
    if (check === 'as-phone') {
      const q = new URL(request.url).searchParams;
      const p = q.get('path') || '';
      if (!['/ai', '/law-ask', '/law-chat', '/class-news', '/news-edit'].includes(p)) return json({ error: 'path' }, 400, headers);
      let body = '';
      try {
        body = new TextDecoder().decode(Uint8Array.from(atob(q.get('body') || ''), c => c.charCodeAt(0)));
        JSON.parse(body);
      } catch {
        return json({ error: 'body' }, 400, headers);
      }
      const site = 'https://orbit.jaypengx.com';
      const qt = await signToken(await tokenSecret(env), { k: 'ses', d: 'ops-shots', a: q.get('app') || 'law', s: 'ops-shots', e: Date.now() + 300_000 });
      const res = await route(new Request(`${new URL(request.url).origin}${p}?qt=${encodeURIComponent(qt)}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: site }, body }), env, ctx, corsHeaders(site), site);
      return new Response(await res.text(), { status: res.status, headers: { ...headers, 'Content-Type': res.headers.get('Content-Type') || 'application/json' } });
    }
    // An AI feature's prompt tried on its examples (ai-fixtures.js), or ?models= each in turn
    // (ai.js MODELS' names): what each answered, asked back, how long it took. Nothing kept.
    if (check === 'ai-try') {
      const q = new URL(request.url).searchParams;
      // class-news on a school's live site (&site=): read and worded as a phone asks, kept as it would be.
      if (q.get('feature') === 'class-news' && q.get('read')) return json(await classNewsRead(env, q.get('read')), 200, headers);
      if (q.get('feature') === 'class-news' && q.get('peek')) return json(await classNewsPeek(env, q.get('peek'), { from: q.get('from'), n: q.get('n'), method: q.get('method') || 'GET', body: q.get('body') || '', grep: q.get('grep') || '' }), 200, headers);
      if (q.get('feature') === 'class-news' && q.get('site')) return json(await classNewsTry(env, q.get('site'), await aiCap(env, ctx, 'class-news'), { force: q.get('force') === '1' }), 200, headers);
      // (news-edit: on the front's own stories, now. &efforts=low,none: each tried in turn.)
      const [from, n] = [Number(q.get('from')) || 0, Number(q.get('n')) || 3];
      const examples = q.get('feature') === 'news-edit' && env.DATA ? await editTryExamples(r2Store(env.DATA), from, Math.min(10, n)) : null;
      const split = k => (q.get(k) || '').split(',').filter(Boolean);
      return json(await aiTry(env, ctx, q.get('feature') || '', { models: split('models'), efforts: split('efforts'), from, n, examples, gemini: lawGemini('ai-try') }), 200, headers);
    }
    // Each AI provider's money left (the balances typed, less the calls since) and today's calls against
    // its cap (the free-watch warns before one runs low). ?set=anthropic:5,openai:3,google:70 types balances (US$; Gemini's NT$).
    if (check === 'ai-money') {
      const deps = { fsGet: DOCS.get, fsWrite: DOCS.write, now: () => Date.now() };
      for (const pair of (new URL(request.url).searchParams.get('set') || '').split(',').filter(Boolean)) {
        const [provider, usd] = pair.split(':');
        await ADMIN_TOOLS['ai-set']({ env, deps, body: provider === 'google' ? { provider, twd: Number(usd) } : { provider, usd: Number(usd) } });
      }
      const a = await ADMIN_TOOLS.ai({ env, deps });
      return json({ rate: a.rate, money: a.money, today: await aiDayNow(env) }, 200, headers);
    }
    // What each account's documents and kept versions look like (?hours=, 24): sizes, times, how
    // each is stored (e1: sealed and its vault, m1: compressed, plain) and why a version was kept;
    // never a byte of what's in them. How a loss is traced before anything is put back.
    if (check === 'trace') {
      if (!env.STORE) return json({ d1: false }, 200, headers);
      const since = Date.now() - Math.min(240, Number(new URL(request.url).searchParams.get('hours')) || 24) * 3_600_000;
      const form = p => (typeof p !== 'string' ? typeof p : p.startsWith('e1:') ? `e1:${p.split(':')[1]?.slice(0, 6)}` : p.slice(0, 3));
      const docs = (await env.STORE.prepare('SELECT coll, id, updated, substr(payload, 1, 40) AS head, length(payload) AS size FROM docs WHERE coll IN (' + [WALLET_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)].map(() => '?').join(',') + ')').bind(WALLET_COLLECTION, ...Object.values(ECO_APPS).map(a => a.collection)).all()).results || [];
      const hist = (await env.STORE.prepare("SELECT coll, id, updated, at, why, substr(payload, 1, 40) AS head, length(payload) AS size, CASE WHEN coll = ? AND json_valid(payload) THEN json_extract(payload, '$.vault.id') END AS vid FROM history WHERE at > ? ORDER BY at").bind(WALLET_COLLECTION, since).all()).results || [];
      const wallets = Object.fromEntries((await ECO_DEPS.fsList(env, WALLET_COLLECTION, 2000)).map(w => {
        let x = null;
        try { x = JSON.parse(w.payload); } catch {}
        return [w.id, x];
      }));
      const out = {};
      for (const [id, w] of Object.entries(wallets)) {
        out[id.slice(0, 8)] = {
          created: w?.created, vault: w?.vault ? { id: String(w.vault.id).slice(0, 6), sealed: w.vault.sealed || null, escrow: Boolean(w.vault.escrow), pass: Boolean(w.vault.pass) } : null,
          settings: Object.keys(w?.settings || {}), entries: (w?.entries || []).length, apps: Object.fromEntries(Object.entries(w?.apps || {}).map(([a, x]) => [a, x?.last])), live: Object.fromEntries(Object.entries(w?.live || {}).map(([a, x]) => [a, x?.t])), passkeys: (w?.passkeys?.keys || []).length,
          docs: docs.filter(d => d.id === id).map(d => [d.coll, d.updated, d.size, form(d.head)]),
          kept: hist.filter(h => h.id === id).map(h => [new Date(h.at).toISOString().slice(5, 19), h.coll, h.why, h.size, form(h.head), ...(h.coll === WALLET_COLLECTION ? [`vault ${String(h.vid || 'none').slice(0, 6)}`] : [])])
        };
      }
      return json(out, 200, headers);
    }
    // Data sealed under a vault its wallet no longer names, opened with that vault's kept copy
    // (a kept version of the wallet) and sealed under the wallet's own (eco.js rekeyAccount).
    // ?acct=<8 characters>; &go=1 writes (each version replaced kept), else only says what it would do.
    if (check === 'rekey') {
      if (!env.STORE) return json({ d1: false }, 200, headers);
      const sp = new URL(request.url).searchParams;
      const ref = String(sp.get('acct') || '');
      const hits = (await ECO_DEPS.fsList(env, WALLET_COLLECTION, 2000)).filter(w => ref.length >= 6 && w.id.startsWith(ref));
      if (hits.length !== 1) return json({ error: 'one account', found: hits.length }, 200, headers);
      const id = hits[0].id;
      const rows = (await env.STORE.prepare('SELECT payload FROM history WHERE coll = ? AND id = ? ORDER BY at DESC LIMIT 400').bind(WALLET_COLLECTION, id).all()).results || [];
      const old = {};
      for (const r of rows) {
        try {
          const v = JSON.parse(r.payload)?.vault;
          if (v?.id && v.escrow && !old[v.id]) old[v.id] = v;
        } catch {}
      }
      // (No kept copy of the vault: its data's last open version instead, eco.js restorePlain.)
      if (sp.get('plain') === '1') {
        const plainOf = async coll => (await env.STORE.prepare("SELECT payload, at FROM history WHERE coll = ? AND id = ? AND substr(payload, 1, 3) <> 'e1:' ORDER BY at DESC LIMIT 1").bind(coll, id).first()) || null;
        const rows = await restorePlain(env, ECO_DEPS, id, plainOf, sp.get('go') === '1');
        return json({ acct: id.slice(0, 8), plain: rows.map(r => ({ ...r, from: r.from?.slice(0, 6), kept: r.kept && { ...r.kept, at: new Date(r.kept.at).toISOString() } })) }, 200, headers);
      }
      const done = await rekeyAccount(env, ECO_DEPS, id, old, sp.get('go') === '1');
      return json({ acct: id.slice(0, 8), vaults: Object.keys(old).map(x => x.slice(0, 6)), done: done.map(d => ({ ...d, from: d.from?.slice(0, 6), to: d.to?.slice(0, 6) })) }, 200, headers);
    }
    // The vault sweep (docs/PRIVACY.md): how many accounts are sealed; ?now=1 runs it first.
    if (check === 'vault') {
      const swept = new URL(request.url).searchParams.get('now') ? await sealSweep(env, ECO_DEPS) : null;
      const ws = await ECO_DEPS.fsList(env, WALLET_COLLECTION, 2000);
      const of = ws.map(w => { try { return JSON.parse(w.payload)?.vault || null; } catch { return null; } });
      return json({ swept, accounts: ws.length, sealed: of.filter(v => v?.sealed).length, escrow: of.filter(v => v?.escrow).length }, 200, headers);
    }
    // Every Gemini call of the last ?days= (30 at most) by day, feature, model and status.
    if (check === 'gemini-use') {
      const sp = new URL(request.url).searchParams;
      const days = Math.min(30, Math.max(1, Number(sp.get('days')) || 7));
      // (&mins=: only the last minutes, how a change is timed.)
      const mins = Math.min(1440, Number(sp.get('mins')) || 0);
      const calls = await callsSince(env, Date.now() - (mins ? mins * 60_000 : days * 86_400_000));
      // (&tokens=1: each feature's calls and tokens by model over those days: what cost cuts are measured by;
      // &rows=1: each call, newest last.)
      if (sp.get('rows')) return json(calls.slice(-200).map(c => [new Date(c.at).toISOString().slice(11, 19), c.feature, c.model, c.status, c.tin, c.tout, c.ms]), 200, headers);
      return json(sp.get('tokens') ? spendOf(calls) : reliability(calls), 200, headers);
    }
    // CPU by route from the Workers Logs (guard.js cpuByRoute): what passes the
    // Free plan's 10 ms a request. ?group= a logs key, ?keys=1 the keys, ?script=, ?hours=, ?where=.
    // Today's D1 rows written by query and Durable Objects' time by namespace (guard.js useDetail).
    if (check === 'detail') {
      if (!env.GUARD) return json({ error: 'no guard' }, 200, headers);
      const d = await (await env.GUARD.fetch('https://guard/detail')).json().catch(e => ({ error: String(e?.message || e) }));
      if (Array.isArray(d.objects) && env.RUNNER) {
        const names = [...new Set([...CRON_PARTS.map(cronObject), ...Array.from({ length: SHARDS }, (_, i) => `route:${i}`), ...Array.from({ length: RELAYS }, (_, i) => `relay:${i}`)])];
        const byId = Object.fromEntries(names.map(n => [env.RUNNER.idFromName(n).toString(), n]));
        for (const o of d.objects) o.name = byId[o.id] || '';
      }
      return json(d, 200, headers);
    }
    if (check === 'cpu') {
      if (!env.GUARD) return json({ error: 'no guard' }, 200, headers);
      const q = new URL(request.url).searchParams;
      const u = new URL('https://guard/cpu');
      for (const k of ['group', 'keys', 'script', 'hours', 'where']) if (q.get(k)) u.searchParams.set(k, q.get(k));
      return new Response(await (await env.GUARD.fetch(u.toString())).text(), { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
    }
    if (check === 'use-errors') return json(await topErrors(env, { days: Number(new URL(request.url).searchParams.get('days')) || 7 }), 200, headers);
    // R2's folders counted now, as the 6-hourly job does (build.yml `folders`): its heartbeat kept too.
    if (check === 'folders') return json(await beat(env, 'data-folders', () => countFolders(env)), 200, headers);
    // Each outside source's last 7 days as the proxy and the phones counted
    // them (sources.js, the panel's 外部來源): ?src=a,b only those.
    // The panel's own verdict on every source (kit/sources.mjs sourceState,
    // the same data as its 外部來源, before quotas): what's red or amber and why.
    if (check === 'sources-state') {
      const d = await ADMIN_TOOLS.sources({ env, deps: ECO_DEPS });
      const rows = d.rows && !d.rows.error ? d.rows : {};
      const out = { at: d.at, bad: [], warn: [], ok: 0, idle: 0, error: d.rows?.error || '', why: {} };
      for (const s of SOURCES) {
        const r = rows[s.id];
        const fresh = freshAt(s, d);
        const state = sourceState(s, r, fresh, d.at);
        if (state === 'ok' || state === 'idle') out[state]++;
        else {
          out[state].push(s.id);
          out.why[s.id] = { ok: r?.ok || 0, fail: r?.fail || 0, lastOk: r?.lastOk || 0, lastFail: r?.lastFail || 0, err: r?.err || '', sides: r?.sides || {}, fresh };
        }
      }
      return json(out, 200, headers);
    }
    // How long one D1 read, one KV read and one R2 head take from where this runs (the Runner, near
    // the family): a Durable Object's request is billed for its whole wait.
    if (check === 'store-time') {
      const time = async f => {
        const t0 = Date.now();
        await f().catch(() => null);
        return Date.now() - t0;
      };
      const d1 = [], kv = [], r2 = [];
      for (let i = 0; i < 3; i++) {
        d1.push(await time(() => env.STORE.prepare('SELECT 1').first()));
        kv.push(await time(() => env.RATE_LIMIT_KV.get(`time-probe-${i}`)));
        r2.push(await time(() => env.DATA.head('news/index.json')));
      }
      return json({ colo: request.cf?.colo || null, d1, kv, r2 }, 200, headers);
    }
    if (check === 'sources') {
      const want = (new URL(request.url).searchParams.get('src') || '').split(',').filter(Boolean).slice(0, 20);
      const all = await readSources(env);
      return json(want.length ? Object.fromEntries(want.map(s => [s, all[s] || null])) : all, 200, headers);
    }
    return json({ error: { message: 'check=gemini|system|sources|sources-state' } }, 400, headers);
  }
  // A builder's job now (builders/run.js), by hand: Bearer DATA_PUSH_SECRET
  // (Orbit-Core's build.yml). ?job=watch|cutouts|buses, or
  // ?only=asia|cpbl|sports|photos|winprob; &full=1 a full watch run.
  if (path === '/data/build' && request.method === 'POST') {
    if (!bearerOk(request, env.DATA_PUSH_SECRET)) return errorJson('FORBIDDEN_ORIGIN', 403, headers, request);
    const q = new URL(request.url).searchParams;
    const r = await runBuilders(env, { proxy: builderProxy(env), aiCap: builderCap(env), job: q.get('job') || undefined, only: q.get('only') || undefined, full: q.get('full') === '1' ? true : undefined, now: Date.now() });
    return json(r, 200, headers);
  }
  // The family's data, kept in R2 (data.js): packs, the mirror, bus packs.
  if (path.startsWith('/data/')) return handleData(request, env, ctx, headers, ip, path);
  // The developer settings (kit/devconfig.mjs), for every app and the
  // sports proxy: kept a minute in Cloudflare's cache (one read of the
  // store a minute, however many ask).
  if (path === '/config' && request.method === 'GET') {
    const body = await devBody(env, ctx);
    return new Response(body, { headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } });
  }
  // Orbit Securities' orders filled here (stock-fill.js): a Securities session.
  if (path === '/stock') {
    const session = await sessionOf(request, env);
    if (session && overLimit('stock', session.s)) return errorJson('RATE_LIMITED', 429, headers, request);
    return handleStock(request, env, headers, session, { json, errorJson, fsGet: DOCS.get, fsWrite: DOCS.write, now: () => Date.now(), read: url => stockReads(env)(url) });
  }
  // Web Push (push.js): here, where the Orbit Pass tokens can be read.
  if (path.startsWith('/push/')) {
    const session = await sessionOf(request, env);
    if (session && overLimit('push', session.s)) return errorJson('RATE_LIMITED', 429, headers, request);
    return handlePush(request, env, headers, session, path);
  }
  // Orbit Weather (weather.js): a Orbit Pass session for the forecast and
  // the place; the township list, the keys' check and the skill are open.
  // Or a local dev page (localhost: the preview's --live, timing the
  // forecast on real data), as Transit's: no account, 30 asks a minute an
  // address; Google's calls stay under the day's cap either way.
  // WEATHER_DEV = "off" (wrangler.toml [vars]) closes it.
  if (path === '/weather' || path.startsWith('/weather/')) {
    if (path === '/weather/skill') return new Response(JSON.stringify(await skillReport(env)), { headers: { ...headers, 'Content-Type': 'application/json' } });
    const signed = await sessionOf(request, env, READ_GRACE_MS);
    const dev = !signed && env.WEATHER_DEV !== 'off' && LOCAL_ORIGIN.test(origin);
    // (or the showcase's live demo, showcase.js: a showcase pass, its own asks a minute)
    const show = !signed && !dev && (await showcaseOf(request, env, { ip, origin }));
    const session = signed || (dev ? { s: 'dev', dev: true } : null) || show || null;
    if (await graceShut(env, signed)) return json(fullBody(), 503, headers);
    return handleWeather(request, env, headers, path, { session, ctx, limited: () => overLimit('weather', dev ? `dev:${ip}` : session?.s, show ? { limit: 10 } : {}) });
  }
  // Orbit Transit (transit.js): a Orbit Pass session for everything but
  // the usage page. Or a local dev page (localhost, http or https: the
  // preview's --live, testing on today's real buses and trains): transit
  // data only, no account, 300 asks a minute an address (a search is dozens); Google's paid asks
  // stay under transit.js's monthly caps either way. TRANSIT_DEV = "off"
  // (wrangler.toml [vars]) closes it.
  // Or the weekly bus build on GitHub (tools/gtfs-buses.mjs), Bearer
  // DATA_PUSH_SECRET: GTFS's zip and TDX's asks GTFS can't answer, from the
  // build's own month of TDX points (transit.js buildTdxRoom).
  if (path === '/transit' || path.startsWith('/transit/')) {
    const signed = await sessionOf(request, env, READ_GRACE_MS);
    const build = !signed && bearerOk(request, env.DATA_PUSH_SECRET);
    const dev = !signed && !build && env.TRANSIT_DEV !== 'off' && LOCAL_ORIGIN.test(origin);
    // (or the showcase's live demo, showcase.js: its paid asks from their own share, transit.js)
    const show = !signed && !dev && !build && (await showcaseOf(request, env, { ip, origin }));
    const session = signed || (build ? { s: 'build', build: true } : null) || (dev ? { s: 'dev', dev: true } : null) || show || null;
    if (await graceShut(env, signed)) return json(fullBody(), 503, headers);
    return handleTransit(request, env, headers, path, { session, ctx, limited: () => overLimit('transit', dev ? `dev:${ip}` : session?.s, show ? { limit: SHOW_PER_MIN } : {}) });
  }
  // Orbit Class's 專注飛行 (flight.js): real planes landing in about N
  // minutes, then one followed. A Pass session, or the dev door as Transit's.
  if (path === '/flight') {
    const signed = await sessionOf(request, env, READ_GRACE_MS);
    const dev = !signed && LOCAL_ORIGIN.test(origin);
    const session = signed || (dev ? { s: 'dev', dev: true } : null);
    return handleFlight(request, headers, { session, ctx, data: env.DATA, colo: request.cf?.colo || '', limited: () => overLimit('flight', dev ? `dev:${ip}` : session?.s) });
  }
  return errorJson('NOT_FOUND', 404, headers, request);
}

// How long the Worker took to answer (Server-Timing: w;dur=ms), readable by
// the apps (http.js exposes it): the kit's 除錯紀錄 notes it with a slow
// request, so a slow answer says whether the time went here (an upstream
// such as ESPN or TDX) or on the way to the phone.
// (Each answer LOCKED, http.js: data for a page's fetch, never a page that runs.)
function timed(res, t0) {
  if (!res || res.status === 101 || res.webSocket) return res;
  const mark = h => {
    h.set('Server-Timing', `w;dur=${Date.now() - t0}`);
    for (const [k, v] of Object.entries(LOCKED)) h.set(k, v);
  };
  try {
    mark(res.headers);
    return res;
  } catch {
    const copy = new Response(res.body, res);
    mark(copy.headers);
    return copy;
  }
}

// The proxy at a page's own address too (orbit.<domain>/api/…, <domain>/api/…:
// Cloudflare routes, wrangler.toml; kit/domain.mjs API): one connection for
// the app and its server, and no CORS preflight. The route's /api is taken off
// the path, and a same-site GET, which carries no Origin, is named by its own.
export function viaSite(request) {
  const url = new URL(request.url);
  if (!/^\/api(\/|$)/.test(url.pathname) || url.hostname.startsWith('api.') || url.hostname.endsWith('.workers.dev')) return request;
  url.pathname = url.pathname.slice(4) || '/';
  const out = new Request(url.toString(), request);
  if (!out.headers.get('Origin')) out.headers.set('Origin', url.origin);
  return out;
}

export default {
  // A route that throws is still answered with the CORS headers (an app sees
  // a failure it can try again, not a blocked request), and logged.
  // (A heavy route is answered by the Runner, a Durable Object of this same
  // Worker: the Free plan's 10 ms a request, runner.js.)
  async fetch(request, env, ctx) {
    if (env.RUNNER && (env.RUNNER_ROUTES === 'on' || request.headers.has('x-orbit-try-runner')) && runsInRunner(request, new URL(request.url).pathname)) return toRunner(request, env, req => handle(req, env, ctx));
    return handle(request, env, ctx);
  },

  // The cron (wrangler.toml [triggers]): the notices that are due (push.js),
  // F1's laps, the builders and the guard, all run by the Runner's alarms
  // (runner.js: a cron run gets 10 ms on the Free plan); cronTick below.
  // Mail to the domain (Email Routing's catch-all): privacy@, the addresses Jay
  // made (and a reply to pass@ or alerts@) are his mailbox (inbox.js, read at
  // mail.<domain>; privacy@'s links sent in one tap there: privacy-mail.js);
  // anything else refused.
  async email(message, env, ctx) {
    const r = await mailIn(message, env, ECO_DEPS, { waitUntil: p => ctx?.waitUntil?.(p) }).catch(e => console.log('inbox mail failed', String(e?.message || e).slice(0, 160)));
    if (r === 'not ours') message.setReject?.('No mailbox here');
  },

  async scheduled(event, env, ctx) {
    // (Odd minutes are F1's alone: on a day with none, nothing woken; on one, only the part F1 runs in.
    // Both Runner objects were woken every minute for it, 1,440 times a day for nothing, 11-14.)
    const odd = event.cron === ODD_CRON;
    // (And a bell to press, every minute while someone's ride nears its stop: push.js offCheck.)
    const bell = odd && (await offWatched(env));
    if (odd && !bell && !F1_DAYS.has(new Date(event.scheduledTime || Date.now()).getUTCDay())) return;
    // (…and on an F1 day only while a session runs, as the even minute's look found (f1Mark): the
    // Runner was woken 720 times a day for an 'idle', each keeping it billed ten seconds more, 11-14.)
    if (odd && !bell && env.RATE_LIMIT_KV && (await env.RATE_LIMIT_KV.get(F1_LIVE_KEY).catch(() => '1')) !== '1') return;
    if (env.RUNNER && env.RUNNER_CRONS === 'on') return tickRunner(event, env, ctx, odd ? [partOf('f1')] : undefined);
    return cronTick(event, env, ctx, null);
  }
};

// The Worker's own answer to a request (in the Worker, or in the Runner).
async function handle(request, env, ctx) {
    // (Its bindings' calls counted in the Runner as fetch's are, runner.js countedEnv; outside it, as they were.)
    env = countedEnv(withDataFallback(env));
    useLawSite(env.LAW_SITE);
    watchRelay(env);
    request = viaSite(request);
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin, request.cf?.colo);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const t0 = Date.now();
    // (開發版's server, orbit-api-dev, wrangler.api-dev.toml: a route on trial is tried there, never
    // counted as the family's, neither a source's health nor a route's errors; its Workers Logs keep all.)
    const trial = env.TRIAL_SERVER === 'on';
    try {
      // (Our tools' calls, a page on localhost, never count as a source's health: sources.js.)
      const res = await (LOCAL_ORIGIN.test(origin) || trial ? asSourceCall({ quiet: true }, () => route(request, env, ctx, headers, origin)) : route(request, env, ctx, headers, origin));
      // (Not R2 switched off (data.js, X-Data-Off): every phone's read of the outage was a D1 write, 7,000 of the Free plan's 100,000 rows on 2026-11-13; free-watch reports it.)
      if (res.status >= 500 && !res.headers.get('X-Data-Off') && !trial) countError(env, ctx, request);
      return timed(res, t0);
    } catch (error) {
      if (badShape(error)) return timed(badShapeAnswer(headers), t0);
      console.log('route failed', new URL(request.url).pathname, String(error?.message || error).slice(0, 200));
      if (!trial) countError(env, ctx, request);
      return timed(errorJson('WORKER_FAILED', 500, headers, request), t0);
    } finally {
      flushSources(env, ctx);
      flushUsage(env, ctx);
    }
}

// One cron tick's work (`part`: the Runner's 'main' or 'slow' share of it,
// runner.js partOf; null, all of it).
async function cronTick(event, env, ctx, part) {
  env = countedEnv(withDataFallback(env));
    useLawSite(env.LAW_SITE);
    watchRelay(env);
    const tick = new Date(event.scheduledTime || Date.now());
    const min = tick.getUTCMinutes();
    // Each job's heartbeat kept (ops.js: the admin panel's 系統); a failure logged;
    // its outside calls counted as the cron's (sources.js), kept once it's done.
    const run = (job, fn, log = r => r) =>
      part && partOf(job) !== part
        ? null
        : ctx.waitUntil(
            beat(env, job, () => asSourceCall({ job, side: 'cron' }, fn))
              .then(r => (r = log(r)) && console.log(job, JSON.stringify(r)))
              .catch(e => console.log(`${job} failed`, String(e?.message || e)))
              .finally(() => flushSources(env, ctx))
          );
    // F1's laps while a session runs (sports.js, f1-live.js): every minute of an F1 weekend.
    if (F1_DAYS.has(tick.getUTCDay())) run('f1', async () => f1Mark(env, await sportsCron(env, tick.getTime())), () => null);
    // (The bill's pace, pace.js: what can wait waits.)
    const pace = (await paceOf(env)).pace;
    // The family's data (builders/), each job at its minute.
    if (event.cron !== ODD_CRON && BUILD_SLOTS[min]) run(`build:${BUILD_SLOTS[min]}`, () => runBuilders(env, { proxy: builderProxy(env), aiCap: builderCap(env), now: tick.getTime(), pace, log: () => {} }));
    // The bill's guard: its clock woken (started if it isn't).
    if (event.cron !== ODD_CRON && min % 10 === 0) {
      if (env.GUARD && part !== 'slow') ctx.waitUntil(env.GUARD.fetch('https://guard/tick').catch(() => {}));
      // The owner's alert mails (mail-alerts.js): what the panel would show red, mailed once.
      if (storeReady(env)) run('mail-alerts', () => mailAlerts(env, ECO_DEPS, tick.getTime()), r => (r.mailed || r.failed ? r : null));
    }
    // Odd minutes: F1 (above), and the notices while a bell to press is near.
    if (event.cron === ODD_CRON && !(await offWatched(env))) return;
    // (A school's announcements worded for a notice count against Class's AI day, as a phone's ask: class-news.js newsCheck.)
    run('notices', () => sendDue(env, Date.now(), { newsCap: () => aiCap(env, ctx, 'class-news') }), r => (r.sent ? r : null));
    if (event.cron === ODD_CRON) return;
    // Orbit Transit's YouBike: every city asked in the last 10 minutes kept warm (transit.js warmBikes).
    run('bikes', () => warmBikes(env), () => null);
    // Orbit Weather's next two hours of rain: CWA's radar echoes and how they move, packed for R2 every
    // 10 minutes (weather-radar.js); at :x8, a minute after CWA posts each frame (~7 minutes past its time).
    if (pace < 2 && min % 10 === 8) run('radar', () => radarCron(env), r => (r.failed ? r : null));
    // Orbit Weather's scoring, once an hour (weather-skill.js): at :14, a minute no builder has
    // (at :10 it shared the news build's tick, and the two passed the tick's 30 s of CPU, 11-18).
    if (!pace && min === 14) run('weather-skill', () => weatherCron(env));
    if (!storeReady(env)) return;
    // Orbit Securities traded with the app closed (stock-auto.js): orders and monthly plans each run,
    // dividends, interest and the rest twice a day.
    const stockDeps = { ...ECO_DEPS, read: url => stockReads(env)(url) };
    run('stock-auto', () => stockRound(env, stockDeps, tick.getTime()), r => (r.traded || r.errors ? r : null));
    if (INCOME_HOURS.includes(tick.getUTCHours()) && incomeSlot(min) != null) run('stock-income', () => stockIncome(env, stockDeps, tick.getTime()), r => (r.wrote || r.errors ? r : null));
    // The month's counts (Google's calls, TDX's points: transit.js), added in
    // D1, copied to KV for every isolate's reads, each MIRROR_EVERY (the copy
    // was written no oftener; read every 2 minutes it was 866,000 of D1's
    // 1.1 million rows read a day, 2026-11-18).
    if (min % (MIRROR_EVERY / 60_000) === 4) run('meter', () => mirrorMeter(env, tick.getTime()), r => (r.seeded ? r : null));
    // The Pass's store kept safe each night, 04:30 Taiwan: old versions
    // thinned (doc-store.js), then the whole store copied to R2 (store-backup.js).
    if (min === 30 && tick.getUTCHours() === 20) run('store-backup', async () => ({ pruned: await DOCS.prune(env), sources: await pruneSources(env, tick.getTime()).catch(e => ({ failed: String(e?.message || e).slice(0, 80) })), usage: await pruneUsage(env, tick.getTime()).catch(e => ({ failed: String(e?.message || e).slice(0, 80) })), bugs: await pruneReports(env, tick.getTime()).catch(e => ({ failed: String(e?.message || e).slice(0, 80) })), ...(await backupStore(env, DOCS, tick.getTime())) }));
    // The mailbox's 垃圾桶 (inbox.js): what has been in it 30 days, gone (04:46 Taiwan).
    if (min === 46 && tick.getUTCHours() === 20) run('mail-trash', () => emptyTrash(env, ECO_DEPS), r => (r.deleted ? r : null));
    // 資料整理 by itself each night, 04:52 Taiwan, after the backup (eco-admin.js tidyNightly): what no
    // account owns any more, gone; or, when that looks wrong, nothing, and why (the panel's 資料整理, an alert).
    if (min === 52 && tick.getUTCHours() === 20) run('tidy', () => tidyNightly(env, ECO_DEPS, tick.getTime()), r => r);
    // R2's folders for the panel's 系統 (ops.js countFolders), every 6 hours (and on the first run after a deploy).
    // (At :44, a minute no builder has: at :40 it shared the news build's tick and was cut off with it, 11-18.)
    if (env.DATA && min === 44 && (tick.getUTCHours() % 6 === 0 || !(await keptText(env, FOLDERS_KEY)))) run('data-folders', () => countFolders(env));
    // What the Worker kept for itself (kept-store.js, D1) and has ended, deleted: every 6 hours.
    if (min === 42 && tick.getUTCHours() % 6 === 0) run('kept-sweep', async () => ({ kept: await sweepKept(env), files: await sweepDataFiles(env) }));
    // The free plans' watch (free-watch.yml) started every 3 hours, on an even minute (the odd ones run F1 only): GitHub's own timer ran it none of the first 6 (2026-11-13).
    if (min === 18 && tick.getUTCHours() % 3 === 0) run('free-watch', () => startFreeWatch(env));
    // The showcase's demos caught up with the apps (ops.js startShowcaseLook): its deploy looks every
    // hour, on an even minute (odd ones run F1 only).
    if (min === 22) run('showcase-look', () => startShowcaseLook(env), r => (r.failed ? r : null));
    // 大學選系 live within 10 minutes of a change to its main that its own push didn't put up (ops.js startApplySite).
    if (min % 10 === 2) run('apply-site', () => startApplySite(env), r => (r.started || r.failed ? r : null));
    // The family's GitHub schedules kept on with nobody committing (github-keep.js): one repo an hour, in turn.
    if (min === 12) run('github-keep', () => keepWorkflows(env, tick.getTime()), r => (r.revived || r.failed ? r : null));
    // Each maker's models, once a day (03:36 Taiwan): one of ours retired is answered by its own line's newest (ai-models.js).
    if (min === 36 && tick.getUTCHours() === 19) run('ai-models', () => checkModels(env, [...Object.values(MODELS), ...Object.keys(PRICES)]), r => (r.changed || r.gone.length ? r : null));
    // Class's 專注飛行: flight.yml started when R2's pool is 10 minutes old (flight.js keepPool; GitHub's own timer ran every 4–9 hours).
    if (min % 10 === 6) run('flight-keep', () => keepPool(env, tick.getTime()), r => (r.failed ? r : null));
    // Every account's app data sealed (eco.js sealSweep), a few accounts a run, till none is left open.
    if (event.cron !== ODD_CRON && min % 10 === 4 && storeReady(env)) run('vault-sweep', () => sealSweep(env, ECO_DEPS), r => (r.accounts ? r : null));
}

// The Runner (runner.js): heavy routes and the crons' work, 30 s of CPU each.
export const Runner = makeRunner(handle, cronTick);
