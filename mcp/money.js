// ---- Orbit Money (記帳) --------------------------------------------------------------------
import { DAY, dayOf, isDay, text, rid, obj, fail, schema, S, N, RO, RW, DEL } from './common.js';

const CATS = {"out":[["food","餐飲",[["breakfast","早餐","早餐店、早午餐"],["lunch","午餐","便當、自助餐、午間外送"],["dinner","晚餐","晚餐、宵夜、聚餐"],["drink","飲料","咖啡、手搖飲、瓶裝飲料、酒"],["snack","點心零食","甜點、蛋糕、麵包、零食、冰品"],["grocery","食材","買菜、生鮮、蔬果、肉、自己煮的"]]],["transport","交通",[["tpass","TPASS","TPASS、定期票、月票"],["ride","捷運公車","捷運、公車、輕軌、渡輪"],["taxi","計程車","計程車、Uber、yoxi、大車隊"],["youbike","YouBike","YouBike、WeMo、GoShare"],["long","長途","高鐵、台鐵、客運"],["car","汽機車","加油、充電、停車、ETC、保養"]]],["home","居住",[["rent","房租房貸","房租、房貸、押金"],["bills","水電瓦斯","電費、水費、瓦斯費"],["daily","日用品","衛生紙、清潔用品、洗髮精、牙膏、雨傘"],["goods","家具家電","家具、寢具、廚具、收納、冰箱、吹風機"],["fix","居家服務","管理費、修繕、搬家、洗衣、打掃"]]],["look","服飾美容",[["clothes","服飾鞋包","衣服、鞋子、包包、飾品"],["beauty","美妝保養","化妝品、保養品、香水"],["hair","美髮美容","剪髮、染髮、美甲、美睫、按摩"]]],["tech","科技",[["device","3C 設備","手機、電腦、平板、耳機、配件、維修"],["telecom","電信網路","手機月租、家裡網路、預付卡"],["software","軟體訂閱","iCloud、AI 方案、App、雲端空間"]]],["fun","娛樂",[["media","影音","Netflix、Spotify、YouTube、單場轉播、線上看"],["games","遊戲","Steam、Switch、手遊儲值、點數卡"],["leisure","休閒","電影院、演唱會、球賽門票、KTV、展覽、酒吧"],["sport","運動","健身房、球場、球、球鞋、運動用品、報名費"],["hobby","嗜好","模型、攝影、樂器、收藏、手作"]]],["travel","旅遊",[["stay","住宿","飯店、民宿、Airbnb"],["go","交通","機票、旅途車票、租車"],["eat","吃喝","旅途中的吃喝"],["play","玩樂購物","門票、行程、伴手禮、紀念品"]]],["health","健康",[["clinic","看診","掛號、看醫生、牙醫、住院"],["meds","藥品","藥局、成藥、處方藥"],["care","保健","保健食品、眼鏡、隱形眼鏡、健康檢查"]]],["insure","保險",[["life","人身","壽險、醫療險、意外險"],["property","產險車險","汽機車險、房屋險、旅平險"]]],["learn","學習",[["fees","學費","學費、註冊費、學雜費"],["class","課程考試","補習、課程、線上課、考試報名、證照"],["books","書籍","書、電子書、雜誌、漫畫"],["supplies","文具","文具、筆記本、影印"]]],["work","工作",[["project","專案費用","網域、主機、API、外包、上架費"],["tools","工作用品","工作器材、辦公用品、名片"]]],["social","人情",[["gift","禮物","送人的禮物、生日禮"],["redenv","紅包禮金","紅包、禮金、白包"],["treat","請客","請朋友吃喝"],["donate","捐款","捐款、募資贊助"]]],["family","家人",[["parents","孝親","給爸媽的錢、孝親費"],["kids","育兒","尿布、奶粉、小孩用品、托育"],["pet","寵物","飼料、寵物用品、動物醫院"]]],["tax","稅費",[["fee","手續費","轉帳、提款、刷卡手續費、年費"],["tax","稅金規費","所得稅、牌照稅、規費"],["fine","罰單","交通罰單、罰款"],["interest","利息","卡費循環利息、貸款利息"]]],["other","其他",[]]],"in":[["salary","薪水",[["pay","月薪","每月薪水、時薪月結"],["bonus","獎金","年終、三節、績效、分紅"],["extra","加班加給","加班費、全勤、伙食費、交通補助"]]],["side","兼職接案",[["shift","打工","打工、排班、時薪"],["gig","接案","接案、外包、設計、翻譯"],["tutor","家教","家教、教課"],["create","創作","YouTube、業配、稿費、版稅、分潤"]]],["allowance","家人給的",[["pocket","零用錢","零用錢"],["living","生活費","生活費、房租補貼"],["help","資助","學費資助、急用、大筆的"]]],["invest","理財",[["dividend","股利","股利、配息、ETF"],["interest","利息","存款利息、定存"],["gain","買賣價差","賣股票、基金贖回、加密貨幣"],["rent","租金","出租房子、車位"]]],["redenv","紅包禮金",[["new","過年紅包","過年紅包、壓歲錢"],["gift","禮金","生日、結婚、滿月紅包"]]],["grant","補助",[["gov","政府補助","普發現金、育兒津貼、租金補貼"],["scholar","獎學金","獎學金、助學金"],["tax","退稅","所得稅退稅"],["claim","保險理賠","理賠、保險金"],["pension","年金","退休金、勞保年金、國民年金"]]],["cashback","回饋",[["points","點數","LINE Points、信用卡點數"],["cash","現金回饋","刷卡現金回饋、回饋金"]]],["prize","中獎",[["invoice","發票中獎","統一發票"],["lucky","抽獎彩券","抽獎、尾牙、樂透、刮刮樂"]]],["resell","二手轉賣",[]],["topup","自動加值",[]],["otherin","其他",[]]]};
// (Orbit Money's own categories, lib/cats.mjs OUT and IN, 12-18: [id, 中文, [[sub, 中文, what goes in it]]].)
const builtCat = new Map();
for (const k of ['out', 'in']) for (const [id, zh, subs] of CATS[k]) {
  builtCat.set(id, { id, zh, k, parent: '' });
  for (const [s, szh, hint] of subs) builtCat.set(`${id}:${s}`, { id: `${id}:${s}`, zh: szh, k, parent: id, hint });
}

export function moneyTools({ view, edit }) {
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
  return money;
}
