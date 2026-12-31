// ---- system.mjs ----
// 系統: everything that runs, judged: what's wrong or slowing first, the rest folded to a count a part;
// and its three pages: 外部來源 (each outside source's day), 錯誤 (the apps' and the server's), 用量 (every
// free amount as a bar, the fullest first).
import { h, ask, call, forget, go, busy, toast, open, sec, row, card, link, dot, bar, barTone, wait, none, failed, nf, nt, pct, ago, when, appIc, appName, hasIcon, noteText, segmented, copy } from './core.mjs';
import { needs, problemRow, jobsOf, keysOf, runsOf, workersOf, routesOf, deploys } from './problems.mjs';
import { SOURCES, GROUPS, freshAt, sourceState } from '#kit/sources.mjs';
import { DEV } from '#kit/devconfig.mjs';

// ---- 外部來源 ----
const SIDE = { worker: '代理', cron: '排程', relay: '台灣中繼', phone: '手機', github: 'GitHub' };
const STATE = { bad: ['bad', '壞了'], warn: ['warn', '不穩'], ok: ['ok', ''], idle: ['off', '沒人用'] };
const RANK = { bad: 0, warn: 1, ok: 2, idle: 3 };
const LAW_PART = { laws: '法規', bills: '法案', councils: '議會', local: '縣市法規', agency: '部會規則', rulings: '裁判', cons: '憲法法庭' };
const every = ms => (ms >= 86_400_000 ? `${Math.round(ms / 86_400_000)} 天` : ms >= 3_600_000 ? `${Math.round(ms / 3_600_000)} 小時` : `${Math.round(ms / 60_000)} 分鐘`);
const plain = s => s.replace(/（.*）/, '');
// The age of what's built from a source, in words.
function freshOf(s, d) {
  const f = freshAt(s, d);
  if (!f) return null;
  return { ...f, what: f.job ? (f.failed ? `上次建置失敗：${noteText(f.note)}` : '') : f.file ? '' : `${LAW_PART[f.part] || f.part}${f.n ? ` ${nf(f.n)} 筆` : ''}` };
}
async function sourceRows(ms) {
  const d = await ask('sources', {}, ms);
  if (d.rows?.error) throw new Error(d.rows.error);
  const known = SOURCES.map(s => ({ s, r: d.rows[s.id] }));
  // (A host no source names: shown under 其他, by its name.)
  const strangers = Object.keys(d.rows).filter(id => id.startsWith('host:')).map(id => ({ s: { id, zh: id.slice(5), group: 'other', apps: [], feeds: '還沒有歸類的來源', hosts: [], where: [] }, r: d.rows[id] }));
  return { at: d.at, rows: [...known, ...strangers].map(({ s, r }) => { const fresh = freshOf(s, d); return { s, r, fresh, state: sourceState(s, r, fresh, d.at) }; }) };
}
// The last 24 hours, an hour a bar: green answered, red failed, grey nobody asked.
function strip(r, now) {
  const at = Math.floor(now / 3_600_000);
  const by = new Map((r?.hours || []).map(([hour, ok, fail]) => [hour, [ok, fail]]));
  return h('div', { class: 'a-strip', role: 'img', 'aria-label': '最近 24 小時' }, Array.from({ length: 24 }, (_, i) => {
    const [ok, fail] = by.get(at - 23 + i) || [0, 0];
    const n = ok + fail;
    return h('i', { class: !n ? '' : fail / n > 0.5 ? 'bad' : fail ? 'warn' : 'ok', title: n ? `${n} 次，失敗 ${fail}` : '沒有人問' });
  }));
}
function sourceSheet(o, now) {
  const { s, r, fresh, state } = o;
  const calls = r ? r.ok + r.fail : 0;
  const sides = [...new Set([...(s.where || []), ...Object.keys(r?.sides || {})])];
  const kv = [
    ['狀態', { bad: '壞了', warn: '不穩', ok: '正常', idle: '24 小時沒人用' }[state]],
    ['用在', s.apps.map(appName).join('、') || '—'],
    ['24 小時', calls ? `${nf(calls)} 次，失敗 ${nf(r.fail)}（${pct(r.fail / calls)}），平均 ${nf(r.ms / calls)} ms` : '沒有人問'],
    ...(r?.lastOk ? [['上次成功', `${ago(r.lastOk)}（${when(r.lastOk)}）`]] : []),
    ...(r?.lastFail ? [['上次失敗', `${ago(r.lastFail)}：${r.err || '沒有回應'}`]] : []),
    ...(fresh ? [['資料', `${fresh.at ? `${ago(fresh.at)}更新` : '沒有'}，應該每 ${every(fresh.every)}${fresh.what ? `。${fresh.what}` : ''}`]] : []),
    ['從哪裡讀', sides.map(x => SIDE[x] || x).join('、') || '—'],
    ...(s.hosts?.length ? [['網址', s.hosts.join('、')]] : [])
  ];
  open({ title: plain(s.zh), body: [h('p', { class: 'a-lead', text: s.feeds }), h('div', { class: 'a-pad' }, [strip(r, now), h('div', { class: 'a-days-x' }, [h('span', { text: '24 小時前' }), h('span', { text: '現在' })])]), h('dl', { class: 'a-kv' }, kv.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])), ['bad', 'warn'].includes(state) ? h('button', { type: 'button', class: 'q-btn large block', text: '複製給 Claude', onclick: () => copy(`Orbit 外部來源「${s.zh}」${STATE[state][1]}\n${kv.map(x => x.join('：')).join('\n')}`, '已複製，貼給 Claude 就好') }) : null] });
}
const sourceRow = (o, now) => {
  const { s, r, fresh, state } = o;
  const said = state === 'idle' ? '' : fresh?.late ? (fresh.at ? `資料是 ${ago(fresh.at)}的` : '還沒有資料') : r?.lastFail > (r?.lastOk || 0) ? `${ago(r.lastFail)}失敗` : r?.lastOk ? ago(r.lastOk) : fresh ? ago(fresh.at) : '';
  return row({ tone: STATE[state][0], title: plain(s.zh), sub: ['bad', 'warn'].includes(state) ? [STATE[state][1], said].filter(Boolean).join(' · ') : s.feeds, value: ['bad', 'warn'].includes(state) ? '' : said, onTap: () => sourceSheet(o, now) });
};
let srcRoot = null;
export const sources = {
  id: 'sources',
  title: '外部來源',
  up: 'system',
  build(r) {
    (srcRoot = r).append(wait(8));
  },
  async load(want) {
    try {
      const x = await sourceRows();
      const of = st => x.rows.filter(o => o.state === st);
      const wrong = [...of('bad'), ...of('warn')];
      const idle = of('idle');
      srcRoot.replaceChildren(
        h('p', { class: 'a-lead', text: `${x.rows.length - idle.length} 個在用${wrong.length ? `，${wrong.length} 個要注意` : '，都正常'}。外面的網站通常會自己恢復。` }),
        ...(wrong.length ? [sec('要注意的', card(wrong.map(o => sourceRow(o, x.at))))] : []),
        ...GROUPS.map(([g, name]) => { const list = of('ok').filter(o => o.s.group === g); return list.length ? sec(name, card(list.map(o => sourceRow(o, x.at)))) : null; }).filter(Boolean),
        ...(idle.length ? [fold(`${idle.length} 個 24 小時沒人用`, idle.sort((a, b) => RANK[a.state] - RANK[b.state]).map(o => sourceRow(o, x.at)))] : [])
      );
      // (Come from a problem: that source, open.)
      const one = want && x.rows.find(o => o.s.id === want);
      if (one) sourceSheet(one, x.at);
    } catch (e) {
      srcRoot.replaceChildren(failed(e, () => this.load()));
    }
  }
};
// A part's rows under one line, opened by a tap.
const fold = (title, rows, lead = null) => {
  const box = h('div', { class: 'ow-list' });
  const d = h('details', { class: 'a-fold' }, [h('summary', {}, [lead, h('span', { text: title })].filter(Boolean)), box]);
  d.addEventListener('toggle', () => d.open && !box.childElementCount && box.append(...rows));
  return d;
};

// ---- 錯誤 ----
let errRoot = null;
let errShow = 'open';
const device = ua => (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '');
function errorSheet(g, reload) {
  const where = String(g.stack || '').split('\n').find(l => /\.m?js:\d+/.test(l))?.trim() || g.where || '';
  const kv = [['出現', `這週 ${g.week} 次，一共 ${g.n} 次`], ['第一次', when(g.first)], ['最近', when(g.last)], ['頁面', (g.pages || []).join('、') || '—'], ['裝置', [device(g.ua || ''), g.demo ? 'Showcase 示範' : ''].filter(Boolean).join('、') || '—'], ['位置', where || '—']];
  const btn = h('button', { type: 'button', class: `q-btn large block${g.solved ? '' : ' primary'}`, text: g.solved ? '移回待處理' : '處理好了' });
  const s = open({ title: `${appName(g.app)} 的錯誤`, body: [h('p', { class: 'a-code-line', text: g.message }), h('dl', { class: 'a-kv' }, kv.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])), g.stack ? h('details', { class: 'a-raw' }, [h('summary', { text: '完整內容' }), h('pre', { text: g.stack })]) : null, h('div', { class: 'ow-form' }, [btn, h('button', { type: 'button', class: 'q-btn large block', text: '複製給 Claude', onclick: () => copy(`${appName(g.app)}：${g.message}\n${g.stack || where}\nKit ${(g.kits || []).join('、') || '—'}\n頁面 ${(g.pages || []).join('、') || '—'}\n${g.ua || ''}`, '已複製，貼給 Claude 就好') })])] });
  btn.onclick = () =>
    busy(btn, async () => {
      try {
        await call('app-errors-set', { id: g.id, solved: !g.solved });
        forget('app-errors');
        s.close();
        toast(g.solved ? '已移回待處理' : '好了，再出現會重新列出來');
        reload();
      } catch (e) {
        toast(e.message);
      }
    });
}
export const errors = {
  id: 'errors',
  title: '錯誤',
  up: 'system',
  build(r) {
    (errRoot = r).append(wait(6));
  },
  async load() {
    const again = () => this.load();
    try {
      const [apps, srv] = await Promise.all([ask('app-errors'), ask('errors').catch(e => ({ failed: e }))]);
      const all = apps.groups || [];
      const list = h('div');
      const draw = () => {
        const rows = all.filter(g => (errShow === 'open' ? !g.solved : g.solved)).sort((a, b) => (b.back ? 1 : 0) - (a.back ? 1 : 0) || b.week - a.week);
        list.replaceChildren(rows.length ? card(rows.map(g => row({ lead: appIc(g.app), title: g.message, sub: [g.back ? '修好後又出現' : '', hasIcon(g.app) ? '' : appName(g.app), ago(g.last)].filter(Boolean).join(' · '), value: `${g.week} 次`, onTap: () => errorSheet(g, again) }))) : none('check', errShow === 'open' ? '沒有待處理的錯誤。' : '還沒有處理好的。'));
      };
      draw();
      const server = srv.failed ? [failed(srv.failed, again)] : [card([...workersOf(srv), ...routesOf(srv)].map(row))];
      errRoot.replaceChildren(
        sec('App', [segmented([{ id: 'open', label: '待處理', count: all.filter(g => !g.solved).length }, { id: 'done', label: '處理好的' }], { value: errShow, label: 'App 的錯誤', onChange: v => ((errShow = v), draw()) }), list], { note: '次數是這 7 天的。App 一出錯就會自己回報，同一種只列一次。' }),
        sec('伺服器', server, { note: '24 小時內失敗的請求。手機中途離開的不算。' })
      );
    } catch (e) {
      errRoot.replaceChildren(failed(e, again));
    }
  }
};

// ---- 用量 ----
const CF = { requests: 'Workers 請求', cpuMs: 'Workers CPU', kvRead: 'KV 讀取', kvWrite: 'KV 寫入', kvDelete: 'KV 刪除', kvList: 'KV 列出', kvBytes: 'KV 儲存', doRequests: 'Durable Objects 請求', doDuration: 'Durable Objects 時間', doBytes: 'Durable Objects 儲存', r2ClassA: 'R2 寫入', r2ClassB: 'R2 讀取', r2Bytes: 'R2 儲存', d1RowsRead: 'D1 讀取', d1RowsWritten: 'D1 寫入', d1Bytes: 'D1 儲存' };
const SKU = { maps: '地圖載入', autocomplete: '地點搜尋', details: '地點位置', detailsPro: '地點名稱', textSearch: '搜尋補充', routes: '路線規劃', matrix: '步行時間', bitePhotos: 'Bite 店家照片', biteSearch: 'Bite 找地方', drive: '公車車流' };
const pts = n => (n < 10 ? n.toFixed(2) : n.toFixed(1));
// Every amount that runs out: { of, name, share, said, more }.
function quotas(u, sys, mail) {
  const out = [];
  const g = sys?.guard;
  for (const [k, share] of Object.entries(g?.share || {})) if (Number.isFinite(share)) out.push({ of: 'cf', name: CF[k] || k, share, said: g.projected?.[k] && g.plan?.[k] && !/Bytes$/.test(k) ? `照這速度會到 ${pct(g.projected[k] / g.plan[k])}` : '' });
  const t = u?.tdx;
  if (t?.plan?.month) {
    const d = new Date(u.at + 8 * 3_600_000);
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    out.push({ of: 'tdx', name: 'TDX 點數', share: t.points / t.plan.month, said: `這個月 ${pts(t.points)} / ${t.plan.month} 點，照這速度會到 ${pts((t.points / d.getUTCDate()) * days)}` });
  }
  for (const [k, v] of Object.entries(u?.transit || {})) if (v.cap) out.push({ of: 'google', name: `Google ${SKU[k] || k}`, share: v.used / v.cap, said: `這個月 ${nf(v.used)} / ${nf(v.cap)} 次` });
  if (u?.weather?.cap) out.push({ of: 'google', name: 'Google 天氣', share: (u.weather.googleToday || 0) / u.weather.cap, said: `今天 ${nf(u.weather.googleToday)} / ${nf(u.weather.cap)} 次` });
  if (u?.aiDay?.capTwd) out.push({ of: 'ai', name: 'AI 花費', share: u.aiDay.twd / u.aiDay.capTwd, said: `今天 ${nt(u.aiDay.twd)} / ${nt(u.aiDay.capTwd)}`, onTap: () => go('ai') });
  for (const a of u?.ai || []) if (a.cap) out.push({ of: 'ai', name: plain(DEV[a.key]?.zh || a.key), share: a.days[6] / a.cap, said: `今天 ${nf(a.days[6])} / ${nf(a.cap)} 次`, onTap: () => go('ai') });
  if (mail?.counts) out.push({ of: 'mail', name: '寄信', share: mail.counts.dayN / mail.counts.dayMax, said: `今天 ${nf(mail.counts.dayN)} / ${nf(mail.counts.dayMax)} 封，這個月 ${nf(mail.counts.monthN)} / ${nf(mail.counts.monthMax)}` });
  return out.sort((a, b) => b.share - a.share);
}
const readQuotas = () => Promise.all([ask('usage'), ask('system'), ask('mail').catch(() => null)]).then(([u, sys, mail]) => ({ u, sys, list: quotas(u, sys, mail) }));
const quotaRow = q => h(q.onTap ? 'button' : 'div', { ...(q.onTap ? { type: 'button', onclick: q.onTap } : {}), class: 'ow-row a-quota' }, [h('span', { class: 'a-quota-h' }, [h('b', { text: q.name }), h('span', { text: pct(q.share), class: barTone(q.share) })]), bar(q.share), q.said ? h('small', { text: q.said }) : null]);
let useRoot = null;
export const usage = {
  id: 'usage',
  title: '用量',
  up: 'system',
  build(r) {
    (useRoot = r).append(wait(6));
  },
  async load() {
    try {
      const { sys, list } = await readQuotas();
      const g = sys.guard;
      const pace = sys.pace?.pace || 0;
      const full = list.filter(q => q.share >= 0.75);
      const most = list.slice(0, Math.max(5, full.length));
      const rest = list.slice(most.length);
      const PARTS = { cf: 'Cloudflare', google: 'Google', tdx: 'TDX', ai: 'AI', mail: '寄信' };
      useRoot.replaceChildren(
        h('p', { class: 'a-lead', text: g?.stopped ? `代理停著：${g.stopped.why || '免費額度快用完'}。下個週期會自己恢復。` : pace ? `省著用中（第 ${pace} 級）：資料更新得比平常慢，額度夠了會自己恢復。` : full.length ? `${full.length} 項用過四分之三了。` : '都還很夠。' }),
        sec('用最多的', card(most.map(quotaRow)), { note: 'Cloudflare 的免費額度每天早上 8 點重算，Google 和 TDX 每月 1 號。實際用到 60% 會自動放慢，90% 會先停，不會收費。' }),
        ...(rest.length ? [fold(`其他 ${rest.length} 項，都在 ${pct(Math.max(0.01, rest[0].share))} 以下`, Object.keys(PARTS).flatMap(k => rest.filter(q => q.of === k)).map(quotaRow))] : [])
      );
    } catch (e) {
      useRoot.replaceChildren(failed(e, () => this.load()));
    }
  }
};

// ---- 系統 ----
const probs = h('div');
const ways = h('div');
const fine = h('div');
const PART = { jobs: '排程', runs: '部署', workers: '伺服器', keys: '金鑰與連接' };
export const system = {
  id: 'system',
  title: '系統',
  build(root) {
    root.append(probs, ways, fine);
  },
  async load() {
    if (!probs.childElementCount) (probs.replaceChildren(wait(2)), ways.replaceChildren(wait(3)));
    const quiet = p => p.catch(() => null);
    const [list, sys, errs, runs, src, use, apps] = await Promise.all([needs().catch(e => ({ failed: e })), quiet(ask('system')), quiet(ask('errors')), deploys(), quiet(sourceRows()), quiet(readQuotas()), quiet(ask('app-errors'))]);
    if (list.failed) return void (probs.replaceChildren(failed(list.failed, () => this.load())), ways.replaceChildren(), fine.replaceChildren());
    const parts = { jobs: jobsOf(sys), runs: runsOf(runs), workers: workersOf(errs), keys: keysOf(sys) };
    // (What bears watching but nobody needs to act on: a job late, a source unsteady; the ones listed above aren't said twice.)
    const mine = list.filter(p => !p.quiet);
    const said = new Set(mine.map(p => p.title));
    const watch = Object.values(parts).flat().filter(x => (x.tone === 'warn' || x.tone === 'bad') && ![...said].some(t => t.includes(x.title)));
    probs.replaceChildren(
      ...(mine.length ? [sec('要處理的', h('ul', { class: 'a-probs' }, mine.map(problemRow)))] : [h('div', { class: 'a-fine' }, [dot('ok'), h('p', { text: '沒有要處理的。' })])]),
      ...(watch.length ? [sec('留意一下', card(watch.map(row)), { note: '通常會自己恢復，不用做什麼。' })] : [])
    );
    const wrong = src?.rows.filter(o => o.state === 'bad' || o.state === 'warn').length || 0;
    const openErrs = apps?.open || 0;
    const top = use?.list[0];
    ways.replaceChildren(card([
      row({ icon: 'swap', color: '#0e7490', title: '外部來源', sub: !src ? '讀不到' : wrong ? `${wrong} 個要注意` : `${src.rows.filter(o => o.state === 'ok').length} 個都正常`, onTap: () => go('sources') }),
      row({ icon: 'flag', color: '#b91c1c', title: '錯誤', sub: !apps ? '讀不到' : openErrs ? `${openErrs} 種待處理` : '沒有待處理的', onTap: () => go('errors') }),
      row({ icon: 'bars', color: '#6d28d9', title: '用量', sub: !top ? '讀不到' : `最高：${top.name} ${pct(top.share)}`, onTap: () => go('usage') })
    ]));
    const store = Object.entries(sys?.data?.folders || {});
    const docs = sys?.store && !sys.store.error ? Object.values(sys.store).reduce((n, v) => n + v, 0) : null;
    const counts = Object.entries(parts).map(([k, rows]) => [k, rows.filter(x => x.tone !== 'warn' && x.tone !== 'bad')]).filter(([, rows]) => rows.length);
    const n = counts.reduce((t, [, rows]) => t + rows.length, 0);
    fine.replaceChildren(
      sec(`${n} 個正常`, [
        ...counts.map(([k, rows]) => fold(`${PART[k]} ${rows.length}`, rows.map(row), dot('ok'))),
        ...(store.length || docs ? [fold('存了多少資料', [...(docs ? [row({ title: '資料庫', value: `${nf(docs)} 份` })] : []), ...store.sort((a, b) => b[1].bytes - a[1].bytes).map(([k, f]) => row({ title: k === '(top)' ? '最上層' : k, sub: f.newest ? `最新 ${ago(f.newest)}` : '', value: `${nf(f.files)} 個，${f.bytes >= 1e9 ? `${(f.bytes / 1e9).toFixed(1)} GB` : `${nf(f.bytes / 1e6)} MB`}` }))], dot('off'))] : [])
      ])
    );
  }
};
export const systemPages = [system, sources, errors, usage];
export { link };
