// ---- Orbit Securities (證券, play money) ---------------------------------------------
import { fail, schema, S, N, B, RO, RW, DEL } from './common.js';
import { replay, placeOrder, cancelOrder, toggleWatch, watched, available } from '../kit/stock-account.mjs';
import { fetchQuotes, fxSymbol, useQuotesReader } from '../kit/stock-quotes.mjs';

export function securitiesTools({ kept, view, edit }) {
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
  return securities;
}
