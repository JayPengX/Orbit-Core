// ---- stock-auto.js: Orbit Securities traded while the app is closed ----
// Jay, 2026-12-30: "have my stocks traded automatically without me logging in
// the app". An order, a monthly plan, a dividend or a margin call never waits
// for the app to be opened: every even minute this Worker goes round the
// accounts with something waiting and does what the broker does, by the same
// code the app runs (the kit's stock-round.mjs), then tells the account's
// phone what happened, in the same words.
//
//   stockRound   every 2 minutes: orders and plans whose market is open now are
//                put to stock-fill.js (fillBook: the same terms, bars and quotes
//                as when the app asks), what filled goes on the account, what
//                ran past its end lapses; money owed, shorts and futures are
//                valued every 20 minutes (margin, 追繳, 處分, an overdraft).
//   stockIncome  twice a day (07:20 and 14:20 Taiwan on, one account in twenty
//                each even minute): dividends, splits, coupons, interest,
//                deposits that matured, and a dividend's day of payment told.
//
// The account is the app's own data on the Pass (`stock-study-accounts`, kept
// unsealed: docs/PRIVACY.md), written over the version read only: a phone that
// saved meanwhile wins, and the next round starts from its copy. One saved in
// the last minute is in somebody's hand: left to the app, which tells them on
// screen. What's written is counted like a phone's save (stock-check.js).
//
// Still the app's own, at its price whenever it's opened: a future's, an
// option's and a warrant's expiry, and lent shares' return.
//
// deps: { fsList, fsGet, fsWrite, read(url) -> JSON, checkStock(env, id,
// payload, wallet), notifyNow(env, account, app, kind, make) }.
import { fillBook, cleanOrder, cleanPlan } from './stock-fill.js';
import { WALLET_COLLECTION, ECO_APPS, parseWallet, mergeWallet, updateWallet, paydayEntries, appSnap } from './eco.js';
import { pack, unpack } from './kit/stock-codec.mjs';
import { isAccount, replay, applyPool, dedupePlans, activePlans, planRuns, planOrderId, applyCorporateActions, applyBondCashflows, applyCbMaturity, applyCashInterest } from './kit/stock-account.mjs';
import { brokerRound, planBuys, owes, noteWords, incomeNote } from './kit/stock-round.mjs';
import { fetchQuotes, fetchMisQuotes, fetchCorporateActions, fetchFundamentals, fxSymbol, useQuotesReader, taifexOpen, isTwListed } from './kit/stock-quotes.mjs';
import { BASE, METALS, usSession, isTwFund, isOpen, cbMaturity, isFuture, isOption, localDayOf } from './kit/stock-markets.mjs';
import { isTradingDay } from './kit/stock-holidays.mjs';
import { BONDS } from './kit/stock-bonds.mjs';

const ACCOUNTS = ECO_APPS.stock.collection;
const SITE = 'https://orbit.jaypengx.com/securities/';
const MIN = 60_000;
// Saved this lately: the app is open on it.
const IN_HAND = MIN;
// How often one is looked at whose market keeps no hours here, or whose margin is watched.
const SLOW = 10 * MIN;
const MARGIN_EVERY = 20 * MIN;
// Accounts looked at in one run, and notices told of one at once.
const MOST = 12;
const TELL = 8;

// ---- What's waiting ----
const taipei = now => {
  const t = new Date(now + 8 * 60 * MIN);
  return { day: t.toISOString().slice(0, 10), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
};
// Whether an order's (or a plan's) market can trade at `now`: true, false, or
// 'slow' (one whose hours aren't kept here: asked now and then).
export function marketOn(o, now) {
  const tw = taipei(now);
  if (o.market === 'TWFUND' || isTwFund(o.symbol)) return 'slow';
  if (o.market === 'TAIFEX' || isFuture(o.symbol) || isOption(o.symbol)) return taifexOpen(now);
  // (To 15:02: the 13:30 close, 14:30's 盤後定價 and 興櫃's 15:00, a run after each.)
  if (o.market === 'TW') return isTradingDay('TW', tw.day) && tw.min >= 9 * 60 && tw.min <= 15 * 60 + 2;
  if (o.market === 'US') {
    const s = usSession(now);
    return s === 'regular' || (Boolean(s) && o.ext === true);
  }
  if (o.kind === 'crypto') return 'slow';
  return isTradingDay(o.market, localDayOf(now, o.market)) ? 'slow' : false;
}
const plansDue = (account, now) => activePlans(account).filter(p => planRuns(p, now).some(r => !account.orders.some(o => o.id === planOrderId(p, r.month))));
// Whether an account needs a look now, `at` its last one (0: never, since it was saved).
export function dueNow(account, at, now) {
  const open = account.orders.filter(o => o.status === 'open');
  // A new save: its orders and plans seen as they are, whatever the hour.
  if (!at) return open.length > 0 || activePlans(account).length > 0 || owes(account, now);
  const ready = x => {
    const on = marketOn(x, now);
    return on === true || (on === 'slow' && now - at >= SLOW);
  };
  if (open.some(o => (o.expires && now >= o.expires) || ready(o))) return true;
  if (now - at >= SLOW && plansDue(account, now).some(ready)) return true;
  return now - at >= MARGIN_EVERY && owes(account, now);
}

// ---- One account ----
// (Kept in this isolate: an account read once, till it's saved again.)
const seen = new Map();
export const forgetSeen = () => seen.clear();
async function readAccount(env, deps, id) {
  const doc = await deps.fsGet(env, ACCOUNTS, id);
  const account = doc.exists ? await unpack(doc.payload).catch(() => null) : null;
  return { doc, account: isAccount(account) ? account : null };
}
// Its wallet, with any pay due put in (as the app's opening would).
async function walletOf(env, deps, id, now) {
  const doc = await deps.fsGet(env, WALLET_COLLECTION, id);
  const wallet = doc.exists ? parseWallet(doc.payload) : null;
  if (!wallet || !paydayEntries(wallet, now).length) return wallet;
  return (await updateWallet(env, deps, id, w => mergeWallet(w, { entries: paydayEntries(w, now) })))?.wallet || wallet;
}
async function pricesFor(account, now) {
  const s = replay(account, now);
  const held = Object.values(s.positions);
  const open = account.orders.filter(o => o.status === 'open');
  const currencies = [...new Set([...Object.keys(s.cash), ...Object.keys(s.loans), ...held.map(p => p.currency), ...open.map(o => o.currency), 'USD'])].filter(c => c && c !== BASE);
  const quotes = await fetchQuotes([...new Set([...held.map(p => p.symbol), ...open.map(o => o.symbol), ...currencies.map(fxSymbol)])]);
  const rates = { [BASE]: 1 };
  for (const c of currencies) if (quotes.get(fxSymbol(c))?.price > 0) rates[c] = quotes.get(fxSymbol(c)).price;
  const usd = quotes.get(fxSymbol('USD'));
  return { quotes, rates, fxOpen: usd ? isOpen(usd, now) : true };
}

// The round of one account; `income`: its dividends and the rest too (`since`:
// the last time they were looked at). What it did: { wrote, notes }.
export async function roundOf(env, deps, id, now, { income = false, since = now } = {}) {
  useQuotesReader(url => deps.read(url));
  const { doc, account: stored } = await readAccount(env, deps, id);
  if (!stored) return { wrote: false, notes: [] };
  if (now - Date.parse(doc.updateTime) < IN_HAND) return { wrote: false, notes: [], busy: true };
  const wallet = await walletOf(env, deps, id, now);
  if (!wallet) return { wrote: false, notes: [] };
  const start = dedupePlans(applyPool(stored, wallet).account, now);
  const orders = start.orders.filter(o => o.status === 'open').map(cleanOrder).filter(Boolean).slice(0, 40);
  const plans = activePlans(start).map(cleanPlan).filter(Boolean).slice(0, 20);
  const missed = new Set();
  const fills = orders.length || plans.length ? await fillBook(env, deps, id, { orders, plans, now, missed }) : {};
  const priced = income || owes(start, now) ? await pricesFor(start, now) : {};
  let notes = [];
  let account = start;
  if (income) {
    const r = await incomeOf(account, priced.rates || { [BASE]: 1 }, now, since);
    account = r.account;
    notes.push(...r.notes);
  }
  const round = brokerRound(account, { ...priced, fills, askedAt: o => (missed.has(o) ? 0 : now), now });
  const bought = planBuys(round.account, fills, { quotes: priced.quotes, now });
  account = bought.account;
  notes.push(...round.notes, ...bought.notes);
  if (account === start) {
    seen.set(id, { time: doc.updateTime, account: stored, at: now });
    return { wrote: false, notes: await tell(env, deps, id, notes) };
  }
  const payload = await pack(account);
  if (payload.length > ECO_APPS.stock.maxPayload) throw new Error('account too big');
  let time;
  try {
    time = (await deps.fsWrite(env, ACCOUNTS, id, payload, { updateTime: doc.updateTime })).updateTime;
  } catch (error) {
    // (Saved by its phone meanwhile: that copy is looked at next time.)
    if (error.precondition) return { wrote: false, notes: [], busy: true };
    throw error;
  }
  seen.set(id, { time, account, at: now });
  // Its money in the pool counted again, as for a phone's save.
  const counted = await deps.checkStock(env, id, payload, wallet).catch(() => null);
  if (counted) await updateWallet(env, deps, id, w => mergeWallet(w, { snap: appSnap({}, 'stock', w, counted, now) }));
  return { wrote: true, notes: await tell(env, deps, id, notes) };
}

// ---- Dividends, coupons, interest ----
async function incomeOf(account, rates, now, since) {
  const notes = [];
  const add = r => {
    account = r.account;
    for (const e of r.added) notes.push(incomeNote(e, now));
  };
  // A dividend owed whose day came since the last look: in the account today.
  for (const e of account.events) if (e.type === 'div' && !e.coupon && e.net > 0 && e.t > since && e.t <= now) notes.push(incomeNote(e, now));
  add(applyCashInterest(account, now));
  const held = Object.entries(replay(account, now).held);
  // (Twenty a look, a different twenty each day for an account that has more.)
  const turn = held.length > 20 ? Math.floor(now / 86_400_000) * 20 : 0;
  for (const [symbol, h] of held.map((x, i) => held[(i + turn) % held.length]).slice(0, 20)) {
    if (BONDS[symbol]) {
      add(applyBondCashflows(account, symbol, { rates, now }));
      continue;
    }
    if (cbMaturity(symbol)) add(applyCbMaturity(account, symbol, { now }));
    const kind = account.events.find(e => e.symbol === symbol)?.kind;
    if (METALS[symbol] || kind === 'crypto' || kind === 'fx') continue;
    try {
      const actions = await fetchCorporateActions(symbol, h.first);
      if (!actions.dividends.length && !actions.splits.length) continue;
      if (!applyCorporateActions(account, symbol, actions, { rates, now }).added.length) continue;
      // Something new: Yahoo's own pay date for it, where it has one.
      const facts = actions.dividends.length ? await fetchFundamentals(symbol).catch(() => null) : null;
      add(applyCorporateActions(account, symbol, { ...actions, exDividendDate: facts?.exDividendDate ?? null, dividendDate: facts?.dividendDate ?? null }, { rates, now }));
    } catch {}
  }
  return { account, notes };
}

// ---- Told ----
// Taiwan's stocks by their Chinese names (TWSE's own), the rest as the account has them.
async function tell(env, deps, id, notes) {
  const now = notes.slice(0, TELL);
  if (!now.length) return notes;
  const tw = [...new Set(now.map(n => n.symbol).filter(s => s && isTwListed(s)))];
  const zh = tw.length ? await fetchMisQuotes(tw).catch(() => new Map()) : new Map();
  for (const n of now)
    await deps
      .notifyNow(env, id, 'stock', n.kind, lang => ({ ...noteWords(n, lang === 'en' ? 'en' : 'zh', (lang !== 'en' && zh.get(n.symbol)?.name) || n.name || n.symbol), tag: `stock:${n.tag}`, kind: n.kind, url: `${SITE}#${n.kind === 'income' && n.symbol ? `stock=${encodeURIComponent(n.symbol)}` : n.hash}` }))
      .catch(e => console.log('stock notice failed', String(e?.message || e)));
  return notes;
}

// ---- The rounds ----
export async function stockRound(env, deps, now = Date.now()) {
  const list = await deps.fsList(env, ACCOUNTS, 2000, { idsOnly: true });
  const out = { looked: 0, traded: 0, told: 0, errors: 0 };
  const waiting = [];
  for (const d of list) {
    if (now - Date.parse(d.updateTime) < IN_HAND) continue;
    let k = seen.get(d.id);
    if (k?.time !== d.updateTime) {
      const { doc, account } = await readAccount(env, deps, d.id).catch(() => ({ doc: null }));
      if (!doc) continue;
      seen.set(d.id, (k = { time: doc.updateTime, account, at: 0 }));
    }
    if (k.account && dueNow(k.account, k.at, now)) waiting.push([d.id, k]);
  }
  // (The longest unlooked at first, so many a run.)
  for (const [id, k] of waiting.sort((a, b) => a[1].at - b[1].at).slice(0, MOST)) {
    k.at = now;
    out.looked++;
    try {
      const r = await roundOf(env, deps, id, now);
      if (r.wrote) out.traded++;
      out.told += r.notes.length;
    } catch (e) {
      out.errors++;
      console.log('stock round failed', String(e?.message || e));
    }
  }
  if (out.errors && out.errors === out.looked) throw new Error(`${out.errors} accounts failed`);
  return out;
}

// The two looks a day: 23:20 UTC (07:20 Taiwan) and 06:20 (14:20), one account
// in twenty each even minute from then. `since`: the look before.
export const INCOME_HOURS = [23, 6];
export const incomeSlot = min => (min >= 20 && min < 60 && min % 2 === 0 ? (min - 20) / 2 : null);
const slotOf = id => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 20;
export async function stockIncome(env, deps, now = Date.now()) {
  const at = new Date(now);
  const slot = incomeSlot(at.getUTCMinutes());
  if (slot == null || !INCOME_HOURS.includes(at.getUTCHours())) return { looked: 0 };
  const since = now - (at.getUTCHours() === 6 ? 7 : 17) * 60 * MIN;
  const out = { looked: 0, wrote: 0, told: 0, errors: 0 };
  for (const d of await deps.fsList(env, ACCOUNTS, 2000, { idsOnly: true })) {
    if (slotOf(d.id) !== slot) continue;
    out.looked++;
    try {
      const r = await roundOf(env, deps, d.id, now, { income: true, since });
      if (r.wrote) out.wrote++;
      out.told += r.notes.length;
    } catch (e) {
      out.errors++;
      console.log('stock income failed', String(e?.message || e));
    }
  }
  return out;
}
