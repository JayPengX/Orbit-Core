// 每月回顧 (Jay 11-10): in a month's first week, last month in a few lines,
// every figure the phone's: where the money went, against the month before,
// the place it went most, the biggest buy, weekends against weekdays, the
// small buys. One suggestion with its own number, worked out from them
// (suggestOf, Jay 12-03: the AI's, kept from numbers, said nothing: "the AI
// is shit, remove it or improve it").
import { shiftMonth, monthDays, live, lines } from '#kit/money-books.mjs';
import { byCat, changes, places, total, kept } from '#kit/money-stats.mjs';
import { catOf, subOf, catName } from '#kit/money-cats.mjs';

const range = ym => ({ from: `${ym}-01`, to: `${ym}-${String(monthDays(ym)).padStart(2, '0')}` });
const nameOf = (id, lang) => {
  const c = subOf(id) || catOf(id);
  return c ? catName(c, lang) : id;
};

// The month before `today`'s, shown in the first 7 days of a month when it
// has spending; null otherwise.
export function reviewMonth(today) {
  return Number(today.slice(8, 10)) <= 7 ? shiftMonth(today.slice(0, 7), -1) : null;
}

export function reviewOf(books, ym) {
  const r = range(ym);
  const p = range(shiftMonth(ym, -1));
  const spent = total(books, 'out', r.from, r.to);
  if (!spent) return null;
  const before = total(books, 'out', p.from, p.to);
  const started = live(books.entries).some(e => e.d && e.d <= p.to);
  const income = total(books, 'in', r.from, r.to);
  const top = byCat(books, 'out', r.from, r.to)[0] || null;
  const up = started ? changes(books, 'out', r, p).find(c => c.diff > 0) || null : null;
  const place = places(books, 'out', r.from, r.to, 1)[0] || null;
  const k = kept(income, spent);
  const cats = byCat(books, 'out', r.from, r.to).slice(0, 3).map(c => ({ cat: c.cat, amt: c.amt, share: Math.round((c.amt / spent) * 100) }));
  const n = lines(books, r.from, r.to).filter(l => l.k === 'out' && !l.fee && l.amt > 0).length;
  return { ym, spent, before: started ? before : null, income, kept: k == null ? null : Math.round(k * 100), top, up, place, cats, n, perDay: Math.round(spent / monthDays(ym)), ...patternOf(books, r, p, up) };
}

// What the card doesn't show, for the AI's suggestion: a weekend day's spending
// against a weekday's, buys of NT$100 or less, the biggest one, and the sub that
// grew most inside the category that grew.
export function patternOf(books, r, p, up = null) {
  const out = lines(books, r.from, r.to).filter(l => l.k === 'out' && !l.fee && l.amt > 0);
  const wk = d => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
  const days = { end: 0, mid: 0 };
  for (let d = r.from; d <= r.to; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) days[wk(d) ? 'end' : 'mid']++;
  const sumOf = ls => ls.reduce((n, l) => n + l.amt, 0);
  const end = sumOf(out.filter(l => wk(l.d)));
  const mid = sumOf(out.filter(l => !wk(l.d)));
  const small = out.filter(l => l.amt <= 100);
  const big = out.reduce((a, l) => (!a || l.amt > a.amt ? l : a), null);
  let upSub = null;
  if (up) {
    const by = (from, to) => lines(books, from, to).filter(l => l.k === 'out' && l.cat === up.cat && l.sub).reduce((m, l) => m.set(l.sub, (m.get(l.sub) || 0) + l.amt), new Map());
    const now = by(r.from, r.to), was = by(p.from, p.to);
    for (const [s, amt] of now) if (amt - (was.get(s) || 0) > (upSub?.diff || 0)) upSub = { sub: s, amt, diff: amt - (was.get(s) || 0) };
  }
  return {
    week: days.end && days.mid ? { end: Math.round(end / days.end), mid: Math.round(mid / days.mid) } : null,
    small: small.length >= 5 ? { n: small.length, amt: sumOf(small) } : null,
    big: big ? { amt: big.amt, what: String(big.e.note || '').slice(0, 16), cat: big.sub || big.cat } : null,
    upSub
  };
}

// One thing to try next month, with its own number, from the month's figures
// (never a need: 房租, 學費, 醫療, 交通, 保險 aren't asked to shrink): the
// place gone to most, when it's many visits (one fewer a week); else what
// grew most inside the category that grew (back to last month's); else
// weekends (a weekend day like a weekday); else the small buys (half of
// them). { text, save } or null when nothing's fair to ask.
const NEED = /房租|租金|學費|醫療|診所|醫院|藥|交通|捷運|公車|高鐵|台鐵|油|停車|保險|水電|電信|手機/;
export function suggestOf(v, lang = 'zh') {
  if (!v) return null;
  const en = lang === 'en';
  const nt = n => `NT$${Math.round(n).toLocaleString('en-US')}`;
  const need = id => NEED.test(nameOf(id, 'zh'));
  if (v.place && v.place.n >= 8 && !need(v.top?.cat || '')) {
    const each = v.place.amt / v.place.n;
    const fewer = Math.max(1, Math.round(v.place.n / 4.3 / 2));
    const save = Math.round(each * fewer * 4);
    if (save >= 100) return { save, text: en ? `${v.place.name.slice(0, 16)}: ${v.place.n} visits, about ${nt(each)} each. ${fewer} fewer a week saves about ${nt(save)} a month.` : `${v.place.name.slice(0, 16)} 去了 ${v.place.n} 次，一次約 ${nt(each)}；每週少去 ${fewer} 次，一個月約省 ${nt(save)}。` };
  }
  if (v.up && v.upSub && !need(v.upSub.sub) && v.upSub.diff >= 200) return { save: v.upSub.diff, text: en ? `${nameOf(v.upSub.sub, 'en')} grew ${nt(v.upSub.diff)} on the month before; back to that saves ${nt(v.upSub.diff)}.` : `${nameOf(v.upSub.sub, 'zh')}比上個月多 ${nt(v.upSub.diff)}；回到上個月的水準，就省下這 ${nt(v.upSub.diff)}。` };
  if (v.up && !need(v.up.cat) && v.up.diff >= 300) return { save: v.up.diff, text: en ? `${nameOf(v.up.cat, 'en')} grew ${nt(v.up.diff)}; back to the month before saves that much.` : `${nameOf(v.up.cat, 'zh')}比上個月多 ${nt(v.up.diff)}；回到上個月，就省下這麼多。` };
  if (v.week && v.week.end >= v.week.mid * 1.6 && v.week.end - v.week.mid >= 150) {
    const save = Math.round((v.week.end - v.week.mid) * 8);
    return { save, text: en ? `A weekend day cost ${nt(v.week.end)}, a weekday ${nt(v.week.mid)}; weekends like weekdays save about ${nt(save)} a month.` : `週末一天花 ${nt(v.week.end)}，平日 ${nt(v.week.mid)}；週末花得像平日，一個月約省 ${nt(save)}。` };
  }
  if (v.small && v.small.n >= 15) {
    const save = Math.round(v.small.amt / 2);
    return { save, text: en ? `${v.small.n} buys of NT$100 or less came to ${nt(v.small.amt)}; half as many saves about ${nt(save)}.` : `100 元以下的小額 ${v.small.n} 筆，共 ${nt(v.small.amt)}；少一半，約省 ${nt(save)}。` };
  }
  return null;
}
