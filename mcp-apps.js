// The AI apps' door, app by app (Jay 12-18: "大幅增加支援範圍，支援所有10個app的眾多功能"):
// tools named for what a person does in each Orbit app (記一筆, 新增待辦, 釘選地點, 追蹤…),
// beside mcp.js's general ones (orbit_read / orbit_change on a whole app's data).
//
// Each change is made the way that app itself makes it, so the app keeps it when it
// merges the Pass's copy with a phone's own (read in each app's own code, 12-18):
//   money    each record by id, newest `u` wins; a removal a tombstone { id, u, del: 1 }
//   orbit    (Orbit Class) the whole timetable, the copy a device last saw or newer
//   transit  the newer copy by `t`        sports  the newer copy by `t`
//   weather  each pin by its own `t`, a removal kept in `gone`, the copy's `t`
//   news     each follow's later word (minutes, negative: let go)
//   vocab    each bookmark's later choice (seconds)
//   beats    each song and list by `u`, a removal a mark { g }
//   law      the newer copy's set of what's followed (`t`)
//   stock    (Orbit Securities) read only: its account is replayed, never written here
// Every write goes over the version just read (doc-store's precondition) and the one it
// replaces is kept, so orbit_history / orbit_restore undo it.
import { LEAGUES } from './kit/sports-espn.mjs';
import { sportsDay, leagueDay, parseStandings, standingsUrl, addDays, weekdayOf, twDayOf } from './mcp-sports.js';
import { TOPICS, OUTLETS, outletOf } from './kit/news-outlets.mjs';
import { replay, placeOrder, cancelOrder, toggleWatch, watched, available } from './kit/stock-account.mjs';
import { fetchQuotes, fxSymbol, useQuotesReader } from './kit/stock-quotes.mjs';

const TPE = 8 * 3_600_000;
const DAY = 86_400_000;
const dayOf = t => new Date(t + TPE).toISOString().slice(0, 10);
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isClock = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const rid = (p, n = 8) => p + Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fail = message => {
  throw new Error(message);
};
// A JSON Schema object (every property optional unless named in `req`).
const schema = (props, req = []) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const N = (description, extra = {}) => ({ type: 'number', description, ...extra });
const B = description => ({ type: 'boolean', description });
const RO = { readOnlyHint: true };
const RW = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const DEL = { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
// (A phone that already has a change keeps it through an older copy put back, so the undo named first is the opposite tool.)
const UNDO = 'To undo, use the opposite tool (remove, cancel, or change it back); orbit_history and orbit_restore put back the stored copy.';

const CATS = {"out":[["food","餐飲",[["breakfast","早餐","早餐店、早午餐"],["lunch","午餐","便當、自助餐、午間外送"],["dinner","晚餐","晚餐、宵夜、聚餐"],["drink","飲料","咖啡、手搖飲、瓶裝飲料、酒"],["snack","點心零食","甜點、蛋糕、麵包、零食、冰品"],["grocery","食材","買菜、生鮮、蔬果、肉、自己煮的"]]],["transport","交通",[["tpass","TPASS","TPASS、定期票、月票"],["ride","捷運公車","捷運、公車、輕軌、渡輪"],["taxi","計程車","計程車、Uber、yoxi、大車隊"],["youbike","YouBike","YouBike、WeMo、GoShare"],["long","長途","高鐵、台鐵、客運"],["car","汽機車","加油、充電、停車、ETC、保養"]]],["home","居住",[["rent","房租房貸","房租、房貸、押金"],["bills","水電瓦斯","電費、水費、瓦斯費"],["daily","日用品","衛生紙、清潔用品、洗髮精、牙膏、雨傘"],["goods","家具家電","家具、寢具、廚具、收納、冰箱、吹風機"],["fix","居家服務","管理費、修繕、搬家、洗衣、打掃"]]],["look","服飾美容",[["clothes","服飾鞋包","衣服、鞋子、包包、飾品"],["beauty","美妝保養","化妝品、保養品、香水"],["hair","美髮美容","剪髮、染髮、美甲、美睫、按摩"]]],["tech","科技",[["device","3C 設備","手機、電腦、平板、耳機、配件、維修"],["telecom","電信網路","手機月租、家裡網路、預付卡"],["software","軟體訂閱","iCloud、AI 方案、App、雲端空間"]]],["fun","娛樂",[["media","影音","Netflix、Spotify、YouTube、單場轉播、線上看"],["games","遊戲","Steam、Switch、手遊儲值、點數卡"],["leisure","休閒","電影院、演唱會、球賽門票、KTV、展覽、酒吧"],["sport","運動","健身房、球場、球、球鞋、運動用品、報名費"],["hobby","嗜好","模型、攝影、樂器、收藏、手作"]]],["travel","旅遊",[["stay","住宿","飯店、民宿、Airbnb"],["go","交通","機票、旅途車票、租車"],["eat","吃喝","旅途中的吃喝"],["play","玩樂購物","門票、行程、伴手禮、紀念品"]]],["health","健康",[["clinic","看診","掛號、看醫生、牙醫、住院"],["meds","藥品","藥局、成藥、處方藥"],["care","保健","保健食品、眼鏡、隱形眼鏡、健康檢查"]]],["insure","保險",[["life","人身","壽險、醫療險、意外險"],["property","產險車險","汽機車險、房屋險、旅平險"]]],["learn","學習",[["fees","學費","學費、註冊費、學雜費"],["class","課程考試","補習、課程、線上課、考試報名、證照"],["books","書籍","書、電子書、雜誌、漫畫"],["supplies","文具","文具、筆記本、影印"]]],["work","工作",[["project","專案費用","網域、主機、API、外包、上架費"],["tools","工作用品","工作器材、辦公用品、名片"]]],["social","人情",[["gift","禮物","送人的禮物、生日禮"],["redenv","紅包禮金","紅包、禮金、白包"],["treat","請客","請朋友吃喝"],["donate","捐款","捐款、募資贊助"]]],["family","家人",[["parents","孝親","給爸媽的錢、孝親費"],["kids","育兒","尿布、奶粉、小孩用品、托育"],["pet","寵物","飼料、寵物用品、動物醫院"]]],["tax","稅費",[["fee","手續費","轉帳、提款、刷卡手續費、年費"],["tax","稅金規費","所得稅、牌照稅、規費"],["fine","罰單","交通罰單、罰款"],["interest","利息","卡費循環利息、貸款利息"]]],["other","其他",[]]],"in":[["salary","薪水",[["pay","月薪","每月薪水、時薪月結"],["bonus","獎金","年終、三節、績效、分紅"],["extra","加班加給","加班費、全勤、伙食費、交通補助"]]],["side","兼職接案",[["shift","打工","打工、排班、時薪"],["gig","接案","接案、外包、設計、翻譯"],["tutor","家教","家教、教課"],["create","創作","YouTube、業配、稿費、版稅、分潤"]]],["allowance","家人給的",[["pocket","零用錢","零用錢"],["living","生活費","生活費、房租補貼"],["help","資助","學費資助、急用、大筆的"]]],["invest","理財",[["dividend","股利","股利、配息、ETF"],["interest","利息","存款利息、定存"],["gain","買賣價差","賣股票、基金贖回、加密貨幣"],["rent","租金","出租房子、車位"]]],["redenv","紅包禮金",[["new","過年紅包","過年紅包、壓歲錢"],["gift","禮金","生日、結婚、滿月紅包"]]],["grant","補助",[["gov","政府補助","普發現金、育兒津貼、租金補貼"],["scholar","獎學金","獎學金、助學金"],["tax","退稅","所得稅退稅"],["claim","保險理賠","理賠、保險金"],["pension","年金","退休金、勞保年金、國民年金"]]],["cashback","回饋",[["points","點數","LINE Points、信用卡點數"],["cash","現金回饋","刷卡現金回饋、回饋金"]]],["prize","中獎",[["invoice","發票中獎","統一發票"],["lucky","抽獎彩券","抽獎、尾牙、樂透、刮刮樂"]]],["resell","二手轉賣",[]],["topup","自動加值",[]],["otherin","其他",[]]]};
// (Orbit Money's own categories, lib/cats.mjs OUT and IN, 12-18: [id, 中文, [[sub, 中文, what goes in it]]].)
const builtCat = new Map();
for (const k of ['out', 'in']) for (const [id, zh, subs] of CATS[k]) {
  builtCat.set(id, { id, zh, k, parent: '' });
  for (const [s, szh, hint] of subs) builtCat.set(`${id}:${s}`, { id: `${id}:${s}`, zh: szh, k, parent: id, hint });
}

export function makeAppTools(h) {
  const { readApp, writeApp, pack, formatOf } = h;
  // The app's data as it is now; null when it has none yet.
  async function current(ctx, app) {
    const r = await readApp(ctx, app);
    if (r.doc.exists && r.text == null) fail('This app’s data is locked under a vault this account no longer has.');
    return r;
  }
  // Public data the apps read (worker.js / dev-mcp-worker.js deps: the data proxy, the family's data, the
  // apps' own published files), read the same way; null when it can't be read (or isn't offered here).
  const pub = (ctx, kind, ...args) => (ctx.deps[kind] ? Promise.resolve(ctx.deps[kind](ctx.env, ...args)).catch(() => null) : Promise.resolve(null));
  // Kept in this isolate a while (a dictionary, a list of names): the read made once, never a failure kept.
  const memo = new Map();
  const kept = (key, ms, make) => {
    const m = memo.get(key);
    if (m && Date.now() - m.at < ms) return m.p;
    const p = Promise.resolve()
      .then(make)
      .catch(() => null)
      .then(v => (v == null && memo.get(key)?.p === p && memo.delete(key), v));
    memo.set(key, { at: Date.now(), p });
    return p;
  };
  async function view(ctx, app, fn) {
    const { doc, value } = await current(ctx, app);
    if (!doc.exists || value == null) return { note: `Nothing saved in ${h.appName(app)} yet.` };
    return fn(value, ctx.deps.now());
  }
  // Read, change in the app's own way (fn returns { value, result }), sealed back in its own packed form.
  async function edit(ctx, app, fn) {
    const { doc, text: was, value } = await current(ctx, app);
    if (!doc.exists || value == null || typeof value !== 'object') fail(`${h.appName(app)} has nothing saved on this Pass yet: open it once on a phone first.`);
    const format = formatOf(was);
    if (!format) fail('This app keeps its data in a form that can’t be changed here.');
    const out = await fn(structuredClone(value), ctx.deps.now());
    const savedVersion = await writeApp(ctx, app, doc, await pack(format, out.value));
    return { ...out.result, savedVersion, note: `Saved. ${h.appName(app)} shows it the next time it reads the Pass (at once when opened). ${UNDO}` };
  }

  // ---- Orbit Money (記帳) --------------------------------------------------------------------
  const live = col => Object.values(obj(col)).filter(r => r && !r.del);
  const catOf = (b, id) => {
    const own = obj(b.cats)[id];
    const base = builtCat.get(id);
    if (own?.del) return null;
    if (!base && !own) return null;
    return { ...(base || {}), ...(own || {}), id };
  };
  const catName = (b, id) => catOf(b, id)?.zh || id || '';
  const acctOf = (b, ref) => {
    if (!ref) return null;
    const all = live(b.accts);
    return all.find(a => a.id === ref) || all.find(a => a.name === ref) || all.find(a => String(a.name || '').toLowerCase() === String(ref).toLowerCase()) || null;
  };
  const alsoOf = e => {
    let left = e?.k === 'out' ? Number(e.amt) || 0 : 0;
    const out = [];
    for (const p of Array.isArray(e?.also) ? e.also : []) {
      const amt = Math.min(left, Math.round(Number(p?.amt) || 0));
      if (!p?.a || !(amt > 0)) continue;
      out.push({ a: p.a, amt });
      left -= amt;
    }
    return out;
  };
  const feeOf = e => (e && (e.k === 'out' || e.k === 'move') ? Math.max(0, Math.round(Number(e.fee) || 0)) : 0);
  // (Orbit Money lib/books.mjs effect: what one entry does to one account.)
  function effect(e, id) {
    const amt = Number(e.amt) || 0;
    if (e.k === 'adj' || e.k === 'in') return e.a === id ? amt : 0;
    if (e.k === 'back') return e.a === id && !e.wait ? amt : 0;
    if (e.k === 'out') {
      const also = alsoOf(e);
      let x = e.a === id ? -(amt - also.reduce((s, p) => s + p.amt, 0) + feeOf(e)) : 0;
      for (const p of also) if (p.a === id) x -= p.amt;
      return x;
    }
    if (e.k === 'move') return (e.to === id ? amt : 0) - (e.a === id ? amt + feeOf(e) : 0);
    return 0;
  }
  function balances(b) {
    const out = {};
    for (const a of live(b.accts)) out[a.id] = Number(a.open) || 0;
    for (const e of live(b.entries)) for (const id of new Set([e.a, e.to, ...alsoOf(e).map(p => p.a)].filter(Boolean))) if (id in out) out[id] += effect(e, id);
    return out;
  }
  // (books.mjs lines: spending net of money back, fees on their own, income.)
  function lines(b, from, to) {
    const back = new Map();
    for (const e of live(b.entries)) if (e.k === 'back' && e.of) back.set(e.of, (back.get(e.of) || 0) + (Number(e.amt) || 0));
    const out = [];
    for (const e of live(b.entries)) {
      if (e.d < from || e.d > to) continue;
      const amt = Number(e.amt) || 0;
      if (e.k === 'out') {
        const net = Math.max(0, amt - (back.get(e.id) || 0));
        if (net) out.push({ k: 'out', cat: e.cat || 'other', amt: net });
      } else if (e.k === 'in') out.push({ k: 'in', cat: e.cat || 'otherin', amt });
      else if (e.k === 'back' && !(e.of && b.entries[e.of] && !b.entries[e.of].del)) out.push({ k: 'out', cat: e.cat || 'other', amt: -amt });
      else if (e.k === 'adj' && amt < 0 && e.auto !== 'reload' && (b.opt?.adjSpend === 'always' || e.spend === true)) out.push({ k: 'out', cat: 'adj', amt: -amt });
      const fee = feeOf(e);
      if (fee) out.push({ k: 'out', cat: 'tax', amt: fee });
    }
    return out;
  }
  const shownEntry = (b, e) => ({
    id: e.id,
    date: e.d,
    kind: e.k,
    amount: Number(e.amt) || 0,
    ...(e.cat ? { category: e.cat, categoryName: catName(b, e.cat) } : {}),
    ...(e.sub ? { sub: e.sub, subName: catName(b, e.sub) } : {}),
    ...(e.note ? { note: e.note } : {}),
    ...(e.a ? { account: acctOf(b, e.a)?.name || e.a } : {}),
    ...(e.to ? { to: acctOf(b, e.to)?.name || e.to } : {}),
    ...(feeOf(e) ? { fee: feeOf(e) } : {}),
    ...(e.inv?.seller ? { store: e.inv.seller } : {}),
    ...(e.rec ? { repeat: true } : {})
  });
  // A category and sub given by id or by its Chinese name, checked against the kind.
  function pickCat(b, k, cat, sub) {
    const want = k === 'in' ? 'in' : 'out';
    const find = (ref, parent) => {
      if (!ref) return null;
      const ids = [...new Set([...builtCat.keys(), ...Object.keys(obj(b.cats))])];
      const hit = ids.map(id => catOf(b, id)).filter(Boolean).find(c => (c.id === ref || c.zh === ref || c.id === `${parent}:${ref}`) && (parent ? c.parent === parent : !c.parent));
      return hit || null;
    };
    let c = find(cat, '');
    let s = null;
    if (!c && cat) {
      // A sub given as the category: its parent found from it.
      s = [...builtCat.values(), ...live(b.cats)].map(x => catOf(b, x.id)).find(x => x?.parent && (x.id === cat || x.zh === cat));
      if (s) c = catOf(b, s.parent);
    }
    if (cat && !c) fail(`No category "${cat}". Call money_categories for the list.`);
    if (sub && c) {
      s = find(sub, c.id);
      if (!s) fail(`No "${sub}" under ${c.zh}. Call money_categories.`);
    }
    if (c && (c.k || want) !== want) fail(`${c.zh} is an ${c.k === 'in' ? 'income' : 'spending'} category.`);
    return { cat: c?.id || '', sub: s?.id || '' };
  }
  const KINDS = { out: '支出', in: '收入', move: '轉帳' };

  const money = [
    {
      name: 'money_accounts',
      title: 'Orbit Money: accounts and balances',
      description: 'Orbit Money (記帳): every account (現金, 銀行, 信用卡, 電子票證 like 悠遊卡, 電子支付 like LINE Pay) with its balance now (NT$; a credit card’s is negative while owed), the cards under each, and 總資產 (assets, debts, net). Use the account names here in money_add.',
      inputSchema: schema({}),
      annotations: RO,
      run: (args, ctx) =>
        view(ctx, 'money', b => {
          const bal = balances(b);
          const accts = live(b.accts).sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
          let assets = 0;
          let debts = 0;
          for (const a of accts) if (a.inTotal !== false && !a.closed) (bal[a.id] >= 0 ? (assets += bal[a.id]) : (debts -= bal[a.id]));
          return {
            accounts: accts.map(a => ({ id: a.id, name: a.name, kind: a.kind, balance: Math.round(bal[a.id] || 0), inTotal: a.inTotal !== false, ...(a.closed ? { closed: true } : {}), cards: live(b.cards).filter(c => c.acct === a.id && !c.closed).map(c => c.name + (c.last4 ? ` ${c.last4}` : '')) })),
            total: { assets: Math.round(assets), debts: Math.round(debts), net: Math.round(assets - debts) }
          };
        })
    },
    {
      name: 'money_categories',
      title: 'Orbit Money: categories',
      description: 'Orbit Money’s spending (out) and income (in) categories, each with its subs (id, 中文 name, and what goes in it), including the person’s own and leaving out hidden ones. Pick the best-fitting sub when logging: what the money was FOR, not how it was paid.',
      inputSchema: schema({}),
      annotations: RO,
      run: (args, ctx) =>
        view(ctx, 'money', b => {
          const own = obj(b.cats);
          const all = [...new Set([...builtCat.keys(), ...Object.keys(own)])].map(id => catOf(b, id)).filter(c => c && !c.hidden);
          const tops = all.filter(c => !c.parent);
          const group = k => tops.filter(c => (c.k || 'out') === k).sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).map(c => ({ id: c.id, name: c.zh, subs: all.filter(s => s.parent === c.id).map(s => ({ id: s.id, name: s.zh, ...(s.hint ? { for: s.hint } : {}) })) }));
          return { out: group('out'), in: group('in') };
        })
    },
    {
      name: 'money_entries',
      title: 'Orbit Money: find entries',
      description: 'Entries in Orbit Money, newest first: by days (from/to, YYYY-MM-DD, Taiwan time), kind (out 支出, in 收入, move 轉帳, adj 調整餘額, back 退款), category or sub (id or 中文 name), account (name or id), and words in the note or store. Gives each entry’s id for money_edit / money_delete.',
      inputSchema: schema({ from: S('First day, YYYY-MM-DD (default: 30 days ago)'), to: S('Last day, YYYY-MM-DD (default: today)'), kind: S('out | in | move | adj | back', { enum: ['out', 'in', 'move', 'adj', 'back'] }), category: S('Category or sub, id or 中文 name'), account: S('Account name or id'), words: S('Words in the note or the store'), limit: N('At most this many (default 50, max 300)') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'money', (b, now) => {
          const to = isDay(a.to) ? a.to : dayOf(now);
          const from = isDay(a.from) ? a.from : dayOf(now - 30 * DAY);
          const acct = a.account ? acctOf(b, a.account) : null;
          if (a.account && !acct) fail(`No account "${a.account}". Call money_accounts.`);
          const catRef = a.category ? [...builtCat.keys(), ...Object.keys(obj(b.cats))].map(id => catOf(b, id)).find(c => c && (c.id === a.category || c.zh === a.category)) : null;
          if (a.category && !catRef) fail(`No category "${a.category}". Call money_categories.`);
          const w = String(a.words || '').toLowerCase();
          const list = live(b.entries)
            .filter(e => e.d >= from && e.d <= to && (!a.kind || e.k === a.kind) && (!acct || e.a === acct.id || e.to === acct.id) && (!catRef || e.cat === catRef.id || e.sub === catRef.id) && (!w || `${e.note || ''} ${e.inv?.seller || ''}`.toLowerCase().includes(w)))
            .sort((x, y) => (y.d > x.d ? 1 : y.d < x.d ? -1 : (y.t || y.u || 0) - (x.t || x.u || 0)));
          const n = Math.max(1, Math.min(300, Number(a.limit) || 50));
          return { from, to, count: list.length, entries: list.slice(0, n).map(e => shownEntry(b, e)), ...(list.length > n ? { more: list.length - n } : {}) };
        })
    },
    {
      name: 'money_summary',
      title: 'Orbit Money: a month’s spending and income',
      description: 'One month in Orbit Money (default this month, Taiwan time): total spending and income, spending by category (net of money back, fees under 稅費), income by category, and each budget with what is used and left.',
      inputSchema: schema({ month: S('YYYY-MM') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'money', (b, now) => {
          const ym = /^\d{4}-\d{2}$/.test(a.month || '') ? a.month : dayOf(now).slice(0, 7);
          const ls = lines(b, `${ym}-01`, `${ym}-31`);
          const sum = (k, by) => {
            const m = new Map();
            for (const l of ls) if (l.k === k) m.set(by(l), (m.get(by(l)) || 0) + l.amt);
            return [...m].filter(([, v]) => v).sort((x, y) => y[1] - x[1]).map(([id, amount]) => ({ category: id, name: id === 'adj' ? '調整餘額' : catName(b, id), amount: Math.round(amount) }));
          };
          const spent = ls.filter(l => l.k === 'out').reduce((s, l) => s + l.amt, 0);
          const income = ls.filter(l => l.k === 'in').reduce((s, l) => s + l.amt, 0);
          const byCat = sum('out', l => l.cat);
          const budgets = live(b.budgets).map(x => {
            const used = x.cat ? byCat.find(c => c.category === x.cat)?.amount || 0 : Math.round(spent);
            return { category: x.cat || '', name: x.cat ? catName(b, x.cat) : '全部', budget: Number(x.amt) || 0, used, left: (Number(x.amt) || 0) - used };
          });
          return { month: ym, spending: Math.round(spent), income: Math.round(income), net: Math.round(income - spent), spendingByCategory: byCat, incomeByCategory: sum('in', l => l.cat), budgets };
        })
    },
    {
      name: 'money_add',
      title: 'Orbit Money: log an entry (記一筆)',
      description: 'Log one entry in Orbit Money: a spend (out), an income (in) or a move between the person’s own accounts (move, e.g. paying a credit card bill or topping up 悠遊卡). Amount in whole NT$. Account by its name from money_accounts (the account paid from or into; for move, `to` is the other). Category and sub by id or 中文 name from money_categories (not for move). Ask the person when the account or category is unclear rather than guessing.',
      inputSchema: schema({ kind: S('out | in | move', { enum: ['out', 'in', 'move'] }), amount: N('Whole NT$, more than 0'), date: S('YYYY-MM-DD (default today, Taiwan time)'), account: S('Account name or id'), to: S('For move: the account the money goes into'), category: S('Category id or 中文 name (out/in)'), sub: S('Sub id or 中文 name'), note: S('A short note, e.g. the store or what it was'), fee: N('A fee on top (手續費), NT$') }, ['kind', 'amount', 'account']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'money', (b, now) => {
          const k = a.kind;
          if (!KINDS[k]) fail('kind is out, in or move.');
          const amt = Math.round(Number(a.amount));
          if (!(amt > 0) || amt > 1e9) fail('amount is a whole NT$ above 0.');
          const acct = acctOf(b, a.account);
          if (!acct) fail(`No account "${a.account}". Call money_accounts.`);
          const to = k === 'move' ? acctOf(b, a.to) : null;
          if (k === 'move' && (!to || to.id === acct.id)) fail('A move needs `to`, another account.');
          const { cat, sub } = k === 'move' ? { cat: '', sub: '' } : pickCat(b, k, a.category, a.sub);
          const d = a.date ? (isDay(a.date) ? a.date : fail('date is YYYY-MM-DD.')) : dayOf(now);
          const id = `${now.toString(36)}${rid('', 6)}`;
          const fee = Math.max(0, Math.round(Number(a.fee) || 0));
          const e = { id, d, k, amt, cat, sub, note: text(a.note, 60), a: acct.id, ...(to ? { to: to.id } : {}), ...(fee && k !== 'in' ? { fee } : {}), t: now, u: now };
          b.entries = { ...obj(b.entries), [id]: e };
          return { value: b, result: { logged: shownEntry(b, e) } };
        })
    },
    {
      name: 'money_edit',
      title: 'Orbit Money: change an entry',
      description: 'Change one Orbit Money entry (its id from money_entries): amount, date, category, sub, note, account, to (for a move) or fee. Only the fields given change.',
      inputSchema: schema({ id: S('The entry’s id'), amount: N('Whole NT$'), date: S('YYYY-MM-DD'), category: S('Category id or 中文 name'), sub: S('Sub id or 中文 name'), note: S('Note'), account: S('Account name or id'), to: S('For a move: the other account'), fee: N('Fee, NT$ (0 removes it)') }, ['id']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'money', (b, now) => {
          const e = obj(b.entries)[a.id];
          if (!e || e.del) fail(`No entry ${a.id}. Call money_entries.`);
          const x = { ...e };
          if (a.amount != null) {
            const amt = Math.round(Number(a.amount));
            if (!(amt > 0) && x.k !== 'adj') fail('amount is a whole NT$ above 0.');
            x.amt = amt;
          }
          if (a.date != null) x.d = isDay(a.date) ? a.date : fail('date is YYYY-MM-DD.');
          if (a.category != null || a.sub != null) Object.assign(x, pickCat(b, x.k, a.category ?? (a.sub ? x.cat : ''), a.sub ?? ''));
          if (a.note != null) x.note = text(a.note, 60);
          if (a.account != null) x.a = acctOf(b, a.account)?.id || fail(`No account "${a.account}".`);
          if (a.to != null && x.k === 'move') x.to = acctOf(b, a.to)?.id || fail(`No account "${a.to}".`);
          if (a.fee != null) {
            const fee = Math.max(0, Math.round(Number(a.fee) || 0));
            if (fee) x.fee = fee;
            else delete x.fee;
          }
          x.u = now;
          b.entries[x.id] = x;
          return { value: b, result: { changed: shownEntry(b, x) } };
        })
    },
    {
      name: 'money_delete',
      title: 'Orbit Money: remove an entry',
      description: 'Remove one Orbit Money entry by its id (from money_entries). Confirm with the person first, naming the entry.',
      inputSchema: schema({ id: S('The entry’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'money', (b, now) => {
          const e = obj(b.entries)[a.id];
          if (!e || e.del) fail(`No entry ${a.id}.`);
          const was = shownEntry(b, e);
          b.entries[a.id] = { id: a.id, u: now, del: 1 };
          return { value: b, result: { removed: was } };
        })
    },
    {
      name: 'money_budget_set',
      title: 'Orbit Money: set a monthly budget',
      description: 'Set a month’s spending budget in Orbit Money: for one spending category (id or 中文 name), or for everything (no category). Amount 0 removes that budget.',
      inputSchema: schema({ category: S('Spending category id or 中文 name; leave out for all spending'), amount: N('NT$ a month; 0 removes') }, ['amount']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'money', (b, now) => {
          const cat = a.category ? pickCat(b, 'out', a.category, '').cat : '';
          const amt = Math.max(0, Math.round(Number(a.amount) || 0));
          b.budgets = obj(b.budgets);
          const had = live(b.budgets).find(x => (x.cat || '') === cat);
          if (!amt) {
            if (had) b.budgets[had.id] = { id: had.id, u: now, del: 1 };
          } else {
            const id = had?.id || `${now.toString(36)}${rid('', 6)}`;
            b.budgets[id] = { ...(had || {}), id, cat, amt, u: now };
          }
          return { value: b, result: { budget: { category: cat || 'all', name: cat ? catName(b, cat) : '全部', amount: amt } } };
        })
    }
  ];

  // ---- Orbit Class (課表) --------------------------------------------------------------
  // The stored timetable (Orbit-Class's v2 array): [0] order, [1] subjects [[code, name, teacher, room]],
  // [2] week by weekday (0 Sun) [[code per period]], [3] bells [[start, end]], [5] countdowns
  // [[name, start, end]], [11] swaps [[dayA, periodA, dayB, periodB]] (periods from 0), [14] todos
  // [[id, kind, subject, text, due, done, min, plan, doneOn]], [15] school.
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const TODO_KINDS = { hw: '作業', test: '考試', bring: '要帶', do: '要做', study: '讀書' };
  const arr = (v, i) => (Array.isArray(v[i]) ? v[i] : (v[i] = []));
  const subjectsOf = v => arr(v, 1).filter(Array.isArray);
  const subjectName = (v, code) => subjectsOf(v).find(s => s[0] === code)?.[1] || code || '';
  const findSubject = (v, ref) => {
    if (ref == null || ref === '') return '';
    const r = String(ref).trim();
    const hit = subjectsOf(v).find(s => s[0] === r) || subjectsOf(v).find(s => s[1] === r) || subjectsOf(v).find(s => String(s[1] || '').includes(r));
    return hit ? hit[0] : fail(`No subject "${r}" in the timetable. Call class_timetable for the subjects.`);
  };
  const weekdayOf = day => new Date(`${day}T00:00:00Z`).getUTCDay();
  // One day's periods, the swaps for that date applied.
  function dayLessons(v, day) {
    const wd = weekdayOf(day);
    const base = arr(v, 2)[wd] || [];
    const bells = arr(v, 3);
    const out = base.map(code => code || '');
    for (const s of arr(v, 11)) {
      if (!Array.isArray(s)) continue;
      const [da, pa, db, pb] = s;
      const other = (d, p) => (arr(v, 2)[weekdayOf(d)] || [])[p] || '';
      if (da === day && db) out[pa] = other(db, pb);
      if (db === day && da) out[pb] = other(da, pa);
    }
    return out.map((code, i) => ({ period: i + 1, subject: subjectName(v, code), ...(code ? { code } : {}), ...(bells[i] ? { time: `${bells[i][0]}–${bells[i][1]}` } : {}) }));
  }
  const shownTodo = (v, t) => ({ id: t[0], kind: t[1], kindName: TODO_KINDS[t[1]] || t[1], ...(t[2] ? { subject: subjectName(v, t[2]) } : {}), text: t[3], ...(t[4] ? { due: t[4] } : {}), done: Boolean(t[5]) });
  const todoAt = (v, id) => {
    const list = arr(v, 14);
    const i = list.findIndex(t => Array.isArray(t) && t[0] === id);
    return i < 0 ? fail(`No to-do ${id}. Call class_todos.`) : i;
  };
  const classEdit = (ctx, fn) =>
    edit(ctx, 'orbit', (v, now) => {
      if (!Array.isArray(v)) fail('Orbit Class’s data isn’t a timetable this version knows.');
      return fn(v, now);
    });

  const klass = [
    {
      name: 'class_timetable',
      title: 'Orbit Class: the timetable',
      description: 'Orbit Class (課表): one day’s lessons (a date, with that date’s 調課 swaps applied, default today in Taiwan) or the whole week, with bell times and the subjects (name, teacher, room). Periods count from 1 (第1節).',
      inputSchema: schema({ date: S('YYYY-MM-DD (default today)'), week: B('The whole week instead of one day') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'orbit', (v, now) => {
          if (!Array.isArray(v)) fail('Not a timetable this version knows.');
          const subjects = subjectsOf(v).map(s => ({ code: s[0], name: s[1], ...(s[2] ? { teacher: s[2] } : {}), ...(s[3] ? { room: s[3] } : {}) }));
          if (a.week) return { week: arr(v, 2).map((codes, wd) => ({ weekday: `星期${WEEK[wd]}`, lessons: (codes || []).map((c, i) => ({ period: i + 1, subject: subjectName(v, c) })) })).filter(d => d.lessons.some(l => l.subject)), subjects };
          const day = isDay(a.date) ? a.date : dayOf(now);
          return { date: day, weekday: `星期${WEEK[weekdayOf(day)]}`, lessons: dayLessons(v, day), subjects, ...(v[15] ? { school: v[15] } : {}) };
        })
    },
    {
      name: 'class_todos',
      title: 'Orbit Class: to-dos',
      description: 'Orbit Class’s to-dos (作業, 考試, 要帶, 要做, 讀書) with subject and due day, and its countdowns (段考, 學測…). Not done first; done ones only when asked.',
      inputSchema: schema({ done: B('Include finished ones') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'orbit', (v, now) => {
          const todos = arr(v, 14).filter(t => Array.isArray(t) && (a.done || !t[5])).map(t => shownTodo(v, t)).sort((x, y) => String(x.due || '9').localeCompare(String(y.due || '9')));
          const today = dayOf(now);
          const countdowns = arr(v, 5).filter(Array.isArray).map(c => ({ name: c[0], start: c[1], ...(c[2] ? { end: c[2] } : {}), daysLeft: isDay(c[1]) ? Math.round((Date.parse(c[1]) - Date.parse(today)) / DAY) : null }));
          return { todos, countdowns };
        })
    },
    {
      name: 'class_todo_add',
      title: 'Orbit Class: add a to-do',
      description: 'Add a to-do in Orbit Class: kind hw (作業), test (考試), bring (要帶), do (要做) or study (讀書); text up to 60 characters; the subject (name or code from class_timetable, optional) and the due day.',
      inputSchema: schema({ text: S('What it is, ≤60 characters'), kind: S('hw | test | bring | do | study', { enum: Object.keys(TODO_KINDS) }), subject: S('Subject name or code'), due: S('YYYY-MM-DD') }, ['text']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, (v, now) => {
          const t = text(a.text, 60) || fail('text is needed.');
          const kind = TODO_KINDS[a.kind] ? a.kind : 'hw';
          const due = a.due ? (isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.')) : '';
          const id = `${now.toString(36)}${rid('', 3)}`.slice(-10);
          const row = [id, kind, findSubject(v, a.subject), t, due, 0, 0, '', ''];
          arr(v, 14).push(row);
          return { value: v, result: { added: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_update',
      title: 'Orbit Class: change or finish a to-do',
      description: 'Change an Orbit Class to-do by id (from class_todos): mark it done (done: true) or not, or change its text, kind, subject or due day.',
      inputSchema: schema({ id: S('The to-do’s id'), done: B('Finished'), text: S('New text'), kind: S('hw | test | bring | do | study', { enum: Object.keys(TODO_KINDS) }), subject: S('Subject name or code ("" for none)'), due: S('YYYY-MM-DD ("" for none)') }, ['id']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, (v, now) => {
          const row = arr(v, 14)[todoAt(v, a.id)];
          while (row.length < 9) row.push(row.length === 5 || row.length === 6 ? 0 : '');
          if (a.done != null) {
            row[5] = a.done ? 1 : 0;
            row[8] = a.done ? dayOf(now) : '';
          }
          if (a.text != null) row[3] = text(a.text, 60) || fail('text can’t be empty.');
          if (a.kind != null) row[1] = TODO_KINDS[a.kind] ? a.kind : fail('kind is hw, test, bring, do or study.');
          if (a.subject != null) row[2] = findSubject(v, a.subject);
          if (a.due != null) row[4] = a.due === '' ? '' : isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.');
          return { value: v, result: { changed: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_delete',
      title: 'Orbit Class: remove a to-do',
      description: 'Remove an Orbit Class to-do by id. (To mark one finished, use class_todo_update with done: true instead.)',
      inputSchema: schema({ id: S('The to-do’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const list = arr(v, 14);
          const [row] = list.splice(todoAt(v, a.id), 1);
          return { value: v, result: { removed: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_countdown_add',
      title: 'Orbit Class: add a countdown',
      description: 'Add a countdown in Orbit Class (e.g. 第二次段考, 學測): its name and the day it starts (and ends, for an event over several days).',
      inputSchema: schema({ name: S('Name, ≤20 characters'), start: S('YYYY-MM-DD'), end: S('YYYY-MM-DD (optional)') }, ['name', 'start']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const name = text(a.name, 20) || fail('name is needed.');
          if (!isDay(a.start) || (a.end && !isDay(a.end))) fail('Days are YYYY-MM-DD.');
          arr(v, 5).push([name, a.start, a.end || a.start]);
          return { value: v, result: { added: { name, start: a.start, end: a.end || a.start } } };
        })
    },
    {
      name: 'class_countdown_delete',
      title: 'Orbit Class: remove a countdown',
      description: 'Remove an Orbit Class countdown by its exact name (from class_todos).',
      inputSchema: schema({ name: S('The countdown’s name') }, ['name']),
      annotations: DEL,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const list = arr(v, 5);
          const i = list.findIndex(c => Array.isArray(c) && c[0] === a.name);
          if (i < 0) fail(`No countdown "${a.name}".`);
          list.splice(i, 1);
          return { value: v, result: { removed: a.name } };
        })
    },
    {
      name: 'class_lesson_set',
      title: 'Orbit Class: change a lesson in the weekly timetable',
      description: 'Set which subject is in one period of the regular weekly timetable (every week, not one date): weekday 1–5 (星期一 to 五; 6 星期六), period from 1, and a subject already in the timetable (name or code), or "" to leave it empty.',
      inputSchema: schema({ weekday: N('1 Monday … 6 Saturday (0 Sunday)'), period: N('第幾節, from 1'), subject: S('Subject name or code, or "" for none') }, ['weekday', 'period', 'subject']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const wd = Number(a.weekday);
          const p = Number(a.period) - 1;
          if (!(wd >= 0 && wd <= 6 && Number.isInteger(wd))) fail('weekday is 0–6.');
          if (!(p >= 0 && p < 14 && Number.isInteger(p))) fail('period is 1 or more.');
          const week = arr(v, 2);
          while (week.length <= wd) week.push([]);
          const day = Array.isArray(week[wd]) ? week[wd] : (week[wd] = []);
          while (day.length <= p) day.push('');
          const was = subjectName(v, day[p]);
          day[p] = a.subject === '' ? '' : findSubject(v, a.subject);
          return { value: v, result: { weekday: `星期${WEEK[wd]}`, period: p + 1, was, now: subjectName(v, day[p]) } };
        })
    }
  ];

  // ---- Orbit Transit (交通) ------------------------------------------------------------
  const PLACE_ICONS = ['home', 'work', 'school', 'pin', 'star'];
  const coords = (lat, lon) => {
    const la = Number(lat);
    const lo = Number(lon);
    if (!(la >= 20 && la <= 27 && lo >= 116 && lo <= 124)) fail('lat/lon must be a place in Taiwan (lat 20–27, lon 116–124).');
    return { lat: Math.round(la * 1e6) / 1e6, lon: Math.round(lo * 1e6) / 1e6 };
  };
  const transitEdit = (ctx, fn) =>
    edit(ctx, 'transit', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  const placeRef = (v, ref) => (Array.isArray(v.places) ? v.places : []).find(p => p.id === ref || p.name === ref) || null;
  const transit = [
    {
      name: 'transit_saved',
      title: 'Orbit Transit: saved places, trips and stops',
      description: 'Orbit Transit (交通): the saved places (家, 公司, 學校…), saved trips (where to, the time and days it’s taken), the bus stops followed in groups, and the travel settings (which modes, TPASS, YouBike).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'transit', v => ({
          places: (v.places || []).map(p => ({ id: p.id, name: p.name, icon: p.icon, lat: p.lat, lon: p.lon, ...(p.address ? { address: p.address } : {}) })),
          trips: (v.saved || []).map(s => ({ id: s.id, name: s.name, from: s.from?.name || '目前位置', to: s.to?.name, ...(s.time ? { time: s.time, by: s.by } : {}), ...(s.days?.length ? { days: s.days.map(d => `星期${WEEK[d]}`) } : {}), ...(s.date ? { date: s.date } : {}) })),
          stops: (v.groups || []).map(g => ({ group: g.name, items: (g.items || []).map(i => [i.route, i.stop, i.headsign].filter(Boolean).join(' · ')) })),
          prefs: v.prefs || {}
        }))
    },
    {
      name: 'transit_place_add',
      title: 'Orbit Transit: save a place',
      description: 'Save a place in Orbit Transit (up to 20): a name, its coordinates (lat/lon in Taiwan; look them up, don’t guess), an icon (home, work, school, pin, star) and an address if known.',
      inputSchema: schema({ name: S('Name, ≤20 characters'), lat: N('Latitude'), lon: N('Longitude'), icon: S('home | work | school | pin | star', { enum: PLACE_ICONS }), address: S('Address') }, ['name', 'lat', 'lon']),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          v.places = Array.isArray(v.places) ? v.places : [];
          if (v.places.length >= 20) fail('Orbit Transit keeps 20 places; remove one first.');
          const p = { id: rid('pl'), name: text(a.name, 20) || fail('name is needed.'), icon: PLACE_ICONS.includes(a.icon) ? a.icon : 'pin', ...coords(a.lat, a.lon), ...(a.address ? { address: text(a.address, 80) } : {}) };
          v.places.push(p);
          return { value: v, result: { saved: p } };
        })
    },
    {
      name: 'transit_place_remove',
      title: 'Orbit Transit: remove a saved place',
      description: 'Remove a saved place in Orbit Transit by its id or exact name.',
      inputSchema: schema({ place: S('Its id or name') }, ['place']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const p = placeRef(v, a.place) || fail(`No saved place "${a.place}".`);
          v.places = v.places.filter(x => x !== p);
          return { value: v, result: { removed: p.name } };
        })
    },
    {
      name: 'transit_trip_add',
      title: 'Orbit Transit: save a trip',
      description: 'Save a trip in Orbit Transit (up to 20), shown with its next departures: where to (a saved place’s name, or a name with lat/lon), from (a saved place, or left out for wherever the phone is), and optionally a time (HH:MM) to depart or arrive by, the weekdays it’s taken (0 Sunday … 6 Saturday) or one date.',
      inputSchema: schema({ name: S('Name, ≤20 characters'), to: S('A saved place’s name, or a destination name with toLat/toLon'), toLat: N('Destination latitude'), toLon: N('Destination longitude'), from: S('A saved place’s name (default: where the phone is)'), time: S('HH:MM'), by: S('depart | arrive', { enum: ['depart', 'arrive'] }), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays, 0 Sunday … 6 Saturday' }, date: S('One day, YYYY-MM-DD') }, ['to']),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          v.saved = Array.isArray(v.saved) ? v.saved : [];
          if (v.saved.length >= 20) fail('Orbit Transit keeps 20 trips; remove one first.');
          const pt = (ref, lat, lon) => {
            const p = placeRef(v, ref);
            if (p) return { name: p.name, lat: p.lat, lon: p.lon };
            if (lat == null) fail(`"${ref}" isn’t a saved place: give its lat/lon too.`);
            return { name: text(ref, 30), ...coords(lat, lon) };
          };
          const to = pt(a.to, a.toLat, a.toLon);
          const from = a.from ? pt(a.from) : null;
          if (a.time != null && !isClock(a.time)) fail('time is HH:MM.');
          if (a.date != null && !isDay(a.date)) fail('date is YYYY-MM-DD.');
          const s = { id: rid('tr'), name: text(a.name, 20) || to.name, from, to, time: a.time || '', by: a.by === 'arrive' ? 'arrive' : 'depart', days: [...new Set((a.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort(), date: a.date || '' };
          v.saved.push(s);
          return { value: v, result: { saved: { id: s.id, name: s.name, from: from?.name || '目前位置', to: to.name, time: s.time, by: s.by, days: s.days, date: s.date } } };
        })
    },
    {
      name: 'transit_trip_remove',
      title: 'Orbit Transit: remove a saved trip',
      description: 'Remove a saved trip in Orbit Transit by its id or exact name (from transit_saved).',
      inputSchema: schema({ trip: S('Its id or name') }, ['trip']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const s = (v.saved || []).find(x => x.id === a.trip || x.name === a.trip) || fail(`No saved trip "${a.trip}".`);
          v.saved = v.saved.filter(x => x !== s);
          return { value: v, result: { removed: s.name } };
        })
    },
    {
      name: 'transit_prefs_set',
      title: 'Orbit Transit: travel settings',
      description: 'Change Orbit Transit’s route settings: which modes to use (bus, tra 台鐵, hsr 高鐵, metro 捷運, bike YouBike), whether the person has a TPASS, and which maps app opens (google or apple). Only what’s given changes.',
      inputSchema: schema({ bus: B('Buses'), tra: B('台鐵'), hsr: B('高鐵'), metro: B('捷運'), bike: B('YouBike'), tpass: B('Has a TPASS'), maps: S('google | apple', { enum: ['google', 'apple'] }) }),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const prefs = (v.prefs = obj(v.prefs));
          prefs.modes = obj(prefs.modes);
          for (const k of ['bus', 'tra', 'hsr', 'metro', 'bike']) if (typeof a[k] === 'boolean') prefs.modes[k] = a[k];
          if (typeof a.tpass === 'boolean') prefs.tpass = a.tpass;
          if (a.maps) prefs.maps = a.maps === 'apple' ? 'apple' : 'google';
          return { value: v, result: { prefs } };
        })
    }
  ];

  // ---- Orbit Weather (天氣) ------------------------------------------------------------
  const livePins = v => (Array.isArray(v.pins) ? v.pins : []).filter(p => !(obj(v.gone)[p.id] >= (p.t || 0)));
  const shownPin = p => ({ id: p.id, name: p.name, ...(p.county ? { county: p.county } : {}), ...(p.town ? { town: p.town } : {}), lat: p.lat, lon: p.lon, ...(p.days?.length ? { days: p.days.map(d => `星期${WEEK[d]}`), from: p.from, to: p.to } : {}), ...(p.home ? { home: true } : {}) });
  const pinOf = (v, ref) => livePins(v).find(p => p.id === ref || p.name === ref) || fail(`No pinned place "${ref}". Call weather_pins.`);
  const weatherEdit = (ctx, fn) =>
    edit(ctx, 'weather', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  const pinFields = (p, a, now) => {
    if (a.name != null) p.name = text(a.name, 20) || fail('name can’t be empty.');
    if (a.lat != null || a.lon != null) Object.assign(p, coords(a.lat ?? p.lat, a.lon ?? p.lon));
    if (a.county != null) p.county = text(a.county, 10);
    if (a.town != null) p.town = text(a.town, 10);
    if (a.days != null) p.days = [...new Set(a.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (a.from != null) p.from = isClock(a.from) ? a.from : fail('from is HH:MM.');
    if (a.to != null) p.to = isClock(a.to) ? a.to : fail('to is HH:MM.');
    p.t = now;
    return p;
  };
  const PIN_PROPS = { name: S('Name, ≤20 characters'), lat: N('Latitude'), lon: N('Longitude'), county: S('縣市, e.g. 新竹縣'), town: S('鄉鎮市區, e.g. 竹東鎮'), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays the person is there, 0 Sunday … 6 Saturday' }, from: S('HH:MM they arrive (default 07:00)'), to: S('HH:MM they leave (default 17:00)') };
  // The forecast the app shows (weather.js cellForecast, the same cell and cache), said plainly.
  const twClock = t => new Date(t + TPE).toISOString().slice(11, 16);
  const condText = c => (c && typeof c === 'object' ? c.text || '' : c || '');
  function forecastOf(r, now) {
    const hours = (r.hours || []).filter(h => h.t + 3_600_000 > now).slice(0, 24);
    return {
      place: r.place ? `${r.place.county || ''}${r.place.town || ''}` : null,
      ...(r.headline ? { summary: r.headline } : {}),
      now: r.now ? { temp: r.now.temp, feels: r.now.feels, humidity: r.now.humidity, condition: condText(r.now.condition), ...(r.now.rain1h != null ? { rainLastHour: r.now.rain1h } : {}), ...(r.now.uv != null ? { uv: r.now.uv } : {}) } : null,
      alerts: (r.alerts || []).map(a => ({ title: a.title, ...(a.text ? { text: text(a.text, 300) } : {}), ...(a.to ? { until: `${dayOf(a.to)} ${twClock(a.to)}` } : {}) })),
      advice: (r.advice || []).map(x => x.text).filter(Boolean),
      hours: hours.map(h => ({ time: `${dayOf(h.t) === dayOf(now) ? '' : '明天 '}${twClock(h.t)}`, temp: h.temp, rain: h.pop, condition: condText(h.condition) })),
      days: (r.days || []).slice(0, 7).map(d => ({ date: d.date, weekday: `星期${WEEK[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}`, high: d.hi, low: d.lo, rain: d.pop, condition: condText(d.day?.condition) })),
      ...(r.air?.aqi != null ? { air: { aqi: r.air.aqi, level: r.air.level, ...(r.air.station?.name ? { station: r.air.station.name } : {}) } } : {}),
      units: '°C; rain is the chance in %'
    };
  }
  const weather = [
    {
      name: 'weather_forecast',
      title: 'Orbit Weather: the forecast',
      description: 'The forecast Orbit Weather shows for a place: now (temperature, feels like, humidity, the sky), CWA warnings, the app’s advice (umbrella, sunscreen, what to wear), the next 24 hours and 7 days (high, low, chance of rain), and the air (AQI). `pin`: a pinned place by name or id (default 家, the home pin, else the first); or `place`: any 縣市/鄉鎮 in Taiwan (竹北市, 臺北市大安區…); or lat and lon.',
      inputSchema: schema({ pin: S('A pinned place’s name or id (家, 學校…)'), place: S('A 縣市 or 鄉鎮市區 in Taiwan'), lat: N('Latitude'), lon: N('Longitude') }),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        let at = null;
        let name = '';
        if (a.lat != null && a.lon != null) {
          if (!(Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180)) fail('lat and lon are a place’s coordinates.');
          at = { lat: Number(a.lat), lon: Number(a.lon) };
        } else if (a.place) {
          const want = String(a.place).replace(/台/g, '臺').replace(/\s+/g, '');
          const towns = (await pub(ctx, 'weatherTowns')) || [];
          const t = towns.find(([c, tn]) => `${c}${tn}` === want || tn === want) || towns.find(([c, tn]) => `${c}${tn}`.includes(want)) || towns.find(([c]) => c === want);
          if (!t) fail(`No place "${a.place}" in Taiwan’s 鄉鎮市區.`);
          at = { lat: t[2], lon: t[3] };
          name = `${t[0]}${t[1]}`;
        } else {
          const { value } = await current(ctx, 'weather');
          const pins = value ? livePins(value) : [];
          const p = a.pin ? pinOf(value || {}, a.pin) : pins.find(x => x.home) || pins[0];
          if (!p) fail('No place pinned in Orbit Weather: give place (a 縣市/鄉鎮) instead.');
          at = { lat: p.lat, lon: p.lon };
          name = p.name;
        }
        const r = await pub(ctx, 'weatherAt', at.lat, at.lon);
        if (!r || (!r.hours && !r.now)) fail('The forecast can’t be read just now; try again in a minute.');
        return { for: name || null, ...forecastOf(r, now) };
      }
    },
    {
      name: 'weather_pins',
      title: 'Orbit Weather: pinned places',
      description: 'Orbit Weather (天氣): the places pinned for forecasts (up to 8), each with its 縣市/鄉鎮, coordinates, and the weekdays and hours the person is there (for its rain alerts).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) => view(ctx, 'weather', v => ({ pins: livePins(v).map(shownPin) }))
    },
    {
      name: 'weather_pin_add',
      title: 'Orbit Weather: pin a place',
      description: 'Pin a place in Orbit Weather (up to 8): a name and its coordinates in Taiwan (look them up), its 縣市 and 鄉鎮市區 if known, and the weekdays and hours the person is there.',
      inputSchema: schema(PIN_PROPS, ['name', 'lat', 'lon']),
      annotations: RW,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          if (livePins(v).length >= 8) fail('Orbit Weather pins 8 places; remove one first.');
          const p = pinFields({ id: rid('p', 6), from: '07:00', to: '17:00', days: [] }, a, now);
          v.pins = [...(Array.isArray(v.pins) ? v.pins : []), p];
          return { value: v, result: { pinned: shownPin(p) } };
        })
    },
    {
      name: 'weather_pin_edit',
      title: 'Orbit Weather: change a pinned place',
      description: 'Change a pinned place in Orbit Weather (by id or name): its name, place, or the weekdays and hours the person is there. Only what’s given changes.',
      inputSchema: schema({ pin: S('The pin’s id or name'), ...PIN_PROPS }, ['pin']),
      annotations: RW,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          const p = pinFields(pinOf(v, a.pin), a, now);
          return { value: v, result: { changed: shownPin(p) } };
        })
    },
    {
      name: 'weather_pin_remove',
      title: 'Orbit Weather: unpin a place',
      description: 'Remove a pinned place from Orbit Weather by id or name.',
      inputSchema: schema({ pin: S('The pin’s id or name') }, ['pin']),
      annotations: DEL,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          const p = pinOf(v, a.pin);
          v.pins = v.pins.filter(x => x.id !== p.id);
          v.gone = { ...obj(v.gone), [p.id]: now };
          return { value: v, result: { removed: p.name } };
        })
    }
  ];

  // ---- Orbit News (新聞) ---------------------------------------------------------------
  const topicOf = id => TOPICS.find(t => t.id === id) || null;
  const followed = v => Object.entries(obj(v.follow)).filter(([, m]) => m > 0);
  const shownFollow = k => (k.startsWith('t:') ? { kind: 'topic', id: k.slice(2), name: topicOf(k.slice(2))?.zh || k.slice(2) } : k.startsWith('o:') ? { kind: 'outlet', id: k.slice(2), name: outletOf(k.slice(2))?.zh || k.slice(2) } : { kind: 'words', id: k.slice(2), name: k.slice(2) });
  // The day's stories as the app lists them (builders/news.js news/index.json in the family's data).
  // (`note`: the editor's title and points, builders/news-edit.js: the story's own or one just written for this ask.)
  const storyOf = (x, mine, note = x.ai) => {
    const items = (x.items || []).map(([o, title, url, at]) => ({ outlet: outletOf(o)?.zh || o, id: o, title, url, at }));
    const own = items.find(i => mine.has(`o:${i.id}`));
    return {
      title: note?.t || x.title,
      ...(note?.t ? { points: note.p || [], outletsTitle: x.title } : {}),
      ...(note?.tz ? { titleZh: note.tz, pointsZh: note.pz || [] } : {}),
      ...(x.sum ? { summary: x.sum } : {}),
      outlets: x.n,
      when: x.at ? `${dayOf(x.at)} ${new Date(x.at + TPE).toISOString().slice(11, 16)}` : null,
      ...(x.live ? { breaking: true } : {}),
      topics: (x.topics || []).map(t => topicOf(t)?.zh || t),
      ...(x.blind ? { oneSided: true } : {}),
      headlines: items.slice(0, 4).map(({ outlet, title, url }) => ({ outlet, title, url })),
      ...(own ? { yourOutlet: { outlet: own.outlet, title: own.title, url: own.url } } : {})
    };
  };
  const news = [
    {
      name: 'news_headlines',
      title: 'Orbit News: today’s stories',
      description: 'The stories on Orbit News now (Taiwan, or the world with intl): each story’s title (the editor’s plain one, with its points, written now where it had none) and the outlets’ own, its summary, how many outlets carry it, when, its topics, whether it’s breaking or one-sided (單邊), and a few outlets’ headlines with links; the person’s followed words, topics and outlets put first. `topic` (id or 中文, e.g. pol 政治) or `words` narrow it.',
      inputSchema: schema({ intl: B('World news instead of Taiwan’s'), topic: S('A topic id or name'), words: S('Words in the story’s headlines'), limit: N('At most this many (default 15, max 40)') }),
      annotations: RO,
      run: async (a, ctx) => {
        const data = await pub(ctx, 'dataJson', 'news/index.json');
        if (!data) fail('The news can’t be read just now; try again in a minute.');
        const { value } = await current(ctx, 'news').catch(() => ({ value: null }));
        const mine = new Set(value ? followed(value).map(([k]) => k) : []);
        const want = a.topic ? TOPICS.find(t => t.id === a.topic || t.zh === a.topic || t.zh.includes(a.topic)) || fail(`No topic "${a.topic}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`) : null;
        const w = String(a.words || '').trim();
        let list = (a.intl ? data.intl : data.tw) || [];
        if (want) list = list.filter(x => (x.topics || []).includes(want.id));
        if (w) list = list.filter(x => [x.title, x.sum, ...(x.items || []).map(i => i[1])].some(t => String(t || '').includes(w)));
        const score = x => [...mine].reduce((n, k) => n + (k.startsWith('t:') && (x.topics || []).includes(k.slice(2)) ? 1 : k.startsWith('o:') && (x.items || []).some(i => i[0] === k.slice(2)) ? 1 : k.startsWith('w:') && [x.title, ...(x.items || []).map(i => i[1])].some(t => String(t || '').includes(k.slice(2))) ? 2 : 0), 0);
        const ranked = list.map((x, i) => ({ x, i, s: score(x) })).sort((p, q) => (q.s > 0) - (p.s > 0) || p.i - q.i);
        const n = Math.max(1, Math.min(40, Number(a.limit) || 15));
        // Read here is read (Jay 12-28 "允許連接器觸發"): the stories listed with no editor's note yet
        // written now, as a phone's screen has them, eight an ask, the asks at once.
        const shown = ranked.slice(0, n);
        // (A world story with an English note only, from before 12-28: its Chinese asked for too.)
        const bare = shown.filter(({ x }) => !x.ai || (a.intl && !x.ai.tz)).map(({ x }) => x.id);
        const asks = [];
        for (let i = 0; i < bare.length; i += 8) asks.push(pub(ctx, 'newsEdit', bare.slice(i, i + 8)));
        const notes = Object.assign({}, ...(await Promise.all(asks)).map(r => r?.edits || {}));
        const kept = shown.filter(({ x }) => !notes[x.id]?.x);
        return { built: data.built ? `${dayOf(data.built)} ${new Date(data.built + TPE).toISOString().slice(11, 16)}` : null, count: list.length, stories: kept.map(({ x, s }) => ({ ...storyOf(x, mine, notes[x.id]?.t ? notes[x.id] : x.ai), ...(s ? { followed: true } : {}) })) };
      }
    },
    {
      name: 'news_follows',
      title: 'Orbit News: what is followed',
      description: 'Orbit News (新聞): the words, topics and outlets the person follows, and the topics and outlets there are to follow (ids for news_follow).',
      inputSchema: schema({ choices: B('Also list every topic and outlet that can be followed') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'news', v => ({
          following: followed(v).sort((x, y) => y[1] - x[1]).map(([k]) => shownFollow(k)),
          ...(a.choices ? { topics: TOPICS.map(t => ({ id: t.id, name: t.zh })), outlets: Object.values(OUTLETS).map(o => ({ id: o.id, name: o.zh })) } : {})
        }))
    },
    {
      name: 'news_follow',
      title: 'Orbit News: follow or stop following',
      description: 'Follow (on: true) or stop following (on: false) in Orbit News: words (any words to watch for, ≤40 characters, e.g. 學測 or 竹東), a topic (its id, see news_follows with choices) or an outlet (its id, e.g. cna).',
      inputSchema: schema({ kind: S('words | topic | outlet', { enum: ['words', 'topic', 'outlet'] }), id: S('The words, or the topic’s or outlet’s id'), on: B('true to follow, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'news', (v, now) => {
          const id = text(a.id, 40);
          if (!id) fail('id is needed.');
          if (a.kind === 'topic' && !topicOf(id)) fail(`No topic "${id}". One of: ${TOPICS.map(t => `${t.id} ${t.zh}`).join(', ')}.`);
          if (a.kind === 'outlet' && !outletOf(id)) fail(`No outlet "${id}".`);
          const key = `${a.kind === 'topic' ? 't' : a.kind === 'outlet' ? 'o' : 'w'}:${id}`;
          const min = Math.floor(now / 60_000);
          v.follow = { ...obj(v.follow), [key]: a.on ? min : -min };
          return { value: v, result: { ...shownFollow(key), following: Boolean(a.on) } };
        })
    },
    {
      name: 'news_reading',
      title: 'Orbit News: reading habits',
      description: 'What the person read in Orbit News lately: stories opened and which outlets they tapped, by day (last 14 days).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'news', (v, now) => {
          const since = dayOf(now - 14 * DAY);
          const days = Object.entries(obj(v.days)).filter(([d]) => d >= since).sort().map(([d, o]) => ({ date: d, outlets: Object.entries(obj(o)).map(([id, n]) => ({ outlet: outletOf(id)?.zh || id, taps: n })) }));
          return { storiesRead: Object.keys(obj(v.read)).length, days };
        })
    }
  ];

  // ---- Orbit Words (單字) --------------------------------------------------------------
  // (Orbit-Words lib/words.mjs packProgress: w[key] = [box, due day, answers, right, at (s), …, outcome at 10];
  // marks[key] = [1 marked / 0, when (s)], the later winning; a day is Taiwan's day number.)
  const MASTERED = 4;
  const keyOf = w => String(w || '').normalize('NFKC').toLowerCase().replace(/’/g, "'").trim();
  const dayNum = t => Math.floor((t + TPE) / DAY);
  const rowOf = a => (Array.isArray(a) ? { box: a[0] || 0, due: a[1] || 0, answers: a[2] || 0, right: a[3] || 0, at: (a[4] || 0) * 1000, missed: a[10] === 2 } : null);
  // The list's own senses (Orbit-Words data/words.json: [word, part of speech, level, senses, KK]).
  const dictionary = ctx => kept('words', 6 * 3_600_000, async () => {
    const rows = await pub(ctx, 'siteJson', 'words/data/words.json');
    return Array.isArray(rows) ? new Map(rows.filter(Array.isArray).map(r => [keyOf(r[0]), r])) : null;
  });
  const senseOf = (d, k) => {
    const r = d?.get(k);
    return r ? { meaning: String(r[3] || '').split('\n').join('；'), ...(r[4] ? { kk: `[${r[4]}]` } : {}), level: r[2] } : {};
  };
  const shownWord = (k, r, today) => ({ word: k, box: r.box, mastered: r.box >= MASTERED, answers: r.answers, right: r.right, due: r.due <= today ? 'today' : new Date(r.due * DAY).toISOString().slice(0, 10), ...(r.missed ? { lastMissed: true } : {}) });
  const words = [
    {
      name: 'words_progress',
      title: 'Orbit Words: progress',
      description: 'Orbit Words (單字, 學測/英檢 vocabulary): words learnt, mastered (box 4+), due for review today, missed last time, bookmarked, and the levels being studied.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', (v, now) => {
          const today = dayNum(now);
          const rows = Object.values(obj(v.w)).map(rowOf).filter(r => r?.box);
          return { learnt: rows.length, mastered: rows.filter(r => r.box >= MASTERED).length, dueToday: rows.filter(r => r.due <= today).length, missedLastTime: rows.filter(r => r.missed).length, bookmarked: Object.values(obj(v.marks)).filter(m => m?.[0] === 1).length, levels: v.levels || [], mode: v.mode || null };
        })
    },
    {
      name: 'words_list',
      title: 'Orbit Words: words to review',
      description: 'Words in Orbit Words by group: due (該複習, due today or before), missed (答錯, last answer wrong), learning (not yet mastered) or marked (收藏, bookmarked); each with its Chinese meaning and KK as the app teaches it, its box and answers. For quizzing the person or planning review.',
      inputSchema: schema({ group: S('due | missed | learning | marked', { enum: ['due', 'missed', 'learning', 'marked'] }), limit: N('At most this many (default 50, max 300)') }, ['group']),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const today = dayNum(now);
          const marks = obj(v.marks);
          const all = Object.entries(obj(v.w)).map(([k, x]) => [k, rowOf(x)]).filter(([, r]) => r);
          const fits = {
            due: ([, r]) => r.box && r.due <= today,
            missed: ([, r]) => r.box && r.missed,
            learning: ([, r]) => r.box && r.box < MASTERED && !r.missed,
            marked: ([k]) => marks[k]?.[0] === 1
          }[a.group] || fail('group is due, missed, learning or marked.');
          let list = all.filter(fits);
          if (a.group === 'marked') for (const [k, m] of Object.entries(marks)) if (m?.[0] === 1 && !obj(v.w)[k]) list.push([k, { box: 0, due: today, answers: 0, right: 0 }]);
          list = list.sort((x, y) => x[1].due - y[1].due);
          const n = Math.max(1, Math.min(300, Number(a.limit) || 50));
          const d = await dictionary(ctx);
          return { group: a.group, count: list.length, words: list.slice(0, n).map(([k, r]) => ({ ...shownWord(k, r, today), ...senseOf(d, k) })) };
        })
    },
    {
      name: 'words_word',
      title: 'Orbit Words: one word',
      description: 'One English word in Orbit Words: its meaning in Chinese and KK as the app teaches it, and how the person is doing with it (box 0–6, 4+ mastered; answers, right, when it’s next due, bookmarked).',
      inputSchema: schema({ word: S('The English word') }, ['word']),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const k = keyOf(a.word);
          const r = rowOf(obj(v.w)[k]);
          const d = await dictionary(ctx);
          return { ...(r ? shownWord(k, r, dayNum(now)) : { word: k, learnt: false }), ...senseOf(d, k), ...(d && !d.has(k) ? { inList: false } : {}), bookmarked: obj(v.marks)[k]?.[0] === 1 };
        })
    },
    {
      name: 'words_bookmark',
      title: 'Orbit Words: bookmark a word',
      description: 'Bookmark (收藏, on: true) or un-bookmark (on: false) an English word in Orbit Words, so it shows in its 收藏 deck. Doesn’t change how well the word is known.',
      inputSchema: schema({ word: S('The English word'), on: B('true to bookmark, false to remove') }, ['word', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'vocab', (v, now) => {
          const k = keyOf(a.word);
          if (!k || k.length > 40) fail('word is one English word or phrase.');
          v.marks = { ...obj(v.marks), [k]: [a.on ? 1 : 0, Math.round(now / 1000)] };
          return { value: v, result: { word: k, bookmarked: Boolean(a.on) } };
        })
    }
  ];

  // ---- Orbit Sports (運動) -------------------------------------------------------------
  const leagueName = k => LEAGUES[k]?.zh || k;
  const sportsEdit = (ctx, fn) =>
    edit(ctx, 'match', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  // Scores and schedules read as the app reads them (mcp-sports.js), through the data proxy.
  const sportsRead = ctx => url => (ctx.deps.sportsRead ? ctx.deps.sportsRead(ctx.env, url) : fail('Scores can’t be read here.'));
  const leagueKey = k => {
    const s = String(k || '').trim();
    const found = LEAGUES[s.toLowerCase()] ? s.toLowerCase() : Object.keys(LEAGUES).find(x => LEAGUES[x].zh === s || LEAGUES[x].en.toLowerCase() === s.toLowerCase() || LEAGUES[x].zh.includes(s));
    return found || fail(`No league "${s}". Keys: ${Object.keys(LEAGUES).join(', ')}.`);
  };
  const dayArg = (d, now) => (d == null || d === '' || d === 'today' ? twDayOf(now) : d === 'tomorrow' ? addDays(twDayOf(now), 1) : d === 'yesterday' ? addDays(twDayOf(now), -1) : isDay(d) ? d : fail('date is YYYY-MM-DD (Taiwan), or today / tomorrow / yesterday.'));
  const sports = [
    {
      name: 'sports_day',
      title: 'Orbit Sports: a day’s games and today’s picks',
      description:
        'Orbit Sports (運動) for one Taiwan day (default today): the games the app recommends (推薦 `picks`: each league’s chosen game as the app saved it, and every game of a team or game the person follows), then every game of the leagues they show, each with the two teams in Chinese, the start in Taiwan time, how it stands (未開始, 進行中, 終場), the score and the winner, and whether it’s on TV in Taiwan. Use this for “今天推薦的球賽”, tonight’s games, last night’s results. `leagues` picks other leagues (keys or names: nba, mlb, cpbl 中職, tpbl, epl 英超, ucl 歐冠, f1…).',
      inputSchema: schema({ date: S('YYYY-MM-DD in Taiwan, or today / tomorrow / yesterday (default today)'), leagues: { type: 'array', items: { type: 'string' }, description: 'League keys or names instead of the person’s own' } }),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        const day = dayArg(a.date, now);
        const { value } = await current(ctx, 'match');
        const leagues = (a.leagues || []).map(leagueKey);
        const out = await sportsDay({ day, data: value || {}, leagues, read: sportsRead(ctx), now });
        if (!value && !leagues.length) out.note = 'Orbit Sports has nothing saved on this Pass yet: these are no one’s picks. Pass leagues to see a league’s games.';
        return out;
      }
    },
    {
      name: 'sports_games',
      title: 'Orbit Sports: a league’s schedule and scores',
      description: 'One league’s games over up to 14 Taiwan days (default: today and the next 6), each with the teams in Chinese, the start in Taiwan time, how it stands and the score; `team` keeps only that team’s (Chinese or English name, part of it). For a team’s next game or recent results, a week’s fixtures, a past day’s scores.',
      inputSchema: schema({ league: S('League key or name: nba, mlb, cpbl, tpbl, epl, laliga, ucl, f1…'), from: S('First day, YYYY-MM-DD in Taiwan, or today / yesterday (default today)'), days: N('How many days (1–14, default 7)'), team: S('Only this team’s games') }, ['league']),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        const league = leagueKey(a.league);
        const from = dayArg(a.from, now);
        const n = Math.max(1, Math.min(14, Math.round(Number(a.days) || 7)));
        const days = Array.from({ length: n }, (_, i) => addDays(from, i));
        const read = sportsRead(ctx);
        const lists = await Promise.all(days.map(d => leagueDay(league, d, read, now)));
        const t = String(a.team || '').trim().toLowerCase();
        const hit = g => !t || [g.home?.name, g.home?.en, g.away?.name, g.away?.en, g.name].some(x => String(x || '').toLowerCase().includes(t));
        const out = days.map((d, i) => ({ date: d, weekday: weekdayOf(d), ...(lists[i] == null ? { couldNotRead: true } : { games: lists[i].filter(hit) }) })).filter(x => x.couldNotRead || x.games.length);
        return { league, leagueName: LEAGUES[league].zh, from, to: days[days.length - 1], days: out, ...(out.length ? {} : { note: t ? `No ${a.team} games in these days.` : 'No games in these days.' }) };
      }
    },
    {
      name: 'sports_standings',
      title: 'Orbit Sports: a league’s table',
      description: 'A league’s standings now (each conference, division or group): rank, team in Chinese, and the numbers that matter for its sport (勝 敗 勝率 勝差 for basketball and baseball; 場 勝 和 敗 淨勝 積分 for football; F1 points). Not for the TPBL or CPBL.',
      inputSchema: schema({ league: S('League key or name: nba, mlb, epl, laliga, ucl, f1…') }, ['league']),
      annotations: RO,
      run: async (a, ctx) => {
        const league = leagueKey(a.league);
        if (!LEAGUES[league].espn) fail(`${LEAGUES[league].zh}’s table isn’t read here.`);
        const data = await sportsRead(ctx)(standingsUrl(league));
        if (!data) fail('The table couldn’t be read just now; try again in a minute.');
        const groups = parseStandings(league, data);
        return { league, leagueName: LEAGUES[league].zh, groups, ...(groups.length ? {} : { note: 'No table yet (the season hasn’t started).' }) };
      }
    },
    {
      name: 'sports_follows',
      title: 'Orbit Sports: what is followed',
      description: 'Orbit Sports (運動): the leagues shown (MLB, 中職, NBA, 英超, F1…), the teams and players followed, and the games followed. With choices: every league that can be shown, by key.',
      inputSchema: schema({ choices: B('Also list every league that can be added') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'match', v => ({
          leagues: (v.leagues || []).map(k => ({ key: k, name: leagueName(k) })),
          following: (v.follows || []).map(f => ({ league: f.league, leagueName: leagueName(f.league), id: f.id, name: f.name, ...(f.athlete ? { player: true } : {}) })),
          games: (v.games || []).map(g => (typeof g === 'object' ? { id: g.id, league: g.league, name: g.name || g.title || '' } : { id: g })),
          ...(a.choices ? { canAdd: Object.entries(LEAGUES).map(([k, l]) => ({ key: k, name: l.zh })) } : {})
        }))
    },
    {
      name: 'sports_leagues',
      title: 'Orbit Sports: add or remove leagues',
      description: 'Add or remove leagues shown in Orbit Sports, by key (see sports_follows with choices: mlb, cpbl 中職, nba, tpbl, nfl, epl 英超, laliga, ucl, f1…). Following a team is done in the app (it needs the team’s pick there).',
      inputSchema: schema({ add: { type: 'array', items: { type: 'string' }, description: 'League keys to add' }, remove: { type: 'array', items: { type: 'string' }, description: 'League keys to remove' } }),
      annotations: RW,
      run: (a, ctx) =>
        sportsEdit(ctx, v => {
          const list = new Set(Array.isArray(v.leagues) ? v.leagues : []);
          for (const k of a.add || []) (LEAGUES[k] ? list.add(k) : fail(`No league "${k}". Call sports_follows with choices.`));
          for (const k of a.remove || []) list.delete(k);
          v.leagues = Object.keys(LEAGUES).filter(k => list.has(k)).concat([...list].filter(k => !LEAGUES[k]));
          return { value: v, result: { leagues: v.leagues.map(k => ({ key: k, name: leagueName(k) })) } };
        })
    },
    {
      name: 'sports_unfollow',
      title: 'Orbit Sports: stop following a team, player or game',
      description: 'Stop following a team or player (its league and id from sports_follows), or a followed game (game: its id) in Orbit Sports.',
      inputSchema: schema({ league: S('The team’s or player’s league key'), id: S('The team’s or player’s id'), game: S('A followed game’s id') }),
      annotations: DEL,
      run: (a, ctx) =>
        sportsEdit(ctx, v => {
          if (a.game) {
            const before = (v.games || []).length;
            v.games = (v.games || []).filter(g => String(typeof g === 'object' ? g.id : g) !== String(a.game));
            if (v.games.length === before) fail(`No followed game ${a.game}.`);
            return { value: v, result: { unfollowedGame: a.game } };
          }
          const f = (v.follows || []).find(x => String(x.id) === String(a.id) && (!a.league || x.league === a.league)) || fail('No such team or player followed. Call sports_follows.');
          v.follows = v.follows.filter(x => x !== f);
          return { value: v, result: { unfollowed: f.name, league: leagueName(f.league) } };
        })
    }
  ];

  // ---- Orbit Beats (音樂) --------------------------------------------------------------
  // (Orbit-Beats lib/songsync.mjs: songs { id: { n, t, u, r, i } | { g } }, lists { id: { n, s, t, u } | { g } }, the later change winning.)
  const liveOf = col => Object.entries(obj(col)).filter(([, e]) => e && !Number.isFinite(e.g));
  const beatsSong = (id, e) => ({ id, name: e.n, ...(e.i?.style ? { style: e.i.style } : {}), ...(e.i?.bpm ? { bpm: e.i.bpm } : {}), ...(e.i?.seconds ? { seconds: Math.round(e.i.seconds) } : {}) });
  const songsIn = (v, ids) => (ids || []).filter(id => obj(v.songs)[id] && !Number.isFinite(v.songs[id].g));
  const beats = [
    {
      name: 'beats_library',
      title: 'Orbit Beats: songs and playlists',
      description: 'Orbit Beats (音樂): the songs kept in its 資料庫 (made on the app’s instruments) and the playlists (清單) with their songs, plus the rhythm game’s level and bests.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'beats', v => {
          const songs = liveOf(v.songs).sort((x, y) => (y[1].t || 0) - (x[1].t || 0)).map(([id, e]) => beatsSong(id, e));
          const name = id => obj(v.songs)[id]?.n || id;
          // (A best's key is the song's own id without its source, then the level: 158887401:all:punk:hard. One of a
          // song made its own way, a remix, holds its title: it's still told by name when it isn't kept.)
          const LEVEL = { easy: '簡單', normal: '普通', hard: '困難', expert: '專家' };
          const bestOf = ([k, b]) => {
            const parts = k.split(':');
            const level = parts.pop();
            const id = Object.keys(obj(v.songs)).find(x => x.endsWith(`:${parts.join(':')}`) || x === parts.join(':'));
            return { song: id ? name(id) : b?.title || parts.join(':'), level: LEVEL[level] || level, score: b?.score, grade: b?.grade, ...(b?.full ? { fullCombo: true } : {}), combo: b?.combo, ...(b?.at ? { on: dayOf(b.at) } : {}) };
          };
          return { songs, lists: liveOf(v.lists).map(([id, l]) => ({ id, name: l.n, songs: songsIn(v, l.s).map(s => ({ id: s, name: name(s) })) })), game: v.game ? { level: LEVEL[v.game.level] || v.game.level, plays: v.game.plays, bests: Object.entries(obj(v.game.bests)).map(bestOf) } : null };
        })
    },
    {
      name: 'beats_list_save',
      title: 'Orbit Beats: make or change a playlist',
      description: 'Make a playlist (清單) in Orbit Beats (no id: a new one), or change one (its id): its name and its songs in order (song ids from beats_library; the list given replaces the old order).',
      inputSchema: schema({ id: S('The playlist’s id (leave out for a new one)'), name: S('Name, ≤40 characters'), songs: { type: 'array', items: { type: 'string' }, description: 'Song ids, in order' } }),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          v.lists = obj(v.lists);
          const had = a.id ? v.lists[a.id] : null;
          if (a.id && (!had || Number.isFinite(had.g))) fail(`No playlist ${a.id}.`);
          const s = a.songs ? a.songs.map(String) : had?.s || [];
          const bad = s.filter(id => !songsIn(v, [id]).length);
          if (bad.length) fail(`Not songs in the library: ${bad.join(', ')}.`);
          const id = a.id || rid('l', 10);
          const name = a.name != null ? text(a.name, 40) || fail('name can’t be empty.') : had?.n || fail('name is needed for a new playlist.');
          v.lists[id] = { n: name, s: s.slice(0, 500), t: had?.t || now, u: now };
          return { value: v, result: { playlist: { id, name, songs: s.length } } };
        })
    },
    {
      name: 'beats_list_delete',
      title: 'Orbit Beats: remove a playlist',
      description: 'Remove a playlist from Orbit Beats by id (its songs stay in the library).',
      inputSchema: schema({ id: S('The playlist’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const l = obj(v.lists)[a.id];
          if (!l || Number.isFinite(l.g)) fail(`No playlist ${a.id}.`);
          v.lists[a.id] = { g: now };
          return { value: v, result: { removed: l.n } };
        })
    },
    {
      name: 'beats_song_rename',
      title: 'Orbit Beats: rename a song',
      description: 'Rename a song in Orbit Beats’ library by its id.',
      inputSchema: schema({ id: S('The song’s id'), name: S('New name, ≤80 characters') }, ['id', 'name']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const e = obj(v.songs)[a.id];
          if (!e || Number.isFinite(e.g)) fail(`No song ${a.id}.`);
          v.songs[a.id] = { ...e, n: text(a.name, 80) || fail('name can’t be empty.'), u: now };
          return { value: v, result: { song: beatsSong(a.id, v.songs[a.id]) } };
        })
    },
    {
      name: 'beats_song_delete',
      title: 'Orbit Beats: remove a song',
      description: 'Remove a song from Orbit Beats’ library (and every playlist) by its id. Confirm with the person first.',
      inputSchema: schema({ id: S('The song’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const e = obj(v.songs)[a.id];
          if (!e || Number.isFinite(e.g)) fail(`No song ${a.id}.`);
          v.songs[a.id] = { g: now };
          for (const [id, l] of liveOf(v.lists)) if ((l.s || []).includes(a.id)) v.lists[id] = { ...l, s: l.s.filter(x => x !== a.id), u: now };
          return { value: v, result: { removed: e.n } };
        })
    }
  ];

  // ---- Orbit Law (法律) ----------------------------------------------------------------
  // (Orbit-Law: laws { pcode: day }, items { bill: day }, people { legislator id: day }, cc { 'code:name': day }, the newer `t` winning.)
  const LAW_KINDS = { law: 'laws', bill: 'items', legislator: 'people', councillor: 'cc' };
  const law = [
    {
      name: 'law_mine',
      title: 'Orbit Law: what is followed',
      description: 'Orbit Law (法律): what the person follows, by name: laws (name, 全國法規資料庫 pcode, last amended), bills (name and where it stands: 一讀, 委員會, 三讀…), legislators (name, party, district, how many bills), councillors, with the day each was followed, and their bookmarked articles (law and 條).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'law', async v => {
          const list = col => Object.entries(obj(v[col])).map(([id, day]) => ({ id, since: day }));
          const laws = list('laws').slice(0, 40);
          const marks = (v.marks || []).slice(0, 100).map(String);
          const codes = [...new Set([...laws.map(x => x.id), ...marks.map(m => m.split(':')[0])])].filter(c => /^[A-Z]\d{7}$/.test(c)).slice(0, 40);
          const [people, bills, ...lawDocs] = await Promise.all([
            list('people').length ? pub(ctx, 'lawData', 'ly/people.json') : null,
            list('items').length ? pub(ctx, 'lawData', 'bills/items.json') : null,
            ...codes.map(c => pub(ctx, 'lawData', `law/${c}.json`))
          ]);
          const lawName = new Map(codes.map((c, i) => [c, lawDocs[i] ? { n: String(lawDocs[i].n || ''), m: lawDocs[i].m } : null]));
          const person = new Map((people?.people || []).map(p => [String(p.id), p]));
          const bill = new Map((bills?.items || []).map(b => [String(b.k), b]));
          const STAGES = ['提案', '一讀', '委員會審查', '審查完畢', '黨團協商', '二讀', '三讀', '總統公布'];
          return {
            laws: laws.map(x => ({ ...x, name: lawName.get(x.id)?.n || null, ...(lawName.get(x.id)?.m ? { amended: lawName.get(x.id).m } : {}) })),
            bills: list('items').map(x => {
              const b = bill.get(x.id);
              return { ...x, name: b?.n || null, ...(b ? { stage: b.dropped ? '已撤回或屆期不續審' : STAGES[b.stage] || null, ...(b.held ? { held: true } : {}) } : {}) };
            }),
            legislators: list('people').map(x => {
              const p = person.get(x.id);
              return { ...x, name: p?.n || null, ...(p ? { party: p.party || '無黨籍', district: p.area || '', ...(p.counts ? { bills: p.counts.bills, cosigned: p.counts.cosign, votes: p.counts.votes } : {}) } : {}) };
            }),
            councillors: list('cc').map(x => ({ ...x, name: x.id.includes(':') ? x.id.slice(x.id.indexOf(':') + 1) : x.id })),
            bookmarks: marks.map(m => {
              const [c, key] = m.split(':');
              return { id: m, law: lawName.get(c)?.n || c, article: key ? `第 ${key.replace('-', ' 條之 ')} 條`.replace(/ 條之 (\d+) 條$/, ' 條之 $1') : null };
            }),
            ...(list('people').length && !people ? { note: 'Legislators’ names couldn’t be read just now.' } : {})
          };
        })
    },
    {
      name: 'law_follow',
      title: 'Orbit Law: follow or stop following',
      description: 'Follow (on: true) or stop following (on: false) in Orbit Law: a law by its 全國法規資料庫 pcode (e.g. A0030055 for 民法), a bill, a legislator or a councillor, by the exact id as law_mine shows it or as the app uses it. Don’t invent ids: to stop following, use one from law_mine.',
      inputSchema: schema({ kind: S('law | bill | legislator | councillor', { enum: Object.keys(LAW_KINDS) }), id: S('The exact id'), on: B('true to follow, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'law', (v, now) => {
          const col = LAW_KINDS[a.kind] || fail('kind is law, bill, legislator or councillor.');
          const id = String(a.id || '').trim().slice(0, 80);
          if (!id) fail('id is needed.');
          if (a.kind === 'law' && !/^[A-Z]\d{7}$/.test(id)) fail('A law’s pcode is a letter and 7 digits, e.g. A0030055.');
          v[col] = { ...obj(v[col]) };
          if (a.on) v[col][id] = dayOf(now);
          else if (id in v[col]) delete v[col][id];
          else fail(`Not following ${id}.`);
          v.t = now;
          return { value: v, result: { kind: a.kind, id, following: Boolean(a.on) } };
        })
    }
  ];

  // ---- Orbit Securities (證券, play money) ---------------------------------------------
  // Its account is the kit's (stock-account.mjs) and the Worker counts its money (stock-check.js):
  // an order placed here is the app's own placeOrder with `fresh` (it holds its cash or shares and
  // waits), filled by this Worker's /stock when the app next asks (stock-fill.js), as one placed on
  // the phone is. Cash buys and sales of shares held only: no 融資, 融券 or futures from here.
  const SIM = 'Orbit Securities is a simulated brokerage with the app’s play money (模擬資金), not a real market account.';
  async function quoteFor(ctx, raw) {
    if (!ctx.deps.stockRead) fail('Prices can’t be read from here right now.');
    useQuotesReader(url => ctx.deps.stockRead(ctx.env, url));
    const s = String(raw || '').trim().toUpperCase();
    if (!/^[A-Z0-9.^=\-&]{1,24}$/.test(s)) fail('symbol is a ticker, e.g. 2330, 0050, AAPL.');
    const tries = /^\d{4,6}[A-Z]?$/.test(s) ? [`${s}.TW`, `${s}.TWO`] : [s];
    const got = await fetchQuotes(tries).catch(() => null);
    if (!got) fail('Prices can’t be read right now; try again in a minute.');
    const q = tries.map(t => got.get(t)).find(x => x?.price > 0);
    if (!q) fail(`No price for ${s}.`);
    const rates = { TWD: 1 };
    if (q.currency && q.currency !== 'TWD') {
      const fx = (await fetchQuotes([fxSymbol(q.currency)]).catch(() => null))?.get(fxSymbol(q.currency));
      if (!(fx?.price > 0)) fail(`No NT$ rate for ${q.currency} right now.`);
      rates[q.currency] = fx.price;
    }
    return { q, rates };
  }
  // Taiwan's stocks by their Chinese names (TWSE's own 基本市況報導, as the app reads it): { symbol: 台積電 }.
  async function twNames(ctx, symbols) {
    const tw = [...new Set(symbols.filter(x => /^[0-9A-Z]{4,6}\.TWO?$/i.test(x || '')))].slice(0, 50);
    if (!tw.length || !ctx.deps.stockRead) return {};
    const ch = x => `${/\.TWO$/i.test(x) ? 'otc' : 'tse'}_${x.replace(/\.TWO?$/i, '').toLowerCase()}.tw`;
    const got = await kept(`twn:${tw.join(',')}`, 6 * 3_600_000, () => ctx.deps.stockRead(ctx.env, `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${tw.map(ch).join('|')}`));
    const out = {};
    for (const m of got?.msgArray || []) {
      const sym = tw.find(x => ch(x) === `${m.ex}_${m.c}.tw`.toLowerCase());
      if (sym && m.n) out[sym] = m.n;
    }
    return out;
  }
  const shownOrder = (o, zh = {}) => ({ id: o.id, symbol: o.symbol, name: zh[o.symbol] || o.name, side: o.side === 'buy' ? '買進' : '賣出', type: o.type, qty: o.qty, ...(o.limit ? { limit: o.limit } : {}), status: o.status, placed: new Date(o.t).toISOString(), ...(o.price ? { filledAt: o.price } : {}) });
  const ORDER_ERRORS = { funds: '現金不足', shares: '持股不足', tick: '價格不在升降單位上', priceLimit: '超出漲跌停', mixedLot: '整股與零股要分開下單', oddLotLimit: '零股只能限價', limitOnly: '這個市場只能限價', lot: '數量不是一張（交易單位）的倍數', lotUnknown: '不知道交易單位', notTradable: '這檔不能交易', noRate: '沒有匯率', creditNeeded: '需要信用帳戶', tPlus1: '今天買的明天才能賣', closingAuction: '收盤競價時段不能下市價單', afterHoursWait: '盤後交易還沒開始', extLimit: '盤前盤後只能限價當日單' };
  const securities = [
    {
      name: 'securities_account',
      title: 'Orbit Securities: account and holdings',
      description: `${SIM} Its cash by currency, what can be spent, each holding at today’s price (Chinese name for Taiwan’s, shares, average cost, price now and the day’s change, value, gain or loss and %), and the whole account in NT$ (cash + holdings, total gain or loss), plus the watchlist with prices.`,
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'stock', async (acct, now) => {
          const s = replay(acct, now);
          const avail = available(acct, s);
          const r2 = v => Math.round(v * 100) / 100;
          const held = Object.values(s.positions || {}).filter(p => Math.abs(p.qty) > 1e-9);
          const watch = watched(acct) || [];
          const symbols = [...new Set([...held.map(p => p.symbol), ...watch])];
          let quotes = null;
          if (ctx.deps.stockRead && symbols.length) {
            useQuotesReader(url => ctx.deps.stockRead(ctx.env, url));
            quotes = await fetchQuotes(symbols).catch(() => null);
          }
          const currencies = [...new Set([...held.map(p => p.currency), ...Object.keys(s.cash || {})])].filter(c => c && c !== 'TWD');
          const fx = { TWD: 1 };
          if (ctx.deps.stockRead && currencies.length) {
            const got = await fetchQuotes(currencies.map(fxSymbol)).catch(() => null);
            for (const c of currencies) if (got?.get(fxSymbol(c))?.price > 0) fx[c] = got.get(fxSymbol(c)).price;
          }
          const zh = await twNames(ctx, symbols).catch(() => ({}));
          let worth = 0;
          let paid = 0;
          let priced = true;
          const holdings = held.map(p => {
            const q = quotes?.get(p.symbol);
            const price = q?.price > 0 ? q.price : p.last || null;
            const avg = p.qty ? p.cost / p.qty : 0;
            const value = price ? price * p.qty : null;
            const gain = value != null ? value - p.cost : null;
            if (value != null && fx[p.currency]) (worth += value * fx[p.currency]), (paid += p.cost * fx[p.currency]);
            else priced = false;
            return {
              symbol: p.symbol,
              name: zh[p.symbol] || q?.shortName || p.name,
              qty: p.qty,
              currency: p.currency,
              avgCost: r2(avg),
              ...(price ? { price: r2(price), ...(q ? { dayChange: r2(q.change || 0), dayChangePct: r2((q.pct || 0) * 100) } : { priceKept: true }) } : {}),
              ...(value != null ? { value: r2(value), gain: r2(gain), gainPct: p.cost ? r2((gain / p.cost) * 100) : 0 } : {})
            };
          });
          const cashTwd = Object.entries(s.cash || {}).reduce((n, [c, v]) => n + (fx[c] ? v * fx[c] : 0), 0);
          return {
            simulated: true,
            cash: Object.fromEntries(Object.entries(s.cash || {}).map(([c, v]) => [c, r2(v)])),
            canSpend: Object.fromEntries(Object.entries(avail.cash || {}).map(([c, v]) => [c, r2(v)])),
            holdings,
            ...(priced ? { totalNTD: { holdings: Math.round(worth), cash: Math.round(cashTwd), account: Math.round(worth + cashTwd), gain: Math.round(worth - paid), gainPct: paid ? r2(((worth - paid) / paid) * 100) : 0 } } : {}),
            ...(Object.keys(fx).length > 1 ? { rates: Object.fromEntries(Object.entries(fx).filter(([c]) => c !== 'TWD').map(([c, v]) => [`${c}/TWD`, r2(v)])) } : {}),
            watchlist: watch.map(x => ({ symbol: x, name: zh[x] || quotes?.get(x)?.shortName || x, ...(quotes?.get(x)?.price ? { price: r2(quotes.get(x).price), dayChangePct: r2((quotes.get(x).pct || 0) * 100) } : {}) })),
            ...(quotes ? {} : { note: 'Prices couldn’t be read just now: the prices shown are the last ones kept.' })
          };
        })
    },
    {
      name: 'securities_orders',
      title: 'Orbit Securities: orders',
      description: `${SIM} Its orders, open ones first (ids for securities_cancel), and the latest done.`,
      inputSchema: schema({ limit: N('Done orders to show (default 20)') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'stock', async acct => {
          const all = [...(acct.orders || [])].sort((x, y) => y.t - x.t);
          const open = all.filter(o => o.status === 'open');
          const done = all.filter(o => o.status !== 'open').slice(0, Math.max(1, Math.min(100, Number(a.limit) || 20)));
          const zh = await twNames(ctx, [...open, ...done].map(o => o.symbol)).catch(() => ({}));
          return { simulated: true, open: open.map(o => shownOrder(o, zh)), done: done.map(o => shownOrder(o, zh)) };
        })
    },
    {
      name: 'securities_quote',
      title: 'Orbit Securities: a price',
      description: `The price Orbit Securities trades a symbol at now (2330 or 2330.TW for 台積電, 0050, AAPL…). ${SIM}`,
      inputSchema: schema({ symbol: S('Ticker') }, ['symbol']),
      annotations: RO,
      run: async (a, ctx) => {
        const { q, rates } = await quoteFor(ctx, a.symbol);
        const zh = await twNames(ctx, [q.symbol]).catch(() => ({}));
        return { symbol: q.symbol, name: zh[q.symbol] || q.name, price: q.price, currency: q.currency, ...(q.change != null ? { change: q.change } : {}), market: q.market, kind: q.kind, ...(q.currency !== 'TWD' ? { twdRate: rates[q.currency] } : {}) };
      }
    },
    {
      name: 'securities_order',
      title: 'Orbit Securities: place a simulated order',
      description: `Place an order in Orbit Securities. ${SIM} A cash buy, or a sale of shares already held: market or limit, quantity in shares (台股 a 張 is 1000 shares; fewer is 零股, limit only), a limit price on the exchange’s tick. It holds its cash or shares and fills by itself by the app’s own rules (market hours, its price), the app open or not; a notice says when it does. Confirm the symbol, side, quantity and price with the person first.`,
      inputSchema: schema({ symbol: S('Ticker, e.g. 2330, 0050, AAPL'), side: S('buy | sell', { enum: ['buy', 'sell'] }), qty: N('Shares'), type: S('market | limit', { enum: ['market', 'limit'] }), limit: N('Limit price (for limit)'), gtc: B('Good till cancelled (30 days) instead of today only') }, ['symbol', 'side', 'qty']),
      annotations: RW,
      run: async (a, ctx) => {
        const { q, rates } = await quoteFor(ctx, a.symbol);
        return edit(ctx, 'stock', (acct, now) => {
          const req = { side: a.side, type: a.type === 'limit' ? 'limit' : 'market', qty: Number(a.qty), fresh: true, ...(a.type === 'limit' ? { limit: Number(a.limit) } : {}), ...(a.gtc ? { tif: 'gtc' } : {}) };
          const out = placeOrder(acct, req, { quote: q, rates, valuation: null, now });
          if (out.error) fail(`Order refused: ${ORDER_ERRORS[out.error] || out.error}${out.need != null ? ` (need ${Math.round(out.need)}, have ${Math.round(out.have)})` : ''}${out.tick ? ` (tick ${out.tick})` : ''}.`);
          return { value: out.account, result: { simulated: true, placed: shownOrder(out.order), price: q.price, currency: q.currency, note: 'It fills by itself once its market is open and its price is met, the app open or not.' } };
        });
      }
    },
    {
      name: 'securities_cancel',
      title: 'Orbit Securities: cancel an open order',
      description: `Cancel an open order in Orbit Securities by id (from securities_orders); its held cash or shares are free again. ${SIM}`,
      inputSchema: schema({ id: S('The order’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'stock', (acct, now) => {
          const o = (acct.orders || []).find(x => x.id === a.id);
          if (!o) fail(`No order ${a.id}.`);
          if (o.status !== 'open') fail(`That order is already ${o.status}.`);
          const next = cancelOrder(acct, a.id, now);
          return { value: next, result: { simulated: true, cancelled: shownOrder(next.orders.find(x => x.id === a.id)) } };
        })
    },
    {
      name: 'securities_watch',
      title: 'Orbit Securities: watchlist',
      description: `Add (on: true) or remove (on: false) a symbol in Orbit Securities’ 自選股 watchlist (Taiwan stocks as 2330.TW or 6488.TWO; a bare 4-digit code is taken as .TW). ${SIM}`,
      inputSchema: schema({ symbol: S('Ticker'), on: B('true to add, false to remove') }, ['symbol', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'stock', (acct, now) => {
          let s = String(a.symbol || '').trim().toUpperCase();
          if (/^\d{4,6}[A-Z]?$/.test(s)) s += '.TW';
          if (!/^[A-Z0-9.^=\-&]{1,24}$/.test(s)) fail('symbol is a ticker.');
          const on = Boolean(acct.watch?.[s]?.on);
          const next = on === Boolean(a.on) ? acct : toggleWatch(acct, s, now);
          return { value: next, result: { simulated: true, symbol: s, watching: Boolean(a.on), watchlist: watched(next) } };
        })
    }
  ];

  // ---- 大學選系 (Apply-116) ----------------------------------------------------------------
  // Its Pass copy is one code (Apply-116 src/app.js packState): z + base64url(4-byte length, raw deflate of the
  // JSON), or j + base64url(JSON). Its 校系 are named from the app's own data (its page's #app-data, gzipped).
  const unb64u = t => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const inflate = async (u8, kind) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer());
  async function applyState(code) {
    const c = String(code || '').trim();
    if (c[0] === 'j') return JSON.parse(new TextDecoder().decode(unb64u(c.slice(1))));
    if (c[0] === 'z') return JSON.parse(new TextDecoder().decode(await inflate(unb64u(c.slice(1)).subarray(4), 'deflate-raw')));
    return null;
  }
  const applyDepts = ctx => kept('apply', 12 * 3_600_000, async () => {
    const html = await pub(ctx, 'siteText', 'apply/');
    const b64 = /id="app-data"[^>]*>([^<]+)</.exec(html || '')?.[1];
    if (!b64) return null;
    const d = JSON.parse(new TextDecoder().decode(await inflate(unb64u(b64.trim().replace(/\+/g, '-').replace(/\//g, '_')), 'gzip')));
    const school = new Map((d.schools || []).map(x => [x.id, x.n]));
    return new Map((d.depts || []).map(x => [x.c, { school: school.get(x.sid) || x.sid, dept: x.n, groups: x.g || [] }]));
  });
  const SUBJECTS = ['國', '英', '數A', '數B', '社', '自', '聽', '識', '實'];
  const scoresOf = sc => Object.fromEntries(SUBJECTS.filter(k => sc?.[k] != null && sc[k] !== '').map(k => [k, sc[k]]));
  const apply = [
    {
      name: 'apply_saved',
      title: '大學選系: scores, mock exams and chosen 校系',
      description: '大學選系 (116 申請入學 planner): the person’s 學測 級分 as entered, each 模擬考 with its 級分 and that exam’s 五標 (頂標 前標 均標 後標 底標), the 志願 list in order and the 收藏 (saved 校系), each 校系 by its code with its school and department name.',
      inputSchema: schema({}),
      annotations: RO,
      run: async (a, ctx) => {
        const { doc, value } = await current(ctx, 'apply');
        if (!doc.exists || value == null) return { note: 'Nothing saved in 大學選系 yet.' };
        const st = typeof value === 'string' ? await applyState(value).catch(() => null) : value?.v === 1 ? value : typeof value?.code === 'string' ? await applyState(value.code).catch(() => null) : null;
        if (!st) fail('大學選系’s saved code can’t be read here.');
        const depts = await applyDepts(ctx);
        const named = c => ({ code: c, ...(depts?.get(c) || {}) });
        return {
          scores: scoresOf(st.scores),
          ...(st.stdYear ? { standardsYear: st.stdYear } : {}),
          mocks: (st.mocks || []).map(m => ({ name: m.n, date: m.d, scores: scoresOf(m.s), ...(m.std ? { standards: m.std } : {}) })),
          plan: (st.plan || []).map((c, i) => ({ order: i + 1, ...named(c) })),
          saved: (st.fav || []).map(named),
          ...(depts ? {} : { note: 'The 校系 names couldn’t be read just now; the codes are 甄選委員會 校系代碼.' })
        };
      }
    }
  ];

  return [...money, ...klass, ...transit, ...weather, ...news, ...words, ...sports, ...beats, ...law, ...securities, ...apply];
}
