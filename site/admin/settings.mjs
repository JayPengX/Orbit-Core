// ---- settings.mjs ----
// 設定: what Jay sets, each a line that opens on its own sheet; its two pages, AI (the money left, the day's
// limit, everyone's points, each AI on or off, where it went) and 備份與復原. The sheets other pages open
// from a problem too: fillBalance, setNumber, tidySheet; an account's AI points use ruleFields.
import { h, site, ask, call, forget, go, on, busy, sure, toast, form, open, field, sec, card, row, bar, wait, none, failed, toggle, segmented, ago, day, when, nf, nt, kb, appName, appIc, ic, dot, DOMAIN, barTone, copy } from './core.mjs';
import { DEV } from '#kit/devconfig.mjs';

const plain = s => s.replace(/（.*）/, '');

// ---- One number of the settings (kit/brand.mjs DEV) ----
export async function setNumber(key) {
  const d = DEV[key];
  const now = (await ask('config'))[key];
  const input = h('input', { class: 'q-field a-num', type: 'number', inputmode: 'numeric', min: String(d.min), max: String(d.max), step: '1', required: '', 'aria-label': d.zh });
  input.value = now;
  form({
    title: plain(d.zh),
    body: [h('div', { class: 'a-numline' }, d.unit === 'NT$' ? [h('span', { text: d.unit }), input] : [input, h('span', { text: d.unit })]), h('p', { class: 'a-note', text: d.note || '' }), h('p', { class: 'a-note', text: d.unit === 'NT$' ? `原本是 NT$${nf(d.def)}，最多 NT$${nf(d.max)}。` : `原本是 ${nf(d.def)} ${d.unit}，最多 ${nf(d.max)}。` })],
    run: async () => {
      const v = Number(input.value);
      if (input.value === '' || !(v >= d.min && v <= d.max)) throw new Error(`${nf(d.min)} 到 ${nf(d.max)} 之間。`);
      await call('config-set', { config: { [key]: v } });
      again('config', 'usage', 'ai', 'ai-allow', 'mail-check');
      return '已儲存';
    }
  });
}
// What was read before is old now: read again where the page stands.
const again = (...ops) => (forget(...ops), on.reload());

// ---- A maker's balance, as its own page shows it (Gemini's page: NT$ only) ----
const PROV = { anthropic: ['Claude', 'https://platform.claude.com/settings/billing'], openai: ['GPT', 'https://platform.openai.com/settings/organization/billing/overview'], google: ['Gemini', 'https://aistudio.google.com/billing'] };
export function fillBalance(p) {
  const [name, page] = PROV[p];
  const twd = p === 'google';
  const input = h('input', { class: 'q-field a-num', type: 'number', min: '0', step: 'any', inputmode: 'decimal', required: '', 'aria-label': `${name} 的餘額` });
  form({
    title: `${name} 的餘額`,
    body: [h('p', { class: 'a-lead' }, [h('span', { text: `到 ${name} 的付款頁看現在剩多少，填在這裡，之後的花費會自動扣掉。` }), h('a', { href: page, target: '_blank', rel: 'noopener', text: '打開付款頁' })]), h('div', { class: 'a-numline' }, [h('span', { text: twd ? 'NT$' : 'US$' }), input])],
    run: async () => {
      const v = Number(input.value);
      if (input.value === '' || !(v >= 0)) throw new Error('填現在的餘額。');
      await call('ai-set', twd ? { provider: p, twd: v } : { provider: p, usd: v });
      again('ai', 'mail-check', 'ai-allow');
      return '已儲存';
    }
  });
}

// ---- 資料整理 (eco-admin.js tidyNightly): what last night did, what's waiting, one button ----
const TIDY = [['gone', '已經沒有帳戶的 App 資料', '份'], ['ended', '過期的代碼、分享和索引', '份'], ['retired', '舊功能留下的資料', '份'], ['pushes', '已刪帳戶的通知訂閱', '個'], ['wallets', '帳戶裡的舊紀錄和舊設定', '個帳戶'], ['broken', '讀不出來的帳戶', '個']];
const tidyCount = k => Object.values(k || {}).reduce((n, v) => n + (v || 0), 0);
export async function tidySheet() {
  const box = h('div', { class: 'ow-form' }, [wait(3)]);
  const s = open({ title: '資料整理', body: box });
  try {
    const scan = await ask('scan', {}, 5_000);
    const rows = TIDY.filter(([k]) => scan.kinds?.[k]);
    if (!rows.length) return void box.replaceChildren(none('check', '很乾淨，沒有要整理的。'));
    const go = h('button', { type: 'button', class: 'q-btn primary large block', text: '現在整理' });
    const err = h('p', { class: 'ow-err', role: 'alert' });
    go.onclick = () =>
      busy(go, async () => {
        if (scan.stop && !(await sure({ title: '還是要整理？', body: `昨晚停下來是因為：${scan.stop}。`, ok: '整理', danger: true }))) return;
        try {
          for (let i = 0, r = {}; i < 20 && !r.done; i++) {
            r = await call('clean');
            go.textContent = r.done ? '好了' : `還剩 ${nf(r.left)}…`;
          }
          s.close();
          toast('整理好了');
          again('scan', 'mail-check');
        } catch (e) {
          err.textContent = e.message;
        }
      });
    box.replaceChildren(...[scan.stop ? h('p', { class: 'a-lead', text: `昨晚沒有自動跑：${scan.stop}。看看下面對不對，沒問題就整理。` }) : null, card(rows.map(([k, name, unit]) => row({ title: name, value: `${nf(scan.kinds[k])} ${unit}` }))), h('p', { class: 'a-note', text: '帳戶和 App 的資料刪掉後，30 天內都能在「備份與復原」找回。' }), err, go].filter(Boolean));
  } catch (e) {
    box.replaceChildren(failed(e, () => (s.close(), tidySheet())));
  }
}

// ---- AI points: a rule { n (null: no limit), per, until } or `auto` (by the AI money left) ----
const PER = { day: '每天', month: '每月', total: '總共' };
const twDate = ms => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10);
export const ruleText = r => (!r ? '' : `${r.auto ? '每天 100 點' : r.n == null ? '不限' : r.n === 0 ? '沒有' : `${PER[r.per] || '每天'} ${nf(r.n)} 點`}${r.until ? `，到 ${day(r.until)}` : ''}`);
// The fields for one: how many, how often, until when. read() → the rule.
export function ruleFields(r) {
  let per = r?.per || 'day';
  const n = h('input', { class: 'q-field', type: 'number', min: '0', max: '100000', inputmode: 'numeric', placeholder: r?.auto ? '100' : '不限' });
  const until = h('input', { class: 'q-field', type: 'date' });
  n.value = r?.auto ? '' : (r?.n ?? '');
  until.value = r?.until ? twDate(r.until) : '';
  return {
    nodes: [segmented(Object.entries(PER).map(([id, label]) => ({ id, label })), { value: per, label: '多久算一次', onChange: v => (per = v) }), field('點數', n, r?.auto ? '空白就是每天 100 點。' : '空白是不限，0 是不給。'), field('到哪一天', until, '空白就一直有效。')],
    // (An `auto` rule stays auto unless a number is typed.)
    read: () => ({ ...(r?.auto && n.value === '' ? { auto: true } : {}), n: n.value === '' ? null : Number(n.value), per, until: until.value ? Date.parse(`${until.value}T23:59:59+08:00`) : 0 })
  };
}
function everyone(alw) {
  const rule = alw.all && !(alw.all.until && alw.all.until <= Date.now()) ? alw.all : null;
  const f = ruleFields(rule || alw.default);
  const t = alw.today;
  const also = h('input', { type: 'checkbox' });
  const s = form({
    title: '每個帳戶的點數',
    body: [
      h('p', { class: 'a-lead', text: rule ? `現在：${ruleText(rule)}。` : t?.points ? '現在：每天 100 點。一點能做多少，看 AI 餘額。' : 'AI 餘額用完了，現在每個人都沒有點數。' }),
      ...f.nodes,
      alw.own ? h('label', { class: 'ow-row a-pick a-boxed' }, [h('span', { class: 'ow-row-t' }, [h('b', { text: `也換掉 ${alw.own} 個帳戶自己的點數` })]), also]) : null,
      h('p', { class: 'a-note', text: `${t?.points ? `今天：快的問答 ${t.price.quick} 點，看照片 ${t.price.photo} 點，問法律和升學顧問 ${t.price.deep} 點。` : ''}自己填點數的話，固定是 1、3、25 點。要驗證過信箱才有。` })
    ].filter(Boolean),
    run: async () => {
      const next = f.read();
      await call('ai-allow-set', { rule: next.auto ? null : next });
      if (also.checked) await call('ai-grant-all', { rule: null });
      again('ai-allow', 'wallets', 'wallet');
      return '已儲存';
    },
    extra: rule ? [h('button', { type: 'button', class: 'q-btn plain large block', text: '改回每天 100 點', onclick: async () => { try { await call('ai-allow-set', { rule: null }); s.close(); again('ai-allow'); } catch (e) { toast(e.message); } } })] : []
  });
}

// ---- AI ----
const FEATURE = { 'law-chat': '問法律', 'law-ask': '白話解釋', 'law-doc-read': '附上文件', 'money-read': '拍照記帳', 'money-sort': '幫我分', gemini: '課表照片匯入', 'nl-edit': '課表 AI 修改', 'money-say': '用說的記帳', 'money-ask': '問我的帳', 'words-check': '檢查我的句子', 'words-photo': '拍一頁變單字卡', 'words-chat': '用新字聊天', 'class-news': '學校公告', 'law-weekly': '法案週報', 'sec-filing': '重大訊息白話', 'news-edit': '新聞編輯', 'showcase-ask': '問 Orbit（Showcase）', 'mail-write': '信箱 AI', 'apply-grade': '非選擇題批改', 'apply-ask': '升學顧問' };
// (Calls of ours, never a person's: the checks, ops ai-try's examples (`x~try`), the model comparisons.)
const OURS = f => f === 'check' || f === 'compare' || f === 'ai-try' || /~try$/.test(f);
const each = x => (x < 0.01 ? '不到 NT$0.01' : x < 1 ? `NT$${x.toFixed(2)}` : nt(x));
let aiRoot = null;
const switchRow = (key, on) => {
  const d = DEV[key];
  const sw = toggle({ checked: on, label: d.zh, onChange: v => call('config-set', { config: { [key]: v } }).then(() => (forget('config', 'usage', 'ai'), toast(v ? `${plain(d.zh)}：打開了` : `${plain(d.zh)}：關掉了`)), e => (toast(e.message), sw.setAttribute('aria-checked', String(!v)))) });
  return h('div', { class: 'ow-row' }, [h('span', { class: 'ow-row-t' }, [h('b', { text: plain(d.zh) }), h('small', { text: d.note || /（(.*)）/.exec(d.zh)?.[1] || '' })]), sw]);
};
export const ai = {
  id: 'ai',
  title: 'AI',
  up: 'settings',
  build(r) {
    (aiRoot = r).append(wait(6));
  },
  async load() {
    try {
      const [a, alw, dev] = await Promise.all([ask('ai'), ask('ai-allow'), ask('config')]);
      const rate = a.rate || 32;
      const d = a.day;
      const share = d?.capTwd ? d.twd / d.capTwd : 0;
      const month = a.month?.features || {};
      const spent = Object.entries(month).filter(([f]) => !OURS(f)).map(([f, v]) => ({ f, ...v })).sort((x, y) => y.usd - x.usd);
      const ours = Object.entries(month).filter(([f]) => OURS(f)).reduce((t, [, v]) => ({ n: t.n + v.n, usd: t.usd + v.usd }), { n: 0, usd: 0 });
      const total = spent.reduce((t, v) => t + v.usd, ours.usd);
      const sick = f => { const x = a.health?.[f]; const miss = Math.max(0, (x?.failToday || 0) - (x?.backupToday || 0)); return miss ? `今天 ${miss} 次沒答到` : ''; };
      const keys = g => Object.keys(DEV).filter(k => DEV[k].group === g);
      const spentBox = h('div', { class: 'ow-list' });
      const drawSpent = all => spentBox.replaceChildren(...spent.slice(0, all ? 99 : 5).map(v => row({ title: FEATURE[v.f] || v.f, sub: [`${nf(v.n)} 次`, v.n ? `每次 ${each((v.usd / v.n) * rate)}` : '', sick(v.f)].filter(Boolean).join(' · '), value: nt(v.usd * rate) })), ...(all && ours.n ? [row({ title: '我們自己的測試', sub: `${nf(ours.n)} 次`, value: nt(ours.usd * rate) })] : []), ...(!all && (spent.length > 5 || ours.n) ? [h('button', { type: 'button', class: 'ow-row a-more', text: '全部', onclick: () => drawSpent(true) })] : []));
      drawSpent(false);
      aiRoot.replaceChildren(
        h('div', { class: 'a-spend' }, [h('small', { text: '今天花了' }), h('strong', { text: nt(d?.twd || 0) }), bar(share), h('p', { text: d?.capTwd ? (d.out ? `到上限 ${nt(d.capTwd)} 了，明天再開` : `一天最多 ${nt(d.capTwd)}`) : '上限是 0：AI 全部暫停' }), h('button', { type: 'button', class: 'q-btn', text: '調整上限', onclick: () => setNumber('aiMoneyDay') })]),
        sec('餘額', card(Object.entries(PROV).map(([p, [name]]) => {
          const m = a.money?.[p] || {};
          m.left = m.left == null ? null : Math.max(0, m.left);
          const left = m.left == null ? '' : m.typed?.twd != null ? nt(m.left * rate) : `US$${m.left.toFixed(2)}`;
          return row({ tone: m.tone || (m.left == null ? 'off' : 'ok'), title: name, sub: m.left == null ? '還沒填' : !m.left ? '用完了' : m.days == null ? '這 7 天沒用' : `照這週的速度還能用 ${nf(m.days)} 天`, value: left, onTap: () => fillBalance(p) });
        }))),
        sec('每個帳戶', card([row({ icon: 'ai', title: 'AI 點數', sub: alw.own ? `另外 ${alw.own} 個帳戶有自己的` : '', value: alw.all && !(alw.all.until && alw.all.until <= Date.now()) ? ruleText(alw.all) : `每天 ${alw.today?.points ?? '—'} 點`, onTap: () => everyone(alw) })])),
        sec('開關', card(keys('aiApps').map(k => switchRow(k, dev[k] !== false && dev[k] !== 0))), { note: '關掉的功能，App 會說 AI 暫停中。' }),
        sec('共用的', card(keys('aiShared').map(k => row({ title: plain(DEV[k].zh), sub: /（(.*)）/.exec(DEV[k].zh)?.[1] || '', value: dev[k] ? `${nf(dev[k])} 次` : '暫停', onTap: () => setNumber(k) }))), { note: '寫一次大家共用，不扣點數。這是一天的保險上限，平常碰不到；0 是暫停。' }),
        ...(spent.length || ours.n ? [sec(`這個月花了 ${nt(total * rate)}`, spentBox)] : [])
      );
    } catch (e) {
      aiRoot.replaceChildren(failed(e, () => this.load()));
    }
  }
};

// ---- 備份與復原 (doc-store.js history, store-backup.js) ----
const WHY = { hour: '每小時留的', shrink: '變小之前', delete: '刪除之前', restore: '復原之前', overwrite: '被舊裝置蓋掉之前' };
let bkRoot = null;
let bkRef = '';
const putBack = async (what, run) => {
  if (!(await sure({ title: `復原 ${what}？`, body: '現在的資料會換成這一份（換掉的也會留著），他的裝置會登出。', ok: '復原' }))) return;
  try {
    const r = await run();
    toast(`已復原 ${appName(r.app)}`);
    forget();
    backup.load(bkRef);
  } catch (e) {
    toast(e.message);
  }
};
const finder = () => {
  const input = h('input', { class: 'q-field', placeholder: '帳戶代號', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-label': '帳戶代號', value: bkRef });
  const f = h('form', { class: 'ow-inline' }, [input, h('button', { type: 'submit', class: 'q-btn primary', text: '找' })]);
  f.onsubmit = e => (e.preventDefault(), input.value.trim() && go('backup', input.value.trim()));
  return f;
};
async function versions(ref) {
  const { ref: r, versions: list } = await ask('versions', { wallet: ref }, 10_000);
  const { backups } = await ask('backups');
  const by = {};
  for (const v of list) (by[v.app] ||= []).push(v);
  const night = h('div');
  const pick = h('select', { class: 'q-field', 'aria-label': '哪一晚' }, [h('option', { value: '', text: backups.length ? '選一晚…' : '還沒有每晚的備份' }), ...backups.map(b => h('option', { value: b.day, text: b.day }))]);
  pick.onchange = async () => {
    if (!pick.value) return night.replaceChildren();
    night.replaceChildren(wait(2));
    try {
      const { docs } = await call('backup-restore', { day: pick.value, wallet: r });
      night.replaceChildren(card(docs.map(d => row({ lead: appIc(d.app), title: appName(d.app), sub: kb(d.size), onTap: () => putBack(`${pick.value} 晚上的 ${appName(d.app)}`, () => call('backup-restore', { day: pick.value, wallet: r, coll: d.coll })) }))));
    } catch (e) {
      night.replaceChildren(h('p', { class: 'a-note', text: e.code === 'ECO_PAIR_NOT_FOUND' ? '那晚還沒有這個帳戶。' : e.message }));
    }
  };
  bkRoot.replaceChildren(
    finder(),
    ...(list.length
      ? Object.entries(by).map(([app, vs]) => {
          const box = h('div', { class: 'ow-list' });
          const paint = all => box.replaceChildren(...vs.slice(0, all ? 200 : 4).map(v => row({ title: when(v.at), sub: `${WHY[v.why] || v.why} · ${kb(v.size)}`, onTap: () => putBack(`${when(v.at)} 的 ${appName(app)}`, () => call('restore', { wallet: r, coll: v.coll, updated: v.updated })) })), ...(vs.length > 4 && !all ? [h('button', { type: 'button', class: 'ow-row a-more', text: `全部 ${vs.length} 份`, onclick: () => paint(true) })] : []));
          paint(false);
          return sec(appName(app), box);
        })
      : [none('history', '這個帳戶還沒有留下的版本。')]),
    sec('從某一晚復原', [pick, night])
  );
}
export const backup = {
  id: 'backup',
  title: '備份與復原',
  up: 'settings',
  build(r) {
    bkRoot = r;
  },
  async load(ref = '') {
    bkRef = ref;
    bkRoot.replaceChildren(finder(), wait(4));
    try {
      if (ref) return await versions(ref);
      const [{ gone }, { backups }] = await Promise.all([ask('versions', {}, 10_000), ask('backups')]);
      const last = backups[0];
      bkRoot.replaceChildren(
        finder(),
        h('p', { class: 'a-note', text: `每次大改和每小時都留一份，留 30 天；每晚再備份一次${last ? `，最近一次 ${last.day}，${nf(last.docs)} 份，${kb(last.size)}` : ''}。` }),
        sec('30 天內刪掉的帳戶', gone.length ? card(gone.map(g => row({ icon: 'trash', color: '#64748b', title: g.ref, sub: `${day(g.at)} 刪除`, onTap: () => go('backup', g.ref) }))) : none('check', '沒有。'))
      );
    } catch (e) {
      if (bkRef === ref) bkRoot.replaceChildren(finder(), failed(e, () => this.load(ref)));
    }
  }
};

// ---- 警示信 ----
const VIA = { cloudflare: 'Cloudflare', resend: 'Resend' };
function alerts(m) {
  const s = m.settings;
  const to = h('input', { class: 'q-field', type: 'email', autocomplete: 'email', autocapitalize: 'none', placeholder: 'me@example.com' });
  to.value = s.to || '';
  const set = { on: s.on, quiet: s.quiet };
  const line = (title, sub, key) => h('div', { class: 'ow-row' }, [h('span', { class: 'ow-row-t' }, [h('b', { text: title }), h('small', { text: sub })]), toggle({ checked: set[key], label: title, onChange: v => (set[key] = v) })]);
  const save = () => call('mail-set', { to: to.value.trim(), ...set });
  const test = h('button', { type: 'button', class: 'q-btn large block', text: '存好並寄一封試試' });
  const said = h('p', { class: 'a-note', role: 'status' });
  test.onclick = () =>
    busy(test, async () => {
      said.textContent = '';
      try {
        await save();
        const r = await call('mail-test');
        forget('mail');
        said.textContent = r.sent ? `寄出了，看看 ${r.to} 的收件匣，沒有的話看一下垃圾郵件。` : `沒寄出：${r.failed}`;
      } catch (e) {
        said.textContent = e.message;
      }
    });
  const sent = (m.log || []).filter(x => x.kind === 'alert').slice(0, 5);
  form({
    title: '警示信',
    body: [h('p', { class: 'a-lead', text: '「今天」要你看的事，同一件一天最多寄一次。' }), field('寄到', to), h('div', { class: 'ow-list' }, [line('寄警示信', '關掉就只在「今天」看得到', 'on'), line('半夜不寄', '00:00 到 07:00 的留到早上', 'quiet')])],
    run: async () => {
      await save();
      again('mail');
      return '已儲存';
    },
    extra: [test, said, sent.length ? sec('最近寄的', card(sent.map(x => row({ title: x.subject, sub: `${ago(x.at)} · 經由 ${VIA[x.via] || x.via}` })))) : null].filter(Boolean)
  });
}

// ---- 設定 ----
const INVITE = `https://orbit.${DOMAIN}/app/?join`;
async function invite() {
  try {
    // (The kit's own share sheet: the link, and its QR code to save or print.)
    (await import('#kit/share.mjs')).shareSheet({ url: INVITE, title: '建立 Orbit Pass', app: 'pass' });
  } catch (e) {
    toast(e.message);
  }
}
let setBox = null;
const face = h('div');
export const settings = {
  id: 'settings',
  title: '設定',
  build(r) {
    r.append((setBox = h('div', { class: 'a-set' }, [wait(6)])), sec('登入', [face, card([row({ title: '登出', danger: true, onTap: async () => (await sure({ title: '登出管理面板？', ok: '登出' })) && site.signOut() })])]));
    site.faceId(face);
  },
  async load() {
    try {
      const [dev, u, m, scan] = await Promise.all([ask('config'), ask('usage').catch(() => null), ask('mail'), ask('scan').catch(() => null)]);
      const d = u?.aiDay;
      const waits = tidyCount(scan?.kinds);
      const L = scan?.last;
      setBox.replaceChildren(
        sec('', card([
          row({ icon: 'ai', color: '#6d28d9', title: 'AI', sub: '餘額、點數和開關', value: d ? `今天 ${nt(d.twd)}` : '', onTap: () => go('ai') }),
          row({ icon: 'bell', color: '#b91c1c', title: '警示信', sub: !m.settings.to ? '還沒設定信箱' : m.settings.on ? m.settings.to : '關著', onTap: () => alerts(m) })
        ])),
        sec('帳戶', card([
          row({ icon: 'share', color: '#0e7490', title: '邀請別人', sub: 'QR code 和連結', onTap: invite }),
          row({ icon: 'user', color: '#15803d', title: '每天可新建', value: `${nf(dev.passNewDay)} 個`, onTap: () => setNumber('passNewDay') }),
          row({ icon: 'mail', color: '#0a6fd6', title: '每天寄信上限', value: `${nf(dev.mailDay)} 封`, onTap: () => setNumber('mailDay') })
        ])),
        sec('資料', card([
          row({ icon: 'history', color: '#b45309', title: '備份與復原', sub: '留 30 天，每晚備份', onTap: () => go('backup') }),
          row({ icon: 'trash', color: '#475569', title: '資料整理', sub: scan?.stop ? '昨晚停下來了，等你看' : L ? `${ago(L.at)}整理過` : '每晚自動', value: waits ? `${nf(waits)} 份` : '乾淨', onTap: tidySheet })
        ]))
      );
    } catch (e) {
      setBox.replaceChildren(failed(e, () => this.load()));
    }
  }
};
