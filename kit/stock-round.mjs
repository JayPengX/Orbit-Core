// ---- kit/stock-round.mjs: the broker's round over a Securities account ----
// What the broker does by itself, with nobody watching: the proxy's fills put
// on the account, orders past their end lapsed, a monthly plan's buys, loans
// and shorts out of time or under their line closed, an overdraft collected,
// a margin call issued and settled. One copy for the app (after each price)
// and for the Worker, which goes round every account while the app is closed
// (Orbit-Core stock-auto.js; Jay 12-30: "have my stocks traded automatically
// without me logging in the app").
//
//   brokerRound(account, { quotes, rates, fills, askedAt, fxOpen, now })
//     → { account, notes, waiting, v }
//   planBuys(account, fills, { quotes, now })  → { account, notes }
//   noteWords(note, lang, name)                → { title, body }
//
// Every order the broker places has an id made of what it is (brokerId), so
// the app and the Worker going round at once place it once. A note is what
// happened, for a notice or a toast: { kind (notice-kinds.mjs), what, symbol,
// tag, hash, bad, … }.
import {
  replay, valuate, placeOrder, applyFills, expireOrders, repayAll, recallAll, liquidationPlan, callPlan, callState, callPaid, coverPlan, penaltyEvent, breakDeposit, matureDeposits, activePlans, planRuns, planOrderId, runPlan, PLAN_FAIL_LIMIT, GTC_DAYS, taipeiDay
} from './stock-account.mjs';
import { closeOutPlan } from './stock-credit.mjs';
import { isTradingDay, localDay } from './stock-holidays.mjs';
import { BASE } from './stock-markets.mjs';
import { money, price as fmtPrice, num } from './format.mjs';

// ---- When an order past its end may lapse ----
// The proxy fills every order (Orbit-Core stock-fill.js) from the price bars
// since it last looked, so one that reached its price just before its end (or
// while the proxy couldn't be reached) is only known to have filled once the
// proxy has been asked after that end. Until then it stays open; past
// LAPSE_GRACE after its end it lapses anyway (its cash or shares aren't held
// for ever).
export const LAPSE_GRACE = 30 * 60_000;
export function mayLapse(order, askedAt, now = Date.now(), grace = LAPSE_GRACE) {
  if (order.status !== 'open' || !order.expires || now < order.expires || order.forced) return false;
  return askedAt >= order.expires || now >= order.expires + grace;
}
// expireOrders, for the orders that may lapse now: { account, expired,
// waiting } (`waiting`: past their end, the proxy still to be asked).
// `askedAt(id)`: when the proxy last answered for an order.
export function expireAsked(account, askedAt, now = Date.now(), grace = LAPSE_GRACE) {
  const waiting = account.orders.filter(o => o.status === 'open' && o.expires && now >= o.expires && !o.forced && !mayLapse(o, askedAt(o.id), now, grace));
  if (!waiting.length) return { ...expireOrders(account, now), waiting };
  const held = new Set(waiting.map(o => o.id));
  const ex = expireOrders({ ...account, orders: account.orders.filter(o => !held.has(o.id)) }, now);
  if (!ex.expired.length) return { account, expired: [], waiting };
  const done = new Map(ex.account.orders.map(o => [o.id, o]));
  return { account: { ...ex.account, orders: account.orders.map(o => done.get(o.id) || o) }, expired: ex.expired, waiting };
}

// ---- An overdraft ----
// When one (NT$ cash below zero) that began at `since` defaults: T+2, two
// Taiwan business days on (weekends and market holidays skipped), at the same
// time of day. (Taipei keeps no summer time, so whole days do.)
const OD_DAYS = 2;
export function odDeadline(since, days = OD_DAYS) {
  let t = since;
  for (let n = days, i = 0; n > 0 && i < 60; i++) {
    t += 86_400_000;
    if (isTradingDay('TW', localDay(t, 'Asia/Taipei'))) n--;
  }
  return t;
}
// NT$ below zero, off a valuation.
export const overdrawnBy = v => Math.max(0, -(v.cash.find(c => c.currency === BASE)?.amount ?? 0));
// What the open sell orders of holdings would bring in (NT$, at today's
// prices): an overdraft they cover is being dealt with (placed while the
// market is shut, say), so it isn't asked for again.
export function pendingSales(v, account) {
  const unit = new Map(v.positions.filter(p => !p.short && p.qty > 0).map(p => [p.symbol, p.valueTWD / p.qty]));
  return (account?.orders || []).filter(o => o.status === 'open' && o.side === 'sell' && !o.short).reduce((sum, o) => sum + (unit.get(o.symbol) || 0) * (o.qty || 0), 0);
}
export const coverPending = (v, account) => overdrawnBy(v) >= 1 && pendingSales(v, account) >= overdrawnBy(v) * 0.99;

// Whether anything here needs prices: money owed, a short, a future or a
// written option (all of them held on margin), or a call or an overdraft on.
export function owes(account, now = Date.now()) {
  if (account.call || account.od) return true;
  const s = replay(account, now);
  return (s.cash[BASE] || 0) <= -1 || Object.values(s.loans).some(l => l.balance > 1e-9) || Object.values(s.positions).some(p => p.qty < 0 || p.kind === 'fut');
}

// The broker's own order: the day's nth for this symbol and reason, the same
// wherever it's worked out.
export function brokerId(account, reason, symbol, now) {
  const head = `${reason}:${symbol}:${taipeiDay(now)}:`;
  return head + (account.orders || []).filter(o => String(o.id).startsWith(head)).length;
}

export function brokerRound(account, { quotes = new Map(), rates = { [BASE]: 1 }, fills = {}, askedAt = () => 0, fxOpen = true, now = Date.now() } = {}) {
  const notes = [];
  const note = (kind, what, tag, rest = {}) => notes.push({ kind, what, tag, hash: 'portfolio', t: now, ...rest });
  // Time deposits that ran their term.
  const had = new Set(account.events.map(e => e.id));
  account = matureDeposits(account, now);
  for (const e of account.events) if (e.type === 'tdend' && !had.has(e.id)) note('income', 'td', e.id, { amount: e.amount + e.net, currency: BASE });
  // The proxy's fills (dated then), before anything lapses.
  const before = account;
  const r = applyFills(account, fills, rates, now);
  account = r.account;
  for (const f of r.filled) note('fill', 'fill', `fill:${f.id}`, { ...tradeOf(f), hash: 'history', gain: gainOf(before, account, f) });
  for (const o of r.rejected) note('order', 'rejected', `order:${o.id}`, { ...orderOf(o), reason: o.reason, bad: true, hash: 'history' });
  const ex = expireAsked(account, askedAt, now);
  account = ex.account;
  for (const o of ex.expired) note('order', 'expired', `order:${o.id}`, { ...orderOf(o), hash: 'history' });
  const repaid = r.filled.some(f => f.forced && !f.cover);
  if (repaid) account = repayAll(account, rates, fxOpen, now);
  if (!quotes.size || !owes(account, now)) return { account, notes, waiting: ex.waiting, v: null };

  const place = (plan, reason, valuation) => {
    const id = brokerId(account, reason, plan.symbol, now);
    const placed = placeOrder(account, { ...plan, fresh: true }, { quote: quotes.get(plan.symbol), rates, valuation, now, id });
    if (!placed.account) return false;
    account = placed.account;
    return id;
  };
  const value = () => valuate(replay(account, now), quotes, rates);
  let v = value();
  // (A rate not read: nothing is judged on it. A price not read: only what's
  // past its line or its term is closed.)
  if (v.missingRates.length) return { account, notes, waiting: ex.waiting, v };
  // Below the line the broker needs every share: lent ones are called back.
  if (v.margin === 'liquidate') account = recallAll(account, now);
  for (const plan of liquidationPlan(account, v)) {
    const id = place(plan, 'line', v);
    if (id) note('margin', 'forced', id, { symbol: plan.symbol, side: plan.side, bad: true });
  }
  // 融資 and 融券 past their six months (not extended), any of them without
  // a credit account, and day trades sold first and not bought back by the
  // close: closed for the account.
  for (const plan of closeOutPlan(account, v, now)) {
    const id = place(plan, plan.reason, v);
    if (id) note('margin', { due: 'termDue', noCredit: 'noCredit' }[plan.reason] || 'dayCover', id, { symbol: plan.symbol, side: plan.side, bad: true });
  }
  v = value();
  if (v.stale.length) return { account, notes, waiting: ex.waiting, v };
  // An overdraft (NT$ cash below zero) is collected like an unpaid
  // settlement (違約交割): until T+2 (odDeadline) to cover it, then the broker
  // sells holdings for it (coverPlan's sales, at market, one order each).
  const owed = overdrawnBy(v);
  if (owed >= 1) {
    if (!account.od) {
      account = { ...account, od: { since: now } };
      note('margin', 'od', `od:${taipeiDay(now)}`, { amount: owed, currency: BASE, by: odDeadline(now), bad: true });
    } else if (now >= odDeadline(account.od.since) && !account.orders.some(o => o.status === 'open' && o.cover) && !coverPending(v, account)) {
      // A default: 違約金 on what's owed (it's sold for too), on the record;
      // time deposits are broken against it (the bank's set-off, at the
      // early rate) and lent shares called back to be sold. Once per
      // overdraft: later rounds only sell what's still needed.
      if (!(account.defaultAt >= account.od.since)) {
        const fine = { ...penaltyEvent(owed, now), id: `penalty:${account.od.since}` };
        account = { ...account, events: [...account.events, fine], defaultAt: now };
        note('margin', 'odDefault', fine.id, { amount: fine.amount, currency: BASE, bad: true });
        for (const id of Object.keys(replay(account, now).tds)) account = breakDeposit(account, id, now).account || account;
        account = recallAll(account, now);
      }
      v = value();
      for (const x of coverPlan(v, overdrawnBy(v)).plan) {
        const id = place({ symbol: x.symbol, side: 'sell', type: 'market', qty: x.qty, forced: true, cover: true }, 'cover', v);
        if (id) note('margin', 'odSale', id, { symbol: x.symbol, bad: true });
      }
    }
  } else if (account.od) {
    const { od, ...rest } = account;
    account = rest;
  }
  // A margin call, Taiwan's way (callState): judged after the close, two
  // business days to pay it back to 166% (補繳), then what was bought on
  // margin is sold if the ratio is still under 130% (處分). (Also met once
  // the 差額 called is paid in full: callPaid.)
  const c = callState(account.call || null, v, now, callPaid(account, account.call || null, rates));
  if (c.event === 'issued') note('margin', 'call', `call:${taipeiDay(now)}`, { ratio: v.ratio, amount: c.call.need, currency: BASE, by: c.call.due, bad: true });
  else if (c.event === 'met') note('margin', c.paid ? 'callPaid' : 'callMet', `callmet:${taipeiDay(now)}`);
  // (A call still on: told again once a day, the day kept with the call.)
  else if (c.call && c.call.told !== taipeiDay(now)) note('margin', 'callOn', `margin:${account.id}:${taipeiDay(now)}`, { ratio: v.ratio, amount: c.call.need, currency: BASE, by: c.call.due, bad: true });
  if (c.call) c.call.told = taipeiDay(now);
  if (c.sell) {
    account = recallAll(account, now);
    for (const plan of callPlan(account, v)) {
      const id = place(plan, 'called', v);
      if (id) note('margin', 'called', id, { symbol: plan.symbol, side: plan.side, bad: true });
    }
  }
  if (c.call) {
    if (JSON.stringify(c.call) !== JSON.stringify(account.call)) account = { ...account, call: c.call };
  } else if (account.call) {
    const { call, ...rest } = account;
    account = rest;
  }
  return { account, notes, waiting: ex.waiting, v };
}

const orderOf = o => ({ symbol: o.symbol, name: o.name, market: o.market, instrument: o.kind, currency: o.currency, side: o.side, qty: o.qty, type: o.type, limit: o.limit, stop: o.stop, long: o.expires - o.t > 5 * 86_400_000 });
const tradeOf = f => ({ symbol: f.symbol, name: f.name, market: f.market, instrument: f.kind, currency: f.currency, side: f.side, qty: f.qty, price: f.price, total: f.total, at: f.t });
// What a sale made or lost against what was paid (NT$), off the ledger itself.
function gainOf(before, after, f) {
  if (f.side !== 'sell' || f.short) return null;
  const paid = replay(before, f.t).positions[f.symbol];
  if (!(paid?.qty > 0)) return null;
  const alone = { ...before, events: [...before.events.filter(e => e.t <= f.t), after.events.find(e => e.id === f.id)] };
  const made = replay(alone, f.t).realized - replay({ ...before, events: before.events.filter(e => e.t <= f.t) }, f.t).realized;
  return Number.isFinite(made) ? made : null;
}

// Each monthly plan's buys the proxy has filled and the account hasn't.
export function planBuys(account, fills, { quotes = new Map(), now = Date.now() } = {}) {
  const notes = [];
  for (const plan of activePlans(account)) {
    for (const run of planRuns(plan, now)) {
      const id = planOrderId(plan, run.month);
      const f = fills[id];
      if (!f || account.orders.some(o => o.id === id)) continue;
      const r = runPlan(account, plan, run, { price: f.quote, twd: f.twd, at: f.t, quote: quotes.get(plan.symbol) }, now);
      if (r.account === account) continue;
      account = r.account;
      const tag = `plan:${plan.id}:${run.month}`;
      if (r.fill) notes.push({ kind: 'fill', what: 'plan', tag, hash: 'history', t: now, ...tradeOf(r.fill), name: plan.name || r.fill.name });
      else if (r.order?.status === 'rejected') notes.push({ kind: 'order', what: 'planSkipped', tag, hash: 'portfolio', t: now, bad: true, symbol: plan.symbol, name: plan.name, reason: r.order.reason, amount: plan.amount, currency: BASE });
      // Months running without the cash ended it (PLAN_FAIL_LIMIT): no later month runs.
      if (r.ended) {
        notes.push({ kind: 'order', what: 'planEnded', tag: `plan:${plan.id}:ended`, hash: 'portfolio', t: now, bad: true, symbol: plan.symbol, name: plan.name });
        break;
      }
    }
  }
  return { account, notes };
}

// ---- The words ----
// How many, as Taiwan says it: whole lots of 1,000 as 張, else 股.
export function qtyWords({ qty, market, instrument }, en = false) {
  const n = num(qty, Math.abs(qty) >= 1000 ? 3 : 8, 0);
  const listed = ['stock', 'etf', 'bond', 'warrant'].includes(instrument);
  if (listed && market === 'TW' && qty >= 1000 && qty % 1000 === 0) return en ? `${n} shares` : `${num(qty / 1000)} 張`;
  if (listed) return en ? `${n} share${qty === 1 ? '' : 's'}` : `${n} 股`;
  if (instrument === 'fut' || instrument === 'opt') return en ? `${n} contract${qty === 1 ? '' : 's'}` : `${n} 口`;
  if (instrument === 'fund') return en ? `${n} units` : `${n} 單位`;
  if (instrument === 'metal') return en ? `${n} g` : `${n} 公克`;
  return n;
}
const day = t => {
  const [, m, d] = taipeiDay(t).split('-').map(Number);
  return `${m}/${d}`;
};
const WHY = {
  funds: ['成交時可用的錢不夠', 'not enough money when it came to fill'],
  shares: ['成交時持股不夠', 'not enough shares when it came to fill'],
  split: ['股票分割，舊委託作廢', 'the stock split, so the old order ended']
};
const PLAN_WHY = {
  funds: ['可用的錢不夠', 'not enough money'],
  tooSmall: ['金額不夠買一個單位', 'the amount doesn’t buy one unit'],
  planMin: ['換成美元不到 US$10', 'under US$10 once exchanged'],
  planMarket: ['這檔不能定期定額', 'this one can’t be bought monthly']
};
// A note in words: { title, body }, what happened first, the figures after.
export function noteWords(n, lang = 'zh', name = n.name || n.symbol) {
  const en = lang === 'en';
  const w = (zh, eng) => (en ? eng : zh);
  const side = w(n.side === 'buy' ? '買進' : '賣出', n.side === 'buy' ? 'Bought' : 'Sold');
  const cash = () => money(n.amount, n.currency);
  const q = () => qtyWords(n, en);
  const deal = () => w(`${q()}，成交價 ${fmtPrice(n.price, n.currency)}，共 ${money(n.total, n.currency)}`, `${q()} at ${fmtPrice(n.price, n.currency)}, ${money(n.total, n.currency)} in all`);
  const ratio = () => `${Math.floor(n.ratio * 100)}%`;
  switch (n.what) {
    case 'fill': {
      const gain = n.gain == null || Math.abs(n.gain) < 0.5 ? '' : n.gain > 0 ? w(`，賺 ${money(n.gain, BASE)}`, `, a gain of ${money(n.gain, BASE)}`) : w(`，賠 ${money(-n.gain, BASE)}`, `, a loss of ${money(-n.gain, BASE)}`);
      return { title: w(`${side} ${name} 成交`, `${side} ${name}`), body: deal() + gain };
    }
    case 'plan':
      return { title: w(`定期定額買進 ${name}`, `Monthly plan bought ${name}`), body: deal() };
    case 'planSkipped':
      return { title: w(`定期定額這個月沒買 ${name}`, `Monthly plan skipped ${name}`), body: w(`${(PLAN_WHY[n.reason] || PLAN_WHY.tooSmall)[0]}（每月 ${cash()}），下個月再扣`, `${(PLAN_WHY[n.reason] || PLAN_WHY.tooSmall)[1]} (${cash()} a month); it tries again next month`) };
    case 'planEnded':
      return { title: w(`${name} 定期定額已停止`, `${name}’s monthly plan stopped`), body: w(`連續 ${PLAN_FAIL_LIMIT} 個月錢不夠扣款`, `${PLAN_FAIL_LIMIT} months running without the money`) };
    case 'expired': {
      const at = n.type === 'market' ? w('市價', 'market') : w(`${n.type === 'stop' ? '觸發價' : '限價'} ${fmtPrice(n.type === 'stop' ? n.stop : n.limit, n.currency)}`, `${n.type} ${fmtPrice(n.type === 'stop' ? n.stop : n.limit, n.currency)}`);
      return { title: w(`${name} 沒有成交`, `${name} didn’t fill`), body: w(`${at} ${side} ${q()}，${n.long ? `${GTC_DAYS} 天內` : '收盤前'}沒有到價，委託已失效`, `The ${n.side} of ${q()} (${at}) never met its price ${n.long ? `in ${GTC_DAYS} days` : 'by the close'} and lapsed`) };
    }
    case 'rejected':
      return { title: w(`${name} 委託取消`, `${name} order dropped`), body: w(`${side} ${q()}：${(WHY[n.reason] || WHY.funds)[0]}`, `The ${n.side} of ${q()}: ${(WHY[n.reason] || WHY.funds)[1]}`) };
    case 'td':
      return { title: w('定存到期', 'Time deposit matured'), body: w(`本金加利息 ${cash()} 回到帳戶`, `${cash()} with its interest is back in the account`) };
    case 'forced':
      return { title: w(`${name} 強制${n.side === 'buy' ? '回補' : '賣出'}`, `${name} force-closed`), body: w('維持率低於 100%，券商用市價處理', 'Margin fell under 100%: closed at the market') };
    case 'termDue':
      return { title: w(`${name} 融資／融券到期`, `${name}’s margin term ended`), body: w('券商已用市價結清', 'The broker is closing it at the market') };
    case 'noCredit':
      return { title: w(`${name} 由券商處分`, `${name} closed by the broker`), body: w('沒有信用帳戶，不能留融資或借券', 'No credit account to hold margin or a short in') };
    case 'dayCover':
      return { title: w(`${name} 當沖已買回`, `${name} day trade bought back`), body: w('賣出後沒有在收盤前買回，券商用市價買回', 'It wasn’t bought back by the close, so the broker did at the market') };
    case 'od':
      return { title: w(`帳戶透支 ${cash()}`, `Overdrawn by ${cash()}`), body: w(`${day(n.by)} 前補足，不然券商會賣出持股`, `Cover it by ${day(n.by)} or the broker sells holdings`) };
    case 'odDefault':
      return { title: w('違約交割', 'Settlement default'), body: w(`透支逾期，違約金 ${cash()}，並賣出持股補足；5 年內不能融資、融券`, `The overdraft ran past its deadline: a ${cash()} penalty, holdings sold to cover it, no margin or shorts for 5 years`) };
    case 'odSale':
      return { title: w(`券商賣出 ${name}`, `The broker is selling ${name}`), body: w('補足逾期的透支', 'To cover the overdraft past due') };
    case 'call':
      return { title: w(`追繳通知：維持率 ${ratio()}`, `Margin call: ${ratio()}`), body: w(`${day(n.by)} 收盤前補 ${cash()}（回到 166%），或賣出、還款；沒補就處分融資持股`, `Pay ${cash()} by the close on ${day(n.by)} (back to 166%), or sell or repay; else margin holdings are sold`) };
    case 'callOn':
      return { title: w(`追繳中：維持率 ${ratio()}`, `Margin call still open: ${ratio()}`), body: w(`${day(n.by)} 收盤前補 ${cash()}，或回到 166% 就解除`, `Pay ${cash()} by the close on ${day(n.by)}, or get back to 166%`) };
    case 'callMet':
      return { title: w('追繳解除', 'Margin call cancelled'), body: w('維持率回到 166% 以上', 'Back above 166%') };
    case 'callPaid':
      return { title: w('追繳解除', 'Margin call cancelled'), body: w('通知的差額已補足', 'The amount called is paid in full') };
    case 'called':
      return { title: w(`${name} 處分（斷頭）`, `${name} sold for the margin call`), body: w('追繳期限已過，維持率仍低於 130%', 'The call ran out still under 130%') };
    case 'divEx':
      return { title: w(`${name} 除息`, `${name} went ex-dividend`), body: w(`股利 ${cash()}，${day(n.by)} 入帳`, `${cash()} arrives on ${day(n.by)}`) };
    case 'divPaid':
      return { title: w(`${name} 股利入帳`, `${name} dividend paid`), body: w(`${cash()} 已入帳`, `${cash()} is in the account`) };
    case 'coupon':
      return { title: w(`${name} 債息入帳`, `${name} coupon paid`), body: w(`${cash()} 已入帳`, `${cash()} is in the account`) };
    case 'matured':
      return { title: w(`${name} 到期還本`, `${name} matured`), body: w(`${cash()} 已入帳`, `${cash()} is in the account`) };
    case 'interest':
      return { title: w('活存利息入帳', 'Interest on cash'), body: w(`${cash()} 已入帳`, `${cash()} is in the account`) };
    case 'split':
      return { title: w(`${name} 股票分割`, `${name} split`), body: w(`1 股變 ${num(n.ratio, 4, 0)} 股，股數已調整`, `Each share is now ${num(n.ratio, 4, 0)}; yours are adjusted`) };
    default:
      return { title: name, body: '' };
  }
}
// A dividend, coupon, split, interest or repayment event as a note.
export function incomeNote(e, now = Date.now()) {
  const base = { kind: 'income', hash: 'portfolio', t: now, symbol: e.symbol, name: e.name, currency: e.currency || BASE };
  if (e.type === 'interest') return { ...base, what: 'interest', tag: `interest:${e.id}`, amount: e.net };
  if (e.type === 'split') return { ...base, what: 'split', tag: e.id, ratio: e.ratio };
  if (e.type === 'fill') return { ...base, what: 'matured', tag: e.id, amount: e.total };
  if (e.coupon) return { ...base, what: 'coupon', tag: e.id, amount: e.net };
  if (e.t > now) return { ...base, what: 'divEx', tag: `${e.id}:ex`, amount: e.net, by: e.t };
  return { ...base, what: 'divPaid', tag: e.id, amount: e.net };
}
