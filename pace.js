// ---- pace.js: the month paced, as the bill's guard sets it ----
// guard.js paces on what was really used (a count past its mark whose last
// days' rate would reach the stop before the period ends; never a forecast)
// and writes the pace (`guard:pace` in KV, only when it changes; 0 as
// configured … 3 basics first). The proxy follows it:
//   - the live refreshes (GET /config, which every app and the data proxy
//     read) are slowed `slow` times, never past each one's own slowest;
//   - each session's reads a minute are `reads` of the usual;
//   - the builders that can wait (pace 1) or all of them (pace 2 and up), and
//     the hourly extras (Weather's scoring) are skipped;
//   - `newcomers` false (pace 3): nobody new is let in by whatever seats
//     people; sign-in, sync and notices go on for those already in.
// Read once a minute an isolate at most (KV's edge copy kept 5 minutes).

import { PACE_KEY, PACES } from './guard.js';
import { DEV } from './kit/brand.mjs';

// The live refreshes on the phones, slowed `scale` times together, never past each one's own slowest.
export const SCALED = ['sportsList', 'sportsGame', 'f1Board', 'f1Feed', 'transitLive', 'transitBike'];
export function applyScale(dev, scale) {
  const out = { ...dev };
  if (!(scale > 1)) return out;
  for (const k of SCALED) out[k] = Math.min(DEV[k].max, Math.ceil((dev[k] ?? DEV[k].def) * scale));
  return out;
}

let memo = { at: 0, v: null };
export async function paceOf(env, now = Date.now()) {
  if (memo.v && now - memo.at < 60_000) return memo.v;
  let got = null;
  try {
    got = env.RATE_LIMIT_KV ? await env.RATE_LIMIT_KV.get(PACE_KEY, { type: 'json', cacheTtl: 300 }) : null;
  } catch {}
  const pace = Math.max(0, Math.min(PACES.length - 1, Number(got?.pace) || 0));
  memo = { at: now, v: { ...PACES[pace], pace, since: got?.at || null } };
  return memo.v;
}
// (Tests: forget what was read.)
export const forgetPace = () => (memo = { at: 0, v: null });

// The builders that run at a pace: none past 1; at 1 only what phones would miss.
export const KEEP_AT_PACE_1 = new Set(['watch', 'asia', 'cpbl', 'sports', 'news', 'newsDesk', 'newsSite']);
export const builderAllowed = (pace, name) => pace === 0 || (pace === 1 && KEEP_AT_PACE_1.has(name));
