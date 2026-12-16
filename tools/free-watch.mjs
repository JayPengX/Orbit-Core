// The free plans' watch (free-watch.yml, every 3 hours; by hand any time):
// everything Orbit runs on, as a phone reaches it, and every allowance
// against its free amount. From 2026-11-13 Orbit pays only for its domain:
// Cloudflare's Free plan (Workers, KV, D1, R2, Durable Objects: the guard's
// shares of a day), Google's free months (the proxy's caps) and TDX's free
// points. The run never fails (Jay 11-24: "never do that again … we already
// have email send by our server"): what's wrong goes to the proxy
// (/ops?check=watch-report), and its alert mail (mail-alerts.js, the
// one mail Jay gets) says it with the rest. What the proxy already mails
// (Cloudflare's shares, a cron job failing, an AI cap) and what stops itself
// (Google's caps, at 90% of each free month) is a note here.
//   node tools/free-watch.mjs            (DATA_PUSH_SECRET: the cron jobs' health too)
const DOMAIN = 'jaypengx.com';
const SITE = `https://orbit.${DOMAIN}`;
const API = `https://api.${DOMAIN}`;
export const WARN = 0.75;
const SLUGS = ['sports', 'transit', 'weather', 'class', 'money', 'news', 'words', 'beats', 'law', 'securities', 'app'];

const problems = [];
const notes = [];
// A finding as the alert mail says it (Jay 12-10: "always a bunch english text more like code I
// can't read"): a short Chinese title, then what happened and what to do, in plain words; the
// technical detail goes to the run's log only. Findings with the same title are one item in the mail.
const bad = (title, said, log = '') => (problems.push(`${title}：${said}`), log && notes.push(`${title}: ${log}`));
// Each app by the name Jay knows it (kit/brand.mjs's keys: match is Sports, stock is Securities).
const APP = { match: 'Sports', sports: 'Sports', transit: 'Transit', weather: 'Weather', orbit: 'Class', class: 'Class', money: 'Money', news: 'News', vocab: 'Words', words: 'Words', beats: 'Beats', law: 'Law', stock: 'Securities', securities: 'Securities', app: 'Orbit' };
const KIND = { rain: '降雨', brief: '每日天氣', start: '開賽', end: '終場', price: '到價', bus: '公車到站', news: '學校公告', class: '上課', exam: '考試' };

async function get(url, { origin = false, json = false, secret = '' } = {}) {
  const headers = { 'User-Agent': 'Orbit free-watch (GitHub Actions)' };
  if (origin) headers.Origin = SITE;
  if (secret) headers.Authorization = `Bearer ${secret}`;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(25_000), method: secret ? 'POST' : 'GET' });
      const text = await r.text();
      if (!r.ok) {
        if (i) return { status: r.status, text };
        continue;
      }
      return { status: r.status, text, body: json ? JSON.parse(text) : null };
    } catch (e) {
      if (i) return { status: 0, text: e.message };
    }
  }
}

// Pages and routes, as a phone asks them.
async function smoke() {
  const checks = [
    [`${SITE}/`, 'Orbit 首頁'],
    ...SLUGS.map(s => [`${SITE}/${s}/`, `${APP[s]} 的網頁`]),
    [`https://${DOMAIN}/showcase/`, '展示網站'],
    [`${SITE}/Orbit-Core/kit/version.json`, '所有 App 共用的程式', { json: true }],
    [`${API}/config`, '所有 App 的設定', { json: true }],
    [`${API}/data/sports/bounds.json`, 'Sports 的資料', { json: true }],
    [`${API}/data/news/index.json`, 'News 的資料', { json: true }],
    [`${API}/data/where.json`, 'Transit 的資料', { json: true }],
    [`${API}/sports-today?day=${new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)}`, 'Sports 今天的賽程', { origin: true, json: true }],
    [`${API}/law-live`, 'Law 的即時資料', { origin: true, json: true }],
    [`${API}/transit/status?google=1`, 'Transit 的狀態', { json: true }],
    [`${SITE}/law/data/index.json`, 'Law 的法規資料', { json: true }],
    [`${SITE}/law/data/_packs.json`, 'Law 的法規資料包', { json: true }]
  ];
  const got = await Promise.all(checks.map(([url, , o]) => get(url, o).catch(e => ({ status: 0, text: e.message }))));
  checks.forEach(([url, name], i) => {
    const r = got[i];
    if (!r || r.status < 200 || r.status >= 300) bad(`${name}打不開`, `用的人會看到空白或「讀不到」。常常是暫時的；連續幾次都這樣，請 Claude 看看。`, `${r?.status || 'no answer'} ${String(r?.text || '').slice(0, 160)} (${url})`);
  });
  return got;
}

// The guard's shares of today's free amounts (guard.js FREE_PLAN), as it last read the bill.
async function allowances(transitStatus) {
  const g = await get(`${API}/guard`, { json: true });
  if (!g?.body) return bad('帳單保護沒回應', '看不到 Cloudflare 今天用了多少。它沒在看，免費額度用完前就沒人把代理停下來。', `no answer (${g?.status})`);
  const s = g.body;
  if (s.error) bad('帳單保護讀不到用量', 'Cloudflare 沒把今天的用量給它，通常幾小時內會自己恢復。', s.error);
  if (s.stopped) bad('代理已停（帳單保護）', '免費額度快用完，所有 App 暫時讀不到資料，到下個週期（台灣早上 8 點）自動恢復。', JSON.stringify(s.stopped).slice(0, 120));
  // (The guard reads the bill each 5 minutes and keeps it hourly when nothing changed: KV's 1,000 writes a day.)
  if (Date.now() - (s.at || 0) > 75 * 60_000) bad('帳單保護停了', `已經 ${Math.round((Date.now() - (s.at || 0)) / 60_000)} 分鐘沒看 Cloudflare 的用量。`);
  const shares = Object.entries(s.share || {}).sort((a, b) => b[1] - a[1]);
  // (A share of the day so far: projected to the day's end from how much of it has passed.)
  const day = s.period ? Math.min(1, Math.max(0.05, ((s.at || Date.now()) - s.period.start) / (s.period.end - s.period.start))) : 1;
  for (const [k, v] of shares) {
    const end = v / day;
    if (v >= WARN) notes.push(`high: Cloudflare ${k}: ${Math.round(v * 100)}% of today's free amount used`);
    else if (end >= 1) notes.push(`Cloudflare ${k}: ${Math.round(v * 100)}% used, heading for ${Math.round(end * 100)}% by the day's end`);
  }
  notes.push(`Cloudflare (today so far): ${shares.slice(0, 6).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`).join(', ')}`);
  // Google's free months, by the proxy's own caps (90% of each), and TDX's points.
  const t = transitStatus?.body;
  if (t?.used && t?.caps) {
    const rows = Object.entries(t.caps).map(([k, cap]) => [k, (t.used[k] || 0) / cap]).sort((a, b) => b[1] - a[1]);
    // (Translation's characters and Weather's calls, each against its own cap under the free month.)
    for (const [k, g] of Object.entries(t.google || {})) if (g?.cap) rows.push([k, (g.used || 0) / g.cap]);
    if (t.google?.error) bad('Google 用量讀不到', '看不到翻譯和天氣用了多少 Google 的免費額度（快用完時會自己停，不會多收錢）。', t.google.error);
    rows.sort((a, b) => b[1] - a[1]);
    for (const [k, v] of rows) if (v >= WARN) notes.push(`high: Google ${k}: ${Math.round(v * 100)}% of this month's cap`);
    notes.push(`Google (this month, of each cap under the free amount): ${rows.slice(0, 6).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(', ')}`);
  }
}

// The cron jobs (ops.js beats): one failing again and again, with why (R2 switched off, a source gone…).
async function beats() {
  const secret = process.env.DATA_PUSH_SECRET;
  if (!secret) return notes.push('cron jobs: not checked (no DATA_PUSH_SECRET)');
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=system`, { json: true, secret });
  if (!r?.body) return bad('排程狀態讀不到', '代理沒回答排程跑得怎樣，這次沒檢查到。', `${r?.status} ${String(r?.text || '').slice(0, 120)}`);
  const failing = (r.body.beats || []).filter(b => !b.ok && (b.fails || 0) >= 3);
  for (const b of failing) notes.push(`failing: cron ${b.job}: failed ${b.fails} times in a row; last good ${b.okAt ? new Date(b.okAt).toISOString() : 'never'}: ${String(b.note || '').slice(0, 200)}`);
  notes.push(`cron jobs: ${(r.body.beats || []).length} watched, ${failing.length} failing`);
  // (GitHub's token for the schedules, github-keep.js: Jay is mailed 21 days before it ends.)
  const gh = r.body.github;
  notes.push(`GH_ACTIONS_TOKEN: ${!gh ? 'not seen yet' : gh.bad ? `refused (${gh.bad})` : gh.tokenEnds ? `ends ${new Date(gh.tokenEnds).toISOString().slice(0, 10)}` : 'no end date'}`);
}

// The AI makers' money (Jay pays for these, 11-14): each balance typed less
// the calls since, warned a week before it runs out or at a quarter left; and
// today's calls against each maker's day cap (gemini-use.js PROVIDER_DAY).
// Google's spend by our log is counted GOOGLE_BILLED times over: 11-14 its
// bill was about 25 times what its replies' own token counts came to.
export const GOOGLE_BILLED = 25;
// A low balance is a note, never a failed run (GitHub mails each one; Jay
// 11-15: "stop me from getting this email"): a maker running out only falls
// to its backup, and the admin panel shows each balance.
// Every account's data sealed (docs/PRIVACY.md); one left plain is a failed run.
async function vault() {
  const secret = process.env.DATA_PUSH_SECRET;
  if (!secret) return notes.push('vault: not checked (no DATA_PUSH_SECRET)');
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=vault&now=1`, { json: true, secret });
  if (r?.body?.accounts == null) return bad('加密檢查讀不到', '這次沒檢查到每個帳號的資料是不是都鎖著。', `${r?.status} ${String(r?.text || '').slice(0, 120)}`);
  const { accounts, sealed, escrow, swept } = r.body;
  notes.push(`vault: ${sealed} of ${accounts} accounts sealed, ${escrow} openable by their devices${swept?.accounts ? ` (${swept.accounts} just now)` : ''}`);
  if (sealed < accounts) bad('有帳號的資料沒加密', `${accounts - sealed} 個帳號的資料還沒鎖起來。請 Claude 看看。`);
  if (escrow < accounts) notes.push(`vault: ${accounts - escrow} account(s) waiting for a device that holds the key (op vault-escrow)`);
}
// Notices over 5 minutes late, or due and dropped unsent, in the last day (push.js noticeLog):
// each said with when it was due and sent and how many of the Runner's runs looked at it.
async function notices() {
  const secret = process.env.DATA_PUSH_SECRET;
  if (!secret) return;
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=notices`, { json: true, secret });
  if (!r?.body?.late) return notes.push(`notices: not checked (${r?.status})`);
  const tw = ms => new Date(ms + 8 * 3_600_000).toISOString().slice(5, 16).replace('T', ' ');
  const what = x => `${APP[x.app] || x.app} 的${KIND[x.kind] || ''}通知`;
  for (const x of r.body.late)
    if (x.dropped) bad('通知沒送出', `${what(x)}（${tw(x.due)} 該送）沒送：手機後來給的通知清單裡沒有它了。`, `${x.app} ${x.kind} ${x.tag}`);
    else if (x.kind === 'end' && !x.ended) bad('終場時間待確認', `${what(x)}於 ${tw(x.at)} 送出，預估時間為 ${tw(x.due)}。資料來源未提供終場時間，無法確認延遲多久。`, `${x.app} ${x.kind} ${x.tag}`);
    else bad('通知晚送', `${what(x)}晚了 ${Math.round((x.by ?? x.at - x.due) / 60_000)} 分鐘（${tw(x.at)} 才送）。偶爾一次沒關係；天天都有，請 Claude 看看。`, `${x.app} ${x.kind} ${x.tag}, due ${tw(x.due)}${x.runs != null ? `, ${x.runs} runs looked since ${tw(x.since)}` : ''}`);
  notes.push(`notices: ${r.body.late.length} late or dropped in the last day`);
}
// (TRACE=1, a run by hand: each account's documents and kept versions, no content: ops trace.)
async function trace() {
  if (!process.env.TRACE || !process.env.DATA_PUSH_SECRET) return;
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=trace&hours=${process.env.TRACE}`, { json: true, secret: process.env.DATA_PUSH_SECRET });
  if (!r?.body || typeof r.body !== 'object') return console.log('trace:', r?.status, String(r?.text || '').slice(0, 200));
  for (const [ref, a] of Object.entries(r.body)) {
    console.log(`== ${ref} created ${a.created} vault ${JSON.stringify(a.vault)} settings ${a.settings.join(',')} entries ${a.entries} passkeys ${a.passkeys}`);
    console.log(`   apps ${JSON.stringify(a.apps)} live ${JSON.stringify(a.live)}`);
    for (const d of a.docs) console.log(`   now  ${d.join(' ')}`);
    for (const k of a.kept) console.log(`   kept ${k.join(' ')}`);
  }
}
// (REKEY=<account>[:go], a run by hand: ops rekey, eco.js rekeyAccount.)
async function rekey() {
  if (!process.env.REKEY || !process.env.DATA_PUSH_SECRET) return;
  // (<acct>[:plain][:go]: plain puts back the last open versions, eco.js restorePlain.)
  const [acct, ...flags] = process.env.REKEY.split(':');
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=rekey&acct=${encodeURIComponent(acct)}${flags.includes('plain') ? '&plain=1' : ''}${flags.includes('go') ? '&go=1' : ''}`, { json: true, secret: process.env.DATA_PUSH_SECRET });
  console.log('rekey', JSON.stringify(r?.body ?? r?.text));
}
async function aiMoney() {
  const secret = process.env.DATA_PUSH_SECRET;
  if (!secret) return notes.push('AI money: not checked (no DATA_PUSH_SECRET)');
  const r = await get(`https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=ai-money`, { json: true, secret });
  if (!r?.body?.money) return bad(`ops ai-money: ${r?.status} ${String(r?.text || '').slice(0, 120)}`);
  const rate = r.body.rate || 32;
  const said = [];
  for (const [prov, m] of Object.entries(r.body.money)) {
    if (!m.typed) {
      said.push(`${prov} no balance typed`);
      continue;
    }
    const x = prov === 'google' ? GOOGLE_BILLED : 1;
    const left = m.base - m.spent * x, perDay = m.perDay * x;
    const days = perDay > 0 ? Math.floor(left / perDay) : null;
    said.push(`${prov} NT$${Math.round(left * rate)} left${days != null ? `, ~${days} days` : ''}`);
    if (left <= m.base * 0.25 || (days != null && days <= 7)) notes.push(`low: AI ${prov}: about NT$${Math.max(0, Math.round(left * rate))} left${days != null ? ` (about ${days} days at this week's rate)` : ''}: top it up, or it falls to its backup`);
  }
  for (const [prov, t] of Object.entries(r.body.today || {})) if (t.n != null && t.cap && t.n >= t.cap * 0.8) notes.push(`high: AI ${prov}: ${t.n} of ${t.cap} calls today (its day cap)`);
  notes.push(`AI money: ${said.join(', ')}; today ${Object.entries(r.body.today || {}).map(([p, t]) => `${p} ${t.n}/${t.cap}`).join(', ')}`);
}

// Cloudflare's tokens' end dates: the deploys' (CLOUDFLARE_API_TOKEN: every
// app's site, Law's data, the Showcase's demos) and the guard's (CF_GUARD_TOKEN).
// One ending within 21 days, or refused, is mailed by the proxy; a
// token with no end date is fine for good. A new one: Cloudflare › My Profile ›
// API Tokens, the same rights, typed into GitHub (Orbit-Core › Settings › Secrets).
const TOKEN_DAYS = 21;
const TOKEN_USE = { CLOUDFLARE_API_TOKEN: '發布 App 和網站', CF_GUARD_TOKEN: '帳單保護讀用量' };
function tokenSay(name, verify, now = Date.now()) {
  const r = verify?.result;
  const use = TOKEN_USE[name] || name;
  if (!verify?.success || r?.status !== 'active') return { bad: ['Cloudflare 金鑰失效', `${use}用的金鑰被 Cloudflare 拒絕了，之後的更新會發布失敗。到 Cloudflare › My Profile › API Tokens 做一把一樣權限的新金鑰，貼到 GitHub 的 Orbit-Core › Settings › Secrets（${name}）。`, verify?.errors?.[0]?.message || r?.status || 'no answer'] };
  if (!r.expires_on) return { note: `${name}: no end date` };
  const days = Math.floor((Date.parse(r.expires_on) - now) / 86_400_000);
  return days < TOKEN_DAYS ? { bad: ['Cloudflare 金鑰快到期', `${use}用的金鑰 ${days} 天後（${r.expires_on.slice(0, 10)}）到期。到期前到 Cloudflare 做一把新的，貼到 GitHub 的 Orbit-Core › Settings › Secrets（${name}）。`] } : { note: `${name}: ends ${r.expires_on.slice(0, 10)}` };
}
async function cfTokens() {
  const api = 'https://api.cloudflare.com/client/v4';
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CF_GUARD_TOKEN']) {
    const token = process.env[name];
    if (!token) continue;
    const ask = path => fetch(`${api}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).then(r => r.json()).catch(() => null);
    // (A user's token answers here; an account's at its account's own.)
    let v = await ask('/user/tokens/verify');
    if (!v?.success) {
      const acct = (await ask('/accounts'))?.result?.[0]?.id;
      const w = acct ? await ask(`/accounts/${acct}/tokens/verify`) : null;
      // (Neither answering is no verdict: a deploy that fails says it plainly.)
      if (!w) {
        notes.push(`${name}: end date not checked (Cloudflare didn't say)`);
        continue;
      }
      v = w;
    }
    const said = tokenSay(name, v);
    if (said.bad) bad(...said.bad);
    else notes.push(said.note);
  }
}

// The showcase's demos (Jay 11-30): its hourly look records each again once its app moves on;
// one whose recording has failed a whole day plays an older copy (Sports, 11-26 to 11-30: its
// first screen changed under the tour's taps). The deploy keeps since when, in heads.json.
function demoIssues(heads, now = Date.now()) {
  const twTime = at => new Date(Date.parse(at) + 8 * 3_600_000).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ');
  return Object.entries(heads?.failing || {})
    .filter(([, at]) => now - Date.parse(at) > 24 * 3_600_000)
    .map(([id, at]) => [`展示網站的 ${APP[id] || id} 示範沒更新`, `從 ${twTime(at)} 起每小時重錄都失敗，網站放的是那之前的舊版本。多半是 App 改了，導覽的某一步對不上：請 Claude 修。`]);
}
async function demos() {
  const r = await get(`https://${DOMAIN}/showcase/demo/_demo/heads.json`, { json: true });
  if (r?.body) demoIssues(r.body).forEach(([title, said]) => bad(title, said));
}

const got = await smoke();
await allowances(got.find(r => r?.body?.caps));
await beats();
await aiMoney();
await vault();
await notices();
await trace();
await rekey();
await cfTokens();
await demos();

const out = [`# Orbit on the free plans: ${problems.length ? `${problems.length} problem${problems.length > 1 ? 's' : ''}` : 'all well'}`, '', ...problems.map(p => `- ❌ ${p}`), ...(problems.length ? [''] : []), ...notes.map(n => `- ${n}`)].join('\n');
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
// (Told to the proxy, every run, an empty list too: what's fixed drops out of its next mail.)
if (process.env.DATA_PUSH_SECRET) {
  const r = await fetch('https://orbit-workers-proxy.pengzjay.workers.dev/ops?check=watch-report', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.DATA_PUSH_SECRET}`, 'Content-Type': 'application/json', 'User-Agent': 'Orbit free-watch (GitHub Actions)' },
    body: JSON.stringify({ problems }),
    signal: AbortSignal.timeout(20_000)
  }).catch(e => ({ status: 0, statusText: e.message }));
  console.log(`told the proxy: ${r.status} ${r.statusText || ''}`);
}
