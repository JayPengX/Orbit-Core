// ---- accounts.mjs ----
// 帳戶: every account, found by name, code or the person's own Orbit Pass; and one account's page: who it
// is, the three things people ask for (幫他登入, AI 點數, 匯出), its story, and the rest under ⋯.
import { h, ask, call, forget, go, on, busy, sure, toast, menu, open, form, field, copy, iconBtn, ic, search, face, whoOf, acctRow, appIc, appName, APP_IDS, row, card, sec, link, wait, none, failed, ago, day, when, clock, nf } from './core.mjs';
import { accountLog } from './acct-log.mjs';
import { exportSheet } from './export.mjs';
import { ruleFields, ruleText } from './settings.mjs';
import { passkeyName } from '#kit/passkey.mjs';

// ---- The list ----
const DAY = 86_400_000;
const lastOf = w => (w.lastUsed ? Date.parse(w.lastUsed) || Number(w.lastUsed) || 0 : 0);
const madeOf = w => Date.parse(w.created || 0) || Number(w.created) || 0;
const KINDS = { all: ['全部', () => true], week: ['這週用過', w => Date.now() - lastOf(w) < 7 * DAY], fresh: ['新的', w => Date.now() - madeOf(w) < 14 * DAY], own: ['自訂點數', w => w.ownAi], quiet: ['一個月沒用', w => Date.now() - lastOf(w) > 30 * DAY] };
const SORTS = { last: ['最近用過', w => lastOf(w)], made: ['最近建立', w => madeOf(w)], apps: ['用最多 App', w => w.apps.length * 1e13 + lastOf(w)] };
const L = { all: null, kind: 'all', sort: 'last', q: '', most: 60 };
const chips = h('div', { class: 'a-chips', role: 'group', 'aria-label': '篩選' });
const rows = h('div');
// Ten letters and digits, however they were written: an Orbit Pass.
const asPass = q => {
  const s = String(q).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return s.length === 10 ? s : '';
};
const hit = (w, q) => !q || w.ref.toLowerCase().includes(q) || (w.name || '').toLowerCase().includes(q) || w.apps.some(a => appName(a).toLowerCase().includes(q));
function draw() {
  const q = L.q.trim().toLowerCase();
  const found = L.all.filter(w => hit(w, q));
  chips.replaceChildren(
    ...Object.entries(KINDS).map(([k, [name, f]]) => {
      const n = found.filter(f).length;
      return k !== 'all' && !n && L.kind !== k ? null : h('button', { type: 'button', class: 'a-chip', 'aria-pressed': String(L.kind === k), onclick: () => ((L.kind = k), draw()) }, [h('span', { text: name }), h('b', { text: nf(n) })]);
    }).filter(Boolean)
  );
  const list = found.filter(KINDS[L.kind][1]).sort((a, b) => SORTS[L.sort][1](b) - SORTS[L.sort][1](a));
  const pass = asPass(L.q);
  rows.replaceChildren(
    ...(pass ? [card([row({ icon: 'key', title: '用這組 Orbit Pass 找', sub: '不會顯示或存下來', onTap: e => byPass(pass, e.currentTarget) })])] : []),
    ...(list.length ? [card(list.slice(0, L.most).map(w => acctRow(w, L.sort === 'made' ? `${day(madeOf(w))} 建立` : lastOf(w) ? ago(lastOf(w)) : '還沒用過'))), ...(list.length > L.most ? [h('button', { type: 'button', class: 'q-btn block', text: `再顯示 ${Math.min(60, list.length - L.most)} 個`, onclick: () => ((L.most += 60), draw()) })] : [])] : pass ? [] : [none('search', '找不到符合的帳戶。')])
  );
}
const byPass = (passcode, btn) =>
  busy(btn, async () => {
    try {
      go('account', (await call('find', { passcode })).ref);
    } catch (e) {
      toast(e.message);
    }
  });

export const list = {
  id: 'accounts',
  title: '帳戶',
  acts: () => [iconBtn('sliders', '排序', e => menu(e.currentTarget, Object.entries(SORTS).map(([k, [label]]) => ({ label: `${L.sort === k ? '✓ ' : ''}${label}`, onClick: () => ((L.sort = k), draw()) }))))],
  build(root) {
    const find = search({ placeholder: '名字、代號，或他的 Orbit Pass', onInput: v => ((L.q = v), (L.most = 60), L.all && draw()), onSubmit: v => asPass(v) && rows.querySelector('button')?.click() });
    root.append(find, chips, rows);
  },
  async load() {
    if (!L.all) rows.replaceChildren(wait(8));
    try {
      const r = await ask('wallets');
      L.all = r.wallets || r.rows || r;
      draw();
    } catch (e) {
      if (!L.all) rows.replaceChildren(failed(e, () => this.load()));
      else toast(e.message);
    }
  }
};

// ---- One account ----
let ref = '';
let root = null;
const reload = () => (forget('wallet', 'wallets', 'overview'), account.load(ref));
const tried = fn => async (...a) => {
  try {
    await fn(...a);
  } catch (e) {
    toast(e.message);
  }
};
// 幫他登入: a code of eight letters, good for ten minutes on any app's sign-in screen.
async function signIn(a) {
  const out = h('div', { class: 'a-code' }, [h('div', { class: 'ow-spin' })]);
  open({ title: '幫他登入', body: [out] });
  try {
    const { code, exp } = await call('device-code', { wallet: a.ref });
    out.replaceChildren(h('strong', { text: `${code.slice(0, 4)} ${code.slice(4)}` }), h('p', { text: `請他在任何 App 的登入畫面，把這組代碼填進「Orbit Pass 或裝置代碼」，再設定新的 Orbit Pass。${clock(exp)} 前有效，只能用一次。` }), h('button', { type: 'button', class: 'q-btn primary large block', text: '複製代碼', onclick: () => copy(code) }));
  } catch (e) {
    out.replaceChildren(h('p', { class: 'ow-err', text: e.message }));
  }
}
function points(a) {
  const ai = a.ai || {};
  const f = ruleFields(ai.own || { n: 10, per: 'day', until: 0 });
  const s = form({
    title: 'AI 點數',
    ok: '儲存',
    body: [h('p', { class: 'a-lead', text: `${pointsNow(ai)}。${ai.own ? `他自己的：${ruleText(ai.own)}。` : `跟大家一樣${ai.auto ? '，每天 100 點' : ''}。`}` }), ...f.nodes],
    run: async () => {
      await call('ai-grant', { wallet: a.ref, rule: f.read() });
      reload();
      return '已儲存，下次問 AI 就照這個算';
    },
    extra: ai.own ? [h('button', { type: 'button', class: 'q-btn plain large block', text: '改回跟大家一樣', onclick: tried(async () => { await call('ai-grant', { wallet: a.ref, rule: null }); s.close(); toast('已改回跟大家一樣'); reload(); }) })] : []
  });
}
const pointsNow = ai => (ai.n === 0 && !ai.auto ? (ai.from === 'mail' ? '沒有點數：要先驗證信箱' : '沒有點數') : ai.left == null ? `不限，用了 ${ai.used || 0} 點` : `還有 ${ai.left} 點`);

// ⋯: what's done seldom, and what can't be taken back last.
const signOut = a => tried(async () => {
  if (!(await sure({ title: '登出他所有的裝置？', body: '資料都還在，他要用 Orbit Pass 重新登入。', ok: '登出' }))) return;
  await call('signout', { wallet: a.ref });
  toast('已登出所有裝置');
  reload();
});
const testPush = a => tried(async () => {
  const r = await call('push-test', { wallet: a.ref, app: '' });
  toast(r.text || (r.ok ? '已送出' : '沒送到'), { ms: 4000, tone: r.ok ? '' : 'bad' });
});
function clearSheet(a) {
  const used = APP_IDS.filter(k => a.apps.some(x => x.app === k));
  const boxes = used.map(k => h('label', { class: 'ow-row a-pick' }, [appIc(k), h('span', { class: 'ow-row-t' }, [h('b', { text: appName(k) })]), h('input', { type: 'checkbox', value: k })]));
  form({
    title: '清除資料',
    ok: '清除選的 App',
    danger: true,
    body: [h('p', { class: 'a-lead', text: '選要清掉的 App。Orbit Pass、信箱和通行密鑰都留著；他的裝置會登出。30 天內可以在「備份與復原」找回。' }), h('div', { class: 'ow-list' }, boxes)],
    run: async () => {
      const apps = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.value);
      if (!apps.length) throw new Error('先選一個 App。');
      if (!(await sure({ title: `清除 ${apps.map(appName).join('、')} 的資料？`, body: `${whoOf(a)} 在這${apps.length > 1 ? '些' : '個'} App 的資料會清空。`, ok: '清除', danger: true }))) return false;
      await call('clear', { wallet: a.ref, apps });
      reload();
      return '已清除';
    }
  });
}
function deleteSheet(a) {
  const input = h('input', { class: 'q-field', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: a.ref });
  form({
    title: '刪除帳戶',
    ok: '永久刪除',
    danger: true,
    body: [h('p', { class: 'a-lead', text: 'Orbit Pass、每個 App 的資料、通知和分享都會刪掉，他寄來的信也是。App 的資料 30 天內還找得回來，信不行。' }), field(`輸入 ${a.ref} 確認`, input)],
    run: async () => {
      if (input.value.trim() !== a.ref) throw new Error('代號不對。');
      await call('delete', { wallet: a.ref, confirm: a.ref });
      forget();
      on.back('accounts');
      return `已刪除 ${whoOf(a)}`;
    }
  });
}

const LOG_IC = { made: ['ticket', '#5e5ce6'], mail: ['mail', '#0a84ff'], key: ['key', '#0a84ff'], signin: ['user', '#0e7490'], app: ['grid', '#15803d'], case: ['chat', '#b45309'] };
function drawAccount(a) {
  const act = (icon, label, onTap) => h('button', { type: 'button', class: 'a-act', onclick: onTap }, [h('i', { html: ic(icon) }), h('span', { text: label })]);
  const log = accountLog(a, { appName, keyName: k => passkeyName(k, 'zh') });
  const logBox = h('div', { class: 'ow-list' });
  const drawLog = all => logBox.replaceChildren(...log.slice(0, all ? log.length : 6).map(x => row({ ...(x.app ? { lead: appIc(x.app) } : { icon: LOG_IC[x.kind]?.[0] || 'list', color: LOG_IC[x.kind]?.[1] || '#64748b' }), title: x.title, sub: [when(x.t), x.sub].filter(Boolean).join(' · ') })), ...(log.length > 6 && !all ? [h('button', { type: 'button', class: 'ow-row a-more', text: `全部 ${log.length} 筆`, onclick: () => drawLog(true) })] : []));
  drawLog(false);
  const more = iconBtn('more', '更多', e =>
    menu(e.currentTarget, [
      ...(a.pushes.length ? [{ label: '寄測試通知', onClick: testPush(a) }] : []),
      { label: '登出所有裝置', onClick: signOut(a) },
      { label: a.mine ? '這不是我的帳戶' : '這是我的帳戶', onClick: tried(async () => { await call('mine', { wallet: a.ref, on: !a.mine }); toast(a.mine ? '使用統計會把它算進大家' : '使用統計會把它分開算'); forget('use'); reload(); }) },
      { label: '找回舊資料', onClick: () => go('backup', a.ref) },
      'divider',
      ...(a.apps.length ? [{ label: '清除資料…', danger: true, onClick: () => clearSheet(a) }] : []),
      { label: '刪除帳戶…', danger: true, onClick: () => deleteSheet(a) }
    ])
  );
  on.acts([more]);
  root.replaceChildren(
    h('div', { class: 'a-who' }, [face(a, true), h('div', {}, [h('h2', { text: whoOf(a) === a.ref ? '還沒取名' : whoOf(a) }), h('button', { type: 'button', class: 'a-ref', 'aria-label': '複製代號', onclick: () => copy(a.ref, '已複製代號') }, [h('span', { text: a.ref }), h('i', { html: ic('copy') })])])]),
    h('div', { class: 'a-acts' }, [act('key', '幫他登入', () => signIn(a)), act('ai', 'AI 點數', () => points(a)), act('share', '匯出', () => exportSheet(a))]),
    card([
      row({ title: '最後使用', value: a.lastUsed ? ago(a.lastUsed) : '還沒用過' }),
      row({ title: '建立', value: day(a.created) }),
      ...(a.mine ? [row({ title: '我的帳戶', value: '使用統計分開算' })] : []),
      row({ title: '信箱', value: a.mail?.shown || '沒有' }),
      row({ title: 'AI', value: pointsNow(a.ai || {}) }),
      row({ title: '通知', value: a.pushes.length ? a.pushes.map(appName).join('、') : '沒開' })
    ]),
    ...(a.apps.length ? [sec(`App（${a.apps.length}）`, h('div', { class: 'a-appgrid' }, [...a.apps].sort((x, y) => (y.last || 0) - (x.last || 0)).map(x => h('div', {}, [appIc(x.app, 40), h('b', { text: appName(x.app) }), h('small', { text: ago(x.last) })]))))] : []),
    ...(a.passkeys?.length
      ? [sec('通行密鑰', card(a.passkeys.map(k => row({ icon: 'key', color: '#0a84ff', title: passkeyName(k, 'zh'), sub: `${day(k.t)} 加入 · ${k.used ? `${ago(k.used)}用過` : '還沒用過'}${k.sync ? '' : ' · 只在這台裝置'}`, end: iconBtn('trash', '移除', tried(async () => {
          if (!(await sure({ title: `移除「${passkeyName(k, 'zh')}」？`, body: '他還可以用 Orbit Pass 和其他通行密鑰登入。', ok: '移除', danger: true }))) return;
          await call('passkey-remove', { wallet: a.ref, id: k.id });
          toast('已移除');
          reload();
        })) }))))]
      : []),
    sec('紀錄', log.length ? logBox : none('history', '還沒有紀錄。'))
  );
}
export const account = {
  id: 'account',
  title: '',
  up: 'accounts',
  build(r) {
    root = r;
  },
  async load(want) {
    if (want !== ref || !root.childElementCount) (on.acts([]), root.replaceChildren(h('div', { class: 'a-who' }, [h('span', { class: 'q-skel a-face big' }), h('div', {}, [h('span', { class: 'q-skel a-w2' })])]), wait(5)));
    ref = want;
    try {
      const a = await ask('wallet', { wallet: want }, 15_000);
      if (ref === want) drawAccount(a);
    } catch (e) {
      if (ref === want) root.replaceChildren(failed(e, () => this.load(want)));
    }
  }
};
