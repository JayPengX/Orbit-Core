// ---- Orbit Money (記帳) --------------------------------------------------------------------
// The books' own rules are the app's (kit/money-*.mjs, the same files the phone runs): balances, what counts as
// spending, money back, repeats, 到期提醒, categories. Here: the person's words in, plain answers out.
import { DAY, dayOf, isDay, isClock, text, obj, fail, schema, S, N, B, L, RO, RW, DEL } from './common.js';
import * as Bk from '#kit/money-books.mjs';
import * as St from '#kit/money-stats.mjs';
import * as Rn from '#kit/money-renew.mjs';
import * as Ct from '#kit/money-cats.mjs';
import { reviewOf, suggestOf } from '#kit/money-month.mjs';
import { addDays } from '#kit/format.mjs';

const KIND_NAME = { cash: '現金', bank: '銀行', credit: '信用卡', ticket: '電子票證', wallet: '電子支付' };
const ACCOUNT_KINDS = Object.keys(KIND_NAME);
const KINDS = ['out', 'in', 'move', 'refund'];
const same = (a, b) => String(a || '').normalize('NFKC').trim().toLowerCase() === String(b || '').normalize('NFKC').trim().toLowerCase();
const whole = v => Math.round(Number(v));
const paid = (v, what = 'amount') => (whole(v) > 0 && whole(v) <= 1e9 ? whole(v) : fail(`${what} is a whole NT$ above 0.`));

export function moneyTools({ view, edit }) {
  // The books whole (an older copy may lack a collection) and their categories in hand. (Everything after it is
  // worked out at once, with no wait between: the kit's category table is one person's at a time.)
  const booksOf = v => {
    const b = { ...Bk.emptyBooks(), ...v };
    for (const c of Bk.COLLECTIONS) b[c] = obj(b[c]);
    b.opt = obj(b.opt);
    Ct.useBooksCats(b);
    return b;
  };
  const read = (ctx, fn) => view(ctx, 'money', (v, now) => fn(booksOf(v), now, dayOf(now)));
  const change = (ctx, fn) =>
    edit(ctx, 'money', (v, now) => {
      const b = booksOf(v);
      return { value: b, result: fn(b, now, dayOf(now)) };
    });

  // ---- The person's words → the books' ids ----
  const accountOf = (b, ref) => {
    const all = Bk.live(b.accts);
    return all.find(a => a.id === ref) || all.find(a => same(a.name, ref) && !a.closed) || all.find(a => same(a.name, ref)) || null;
  };
  const accountNames = b => Bk.accounts(b).filter(Bk.isOpen).map(a => a.name).join('、');
  const needAccount = (b, ref, what = 'account') => accountOf(b, ref) || fail(`No ${what} "${ref ?? ''}". The accounts: ${accountNames(b) || 'none yet'}.`);
  // How it was paid: an account, or a card / Apple Pay / LINE Pay kept under one ({ a, via }).
  const payOf = (b, ref) => {
    const a = accountOf(b, ref);
    if (a) return { a: a.id, via: '' };
    const cards = Bk.live(b.cards).filter(c => !c.closed && (c.id === ref || same(c.name, ref) || same(`${c.name} ${c.last4}`, ref) || (c.last4 && c.last4 === String(ref))));
    if (cards.length > 1) fail(`"${ref}" is under more than one account: ${cards.map(c => `${c.name} (${b.accts[c.acct]?.name})`).join('、')}. Give the account.`);
    return cards.length ? { a: cards[0].acct, via: cards[0].id } : needAccount(b, ref);
  };
  const nameOf = id => (id ? Ct.catName(Ct.subOf(id) || Ct.catOf(id), 'zh') : '');
  const catsAll = kind => Ct.catList(kind, { all: true });
  // A category and its sub by id or name, 中文 or English, a sub given as the category taken for its own.
  function pickCat(k, cat, sub) {
    if (!cat && !sub) return { cat: '', sub: '' };
    const kind = k === 'in' ? 'in' : 'out';
    const is = (c, ref) => c.id === ref || same(c.zh, ref) || same(c.en, ref);
    const tops = catsAll(kind);
    const c = cat ? tops.find(x => is(x, cat)) : null;
    // (A sub's name alone: its category with it.)
    const alone = c ? '' : cat || sub;
    for (const t of alone ? tops : []) {
      const s = t.subs.find(x => is(x, alone));
      if (s) return { cat: t.id, sub: cat && sub ? subIn(t, sub) : s.id };
    }
    if (!c) {
      const other = catsAll(kind === 'in' ? 'out' : 'in').find(x => is(x, cat || sub));
      if (other) fail(`${other.zh} is ${kind === 'in' ? 'a spending' : 'an income'} category.`);
      const near = Ct.findCats(cat || sub, kind).map(x => nameOf(x.cat) + (x.sub ? ` › ${nameOf(x.sub)}` : ''));
      fail(`No category "${cat || sub}".${near.length ? ` Maybe: ${near.join('、')}.` : ''} money_categories lists them.`);
    }
    return { cat: c.id, sub: sub ? subIn(c, sub) : '' };
  }
  const subIn = (c, ref) => c.subs.find(x => x.id === ref || x.id === `${c.id}:${ref}` || same(x.zh, ref) || same(x.en, ref))?.id || fail(`No "${ref}" under ${c.zh}. It has: ${c.subs.map(x => x.zh).join('、') || 'none'}.`);

  // ---- Shown ----
  const cat = (id, amount) => ({ category: id, name: nameOf(id), amount: Math.round(amount) });
  const acctName = (b, id) => b.accts[id]?.name || id;
  const shownEntry = (b, e) => {
    const back = Bk.backsFor(b, e.id);
    return {
      id: e.id,
      date: e.d,
      kind: e.k,
      amount: Number(e.amt) || 0,
      ...(e.cat ? { category: e.cat, categoryName: nameOf(e.cat) } : {}),
      ...(e.sub ? { sub: e.sub, subName: nameOf(e.sub) } : {}),
      ...(e.note ? { note: e.note } : {}),
      ...(e.a ? { account: acctName(b, e.a) } : {}),
      ...(e.via && b.cards[e.via]?.name ? { paidWith: b.cards[e.via].name } : {}),
      ...(e.to ? { to: acctName(b, e.to) } : {}),
      ...(Bk.feeOf(e) ? { fee: Bk.feeOf(e) } : {}),
      ...(e.inv?.seller ? { store: e.inv.seller } : {}),
      ...(e.rec ? { repeat: true } : {}),
      ...(e.k === 'back' ? { why: e.why === 'friend' ? 'a friend’s share' : 'refund', ...(e.who ? { who: e.who } : {}), ...(e.wait ? { notPaidYet: true } : {}), ...(e.of ? { of: e.of } : {}) } : {}),
      ...(back.length ? { cameBack: back.map(x => ({ id: x.id, amount: x.amt, ...(x.who ? { who: x.who } : {}), ...(x.wait ? { notPaidYet: true } : {}) })) } : {})
    };
  };
  const shownRepeat = (b, r, today) => ({ id: r.id, kind: r.k, amount: r.amt, ...(r.note ? { name: r.note } : {}), ...(r.cat ? { category: nameOf(r.sub || r.cat) } : {}), account: acctName(b, r.a), ...(r.to ? { to: acctName(b, r.to) } : {}), every: r.every, day: r.day, next: Bk.nextRepeat(r, today) });
  const shownReminder = x => ({ id: x.r.id, name: x.r.name, ...(x.due ? { [x.r.roll ? 'renews' : 'lastDay']: x.due, daysLeft: x.left } : { note: 'No start day set yet.' }), every: `${x.r.n} ${x.r.unit}`, ...(x.r.cat ? { follows: nameOf(x.r.sub || x.r.cat) } : {}) });
  const shownAccount = (b, a, bal, today) => {
    const bill = a.kind === 'credit' ? Bk.cardBill(b, a, today) : null;
    const cards = Bk.live(b.cards).filter(c => c.acct === a.id && !c.closed);
    return {
      id: a.id,
      name: a.name,
      kind: a.kind,
      balance: Math.round(bal[a.id] || 0),
      inTotal: a.inTotal !== false,
      ...(a.closed ? { closed: true } : {}),
      cards: cards.map(c => c.name + (c.last4 ? ` ${c.last4}` : '')),
      ...(bill ? { bill: { closed: bill.closed, amount: bill.bill, stillToPay: bill.left, ...(bill.due ? { due: bill.due } : {}) } } : {}),
      ...(a.reload?.on ? { autoTopUp: { amount: a.reload.amt, below: a.reload.below, from: a.reload.from ? acctName(b, a.reload.from) : 'not in these accounts' } } : {})
    };
  };
  // What's coming: repeats, 到期提醒, card bills and friends' shares.
  const coming = (b, today, days = 31) => {
    const until = addDays(today, days);
    return {
      repeats: Bk.live(b.recur).flatMap(r => Bk.repeatDays(r, addDays(today, 1), until).map(d => ({ date: d, name: r.note || nameOf(r.sub || r.cat) || '轉帳', kind: r.k, amount: r.amt }))).sort((x, y) => x.date.localeCompare(y.date)),
      reminders: Rn.reminders(b, today).filter(x => x.left != null && x.left <= days).map(shownReminder),
      cardBills: Bk.accounts(b).filter(a => a.kind === 'credit' && !a.closed).map(a => ({ card: a.name, ...Bk.cardBill(b, a, today) })).filter(x => x.left > 0).map(x => ({ card: x.card, amount: x.left, ...(x.due ? { due: x.due } : {}) })),
      friendsOwe: Bk.owed(b).map(({ e, of }) => ({ id: e.id, who: e.who || '', amount: e.amt, since: e.d, ...(of?.note ? { for: of.note } : {}) }))
    };
  };
  const monthRange = ym => ({ from: `${ym}-01`, to: `${ym}-${String(Bk.monthDays(ym)).padStart(2, '0')}` });
  // The period asked for, and the one before it.
  function periodOf(a, today) {
    if (a.from || a.to) {
      const from = isDay(a.from) ? a.from : fail('from is YYYY-MM-DD.');
      const to = a.to ? (isDay(a.to) && a.to >= from ? a.to : fail('to is YYYY-MM-DD, not before from.')) : today;
      const n = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
      return { from, to, prev: { from: addDays(from, -n), to: addDays(from, -1) } };
    }
    if (a.month != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month)) fail('month is YYYY-MM.');
    if (a.period === 'day') return { from: today, to: today, prev: { from: addDays(today, -1), to: addDays(today, -1) } };
    if (a.period === 'week') {
      const from = St.periodKey('week', today);
      return { from, to: addDays(from, 6), prev: { from: addDays(from, -7), to: addDays(from, -1) } };
    }
    if (a.period === 'year') {
      const y = Number(today.slice(0, 4));
      return { from: `${y}-01-01`, to: `${y}-12-31`, prev: { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` } };
    }
    const ym = a.month || today.slice(0, 7);
    return { ym, ...monthRange(ym), prev: monthRange(Bk.shiftMonth(ym, -1)) };
  }
  const SAYS = { none: 'new: no usual amount', over: 'over a usual month', near: 'nearly a usual month already', more: 'more than usual', less: 'less than usual', same: 'about usual', later: 'usually paid later in the month' };

  // ---- What an entry is made of (money_add, money_edit) ----
  // Friends' shares of a spend, each money back once handed over (views/entry.mjs).
  function shareOut(b, spend, friends, now, today) {
    const list = friends.map(f => ({ who: text(f?.name, 20) || fail('Each friend needs a name.'), amt: paid(f?.amount, 'A friend’s amount'), wait: f?.paid ? 0 : 1 }));
    if (Bk.overBy(b, spend.id, spend.amt, { shares: list.reduce((n, f) => n + f.amt, 0) }) > 0) fail(`The friends’ shares and refunds come to more than the NT$${spend.amt} spent.`);
    for (const f of list) Bk.put(b, 'entries', { d: f.wait ? spend.d : today > spend.d ? today : spend.d, k: 'back', why: 'friend', who: f.who, of: spend.id, amt: f.amt, a: accountOf(b, '現金')?.id || spend.a, wait: f.wait, cat: spend.cat, sub: spend.sub, t: now }, now);
  }
  const topUps = (b, got) => Object.values(got).filter(Boolean).length ? { autoTopUp: Object.values(got).reduce((x, y) => x + y, 0) } : {};

  const money = [
    {
      name: 'money_accounts',
      title: 'Money: accounts and balances',
      description: 'Orbit Money (記帳): every account (現金, 銀行, 信用卡, 電子票證 like 悠遊卡, 電子支付 like LINE Pay) with its balance now (NT$; a credit card’s is negative while owed), the cards under each, a credit card’s bill and due day, and 總資產 (assets, debts, net). `on`: balances at the end of a past day. Use the account names here in money_add.',
      inputSchema: schema({ on: S('Balances at the end of this day, YYYY-MM-DD (default now)') }),
      annotations: RO,
      run: (a, ctx) =>
        read(ctx, (b, now, today) => {
          if (a.on && !isDay(a.on)) fail('on is YYYY-MM-DD.');
          const bal = Bk.balances(b, a.on || '');
          const w = Bk.worth({ ...b, accts: Object.fromEntries(Bk.live(b.accts).filter(x => !x.closed).map(x => [x.id, { ...x, inTotal: x.inTotal !== false }])) }, a.on || '');
          return { ...(a.on ? { on: a.on } : {}), accounts: Bk.accounts(b).map(x => shownAccount(b, x, bal, today)), total: { assets: Math.round(w.assets), debts: Math.round(w.debts), net: Math.round(w.net) } };
        })
    },
    {
      name: 'money_categories',
      title: 'Money: categories',
      description: 'Orbit Money’s spending (out) and income (in) categories, each with its subs (id, 中文 name, and what goes in it), including the person’s own. Hidden ones are marked. Give `find` (what was bought: 咖啡, 停車) for just the ones that fit. Pick the best-fitting sub when logging: what the money was FOR, not how it was paid.',
      inputSchema: schema({ find: S('What was bought or earned: only the categories that fit') }),
      annotations: RO,
      run: (a, ctx) =>
        read(ctx, () => {
          if (a.find) return { fits: ['out', 'in'].flatMap(k => Ct.findCats(a.find, k).map(x => ({ kind: k, category: x.cat, name: nameOf(x.cat), ...(x.sub ? { sub: x.sub, subName: nameOf(x.sub) } : {}) }))) };
          const group = k => catsAll(k).map(c => ({ id: c.id, name: c.zh, ...(c.hidden ? { hidden: true } : {}), ...(c.mine ? { own: true } : {}), subs: c.subs.map(s => ({ id: s.id, name: s.zh, ...(s.hint ? { for: s.hint } : {}), ...(s.hidden ? { hidden: true } : {}) })) }));
          return { out: group('out'), in: group('in') };
        })
    },
    {
      name: 'money_entries',
      title: 'Money: find entries',
      description: 'Entries in Orbit Money, newest first: by days (from/to, YYYY-MM-DD, Taiwan time), kind (out 支出, in 收入, move 轉帳, adj 調整餘額, back 退款 or a friend’s share), category or sub (id or name), account, amount, and words in the note or store. Gives each entry’s id for money_edit / money_delete. For totals use money_summary.',
      inputSchema: schema({ from: S('First day, YYYY-MM-DD (default: 30 days ago)'), to: S('Last day, YYYY-MM-DD (default: today)'), kind: S('What kind', { enum: ['out', 'in', 'move', 'adj', 'back'] }), category: S('Category or sub, id or name'), account: S('Account or card name'), words: S('Words in the note or the store'), min: N('At least this many NT$'), limit: N('At most this many (default 50, max 300)') }),
      annotations: RO,
      run: (a, ctx) =>
        read(ctx, (b, now, today) => {
          const to = isDay(a.to) ? a.to : today;
          const from = isDay(a.from) ? a.from : addDays(today, -30);
          const pay = a.account ? payOf(b, a.account) : null;
          let c = null;
          if (a.category) {
            try {
              c = pickCat(a.kind === 'in' ? 'in' : 'out', a.category);
            } catch (e) {
              if (a.kind) throw e;
              c = pickCat('in', a.category);
            }
          }
          const w = String(a.words || '').toLowerCase();
          const on = id => id && (id === pay.a || id === pay.id);
          const list = Bk.live(b.entries)
            .filter(e => e.d >= from && e.d <= to && (!a.kind || e.k === a.kind) && (!pay || (pay.via ? e.via === pay.via : Bk.touches(e).some(on))) && (!c || (c.sub ? e.sub === c.sub : e.cat === c.cat)) && (!(a.min > 0) || e.amt >= a.min) && (!w || `${e.note || ''} ${e.inv?.seller || ''} ${e.who || ''}`.toLowerCase().includes(w)))
            .sort((x, y) => y.d.localeCompare(x.d) || (y.t || y.u || 0) - (x.t || x.u || 0));
          const n = Math.max(1, Math.min(300, Number(a.limit) || 50));
          return { from, to, count: list.length, entries: list.slice(0, n).map(e => shownEntry(b, e)), ...(list.length > n ? { more: list.length - n } : {}) };
        })
    },
    {
      name: 'money_summary',
      title: 'Money: spending and income, any period',
      description: 'What was spent and earned in Orbit Money over a month (default this one), this week, this year or any days: totals, by category with its subs (net of money back), against the period before and the person’s usual month, each budget with what is left, and what is coming (固定收支, 到期提醒, card bills, friends who owe). `more` adds places (stores gone to most), largest, accounts, weekdays, trend (month by month) or review (每月回顧 with one saving tip). Give `category` for one category’s own figures.',
      inputSchema: schema({ month: S('YYYY-MM'), period: S('The one running now', { enum: ['day', 'week', 'month', 'year'] }), from: S('Or the first day, YYYY-MM-DD'), to: S('And the last'), category: S('Only this category or sub (id or name)'), more: L('Also: places | largest | accounts | weekdays | trend | review', { enum: ['places', 'largest', 'accounts', 'weekdays', 'trend', 'review'] }) }),
      annotations: RO,
      run: (a, ctx) =>
        read(ctx, (b, now, today) => {
          const p = periodOf(a, today);
          const running = p.from <= today && today <= p.to;
          const only = a.category ? pickCat('out', a.category) : null;
          const parentOf = id => Ct.subOf(id)?.parent || '';
          const by = kind => St.byCat(b, kind, p.from, p.to, parentOf).filter(c => !only || c.cat === only.cat).map(c => ({ ...cat(c.cat, c.amt), ...(c.subs.some(s => s.sub) ? { subs: c.subs.filter(s => !only?.sub || s.sub === only.sub).map(s => (s.sub ? { sub: s.sub, name: nameOf(s.sub), amount: Math.round(s.amt) } : { name: '沒分細項', amount: Math.round(s.amt) })) } : {}) }));
          const spent = St.total(b, 'out', p.from, p.to);
          const income = St.total(b, 'in', p.from, p.to);
          const before = St.sameSoFar(b, p, p.prev, today);
          const u = p.ym ? St.usual(b, p.ym, today) : null;
          const out = by('out');
          if (u) for (const c of out) {
            const x = St.againstUsual(c.amount, u.cats.get(c.category), running);
            c.usual = { ...(x.ref ? { amount: Math.round(x.ref) } : {}), is: SAYS[x.say] };
          }
          const more = new Set(a.more || []);
          const n = Bk.lines(b, p.from, p.to).filter(l => l.k === 'out' && !l.fee && l.amt > 0 && (!only || (only.sub ? l.sub === only.sub : l.cat === only.cat))).length;
          const month = p.ym || (running ? today.slice(0, 7) : '');
          const review = more.has('review') && p.ym ? reviewOf(b, p.ym) : null;
          return {
            ...(p.ym ? { month: p.ym } : { from: p.from, to: p.to }),
            ...(only
              ? {}
              : { spending: Math.round(spent), income: Math.round(income), net: Math.round(income - spent) }),
            spends: n,
            ...(before ? { before: { from: before.from, to: before.to, ...(before.part ? { note: 'the same days of the period before' } : {}), ...(only ? {} : { spending: Math.round(St.total(b, 'out', before.from, before.to)), income: Math.round(St.total(b, 'in', before.from, before.to)) }), ...(only ? { [nameOf(only.cat)]: Math.round(St.byCat(b, 'out', before.from, before.to).find(c => c.cat === only.cat)?.amt || 0) } : {}) } } : {}),
            ...(u && !only ? { usualMonth: { spending: Math.round(u.amt), ...(running ? { byToday: Math.round(u.soFar), atThisPace: St.pace(b, p.ym, today) } : {}), from: u.months } } : {}),
            spendingByCategory: out,
            ...(only ? {} : { incomeByCategory: by('in') }),
            ...(only || !month ? {} : { budgets: Bk.budgetState(b, month, today).map(x => ({ category: x.cat || '', name: x.cat ? nameOf(x.cat) : '全部', budget: x.amt, used: Math.round(x.spent), left: Math.round(x.left), ...(running && x.left > 0 ? { perDayLeft: x.perDay } : {}) })) }),
            ...(running && !only ? { coming: coming(b, today) } : {}),
            ...(more.has('places') ? { places: St.places(b, 'out', p.from, p.to, 10).map(({ ids, ...x }) => ({ name: x.name, visits: x.n, amount: Math.round(x.amt) })) } : {}),
            ...(more.has('largest') ? { largest: St.largest(b, 'out', p.from, p.to, 10).map(l => shownEntry(b, l.e)) } : {}),
            ...(more.has('accounts') ? { accounts: St.byAccount(b, 'out', p.from, p.to).map(x => ({ account: acctName(b, x.a), spent: Math.round(x.amt) })) } : {}),
            ...(more.has('weekdays') ? { weekdays: St.weekdays(b, p.from, p.to, today).map(x => ({ day: `週${'一二三四五六日'[x.wd]}`, average: x.avg, total: Math.round(x.amt) })) } : {}),
            ...(more.has('trend') ? { trend: St.months(b, (p.ym || p.to).slice(0, 7), 12, only ? { cat: only.cat, sub: only.sub } : {}).filter(x => x.out || x.in).map(x => ({ month: x.ym, spending: Math.round(x.out), ...(only ? {} : { income: Math.round(x.in) }) })) } : {}),
            ...(review ? { review: { perDay: review.perDay, ...(review.kept != null ? { keptOfIncomePercent: review.kept } : {}), ...(review.up ? { grewMost: { ...cat(review.up.cat, review.up.amt), by: Math.round(review.up.diff) } } : {}), ...(suggestOf(review) ? { tip: suggestOf(review).text } : {}) } } : {})
          };
        })
    },
    {
      name: 'money_add',
      title: 'Money: log an entry (記一筆)',
      description: 'Log one entry in Orbit Money: a spend (out), an income (in), a move between the person’s own accounts (move, e.g. paying a credit card bill or topping up 悠遊卡) or a refund (refund, with `of` the spend’s id when known: it comes off that spending). Amount in whole NT$. Account by its name, or the card or pay under it. Category and sub by id or name (not for move). `friends` splits a spend: each one’s share comes off it once paid back. Ask the person when the account or category is unclear rather than guessing.',
      inputSchema: schema({ kind: S('What kind', { enum: KINDS }), amount: N('Whole NT$, more than 0'), date: S('YYYY-MM-DD (default today, Taiwan time)'), account: S('Account or card name'), to: S('For move: the account the money goes into'), category: S('Category id or name (out/in)'), sub: S('Sub id or name'), note: S('A short note, e.g. the store or what it was'), fee: N('A fee on top (手續費), NT$'), of: S('For refund: the spend’s id from money_entries'), friends: { type: 'array', description: 'For out: friends who owe a share', items: { type: 'object', properties: { name: S('Who'), amount: N('Their share, NT$'), paid: B('Already paid back') }, required: ['name', 'amount'], additionalProperties: false } } }, ['kind', 'amount', 'account']),
      annotations: RW,
      run: (a, ctx) =>
        change(ctx, (b, now, today) => {
          const k = a.kind;
          if (!KINDS.includes(k)) fail('kind is out, in, move or refund.');
          const amt = paid(a.amount);
          const d = a.date ? (isDay(a.date) ? a.date : fail('date is YYYY-MM-DD.')) : today;
          if (k === 'refund') {
            const of = a.of ? b.entries[a.of] : null;
            if (a.of && (!of || of.del || of.k !== 'out')) fail(`No spend ${a.of}. money_entries gives the ids.`);
            const into = needAccount(b, a.account);
            const left = of ? of.amt - Bk.backsFor(b, of.id).reduce((n, x) => n + x.amt, 0) : Infinity;
            if (amt > left) fail(`At most NT$${left} can come back for that spend.`);
            const c = of ? { cat: of.cat || 'other', sub: of.sub || '' } : pickCat('out', a.category || 'other', a.sub);
            const e = Bk.put(b, 'entries', { d, k: 'back', why: 'refund', of: of?.id || '', amt, a: into.id, ...c, ...(a.note ? { note: text(a.note, 60) } : {}), t: now }, now);
            return { logged: shownEntry(b, e) };
          }
          const pay = k === 'move' ? { a: needAccount(b, a.account).id, via: '' } : payOf(b, a.account);
          const to = k === 'move' ? needAccount(b, a.to, 'account to move to') : null;
          if (to?.id === pay.a) fail('A move needs `to`, another account.');
          const fee = Math.max(0, whole(a.fee) || 0);
          const c = k === 'move' ? { cat: '', sub: '' } : pickCat(k, a.category, a.sub);
          const e = Bk.put(b, 'entries', { d, k, amt, ...c, note: text(a.note, 60), a: pay.a || pay.id, via: pay.via || '', to: to?.id || '', ...(fee && k !== 'in' ? { fee } : {}), t: now }, now);
          if (a.friends?.length) k === 'out' ? shareOut(b, e, a.friends, now, today) : fail('friends is for a spend (out).');
          const got = Bk.replayReloads(b, Bk.touches(e), e.d, now);
          return { logged: shownEntry(b, e), ...topUps(b, { [e.id]: got[e.id] }), balance: { [acctName(b, e.a)]: Math.round(Bk.balances(b)[e.a] || 0), ...(to ? { [to.name]: Math.round(Bk.balances(b)[to.id] || 0) } : {}) } };
        })
    },
    {
      name: 'money_edit',
      title: 'Money: change an entry',
      description: 'Change one Orbit Money entry (its id from money_entries): amount, date, category, sub, note, account, to (for a move) or fee; or received: true once a friend has paid back their share. Only the fields given change.',
      inputSchema: schema({ id: S('The entry’s id'), amount: N('Whole NT$'), date: S('YYYY-MM-DD'), category: S('Category id or name'), sub: S('Sub id or name'), note: S('Note'), account: S('Account or card name'), to: S('For a move: the other account'), fee: N('Fee, NT$ (0 removes it)'), received: B('A friend’s share: they’ve paid it back, into `account` (default the one it was set to)') }, ['id']),
      annotations: RW,
      run: (a, ctx) =>
        change(ctx, (b, now, today) => {
          const e = b.entries[a.id];
          if (!e || e.del) fail(`No entry ${a.id}. Call money_entries.`);
          const x = { ...e };
          if (a.amount != null) x.amt = x.k === 'adj' ? whole(a.amount) || fail('amount is a whole NT$.') : paid(a.amount);
          if (a.date != null) x.d = isDay(a.date) ? a.date : fail('date is YYYY-MM-DD.');
          if (a.category != null || a.sub != null) x.k === 'move' || x.k === 'adj' ? fail('This entry has no category.') : Object.assign(x, pickCat(x.k === 'in' ? 'in' : 'out', a.category ?? x.cat, a.sub));
          if (a.note != null) x.note = text(a.note, 60);
          if (a.account != null) {
            const pay = x.k === 'out' || x.k === 'in' ? payOf(b, a.account) : needAccount(b, a.account);
            Object.assign(x, { a: pay.a || pay.id, via: pay.via || '' });
          }
          if (a.to != null) x.to = x.k === 'move' ? needAccount(b, a.to).id : fail('Only a move has `to`.');
          if (x.k === 'move' && x.a === x.to) fail('A move goes between two different accounts.');
          if (a.fee != null) {
            const fee = Math.max(0, whole(a.fee) || 0);
            if (fee) x.fee = fee;
            else delete x.fee;
          }
          if (a.received != null) {
            if (x.why !== 'friend') fail('received is for a friend’s share.');
            x.wait = a.received ? 0 : 1;
            if (a.received && e.wait && a.date == null) x.d = today;
          }
          if (x.k === 'out' && Bk.overBy(b, x.id, x.amt, { shares: Bk.backsFor(b, x.id).filter(y => y.why === 'friend').reduce((n, y) => n + y.amt, 0) }) > 0) fail('More than that has already come back for this spend.');
          if (x.k === 'back' && x.of && b.entries[x.of] && Bk.backsFor(b, x.of).filter(y => y.id !== x.id).reduce((n, y) => n + y.amt, x.amt) > b.entries[x.of].amt) fail('That is more than the spend it comes off.');
          const kept = Bk.put(b, 'entries', x, now);
          // (What came back for a spend goes with its category.)
          if (x.k === 'out') for (const y of Bk.backsFor(b, x.id)) if (y.cat !== x.cat || y.sub !== x.sub) Bk.put(b, 'entries', { ...y, cat: x.cat, sub: x.sub }, now);
          Bk.replayReloads(b, [...Bk.touches(kept), ...Bk.touches(e)], e.d < kept.d ? e.d : kept.d, now);
          return { changed: shownEntry(b, kept) };
        })
    },
    {
      name: 'money_delete',
      title: 'Money: remove an entry',
      description: 'Remove one Orbit Money entry by its id (from money_entries); what came back for a spend goes with it. Confirm with the person first, naming the entry.',
      inputSchema: schema({ id: S('The entry’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        change(ctx, (b, now) => {
          const e = b.entries[a.id];
          if (!e || e.del) fail(`No entry ${a.id}.`);
          const was = shownEntry(b, e);
          for (const x of Bk.backsFor(b, e.id)) Bk.drop(b, 'entries', x.id, now);
          Bk.drop(b, 'entries', e.id, now);
          Bk.replayReloads(b, Bk.touches(e), e.d, now);
          return { removed: was };
        })
    },
    {
      name: 'money_budget_set',
      title: 'Money: set a monthly budget',
      description: 'Set a month’s spending budget in Orbit Money: for one spending category (id or name), or for everything (no category). Amount 0 removes that budget. money_summary says how much of each is left.',
      inputSchema: schema({ category: S('Spending category id or name; leave out for all spending'), amount: N('NT$ a month; 0 removes') }, ['amount']),
      annotations: RW,
      run: (a, ctx) =>
        change(ctx, (b, now) => {
          const c = a.category ? pickCat('out', a.category).cat : '';
          const amt = Math.max(0, whole(a.amount) || 0);
          const had = Bk.live(b.budgets).find(x => (x.cat || '') === c);
          if (amt) Bk.put(b, 'budgets', { ...(had || {}), cat: c, amt }, now);
          else if (had) Bk.drop(b, 'budgets', had.id, now);
          return { budget: { category: c || 'all', name: c ? nameOf(c) : '全部', amount: amt } };
        })
    },
    {
      name: 'money_manage',
      title: 'Money: accounts, categories, repeats, reminders',
      description: 'Set up Orbit Money. what: balance (set an account to its real balance: `amount`), account (add, or change by `id`: name, kind, amount owed or held now, inTotal, statement/due day), account_close / account_open (封存), card (a card or pay under `account`), category (add, or rename/hide by `id`; `parent` makes a sub), category_delete (one never used), repeat (固定收支: amount, account, category, every, day, starts), repeat_delete, reminder (到期提醒 for a pass, subscription or membership: name, starts, lasts, unit, renewsItself, follows), reminder_delete. An id changes that one; without it a new one is made. Ids: money_accounts, money_categories, `list` here.',
      inputSchema: schema({
        what: S('What to do; list shows the repeats and reminders with their ids', { enum: ['list', 'balance', 'account', 'account_close', 'account_open', 'card', 'category', 'category_delete', 'repeat', 'repeat_delete', 'reminder', 'reminder_delete'] }),
        id: S('The one to change or remove'),
        name: S('Its name'),
        kind: S('account: cash | bank | credit | ticket (悠遊卡…) | wallet (LINE Pay…). category: out | in. repeat: out | in | move'),
        amount: N('NT$: the balance, or a repeat’s amount'),
        account: S('Account name (balance, card, repeat)'),
        to: S('repeat of kind move: the other account'),
        category: S('repeat, reminder follows: category or sub'),
        parent: S('category: the category it goes under'),
        hidden: B('category: hide or show'),
        inTotal: B('account: counted in 總資產'),
        close: N('credit card: statement day of the month'),
        due: N('credit card: payment day of the month'),
        every: S('repeat: how often', { enum: ['month', 'week', 'year'] }),
        day: S('repeat: day of the month (1–31), weekday (0 Sunday–6) or MM-DD'),
        starts: S('repeat, reminder: first day, YYYY-MM-DD'),
        lasts: N('reminder: how long one lasts'),
        unit: S('reminder: what lasts counts', { enum: ['day', 'month', 'year'] }),
        renewsItself: B('reminder: a subscription that charges by itself'),
        time: S('reminder: HH:MM it’s told on the day')
      }, ['what']),
      annotations: RW,
      run: (a, ctx) => {
        if (a.what === 'list') return read(ctx, (b, now, today) => ({ repeats: Bk.live(b.recur).map(r => shownRepeat(b, r, today)), reminders: Rn.reminders(b, today).map(shownReminder) }));
        return change(ctx, (b, now, today) => {
          const had = col => (a.id ? (b[col][a.id] && !b[col][a.id].del ? b[col][a.id] : fail(`No ${a.what.split('_')[0]} ${a.id}.`)) : null);
          const name = text(a.name, 30);
          const monthDay = v => (v == null ? undefined : Number.isInteger(Number(v)) && v >= 0 && v <= 31 ? Number(v) || '' : fail('close and due are days of the month, 1–31.'));
          const DO = {
            balance() {
              const x = needAccount(b, a.id || a.account || a.name);
              if (!Number.isFinite(Number(a.amount))) fail('amount is the balance now, NT$ (a credit card’s owed amount is negative).');
              const by = Bk.adjustBy(b, x.id, whole(a.amount));
              if (by) Bk.put(b, 'entries', { d: today, k: 'adj', amt: by, a: x.id, cat: '', note: '', t: now }, now);
              return { account: x.name, balance: whole(a.amount), changedBy: by, ...(by < 0 ? { note: 'Not counted as spending, unless the person’s setting says so. Log what was forgotten with money_add instead when known.' } : {}) };
            },
            account() {
              const was = had('accts');
              const kind = a.kind ?? was?.kind;
              if (!ACCOUNT_KINDS.includes(kind)) fail(`kind is ${ACCOUNT_KINDS.join(', ')}.`);
              if (!was && !name) fail('name is needed.');
              const twin = name && Bk.live(b.accts).find(x => same(x.name, name) && x.id !== a.id && !x.closed);
              if (twin) fail(`There is already an account called ${twin.name}.`);
              const rec = { ...(was || { brand: '', order: Bk.accounts(b).length, open: 0 }), kind, name: name || was.name, inTotal: a.inTotal ?? was?.inTotal ?? true, ...(kind === 'credit' ? { pay: was?.pay || '', close: monthDay(a.close) ?? was?.close ?? '', due: monthDay(a.due) ?? was?.due ?? '' } : {}) };
              if (a.amount != null && was) fail('To set its balance, use what: balance.');
              if (!was) rec.open = kind === 'credit' ? -Math.abs(whole(a.amount) || 0) : whole(a.amount) || 0;
              const x = Bk.put(b, 'accts', rec, now);
              return { account: shownAccount(b, x, Bk.balances(b), today) };
            },
            account_close: () => closing(true),
            account_open: () => closing(false),
            card() {
              const was = had('cards');
              const acct = was ? b.accts[was.acct] : needAccount(b, a.account);
              const x = Bk.put(b, 'cards', { ...(was || { net: '', last4: '' }), acct: acct.id, name: name || fail('name is needed.') }, now);
              return { card: { id: x.id, name: x.name, under: acct.name } };
            },
            category() {
              if (a.id) {
                const c = Ct.subOf(a.id) || (Ct.catOf(a.id)?.id === a.id ? Ct.catOf(a.id) : fail(`No category ${a.id}.`));
                Ct.saveCat(b, { id: c.id, ...(name ? { zh: name } : {}), ...(a.hidden != null ? { hidden: a.hidden } : {}) }, now);
                Ct.useBooksCats(b);
                return { category: { id: c.id, name: nameOf(c.id), hidden: Boolean(a.hidden ?? c.hidden) } };
              }
              const k = a.kind === 'in' ? 'in' : 'out';
              const parent = a.parent ? pickCat(k, a.parent).cat : '';
              const zh = name || fail('name is needed.');
              if ((parent ? Ct.subsOf(parent, { all: true }) : catsAll(k)).some(c => same(c.zh, zh))) fail(`There is already a ${zh}.`);
              const c = Ct.addCat(b, { k, parent, zh }, now);
              Ct.useBooksCats(b);
              return { category: { id: c.id, name: zh, ...(parent ? { under: nameOf(parent) } : {}) } };
            },
            category_delete() {
              const c = Ct.subOf(a.id) || (Ct.catOf(a.id)?.id === a.id ? Ct.catOf(a.id) : fail(`No category ${a.id}.`));
              if (!Ct.removeCat(b, c.id, now)) fail(`${c.zh} has ${Ct.usesOf(b, c.id)} entries, so it can’t just go. Hide it (what: category, hidden: true), or merge it in the app.`);
              return { removed: c.zh };
            },
            repeat() {
              const was = had('recur');
              const k = a.kind ?? was?.k ?? 'out';
              if (!['out', 'in', 'move'].includes(k)) fail('kind is out, in or move.');
              const pay = a.account ? (k === 'move' ? { a: needAccount(b, a.account).id, via: '' } : payOf(b, a.account)) : was ? { a: was.a, via: was.via || '' } : fail('account is needed.');
              const to = k === 'move' ? (a.to ? needAccount(b, a.to).id : was?.to || fail('A move needs `to`.')) : '';
              const from_ = pay.a || pay.id;
              if (to && to === from_) fail('A move goes between two different accounts.');
              const c = k === 'move' ? { cat: '', sub: '' } : a.category ? pickCat(k, a.category) : was && was.k === k ? { cat: was.cat, sub: was.sub || '' } : fail('category is needed.');
              const every = a.every ?? was?.every ?? 'month';
              const starts = a.starts ? (isDay(a.starts) ? a.starts : fail('starts is YYYY-MM-DD.')) : was?.from || today;
              const day = a.day ?? (was && was.every === every ? was.day : every === 'week' ? new Date(`${starts}T12:00:00Z`).getUTCDay() : every === 'year' ? starts.slice(5) : Number(starts.slice(8)));
              const good = every === 'year' ? /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day) : Number.isInteger(Number(day)) && (every === 'week' ? Number(day) >= 0 && Number(day) <= 6 : Number(day) >= 1 && Number(day) <= 31);
              if (String(day).trim() === '' || !good) fail(`day is ${every === 'year' ? 'MM-DD' : every === 'week' ? '0 (Sunday) to 6' : '1 to 31'}.`);
              const r = Bk.put(b, 'recur', { ...(was || {}), k, amt: a.amount != null ? paid(a.amount) : was?.amt || fail('amount is needed.'), ...c, a: from_, via: pay.via || '', to, every, day: every === 'year' ? day : Number(day), from: starts, note: name || was?.note || '' }, now);
              const made = Bk.runRepeats(b, today, now);
              return { repeat: shownRepeat(b, r, today), ...(made ? { loggedNow: made } : {}) };
            },
            repeat_delete() {
              const r = had('recur') || fail('id is needed.');
              Bk.drop(b, 'recur', r.id, now);
              return { removed: r.note || nameOf(r.sub || r.cat), note: 'What it already logged stays.' };
            },
            reminder() {
              const was = had('renew');
              const c = a.category ? pickCat('out', a.category) : { cat: was?.cat || '', sub: was?.sub || '' };
              const n = a.lasts ?? was?.n ?? 1;
              if (!(Number.isInteger(n) && n >= 1 && n <= 1000)) fail('lasts is a whole number, 1 or more.');
              if (a.starts && !isDay(a.starts)) fail('starts is YYYY-MM-DD.');
              if (a.time && !isClock(a.time)) fail('time is HH:MM.');
              const r = Bk.put(b, 'renew', { ...(was || { on: true, at: Rn.DEFAULT_AT, eve: Rn.DEFAULT_EVE }), name: name || was?.name || nameOf(c.sub || c.cat) || fail('name is needed.'), start: a.starts ?? was?.start ?? '', n, unit: a.unit ?? was?.unit ?? 'month', roll: a.renewsItself ?? was?.roll ?? false, ...c, tm: a.time ?? was?.tm ?? Rn.DEFAULT_TM }, now);
              return { reminder: shownReminder({ r, ...Rn.standing(b, r, today) }) };
            },
            reminder_delete() {
              const r = had('renew') || fail('id is needed.');
              Bk.drop(b, 'renew', r.id, now);
              return { removed: r.name };
            }
          };
          function closing(shut) {
            const x = needAccount(b, a.id || a.account || a.name);
            const stops = shut ? Bk.live(b.recur).filter(r => r.a === x.id || r.to === x.id).length : 0;
            Bk.closeAccount(b, x.id, shut, now);
            return { account: x.name, closed: shut, ...(stops ? { repeatsStopped: stops } : {}) };
          }
          return (DO[a.what] || fail('what is not one of the choices.'))();
        });
      }
    }
  ];
  return money;
}
