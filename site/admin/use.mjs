// ---- use.mjs ----
// 使用統計: how the apps are used, from the counts usage.js keeps ([day, app, kind, key, n]: no id in
// them): Passes and devices a day, each app's use, what is liked in it, who comes back, the steps, the errors.
// Read by who (his own use left out), by how long, by app and by one kind of device at a time.
import { h, ask, nf, sec, row, appIc, appName, wait, failed, none, menu, segmented, open as openSheet } from './core.mjs';
import { AREAS, STEP_WORDS, TAB_WORDS } from './use-words.mjs';

const DIMS = { dev: ['裝置', { phone: '手機', tablet: '平板', computer: '電腦' }], os: ['系統', { ios: 'iOS', android: 'Android', mac: 'Mac', windows: 'Windows', other: '其他' }], where: ['從哪裡', { orbit: 'Orbit 裡', home: '單獨的 App', web: '瀏覽器' }], signed: ['登入', { yes: '已登入', no: '沒登入' }], theme: ['外觀', { dark: '深色', light: '淺色' }], lang: ['語言', { zh: '中文', en: 'English' }] };
const twToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
const back = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
// A load time's middle (and 9 in 10) from its buckets (kit/usage.mjs LOAD_EDGES): the bucket's upper edge.
function loadMid(b, q = 0.5) {
  const order = Object.keys(b).sort((x, y) => (x === 'more' ? 1 : y === 'more' ? -1 : x - y));
  const all = order.reduce((t, k) => t + b[k], 0);
  let run = 0;
  for (const k of order) if ((run += b[k]) >= all * q) return k === 'more' ? '15 秒以上' : `${(k / 1000).toLocaleString()} 秒內`;
  return '—';
}

// The counts of one app ('*': any app) over `len` days, and what 今天 shows too: { to, today, opens, week,
// month, fresh, pass: { today, week, month, fresh }, days: [{ day, n, fresh, pass, open, sec }] }.
export function useOf(d, { app = '*', len = 30 } = {}) {
  const to = d.to || twToday();
  const since = n => back(to, n - 1);
  const mine = r => (app === '*' ? r[1] === '*' : r[1] === app);
  const used = r => (app === '*' ? r[1] !== '*' : r[1] === app);
  const by = {};
  for (const r of d.rows) {
    const t = (by[r[0]] ||= { n: 0, fresh: 0, week: 0, month: 0, pday: 0, pnew: 0, pweek: 0, pmonth: 0, open: 0, sec: 0 });
    if (mine(r)) {
      if (r[2] === 'day') t.n += r[4];
      else if (r[2] === 'new') t.fresh += r[4];
      else if (r[2] in t && r[2] !== 'open' && r[2] !== 'sec') t[r[2]] += r[4];
    }
    if (used(r) && (r[2] === 'open' || r[2] === 'sec')) t[r[2]] += r[4];
  }
  const sum = (k, from, till = '9999') => Object.entries(by).reduce((t, [day, x]) => (day >= from && day <= till ? t + x[k] : t), 0);
  const monday = back(to, (new Date(`${to}T00:00:00Z`).getUTCDay() + 6) % 7);
  const span = (day, x) => sum(x, day, day);
  return {
    to, since, app, len, rows: d.rows, marked: d.marked, sum,
    today: sum('n', to), opens: sum('open', to), week: sum('week', monday), month: sum('month', to.slice(0, 7)), fresh: sum('fresh', since(len)), fresh7: sum('fresh', since(7)),
    pass: { today: sum('pday', to), week: sum('pweek', monday), month: sum('pmonth', to.slice(0, 7)), fresh: sum('pnew', since(len)) },
    days: Array.from({ length: len }, (_, i) => since(len - i)).map(day => ({ day, n: span(day, 'n'), fresh: span(day, 'fresh'), pass: span(day, 'pday'), open: span(day, 'open'), sec: span(day, 'sec') }))
  };
}
// A bar a day (the new ones at the foot, where it's devices), the most and the first and last day named.
export function dayBars(days, { unit = '台', last = '今天' } = {}) {
  const top = Math.max(1, ...days.map(d => d.n));
  return h('div', { class: `a-days${days.length > 40 ? ' many' : ''}`, role: 'img', 'aria-label': `最多 ${nf(top)} ${unit}，${last} ${nf(days.at(-1).n)} ${unit}` }, [
    h('div', { class: 'a-days-b' }, days.map(d => h('span', { title: `${d.label || md(d.day)}：${nf(d.n)} ${unit}${d.fresh ? `，新的 ${d.fresh} ${unit}` : ''}` }, [h('b', { text: d.n === top || d === days.at(-1) ? nf(d.n) : '' }), h('i', { style: `height:${(d.n / top) * 100}%` }, [h('u', { style: `height:${d.n && d.fresh != null ? (Math.min(d.fresh, d.n) / d.n) * 100 : 0}%` })])]))),
    h('div', { class: 'a-days-x' }, [h('span', { text: days[0].label || md(days[0].day) }), h('span', { text: last })])
  ]);
}

// The steps of signing in, each with its share of the one it follows.
const ASKED = k => (k === 'pass:signin-shown' || k.endsWith('-asked') ? '' : /^pass:(name|mail)-ok$/.test(k) ? k.replace('-ok', '-asked') : 'pass:signin-shown');
export function stepRows(rows, from) {
  const m = {};
  for (const [day, app, k, key, n] of rows) if (k === 'step' && app !== '*' && day >= from) m[key] = (m[key] || 0) + n;
  return [...Object.keys(STEP_WORDS).filter(k => m[k]), ...Object.keys(m).filter(k => !STEP_WORDS[k]).sort((x, y) => m[y] - m[x])].map(k => ({ title: STEP_WORDS[k] || k, n: m[k], pct: m[ASKED(k)] ? Math.round((m[k] / m[ASKED(k)]) * 100) : null }));
}
// Errors: one line a message, the apps it came from under it (the same kit error in every app is one
// problem) and what it happened on (`on`: the systems, tabs and kits, most first).
const ON = { os: '系統', tab: '分頁', kit: 'Orbit 版本' };
export function errRows(rows, from, name = appName) {
  const m = {};
  for (const [day, app, k, key, n] of rows) {
    if ((k !== 'err' && k !== 'errat') || app === '*' || day < from) continue;
    const [sig, at] = key.split('\n');
    const e = (m[sig] ||= { n: 0, apps: {}, on: {}, last: '' });
    if (k === 'errat') {
      const [d, v] = [at.slice(0, at.indexOf(':')), at.slice(at.indexOf(':') + 1)];
      (e.on[d] ||= {})[v] = (e.on[d][v] || 0) + n;
      continue;
    }
    e.n += n;
    e.apps[app] = (e.apps[app] || 0) + n;
    if (day > e.last) e.last = day;
  }
  const most = o => Object.entries(o).sort((x, y) => y[1] - x[1]);
  return Object.entries(m)
    .filter(([, e]) => e.n)
    .sort((x, y) => y[1].n - x[1].n)
    .map(([title, e]) => {
      const apps = most(e.apps);
      return { title, n: e.n, last: e.last, where: apps.length >= 6 ? `${apps.length} 個 App` : apps.map(([a, n]) => `${name(a)} ${n}`).join('、'), on: Object.keys(ON).filter(d => e.on[d]).map(d => [ON[d], most(e.on[d]).slice(0, 4).map(([v, n]) => `${v} ${n}`).join('、')]) };
    });
}

// What of an app is used: { 'league': [[what, n]…], 'has:league': … }, most first.
export function useBy(rows, from, app = '*') {
  const m = {};
  for (const [day, a, k, key, n] of rows) {
    if ((k !== 'use' && k !== 'has') || day < from || a === '*' || (app !== '*' && a !== app)) continue;
    const cut = key.indexOf(':');
    const area = (k === 'has' ? 'has:' : '') + key.slice(0, cut);
    const what = key.slice(cut + 1);
    (m[area] ||= {})[what] = (m[area][what] || 0) + n;
  }
  return Object.fromEntries(Object.entries(m).map(([k, o]) => [k, Object.entries(o).sort((x, y) => y[1] - x[1])]));
}
// How much more or less than the days before it: ↑ 12% (none where there were too few to say).
const change = (now, was) => (was >= 10 && now < was * 4 ? `${now >= was ? '↑' : '↓'} ${nf(Math.abs(now / was - 1) * 100)}%` : '');

// ---- The page ----
const WHO = { '': '全部的人', us: '不含我', me: '只有我' };
// The first day counted by who.
const SPLIT = '2026-12-30';
const LENS = { 7: '7 天', 30: '30 天', 90: '90 天' };
const SEGS = [['', '所有裝置'], ...['dev', 'os', 'where', 'signed'].flatMap(d => Object.entries(DIMS[d][1]).map(([v, w]) => [`${d}:${v}`, w]))];
const UNITS = [{ id: 'pass', label: '帳戶', unit: '個' }, { id: 'n', label: '裝置', unit: '台' }, { id: 'open', label: '打開', unit: '次' }, { id: 'sec', label: '時間', unit: '分' }];
// (Without him once a Pass is marked his, his own use being most of a small number; `who` null: not picked yet.)
const F = { who: null, len: 30, seg: '', app: '*', unit: 'n' };

// The filters: who, how long and on what, each a menu; the apps in a row under them.
function filters(apps) {
  const pick = (key, words, label) => h('button', { type: 'button', class: 'a-chip', 'aria-label': `${label}：${words[F[key]]}`, onclick: e => menu(e.currentTarget, Object.entries(words).map(([k, w]) => ({ label: `${String(F[key]) === k ? '✓ ' : ''}${w}`, onClick: () => ((F[key] = key === 'len' ? Number(k) : k), page.load(true)) }))) }, [words[F[key]], h('span', { class: 'a-caret', 'aria-hidden': 'true' })]);
  const app = (id, kids) => h('button', { type: 'button', class: 'a-chip', 'aria-pressed': String(F.app === id), 'data-app': id, onclick: () => ((F.app = id), page.load(true)) }, kids);
  return h('div', { class: 'a-filters' }, [
    h('div', { class: 'a-chips' }, [pick('who', WHO, '誰'), pick('len', LENS, '多久'), pick('seg', Object.fromEntries(SEGS), '什麼裝置')]),
    h('div', { class: 'a-chips' }, [app('*', ['全部']), ...apps.map(id => app(id, [appIc(id, 20), appName(id)]))])
  ]);
}
const lines = (list, { of = 0, n = 6 } = {}) => {
  const all = of || list.reduce((t, [, x]) => t + x, 0) || 1;
  const line = ([label, x]) => h('div', {}, [h('span', { text: label }), h('b', { text: of ? `${nf((x / all) * 100)}%` : nf(x) }), h('span', { class: 'a-bar' }, [h('i', { style: `width:${Math.max(2, Math.min(100, (x / (of || list[0][1])) * 100))}%` })])]);
  const more = list.length > n ? h('button', { type: 'button', class: 'a-link', text: `全部 ${list.length} 項`, onclick: () => more.replaceWith(...list.slice(n).map(line)) }) : null;
  return [...list.slice(0, n).map(line), more];
};
const dimCard = (name, list, o) => h('div', { class: 'a-dim' }, [h('h3', { text: name }), ...lines(list, o)]);

function trend(u) {
  const box = h('div', { class: 'a-chart' });
  const units = F.seg ? UNITS.filter(x => x.id !== 'pass') : UNITS;
  if (!units.some(x => x.id === F.unit)) F.unit = 'n';
  const paint = () => {
    const x = UNITS.find(y => y.id === F.unit);
    const val = d => (x.id === 'sec' ? d.sec / 60 : d[x.id]);
    let days = u.days.map(d => ({ day: d.day, n: val(d), fresh: x.id === 'n' ? d.fresh : null }));
    // (90 days: a bar a week, the last seven days its last.)
    if (u.len > 40) days = Array.from({ length: Math.floor(days.length / 7) }, (_, i) => days.slice(days.length - 7 * (i + 1), days.length - 7 * i)).reverse().map(w => ({ day: w[0].day, n: w.reduce((t, d) => t + d.n, 0) / 7, fresh: null }));
    box.replaceChildren(dayBars(days, { unit: x.unit, last: u.len > 40 ? '這 7 天' : '今天' }), ...(x.id === 'n' && u.len <= 40 ? [h('p', { class: 'a-key' }, [h('i', { class: 'one' }), h('span', { text: '每天的裝置' }), h('i', { class: 'two' }), h('span', { text: '其中新的' })])] : u.len > 40 ? [h('p', { class: 'a-key' }, [h('span', { text: '每週裡一天的平均' })])] : []));
  };
  paint();
  return sec('每天', [segmented(units.map(({ id, label }) => ({ id, label })), { value: F.unit, label: '看什麼', onChange: v => ((F.unit = v), paint()) }), box]);
}

function draw(root, d) {
  const u = useOf(d, { app: F.app, len: F.len });
  const { rows, since, to } = u;
  const from = since(F.len);
  const wasFrom = since(F.len * 2);
  const wasTo = since(F.len + 1);
  const one = F.app !== '*';
  const apps = {};
  for (const [day, app, kind, key, n] of rows) {
    if (app === '*' || day < wasFrom) continue;
    const a = (apps[app] ||= { day: 0, pday: 0, open: 0, was: 0, sec: 0, tabs: {}, load: {}, perf: {} });
    if (day < from) {
      if (kind === 'open') a.was += n;
      continue;
    }
    if (kind in { day: 1, pday: 1, open: 1, sec: 1 }) a[kind] += n;
    else if (kind === 'tab') a.tabs[key] = (a.tabs[key] || 0) + n;
    else if (kind === 'load' || kind === 'perf') a[kind][key] = (a[kind][key] || 0) + n;
  }
  const order = Object.keys(apps).filter(id => apps[id].open || apps[id].pday).sort((x, y) => apps[y].open - apps[x].open);
  if (one && !order.includes(F.app)) order.unshift(F.app);

  // Passes and devices: today, this week, this month, the new ones.
  const cells = x => [x.today, x.week, x.month, x.fresh].map(n => h('td', { text: nf(n) }));
  const who = h('table', { class: 'a-ret a-count' }, [
    h('tr', {}, ['', '今天', '這週', '這個月', '新的'].map(t => h('th', { text: t }))),
    ...(F.seg ? [] : [h('tr', {}, [h('td', { text: '帳戶' }), ...cells(u.pass)])]),
    h('tr', {}, [h('td', { text: '裝置' }), ...cells(u)])
  ]);
  // (Marked once in 帳戶: until then nothing says which use is his.)
  const unmarked = !d.marked ? h('p', { class: 'a-note', text: '你自己的使用也算在裡面。在「帳戶」打開你的帳戶，點 ⋯ 的「這是我的帳戶」，就能分開看。' }) : F.who && from < SPLIT ? h('p', { class: 'a-note', text: `${md(SPLIT)} 以前沒有分開算，只在「全部的人」看得到。` }) : null;

  // The hours it's opened in.
  const hours = Array.from({ length: 24 }, (_, i) => ({ label: `${i} 點`, n: 0 }));
  for (const [day, app, kind, key, n] of rows) if (kind === 'hour' && day >= from && app !== '*' && (!one || app === F.app)) hours[Number(key)].n += n;
  const busy = hours.reduce((t, x) => t + x.n, 0);

  const appRows = one ? [] : order.map(id => {
    const a = apps[id];
    return row({ lead: appIc(id), title: appName(id), sub: [a.day ? `一天 ${(a.day / F.len).toFixed(a.day / F.len < 10 ? 1 : 0)} 台` : '', a.day ? `每台 ${(a.sec / 60 / a.day).toFixed(1)} 分鐘` : '', change(a.open, a.was)].filter(Boolean).join(' · '), value: `${nf(a.open)} 次`, onTap: () => ((F.app = id), scrollTo(0, 0), page.load(true)) });
  });
  // One app: its tabs, how fast it is.
  const a = one ? apps[F.app] : null;
  const list = o => Object.entries(o || {}).sort((x, y) => y[1] - x[1]);
  const taps = a ? (a.perf.tap || 0) + (a.perf.slow || 0) + (a.perf.stuck || 0) : 0;
  const speed = a ? [
    Object.keys(a.load).length ? row({ title: '打開', sub: `十次有九次在 ${loadMid(a.load, 0.9)}`, value: `多半 ${loadMid(a.load)}` }) : null,
    taps ? row({ title: '點了很久才有反應', sub: `超過半秒的 ${nf(a.perf.stuck || 0)} 次`, value: `${(((a.perf.slow || 0) + (a.perf.stuck || 0)) / taps * 100).toFixed(1)}%` }) : null,
    a.perf.offline ? row({ title: '沒有網路時打開', value: `${nf(a.perf.offline)} 次` }) : null
  ].filter(Boolean) : [];
  // What's liked and used, by what it is.
  const use = useBy(rows, from, F.app);
  const devWeeks = rows.reduce((t, [day, app, k, , n]) => (k === 'week' && day >= from && app !== '*' && (!one || app === F.app) ? t + n : t), 0);
  const liked = AREAS.filter(([k]) => use[k] && (one || !['tap', 'sheet'].includes(k))).map(([k, title, word, has]) => dimCard(title, use[k].map(([w, n]) => [word(w), n]), has && one && devWeeks ? { of: Math.max(devWeeks, use[k][0][1]) } : {}));

  // What it's opened with (once a device a day).
  const dims = {};
  for (const [day, app, kind, key, n] of rows) if (app === F.app && kind === 'dim' && day >= from) dims[key] = (dims[key] || 0) + n;
  const dimCards = F.seg ? [] : Object.entries(DIMS).map(([k, [name, words]]) => {
    const vals = Object.keys(words).map(v => [words[v], dims[`${k}:${v}`] || 0]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
    return vals.length ? dimCard(name, vals, { of: vals.reduce((t, [, n]) => t + n, 0) }) : null;
  }).filter(Boolean);
  // Coming back: each first week (cohort), the devices back each week after. (A first week counted short
  // where it began before the counting did: the row's largest week is its base, never over 100%.)
  const ret = {};
  for (const [wk, app, kind, coh, n] of rows) if (app === '*' && kind === 'ret') (ret[coh] ||= {})[wk] = n;
  const cohorts = one ? [] : Object.keys(ret).sort().slice(-5);
  const span = c => Math.round((Date.parse(to) - Date.parse(c)) / (7 * 86_400_000));
  const week = (c, k) => new Date(Date.parse(`${c}T00:00:00Z`) + k * 7 * 86_400_000).toISOString().slice(0, 10);
  const COLS = 5;
  const table = () => h('table', { class: 'a-ret' }, [
    h('tr', {}, ['第一週', '人數', ...Array.from({ length: COLS - 1 }, (_, k) => `${k + 1} 週後`)].map(t => h('th', { text: t }))),
    ...cohorts.map(c => {
      const base = Math.max(0, ...Object.values(ret[c]));
      return h('tr', {}, [h('td', { text: md(c) }), h('td', { text: nf(ret[c][week(c, 0)] || 0) }), ...Array.from({ length: COLS - 1 }, (_, i) => {
        const n = ret[c][week(c, i + 1)] || 0;
        const p = base ? Math.round((n / base) * 100) : 0;
        return i + 1 > span(c) ? h('td') : h('td', { class: 'c', style: `--p:${p / 2}`, title: `${n} 台`, text: `${p}%` });
      })]);
    })
  ]);
  const only = one ? rows.filter(r => r[1] === F.app) : rows;
  const steps = stepRows(only, from);
  const errs = errRows(only, from);
  const errRow = e => row({ title: e.title, sub: e.where, value: nf(e.n), onTap: () => openSheet({ title: '錯誤', body: [h('p', { class: 'a-code-line', text: e.title }), h('dl', { class: 'a-kv' }, [['次數', nf(e.n)], ['最近一次', md(e.last)], ['App', e.where], ...e.on].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))] }) });
  root.replaceChildren(...[
    filters(order),
    h('div', { class: 'a-pad' }, [who]),
    unmarked,
    trend(u),
    !one && appRows.length ? sec('各 App', h('div', { class: 'ow-list' }, appRows)) : null,
    !one && !appRows.length ? none('chart', '這段時間還沒有統計。') : null,
    one && list(a?.tabs).length ? sec('看哪個分頁', h('div', { class: 'a-pad' }, [h('div', { class: 'a-dim flat' }, lines(list(a.tabs).map(([k, n]) => [TAB_WORDS[k] || k, n]), { of: list(a.tabs).reduce((t, [, n]) => t + n, 0) }))])) : null,
    liked.length ? sec('喜歡什麼、用什麼', h('div', { class: 'a-dims' }, liked)) : null,
    busy ? sec('幾點打開', h('div', { class: 'a-chart' }, [dayBars(hours, { unit: '次', last: '23 點' })])) : null,
    speed.length ? sec('快不快', h('div', { class: 'ow-list' }, speed)) : null,
    dimCards.length ? sec('用什麼打開', h('div', { class: 'a-dims' }, dimCards)) : null,
    cohorts.length ? sec('回來的比例', h('div', { class: 'a-pad' }, [table()])) : null,
    steps.length ? sec('登入的步驟', h('div', { class: 'ow-list' }, steps.map(s => row({ title: s.title, value: `${nf(s.n)}${s.pct == null ? '' : `（${s.pct}%）`}` })))) : null,
    errs.length ? sec('錯誤', [h('div', { class: 'ow-list' }, errs.slice(0, 15).map(errRow))], { note: errs.length > 15 ? `另外還有 ${errs.length - 15} 種` : '' }) : null
  ].filter(Boolean));
}

let body = null;
let run = 0;
const page = {
  id: 'use',
  title: '使用統計',
  up: 'today',
  build(root) {
    body = root;
    root.append(wait(4));
  },
  async load(again = false) {
    const mine = ++run;
    if (again) body.classList.add('a-busy');
    try {
      const d = await ask('use', { days: Math.min(180, F.len * 2 + 5), who: F.who || '', seg: F.seg }, 300_000);
      if (F.who == null && mine === run) {
        F.who = d.marked ? 'us' : '';
        if (d.marked) return this.load();
      }
      if (mine === run) {
        draw(body, d);
        const on = body.querySelector('[data-app][aria-pressed="true"]');
        if (on) on.parentElement.scrollLeft = on.offsetLeft - 40;
      }
    } catch (e) {
      if (mine === run) body.replaceChildren(failed(e, () => this.load()));
    } finally {
      if (mine === run) body.classList.remove('a-busy');
    }
  }
};
export default page;
