// ---- problems.mjs ----
// What's wrong, and what to do about each: the alert mails' own checks (mail-alerts.js, op `mail-check`),
// the family's failed deploys (GitHub's open API) and the apps' errors waiting. 今天 lists what needs Jay;
// 系統 adds what only bears watching and folds the rest. Each comes with its fix (fixOf): a tap away,
// never a word about where to go.
import { h, ask, call, forget, go, on, busy, toast, open, copy, ago, when, dot, noteText, sure, BRANDS } from './core.mjs';
import { JOBS, isLate, restsToday, errTone, realErrors, routeTone } from './ops-watch.mjs';
import { fillBalance, setNumber, tidySheet } from './settings.mjs';

// ---- Deploys: each repo's workflows, the latest run of each ----
const GH = 'https://api.github.com/repos/JayPengX/';
const REPOS = [['Orbit-Core', 'Orbit-Core'], ...Object.values(BRANDS).map(b => [b.repo, b.name]), ['Orbit-Showcase', 'Orbit Showcase']];
// (60 reads an hour without a key: a repo's kept three minutes, in the tab.)
async function gh(path) {
  const k = `orbit.admin.gh:${path}`;
  try {
    const c = JSON.parse(sessionStorage.getItem(k) || 'null');
    if (c && Date.now() - c.at < 180_000) return c.d;
  } catch {}
  const r = await fetch(GH + path, { signal: AbortSignal.timeout(8_000), cache: 'no-store' });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const d = ((await r.json()).workflow_runs || []).map(({ id, name, workflow_id, status, conclusion, created_at, updated_at, html_url }) => ({ id, name, workflow_id, status, conclusion, created_at, updated_at, html_url }));
  try {
    sessionStorage.setItem(k, JSON.stringify({ at: Date.now(), d }));
  } catch {}
  return d;
}
export const runTone = r => (r.status !== 'completed' ? 'run' : r.conclusion === 'success' ? 'ok' : r.conclusion === 'cancelled' || r.conclusion === 'skipped' ? 'off' : 'bad');
export const deploys = () =>
  Promise.all(
    REPOS.map(async ([repo, name]) => {
      try {
        const latest = new Map();
        // (A workflow quiet for 30 days is one that's gone: its last run isn't news.)
        for (const r of await gh(`${repo}/actions/runs?per_page=30`)) if (Date.now() - Date.parse(r.created_at) < 30 * 86_400_000 && !latest.has(r.workflow_id)) latest.set(r.workflow_id, r);
        return [...latest.values()].map(run => ({ repo, run, name: /^Deploy to Cloudflare$/i.test(run.name) ? name : `${name}：${run.name}` }));
      } catch {
        return [];
      }
    })
  ).then(all => all.flat());
const RETRY_WHY = { unset: '還沒設定 GitHub 的金鑰，請 Claude 看看。', token: 'GitHub 不接受這把金鑰（到期或權限不夠）。', missing: '這次執行太舊了，GitHub 上已經沒有。' };
async function retry(repo, run) {
  const r = await call('gh-run', { repo, run });
  if (!r.ok) throw new Error(RETRY_WHY[r.why] || `GitHub 沒有接受：${r.why}`);
  for (const k of Object.keys(sessionStorage)) if (k.startsWith(`orbit.admin.gh:${repo}/`)) sessionStorage.removeItem(k);
  toast('重新執行了，幾分鐘後看結果');
}

// ---- One problem: { id, tone, title, detail, fix: { label, run } | null } ----
const nameOf = p => p.id.slice(p.id.indexOf(':') + 1);
const FIX = {
  'ai-money': p => ({ label: '儲值後填餘額', run: () => fillBalance(nameOf(p)) }),
  'ai-day': () => ({ label: '調整上限', run: () => setNumber('aiMoneyDay') }),
  'ai-cap': p => ({ label: '調整上限', run: () => setNumber(nameOf(p)) }),
  'ai-model': () => ({ label: '看 AI', run: () => go('ai') }),
  tidy: () => ({ label: '看一下再整理', run: () => tidySheet() }),
  src: p => ({ label: '看這個來源', run: () => go('sources', nameOf(p)) }),
  err: () => ({ label: '看錯誤', run: () => go('errors') }),
  route: () => ({ label: '看錯誤', run: () => go('errors') }),
  guard: () => ({ label: '看用量', run: () => go('usage') }),
  tdx: () => ({ label: '看用量', run: () => go('usage') }),
  gh: () => ({ label: '打開 GitHub', run: () => window.open('https://github.com/settings/personal-access-tokens', '_blank', 'noopener') })
};
// (Nothing Jay can press: the whole of it copied, to hand to Claude.)
const hand = p => ({ label: '複製給 Claude', run: () => copy(`${p.title}\n${p.detail}${p.note ? `\n${p.note}` : ''}`, '已複製，貼給 Claude 就好') });
export const fixOf = p => p.fix || FIX[p.id.split(':')[0]]?.(p) || hand(p);

// What's wrong now, the worst first. `quiet`: an outside site down, which mends itself (nothing for Jay to do).
export async function needs() {
  const [mail, runs, errs, sys] = await Promise.all([ask('mail-check'), deploys(), ask('app-errors').catch(() => null), ask('system').catch(() => null)]);
  const out = (mail.issues || []).map(i => ({ ...i }));
  const beats = Array.isArray(sys?.beats) ? sys.beats : [];
  for (const p of out) {
    const b = p.id.startsWith('job:') && beats.find(x => x.job === nameOf(p));
    if (b?.note) p.note = noteText(b.note).slice(0, 300);
    if (p.id.startsWith('secrets:')) p.note = nameOf(p);
  }
  for (const { repo, run, name } of runs) if (runTone(run) === 'bad') out.push({ id: `run:${run.id}`, tone: 'bad', title: `${name} 沒有更新成功`, detail: `${ago(run.updated_at)}失敗，現在用的還是上一版。`, href: run.html_url, fix: { label: '重試', run: () => retry(repo, run.id) } });
  const open = (errs?.groups || []).filter(g => !g.solved && (g.back || g.week >= 20));
  if (open.length) out.push({ id: 'app-errors', tone: 'warn', title: open.length === 1 ? `有個 App 錯誤這週出現 ${open[0].week} 次` : `${open.length} 種 App 錯誤一直出現`, detail: open[0].message.slice(0, 120), fix: { label: '看錯誤', run: () => go('errors') } });
  return out.sort((a, b) => (a.tone === 'bad' ? 0 : 1) - (b.tone === 'bad' ? 0 : 1));
}
// A problem's card: what it is, and its fix.
export function problemRow(p) {
  const fix = fixOf(p);
  const btn = h('button', { type: 'button', class: 'q-btn small', text: fix.label });
  btn.onclick = () =>
    busy(btn, async () => {
      try {
        await fix.run();
      } catch (e) {
        toast(e.message);
      }
    });
  return h('li', { class: 'a-prob' }, [dot(p.tone), h('div', {}, [h('b', { text: p.title }), p.detail ? h('p', { text: p.detail }) : null, h('div', { class: 'a-prob-a' }, [btn, p.href ? h('a', { class: 'q-btn plain small', href: p.href, target: '_blank', rel: 'noopener', text: '看紀錄' }) : null])])]);
}

// ---- 系統's parts: each { id, name, icon, color, bad: [rows], ok: [rows] }, a row { tone, title, sub, value } ----
export function jobsOf(sys, now = Date.now()) {
  const beats = Array.isArray(sys?.beats) ? sys.beats : [];
  const known = Object.keys(JOBS);
  return beats
    .sort((a, b) => (known.indexOf(a.job) + 1 || 99) - (known.indexOf(b.job) + 1 || 99))
    .map(b => ({
      tone: !b.ok ? 'bad' : isLate(b, now) ? 'warn' : 'ok',
      title: (JOBS[b.job]?.[0] || b.job).replace(/^建置：/, ''),
      sub: `${restsToday(b, now) ? '今天休息 · ' : ''}${ago(b.at)}${b.ok ? '' : ` · 連續失敗 ${b.fails} 次`}`,
      value: b.ms >= 1000 ? `${(b.ms / 1000).toFixed(1)} 秒` : '',
      onTap: () =>
        open({
          title: (JOBS[b.job]?.[0] || b.job).replace(/^建置：/, ''),
          body: h('dl', { class: 'a-kv' }, [['上次跑', when(b.at)], ['結果', b.ok ? '成功' : `連續失敗 ${b.fails} 次`], ...(b.ok || !b.okAt ? [] : [['上次成功', when(b.okAt)]]), ['內容', noteText(b.note) || '—']].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))
        })
    }));
}
const SECRET_FOR = { ECO_TOKEN_SECRET: '登入', ECO_ADMIN_TOKEN: '管理面板', DATA_PUSH_SECRET: '寫入資料', ANTHROPIC_API_KEY: 'Claude', OPENAI_API_KEY: 'GPT', GEMINI_API_KEY: 'Gemini', GOOGLE_MAPS_KEY: 'Google 地圖', GOOGLE_MAPS_BROWSER_KEY: 'Google 地圖（瀏覽器）', GOOGLE_WEATHER_KEY: 'Google 天氣', CWA_KEY: '氣象署', MOENV_KEY: '環境部', TDX_CLIENT_ID: 'TDX', TDX_CLIENT_SECRET: 'TDX', GH_ACTIONS_TOKEN: 'GitHub', RESEND_API_KEY: '寄信（Resend）' };
const BIND_FOR = { STORE: '資料庫', DATA: '檔案', RATE_LIMIT_KV: '快取', F1_LOG: 'F1 圈速', RELAY: '台灣中繼', GUARD: '帳單保護', MAIL: '寄信', DOOR: '入場' };
export const keysOf = sys =>
  [...Object.entries(sys?.secrets || {}).map(([k, v]) => [k, v, SECRET_FOR[k]]), ...Object.entries(sys?.bindings || {}).map(([k, v]) => [k, v, BIND_FOR[k]])]
    // (Firebase's key retired 12-06: gone is right.)
    .filter(([k]) => k !== 'FIREBASE_PRIVATE_KEY')
    .map(([k, v, what]) => ({ tone: v ? 'ok' : 'bad', title: what || k, sub: k, value: v ? '' : '沒設定' }));
export const runsOf = runs => runs.map(({ name, run }) => ({ tone: runTone(run), title: name, sub: `${ago(run.updated_at)}${runTone(run) === 'run' ? ' · 進行中' : runTone(run) === 'off' ? ' · 取消' : ''}`, value: '', onTap: () => window.open(run.html_url, '_blank', 'noopener') }));
const STATUS_ZH = { scriptThrewException: '程式出錯', exceededResources: '超過資源上限', exceededCpu: '超過 CPU', exceededMemory: '超過記憶體', internalError: 'Cloudflare 內部錯誤' };
const WORKER_ZH = { 'orbit-workers-proxy': '資料代理', 'orbit-site': '網站', 'orbit-guard': '帳單保護', 'orbit-relay': '台灣中繼', 'orbit-admin': '管理面板', 'orbit-mail': '信箱' };
export const workersOf = errs =>
  Object.entries(errs?.workers?.workers || {})
    .sort((a, b) => b[1].errors - a[1].errors)
    .map(([k, w]) => ({ tone: { bad: 'bad', slow: 'warn' }[errTone(w)] || 'ok', title: WORKER_ZH[k] || k, sub: Object.entries(w.by || {}).filter(([st]) => STATUS_ZH[st]).map(([st, n]) => `${STATUS_ZH[st]} ${n.toLocaleString()}`).join(' · ') || '24 小時沒有錯誤', value: realErrors(w) ? `${realErrors(w).toLocaleString()} / ${w.requests.toLocaleString()}` : '' }));
export const routesOf = errs =>
  Object.entries(errs?.routes || {})
    .sort((a, b) => b[1].today - a[1].today || b[1].yesterday - a[1].yesterday)
    .map(([r, n]) => ({ tone: { bad: 'bad', slow: 'warn' }[routeTone(n)] || 'ok', title: r, sub: `昨天 ${n.yesterday} 次`, value: `今天 ${n.today}` }));
export const refreshAll = () => (forget(), on.reload());
export { sure };
