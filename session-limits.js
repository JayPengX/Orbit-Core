// ---- session-limits.js: how many asks a minute a signed-in session gets ----
//
// Every limit a session's ordinary use can touch, in one place, each under a
// name of its own: a runaway loop is stopped, a person never is. Each is at
// least three times the busiest minute measured (MEASURED), counted in memory
// (orbit-token.js sessionLimited); tests/session-limits.test.mjs holds them to it.
//
// Until 2026-12-29 they were spread over the routes, and some counted under a
// name another used: Sports' and Securities' data reads (600 a minute) counted
// as those apps' own account reads and saves (90), so a busy minute had these
// turned away; notices as 配對裝置, a changed setting as a Securities order.
// And one 30 refreshes for ten apps, where switching between them sent 39. A
// priority pass skipped them all, which is why it felt faster (Jay 12-29).
//
// AI's limits are AI's own (ai.js, worker.js), never here: they hold money.

import { sessionLimited } from './orbit-token.js';

export const LIMITS = {
  data: 1100, // the data proxy, each app's (each read of a batch counts); the guard's pace lowers it
  eco: 120, // the account read and saved, each app's
  refresh: 60, // a session made or kept, each app's
  now: 60, // what an app is in the middle of, each app's
  settings: 60,
  build: 60, // 開發版's switch, asked at each opening of Orbit
  push: 60,
  stock: 60,
  weather: 120,
  transit: 400,
  flight: 60,
  bite: 20, // Bite's shop photos, an address's (no Pass there): a shop looked at every 3 s
  biteSearch: 60 // Bite's place search, an address's: a word a second, typed on
};

// The busiest minute measured of each that ordinary use brings near a limit (tools/preview.mjs --suite
// --door --live, 2026-12-29): ten apps switched between as fast as a thumb can, 40 times in 56 s; Transit
// opened, a place searched and a trip planned; every league in Sports looked through (data, 2026-10).
export const MEASURED = { data: 350, eco: 5, refresh: 8, settings: 10, push: 1, weather: 5, transit: 75 };

// Whether this ask is past its limit: `sid` the session's, `app` where each
// app has its own, `limit` when the guard's pace has lowered it.
export const overLimit = (name, sid, { app = '', limit = LIMITS[name], now = Date.now() } = {}) => sessionLimited(`${name}:${app}:${sid}`, limit, 60_000, now);
