// Orbit Class's days, the same in the app and for the AI apps (Orbit-Core mcp/class.js): which half of
// a 單/雙週 timetable a week is, a split subject's half, 寒假 and 暑假. A day is 'YYYY-MM-DD'.
//
//   weekNumber(day)                 weeks counted on from one Monday, odd or even
//   weekHalf(day, reverse)          '單' | '雙'
//   isSplit(name), halfOf(text, half)   「國文/公民」: the first in a 單 week, the second in a 雙
//   schoolBreak(day)                { zh, en } or null
import { twHoliday } from '#kit/holidays.mjs';

const DAY = 86_400_000;
// The week's number for odd/even weeks: weeks counted on from one Monday
// (2025-12-29, 2026's ISO week 1), never starting over at a new year. ISO
// week numbers did: a year with 53 weeks (2026, 2032…) ends on week 53 and
// the next begins on week 1, two odd weeks in a row, and every week after
// the new year read as the other half of the timetable until the setting
// was flipped by hand. Through 2026 this is the ISO number, so no setting
// made this year changes.
const WEEK_EPOCH = Date.UTC(2025, 11, 29);
export function weekNumber(day) {
  const t = Date.parse(`${day}T00:00:00Z`);
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  return Math.round((monday - WEEK_EPOCH) / (7 * DAY)) + 1;
}
export const weekHalf = (day, reverse = false) => ((Math.abs(weekNumber(day)) % 2 === 0) !== Boolean(reverse) ? '雙' : '單');

// (「／」, as the editor's hint and a phone's Chinese keys write it, splits like "/".)
export const splitText = text => String(text || '').replace(/／/g, '/');
export const isSplit = name => splitText(name).includes('/');
// One side of a split text; a text with no other side (one teacher for both) is itself.
export function halfOf(text, half) {
  const parts = splitText(text).split('/');
  return (half === '單' ? parts[0] : parts[1] ?? parts[0]).trim();
}

// 寒假 and 暑假, as 教育部 set them for 高級中等以下學校 each 學年度 (the
// first day off, the last), by the year they fall in. The rule (各級學校學生
// 學年學期假期辦法 §4): 寒假 1/21–2/10, 暑假 7/1–8/29, moved for 春節.
// 示範高中's own 行事曆 has the same days (114-2: 開學 2/23, 暑假 7/1, 開學
// 8/31; 115-1: 結業式 1/20, 寒假 1/21–2/10, 開學 2/11). Add each year as
// 教育部 publishes it (in June, for the 學年度 from August). A year not
// listed: the rule, 寒假 running on through 春節's days off when they end
// after 2/10, as 教育部 did in 2026 (no school days between the two).
const BREAKS = {
  2026: { winter: ['01-24', '02-22'], summer: ['07-01', '08-30'] }, // 114學年度 寒假; 暑假, 115學年度 from 8/31
  2027: { winter: ['01-21', '02-10'] } // 115學年度
};
const WINTER = { zh: '寒假', en: 'Winter break' };
const SUMMER = { zh: '暑假', en: 'Summer break' };
const nextDay = day => new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
const weekend = day => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
// The rule's 寒假 end: 2/10, or 春節's last day off and the weekend after.
function winterEnd(y) {
  let end = `${y}-02-10`;
  for (let k = `${y}-02-11`; k <= `${y}-02-28`; k = nextDay(k)) if (/^(小年夜|除夕|春節)/.test(twHoliday(k)?.zh || '')) end = k;
  while (end > `${y}-02-10` && (weekend(nextDay(end)) || twHoliday(nextDay(end)))) end = nextDay(end);
  return end.slice(5);
}
const years = new Map();
const breaksOf = y => {
  if (!years.has(y)) years.set(y, { winter: BREAKS[y]?.winter || ['01-21', winterEnd(y)], summer: BREAKS[y]?.summer || ['07-01', '08-29'] });
  return years.get(y);
};
export function schoolBreak(day) {
  const { winter, summer } = breaksOf(+day.slice(0, 4));
  const md = day.slice(5);
  return md >= winter[0] && md <= winter[1] ? WINTER : md >= summer[0] && md <= summer[1] ? SUMMER : null;
}

// 調課 reaches back two weeks (Jay 12-14: "be able to go before the current day"): a swap made
// for days gone by (last Friday's class paid back today) is kept, shown and undone like any, and
// leaves once both its days are older than that. At most 60 kept.
export const SWAP_BACK_DAYS = 14;
export const MAX_SWAPS = 60;
