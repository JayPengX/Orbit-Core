// ---- use.mjs ----
// 使用統計: how the apps are used, from the counts usage.js keeps ([day, app, kind, key, n]: no id in
// them): devices a day, each app's week, what it's opened with, who comes back, the sign-in's steps, errors.
import { h, ask, nf, sec, figure, row, appIc, appName, wait, failed, none } from './core.mjs';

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

// The figures 今天 shows too: { to, today, opens, week, month, fresh7, errs7, days: [{ day, n, fresh }] }.
export function useOf(d) {
  const to = d.to || twToday();
  const since = n => back(to, n - 1);
  const sum = (f, from = '0000') => d.rows.reduce((t, r) => (r[0] >= from && f(r) ? t + r[4] : t), 0);
  const any = kind => r => r[1] === '*' && r[2] === kind;
  const monday = back(to, (new Date(`${to}T00:00:00Z`).getUTCDay() + 6) % 7);
  return {
    to,
    since,
    rows: d.rows,
    today: sum(any('day'), to),
    opens: sum(r => r[1] !== '*' && r[2] === 'open', to),
    week: sum(any('week'), monday),
    month: sum(any('month'), to.slice(0, 7)),
    fresh7: sum(any('new'), since(7)),
    fresh30: sum(any('new'), since(30)),
    days: Array.from({ length: 30 }, (_, i) => since(30 - i)).map(day => ({ day, n: sum(r => r[0] === day && any('day')(r)), fresh: sum(r => r[0] === day && any('new')(r)) }))
  };
}
// A bar a day (all its devices, the new ones at the foot), the most and the first and last day named.
export function dayBars(days) {
  const top = Math.max(1, ...days.map(d => d.n));
  return h('div', { class: 'a-days', role: 'img', 'aria-label': `最多一天 ${top} 台，今天 ${days.at(-1).n} 台` }, [
    h('div', { class: 'a-days-b' }, days.map(d => h('span', { title: `${md(d.day)}：${d.n} 台，新的 ${d.fresh} 台` }, [h('b', { text: d.n === top || d === days.at(-1) ? String(d.n) : '' }), h('i', { style: `height:${(d.n / top) * 100}%` }, [h('u', { style: `height:${d.n ? (Math.min(d.fresh, d.n) / d.n) * 100 : 0}%` })])]))),
    h('div', { class: 'a-days-x' }, [h('span', { text: md(days[0].day) }), h('span', { text: '今天' })])
  ]);
}

// The sign-in screen's steps in words, each with its share of the screen shown (kit/orbit.mjs signInGate).
const STEP_WORDS = { 'pass:signin-shown': '看到登入畫面', 'pass:signin-ok': '登入成功', 'pass:make-open': '點「建立新的 Pass」', 'pass:make-ok': '建立了 Pass', 'pass:recover-open': '點「忘記通行碼」' };
export function stepRows(rows, from) {
  const m = {};
  for (const [day, app, k, key, n] of rows) if (k === 'step' && app !== '*' && day >= from) m[key] = (m[key] || 0) + n;
  const shown = m['pass:signin-shown'] || 0;
  return [...Object.keys(STEP_WORDS).filter(k => m[k]), ...Object.keys(m).filter(k => !STEP_WORDS[k]).sort((x, y) => m[y] - m[x])].map(k => ({ title: STEP_WORDS[k] || k, n: m[k], pct: shown && k !== 'pass:signin-shown' ? Math.round((m[k] / shown) * 100) : null }));
}
// Errors: one line a message, the apps it came from under it (the same kit error in every app is one problem).
export function errRows(rows, from, name = appName) {
  const m = {};
  for (const [day, app, k, key, n] of rows) {
    if (k !== 'err' || app === '*' || day < from) continue;
    const e = (m[key] ||= { n: 0, apps: {} });
    e.n += n;
    e.apps[app] = (e.apps[app] || 0) + n;
  }
  return Object.entries(m)
    .sort((x, y) => y[1].n - x[1].n)
    .map(([title, e]) => {
      const apps = Object.entries(e.apps).sort((x, y) => y[1] - x[1]);
      return { title, n: e.n, where: apps.length >= 6 ? `${apps.length} 個 App` : apps.map(([a, n]) => `${name(a)} ${n}`).join('、') };
    });
}

function draw(root, u) {
  const { rows, since, to } = u;
  const apps = {};
  for (const [day, app, kind, key, n] of rows) {
    if (day < since(7) || app === '*') continue;
    const a = (apps[app] ||= { day: 0, open: 0, sec: 0, err: 0, tabs: {}, load: {} });
    if (kind in { day: 1, open: 1, sec: 1, err: 1 }) a[kind] += n;
    else if (kind === 'tab') a.tabs[key] = (a.tabs[key] || 0) + n;
    else if (kind === 'load') a.load[key] = (a.load[key] || 0) + n;
  }
  const appRows = Object.entries(apps)
    .sort((x, y) => y[1].open - x[1].open)
    .map(([id, a]) => row({ lead: appIc(id), title: appName(id), sub: [`${nf(a.day)} 台`, a.day ? `每台 ${(a.sec / 60 / a.day).toFixed(1)} 分鐘` : '', Object.keys(a.load).length ? `${loadMid(a.load)}打開` : ''].filter(Boolean).join(' · '), value: `${nf(a.open)} 次` }));
  // What it's opened with, the last 30 days (once a device a day).
  const dims = {};
  for (const [day, app, kind, key, n] of rows) if (app === '*' && kind === 'dim' && day >= since(30)) dims[key] = (dims[key] || 0) + n;
  const dimCards = Object.entries(DIMS).map(([k, [name, words]]) => {
    const vals = Object.keys(words).map(v => [words[v], dims[`${k}:${v}`] || 0]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
    const all = vals.reduce((t, [, n]) => t + n, 0) || 1;
    return h('div', { class: 'a-dim' }, [h('h3', { text: name }), ...(vals.length ? vals.map(([label, n]) => h('div', {}, [h('span', { text: label }), h('b', { text: `${Math.round((n / all) * 100)}%` }), h('span', { class: 'a-bar' }, [h('i', { style: `width:${Math.max(2, (n / all) * 100)}%` })])])) : [h('p', { class: 'ow-muted', text: '—' })])]);
  });
  // Coming back: each first week (cohort), the devices back each week after. (A first week counted short
  // where it began before the counting did: the row's largest week is its base, never over 100%.)
  const ret = {};
  for (const [wk, app, kind, coh, n] of rows) if (app === '*' && kind === 'ret') (ret[coh] ||= {})[wk] = n;
  const cohorts = Object.keys(ret).sort().slice(-5);
  const span = c => Math.round((Date.parse(to) - Date.parse(c)) / (7 * 86_400_000));
  const week = (c, k) => new Date(Date.parse(`${c}T00:00:00Z`) + k * 7 * 86_400_000).toISOString().slice(0, 10);
  const COLS = 5;
  const table = h('table', { class: 'a-ret' }, [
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
  const steps = stepRows(rows, since(30));
  const errs = errRows(rows, since(7)).slice(0, 12);
  root.replaceChildren(
    h('div', { class: 'a-figs three' }, [figure({ label: '今天', value: nf(u.today), sub: '台裝置' }), figure({ label: '這週', value: nf(u.week), sub: `這個月 ${nf(u.month)}` }), figure({ label: '新的，7 天', value: nf(u.fresh7), sub: `30 天 ${nf(u.fresh30)}` })]),
    sec('最近 30 天', h('div', { class: 'a-chart' }, [dayBars(u.days), h('p', { class: 'a-key' }, [h('i', { class: 'one' }), h('span', { text: '每天的裝置' }), h('i', { class: 'two' }), h('span', { text: '其中新的' })])])),
    sec('各 App，7 天', appRows.length ? h('div', { class: 'ow-list' }, appRows) : none('chart', '這 7 天還沒有統計。')),
    sec('怎麼打開，30 天', h('div', { class: 'a-dims' }, dimCards)),
    sec('回來的比例', cohorts.length ? h('div', { class: 'a-pad' }, [table]) : none('history', '第一週過完才會出現。')),
    ...(steps.length ? [sec('登入的步驟，30 天', h('div', { class: 'ow-list' }, steps.map(s => row({ title: s.title, value: `${nf(s.n)}${s.pct == null ? '' : `（${s.pct}%）`}` }))))] : []),
    ...(errs.length ? [sec('錯誤，7 天', h('div', { class: 'ow-list' }, errs.map(e => row({ title: e.title, sub: e.where, value: nf(e.n) }))))] : [])
  );
}

let body = null;
export default {
  id: 'use',
  title: '使用統計',
  up: 'today',
  build(root) {
    body = root;
    root.append(wait(4));
  },
  async load() {
    try {
      draw(body, useOf(await ask('use', { days: 35 }, 300_000)));
    } catch (e) {
      body.replaceChildren(failed(e, () => this.load()));
    }
  }
};
