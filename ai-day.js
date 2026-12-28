// ---- ai-day.js: the whole family's AI a day, in money ----
// One ceiling over every AI call, a person's taps and shared work alike (Jay 12-28: "好好搞一個
// 整合完整的機制"): what today's calls cost, by each call's tokens at its model's price on its day
// (ai.js spendOf, as the admin panel's AI 錢包 counts them), against the admin's 全站 AI 每天花費上限
// (kit/brand.mjs DEV aiMoneyDay, NT$, at the day's rate). Reached, no model is asked till Taiwan's
// next midnight: every call is refused where it leaves (worker.js geminiFetch, ai-other.js
// streamOther), a tap is told before its points are taken (ai.js handleAi: 'site'), shared work
// shows what it had. It replaced each maker's count of calls a day (PROVIDER_DAY, 11-14 to 12-28).
// Read once a minute an isolate; a calls' read that fails is none (never a stop for that).
import { callsSince, twDay } from './gemini-use.js';
import { spendOf } from './ai.js';

// The ceiling as the Worker reads it: (env) → { twd, rate } (worker.js, from 設定 and the ai-money doc).
// → the one before (a test puts it back).
let ceilingOf = null;
export function useAiDay(fn) {
  const was = ceilingOf;
  ceilingOf = fn;
  forgetAiDay();
  return was;
}

// Taiwan's midnight before `now`, in ms.
export const dayStart = (now = Date.now()) => Date.parse(`${twDay(now)}T00:00:00+08:00`);

let seen = { day: '', at: 0, usd: 0 };
export const forgetAiDay = () => (seen = { day: '', at: 0, usd: 0 });
// What today's AI has cost so far, US$.
export async function spentToday(env, now = Date.now()) {
  const day = twDay(now);
  if (seen.day === day && now - seen.at < 60_000) return seen.usd;
  let usd = 0;
  try {
    const { providers } = spendOf(await callsSince(env, dayStart(now)));
    usd = Object.values(providers).reduce((a, b) => a + b, 0);
  } catch {}
  seen = { day, at: now, usd };
  return usd;
}

// Today's spend and the ceiling, in NT$ and US$: { twd, usd, capTwd, capUsd, rate, out }.
export async function aiDayNow(env, now = Date.now()) {
  const c = ceilingOf ? await Promise.resolve(ceilingOf(env)).catch(() => null) : null;
  const rate = c?.rate > 0 ? c.rate : 32;
  const capTwd = Number.isFinite(c?.twd) ? c.twd : null;
  const usd = await spentToday(env, now);
  const capUsd = capTwd == null ? null : capTwd / rate;
  return { usd, twd: usd * rate, capTwd, capUsd, rate, out: capUsd != null && (capUsd <= 0 || usd >= capUsd - 1e-9) };
}
// Is today's AI spent (no model may be asked)?
export const aiDayOut = async (env, now = Date.now()) => (await aiDayNow(env, now)).out;
