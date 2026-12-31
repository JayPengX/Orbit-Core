// What practice adds up to: points (XP) and the level, the day's goal and
// the streak. All of it comes from this app's own payload (words-learn.mjs): the
// right answers and masteries in the word progress, the answers per Taiwan
// day in `days`. Nothing here is money or touches the Orbit wallet.

// A day of practice is the phone's own (wherever it is, 2026-11-06).
import { addDays } from '#kit/format.mjs';
import { dayOf, grade, personalFactor, recordReview } from '#kit/words-learn.mjs';

// Points: a right answer, and a word mastered the first time.
export const POINTS = { right: 2, mastered: 15 };
// A day counts for the streak once this many answers were given.
export const DAILY_GOAL = 20;
// Days kept in the payload (a year and a bit, for the longest streak).
const KEEP_DAYS = 400;

export function xpOf(progress) {
  let xp = 0;
  for (const p of Object.values(progress || {})) xp += (p.r || 0) * POINTS.right + (p.m ? POINTS.mastered : 0);
  return xp;
}
// What one answer earned: shown in the round.
export const answerXp = ({ correct, firstMastery }) => (correct ? POINTS.right : 0) + (firstMastery ? POINTS.mastered : 0);
export function xpText(v, { sign = false } = {}) {
  const n = Math.round(v);
  return `${sign && n > 0 ? '+' : ''}${n.toLocaleString('en-US')} XP`;
}

// Level L starts at 100·(L−1)² points: 100 for level 2, 1,600 for 5, 8,100
// for 10, 36,100 for 20 (about 18,000 right answers), 240,100 for 50.
// A title every few levels.
const xpForLevel = L => 100 * (L - 1) ** 2;
const TITLES = [
  [1, '新手', 'Rookie'],
  [5, '學徒', 'Apprentice'],
  [10, '好手', 'Skilled'],
  [15, '高手', 'Expert'],
  [20, '達人', 'Master'],
  [30, '大師', 'Grandmaster'],
  [40, '傳奇', 'Legend'],
  [50, '神話', 'Mythic']
];
export function levelOf(xp, lang = 'zh') {
  const x = Math.max(0, xp || 0);
  let level = Math.max(1, Math.floor(1 + Math.sqrt(x / 100)));
  while (xpForLevel(level + 1) <= x) level++;
  while (level > 1 && xpForLevel(level) > x) level--;
  const [, zh, en] = [...TITLES].reverse().find(([min]) => level >= min);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, title: lang === 'en' ? en : zh, from, to, progress: (x - from) / (to - from), toNext: to - x };
}

// ---- Days ------------------------------------------------------------------------------
//
// `days`: { 'YYYY-MM-DD' (Taiwan): answers }.
const dayBefore = d => addDays(d, -1);

// One more answer today; old days dropped.
export function logAnswer(days, now = Date.now()) {
  const day = dayOf(now);
  const from = dayOf(now - KEEP_DAYS * 86_400_000);
  const out = Object.fromEntries(Object.entries(days || {}).filter(([d]) => d > from));
  out[day] = (out[day] || 0) + 1;
  return out;
}
// Each device's own answers per day, the last week (`dd`: { device: { day: n } },
// at most 8 devices): two devices that answered the same day without seeing
// each other's count (both offline, or both left open) add up. `days` alone
// is merged as the larger count, so 12 on the phone and 12 on the iPad were
// 12, short of the day's 20, and the streak broke (2026-11-12).
const DEVICE_DAYS = 7;
export function deviceId(store = globalThis.localStorage) {
  try {
    let id = store.getItem('orbit-words.device');
    if (!id) store.setItem('orbit-words.device', (id = Math.random().toString(36).slice(2, 10)));
    return id;
  } catch {
    return 'here';
  }
}
const recent = (byDay, from) => Object.fromEntries(Object.entries(byDay || {}).filter(([d, n]) => d > from && Number.isFinite(n) && n > 0));
export function logDevice(dd, dev, now = Date.now()) {
  const day = dayOf(now);
  const from = dayOf(now - DEVICE_DAYS * 86_400_000);
  const out = {};
  for (const [k, byDay] of Object.entries(dd || {})) {
    const kept = recent(byDay, from);
    if (Object.keys(kept).length) out[k] = kept;
  }
  const mine = { ...(out[dev] || {}), [day]: (out[dev]?.[day] || 0) + 1 };
  // (This device last, so the 8 kept are never without it.)
  delete out[dev];
  out[dev] = mine;
  return Object.fromEntries(Object.entries(out).slice(-8));
}
// Two copies' device counts: each device's own count per day only grows, so the larger.
export function mergeDevices(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, byDay] of Object.entries(b || {})) {
    if (!byDay || typeof byDay !== 'object') continue;
    const mine = { ...(out[k] || {}) };
    for (const [d, n] of Object.entries(byDay)) if (Number.isFinite(n)) mine[d] = Math.max(mine[d] || 0, n);
    out[k] = mine;
  }
  return out;
}
// The days, each at least what the devices answered together.
export function daysWithDevices(days = {}, dd = {}) {
  const out = { ...days };
  const sum = {};
  for (const byDay of Object.values(dd || {})) for (const [d, n] of Object.entries(byDay || {})) if (Number.isFinite(n)) sum[d] = (sum[d] || 0) + n;
  for (const [d, n] of Object.entries(sum)) out[d] = Math.max(out[d] || 0, n);
  return out;
}
// Two devices' days: the larger count each day.
export function mergeDays(a = {}, b = {}) {
  const out = { ...a };
  for (const [d, n] of Object.entries(b)) out[d] = Math.max(out[d] || 0, Number(n) || 0);
  return out;
}
export const todayCount = (days, now = Date.now()) => days?.[dayOf(now)] || 0;
const kept = (days, d) => (days?.[d] || 0) >= DAILY_GOAL;
// Days in a row with the goal met, up to today (or yesterday, while today
// isn't done yet).
export function streakOf(days, now = Date.now()) {
  let d = dayOf(now);
  if (!kept(days, d)) d = dayBefore(d);
  let n = 0;
  while (kept(days, d)) (n++, (d = dayBefore(d)));
  return n;
}
export function bestStreak(days) {
  const list = Object.keys(days || {}).filter(d => kept(days, d)).sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < list.length; i++) {
    run = i && dayBefore(list[i]) === list[i - 1] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}
// The streak would end tonight: there is one, and today's goal isn't met.
export const streakAtRisk = (days, now = Date.now()) => (kept(days, dayOf(now)) ? 0 : streakOf(days, now));
// The goal line on 今天: answers still to give today, and the streak that
// answering them keeps (0 when there is none to lose).
export function goalStatus(days, now = Date.now()) {
  return { left: Math.max(0, DAILY_GOAL - todayCount(days, now)), keeps: streakAtRisk(days, now) };
}
// The last `n` days, oldest first: [{ day, answers, kept }].
export function lastDays(days, n = 7, now = Date.now()) {
  const out = [];
  let d = dayOf(now);
  for (let i = 0; i < n; i++, d = dayBefore(d)) out.unshift({ day: d, answers: days?.[d] || 0, kept: kept(days, d) });
  return out;
}

// ---- How the answers went, per day ---------------------------------------------------------
//
// `log`: { 'YYYY-MM-DD' (Taiwan): [right answers, seconds answering] }, kept
// beside `days` (the answers) for accuracy and time. A question's time is
// capped at a minute (a phone put down mid-question isn't study time).
const CAP_MS = 60_000;
export function logResult(log, correct, ms = 0, now = Date.now()) {
  const day = dayOf(now);
  const from = dayOf(now - KEEP_DAYS * 86_400_000);
  const out = Object.fromEntries(Object.entries(log || {}).filter(([d]) => d > from));
  const [r = 0, s = 0] = out[day] || [];
  out[day] = [r + (correct ? 1 : 0), Math.round((s + Math.min(CAP_MS, Math.max(0, ms || 0)) / 1000) * 10) / 10];
  return out;
}
// Each device's own right answers and seconds per day, the last week (`ld`:
// { device: { day: [right, seconds] } }, as `dd` for the answers): 進度's
// week adds them up as it adds the answers up. (The log alone merged as the
// larger, two devices at 90% the same day read 45%, 18 right of 40 answers,
// at half the seconds each, 11-17.)
export function logDeviceResult(ld, dev, correct, ms = 0, now = Date.now()) {
  const day = dayOf(now);
  const from = dayOf(now - DEVICE_DAYS * 86_400_000);
  const out = {};
  for (const [k, byDay] of Object.entries(ld || {})) {
    const kept = Object.fromEntries(Object.entries(byDay || {}).filter(([d, v]) => d > from && Array.isArray(v)));
    if (Object.keys(kept).length && k !== dev) out[k] = kept;
  }
  const mine = Object.fromEntries(Object.entries(ld?.[dev] || {}).filter(([d, v]) => d > from && Array.isArray(v)));
  const [r = 0, s = 0] = mine[day] || [];
  mine[day] = [r + (correct ? 1 : 0), Math.round((s + Math.min(CAP_MS, Math.max(0, ms || 0)) / 1000) * 10) / 10];
  out[dev] = mine;
  return Object.fromEntries(Object.entries(out).slice(-8));
}
// Two copies' device logs: each device's own only grows, so the larger of each.
export function mergeDeviceLogs(a = {}, b = {}) {
  const out = {};
  for (const src of [a, b])
    for (const [k, byDay] of Object.entries(src || {})) {
      if (!byDay || typeof byDay !== 'object') continue;
      const mine = (out[k] ||= {});
      for (const [d, v] of Object.entries(byDay)) {
        if (!Array.isArray(v)) continue;
        const [r = 0, s = 0] = mine[d] || [];
        mine[d] = [Math.max(r, Number(v[0]) || 0), Math.max(s, Number(v[1]) || 0)];
      }
    }
  return out;
}
// The log, each day at least what the devices logged together (as daysWithDevices).
export function logWithDevices(log = {}, ld = {}) {
  const out = { ...log };
  const sum = {};
  for (const byDay of Object.values(ld || {}))
    for (const [d, v] of Object.entries(byDay || {})) {
      if (!Array.isArray(v)) continue;
      const [r = 0, s = 0] = sum[d] || [];
      sum[d] = [r + (Number(v[0]) || 0), s + (Number(v[1]) || 0)];
    }
  for (const [d, [r, s]] of Object.entries(sum)) {
    const [r0 = 0, s0 = 0] = out[d] || [];
    out[d] = [Math.max(r0, r), Math.round(Math.max(s0, s) * 10) / 10];
  }
  return out;
}
// Two devices' logs: the larger of each, each day (as mergeDays).
export function mergeLog(a = {}, b = {}) {
  const out = { ...a };
  for (const [d, v] of Object.entries(b || {})) {
    if (!Array.isArray(v)) continue;
    const [r = 0, s = 0] = out[d] || [];
    out[d] = [Math.max(r, Number(v[0]) || 0), Math.max(s, Number(v[1]) || 0)];
  }
  return out;
}
// The last `n` days together: { answers, right, seconds, accuracy (0-1 or
// null with no answers logged), perAnswer (seconds) }. Only days with a log
// count (answers from before the log began have no right count).
export function periodOf(days, log, n = 7, now = Date.now()) {
  let answers = 0;
  let right = 0;
  let seconds = 0;
  let d = dayOf(now);
  for (let i = 0; i < n; i++, d = dayBefore(d)) {
    if (!log?.[d]) continue;
    answers += days?.[d] || 0;
    right += log[d][0] || 0;
    seconds += log[d][1] || 0;
  }
  return { answers, right, seconds, accuracy: answers ? Math.min(1, right / answers) : null, perAnswer: answers ? seconds / answers : null };
}
// Days practised (any answers) in all the days kept.
export const daysPractised = days => Object.values(days || {}).filter(n => n > 0).length;

// ---- One answer, all it changes -----------------------------------------------------------
//
// Into the word's memory, the reviews the model is fitted on, the day's count and each device's own.
// `state`: { progress, cal, days, dd, log, ld } (unpackProgress's, or the page's), changed in place;
// `other`: the key of a word picked or typed instead, a mix-up kept on both words (`both: false`: this one's
// alone, 拼字比賽); `typed`: a spelling that's no word; `check`, `how`: grade's. → grade's { p, firstMastery }.
export function takeAnswer(state, word, correct, { type, ms = 0, other = '', typed = '', check = false, how = '', both = true, dev = deviceId(), now = Date.now() } = {}) {
  const was = state.progress[word.key];
  const res = grade(was, correct, { now, chose: other || null, typed, type, ms, word: word.word, check, factor: personalFactor(state.cal), how });
  state.cal = recordReview(state.cal, was, correct, now);
  state.progress = { ...state.progress, [word.key]: res.p };
  if (other && both) {
    const o = state.progress[other] || { b: 0, d: 0, n: 0, r: 0, t: 0 };
    state.progress[other] = { ...o, c: [word.key, ...(o.c || []).filter(k => k !== word.key)].slice(0, 4) };
  }
  state.days = logAnswer(state.days, now);
  state.dd = logDevice(state.dd, dev, now);
  state.log = logResult(state.log, correct, ms, now);
  state.ld = logDeviceResult(state.ld, dev, correct, ms, now);
  return res;
}
