// ---- Orbit Securities (證券, play money) ---------------------------------------------
import { fail, schema, S, N, B, L, RO, RW, DEL, askFor, dayOf } from './common.js';
import { replay, placeOrder, cancelOrder, toggleWatch, watched, available, valuate, setPlan, activePlans, nextPlanRun, setAlert, activeAlerts, exchange, openDeposit, breakDeposit, pendingDividends, incomeSummary, resultByMarket, withdrawable } from '../kit/stock-account.mjs';
import { fetchQuotes, fxSymbol, useQuotesReader } from '../kit/stock-quotes.mjs';
import { isOpen } from '../kit/stock-markets.mjs';
import { IPO_FEE, ipoApplyEvent, ipoHold, ipoOpen, ipoUrls, parseIpoList } from '../kit/stock-ipo.mjs';

export function securitiesTools({ kept, view, edit, finder }) {
  // Its account is the kit's (stock-account.mjs) and the Worker counts its money (stock-check.js):
  // an order placed here is the app's own placeOrder with `fresh` (it holds its cash or shares and
  // waits), filled by this Worker's /stock when the app next asks (stock-fill.js), as one placed on
  // the phone is. What must be opened or signed first (信用帳戶, 期貨, 複委託…) is done in the app; placeOrder
  // refuses until it is. The market (prices in full, lists, filings, 新股申購) is Securities' own code's
  // answer (its ask.mjs), which is never sent the account.
  const SIM = 'Orbit Securities is a simulated brokerage with the app’s play money (模擬資金), not a real market account.';
  const ask = (ctx, question, args) => askFor(ctx, 'securities', 'stock', question, args);
  const given = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null));
  const TICKER = /^[A-Z0-9.^=\-&]{1,24}$/;
  // A ticker as typed, or the one thing a name says exactly (台積電): never a guess where money or a list changes.
  async function symbolOf(ctx, raw) {
    const said = String(raw || '').trim();
    const s = said.toUpperCase();
    if (TICKER.test(s) && (/[\d.^=-]/.test(s) || s.length <= 5)) return s;
    if (!said) fail('Give a ticker or a name, e.g. 2330, 台積電, AAPL.');
    const { found = [] } = await ask(ctx, 'find', { q: said, limit: 6 });
    const hit = found.length === 1 ? found[0] : found.find(f => f.name === said || f.name.toUpperCase() === s);
    return hit ? hit.symbol : fail(found.length ? `“${said}” could be ${found.map(f => `${f.name} (${f.symbol})`).join(', ')}: say which ticker.` : `Nothing traded is called “${said}”. Try its ticker.`);
  }
  async function quoteFor(ctx, raw) {
    if (!ctx.deps.stockRead) fail('Prices can’t be read from here right now.');
    useQuotesReader(url => ctx.deps.stockRead(ctx.env, url));
    const s = await symbolOf(ctx, raw);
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
  // Every holding's price and each currency's NT$ rate: what the app counts the account with (valuate).
  async function priced(ctx, s, more = [], currencies = []) {
    if (!ctx.deps.stockRead) return { quotes: null, rates: { TWD: 1 } };
    useQuotesReader(url => ctx.deps.stockRead(ctx.env, url));
    const held = Object.values(s.positions || {}).filter(p => Math.abs(p.qty) > 1e-9);
    const fx = [...new Set([...held.map(p => p.currency), ...Object.keys(s.cash || {}), ...Object.keys(s.loans || {}), ...currencies])].filter(c => c && c !== 'TWD');
    const [quotes, got] = await Promise.all([[...held.map(p => p.symbol), ...more], fx.map(fxSymbol)].map(list => (list.length ? fetchQuotes([...new Set(list)]).catch(() => null) : new Map())));
    const rates = { TWD: 1 };
    for (const c of fx) if (got?.get(fxSymbol(c))?.price > 0) rates[c] = got.get(fxSymbol(c)).price;
    return { quotes, rates, fxOpen: got?.get(fxSymbol(fx[0])) ? isOpen(got.get(fxSymbol(fx[0]))) : true };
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
  const ORDER_ERRORS = { funds: '現金不足', shares: '持股不足', tick: '價格不在升降單位上', priceLimit: '超出漲跌停', mixedLot: '整股與零股要分開下單', oddLotLimit: '零股只能限價', limitOnly: '這個市場只能限價', lot: '數量不是一張（交易單位）的倍數', lotUnknown: '不知道交易單位', notTradable: '這檔不能交易', noRate: '沒有匯率', creditNeeded: '需要信用帳戶', tPlus1: '今天買的明天才能賣', closingAuction: '收盤競價時段不能下市價單', afterHoursWait: '盤後交易還沒開始', extLimit: '盤前盤後只能限價當日單', noValuation: '帳戶價值還算不出來，稍候再試', margin: '維持率不足，不能再借', defaulted: '違約交割紀錄未滿 5 年，不能融資或放空', cashOnly: '海外股票走複委託，只能現股買賣', notMarginable: '這檔不能融資', creditLimit: '超過信用額度', shortMargin: '保證金不夠放空這麼多', dayTradeNeeded: '今天買的要明天才能賣（還沒開通當沖）', noDayTrade: '興櫃股票不能當沖', dayTradeLimit: '超過今日當沖額度', fullDelivery: '全額交割股要先備足已交割的錢或股票', futExpired: '這個月份已經到期', optNoWrite: '保證金不足，不能賣出開倉', navOnly: '基金只能以淨值申購或買回，不能限價', northboundBoard: '創業板與科創板只限機構買', fundRisk: '這檔基金的風險等級超過你的屬性', proOnly: '這項商品只限專業投資人', stop: '要給觸發價', limit: '要給限價', noQuote: '還沒有報價', planMarket: '這個市場不能定期定額', planAmount: '每月金額太低', planDay: '扣款日是每月 1 到 31 日', alertPrice: '要給價格，和漲到（above）或跌到（below）', fx: '沒有這個匯率', tooSmall: '金額太小', fxYearCap: '超過每年結匯上限', unsettled: '這筆錢還沒交割', tdTerm: '定存期別是 1、3、6、9 或 12 個月', tdMin: '定存最少 NT$10,000', tdGone: '這筆定存已經結束', amount: '金額不正確' };
  // What must be opened or signed in the app first (accessProblem's keys).
  const OPEN_FIRST = { kyc: '風險屬性評估（KYC）', daytrade: '現股當沖', warrant: '權證風險預告書', emerging: '興櫃風險預告書', innovation: '創新板風險預告書', leveraged: '槓桿反向 ETF 資格', liFutures: '槓反期貨 ETF 檢核表', futures: '期貨帳戶', sub: '複委託帳戶', pro: '專業投資人' };
  const refused = out => {
    const say = out.error === 'accessNeeded' ? `要先在 Orbit Securities › 開戶與交易資格 開通「${OPEN_FIRST[out.key] || out.key}」${out.pending ? '（審核中）' : ''}` : out.error === 'creditNeeded' ? '要先在 Orbit Securities › 資金 › 信用帳戶 開信用帳戶' : ORDER_ERRORS[out.error] || out.error;
    const more = [out.need != null && `need ${Math.round(out.need)}, have ${Math.round(out.have ?? 0)}`, out.tick && `tick ${out.tick}`, out.lot && `lot ${out.lot}`, out.min && `at least ${out.min}`, out.room != null && `room ${Math.round(out.room)}`, out.max != null && out.error === 'shortMargin' && `at most ${out.max}`, out.error === 'priceLimit' && `${out.down}–${out.up}`].filter(Boolean);
    fail(`Refused: ${say}${more.length ? ` (${more.join('; ')})` : ''}.`);
  };
  // An account's own standing things, said: 定期定額, 到價通知, 定存.
  const r2 = v => Math.round(v * 100) / 100;
  const shownPlan = (p, now) => ({ id: p.id, symbol: p.symbol, name: p.name, everyMonthNTD: p.amount, day: p.day, next: nextPlanRun(p, now) ? dayOf(nextPlanRun(p, now)) : null });
  const shownAlert = a => ({ id: a.id, symbol: a.symbol, when: a.op, price: a.price });
  const shownTd = d => ({ id: d.id, amount: d.amount, months: d.months, ratePct: r2(d.rate * 100), ends: dayOf(d.ends), renews: Boolean(d.renew) });
  finder('securities', async (q, ctx) => (await ask(ctx, 'find', { q, limit: 4 })).found.map(f => ({ kind: 'stock', name: f.name, about: f.symbol, open: { tool: 'securities_quote', args: { symbol: f.symbol } } })));
  const securities = [
    {
      name: 'securities_account',
      title: 'Orbit Securities: account and holdings',
      description: `${SIM} Its cash by currency, what can be spent, each holding at today’s price (Chinese name for Taiwan’s, shares, average cost, price now and the day’s change, value, gain or loss and %), the whole account in NT$ and how it has done since the start (realised, unrealised, dividends, by market), dividends coming, 定期定額 plans, 到價通知 alerts, 定存, loans and the watchlist with prices. Use it for “我賺多少”, “下次配息”, “我有哪些定期定額”.`,
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'stock', async (acct, now) => {
          const s = replay(acct, now);
          const avail = available(acct, s);
          const held = Object.values(s.positions || {}).filter(p => Math.abs(p.qty) > 1e-9);
          const watch = watched(acct) || [];
          const symbols = [...new Set([...held.map(p => p.symbol), ...watch])];
          const { quotes, rates: fx } = await priced(ctx, s, watch);
          const v = valuate(s, quotes || new Map(), fx);
          const income = incomeSummary(acct, now);
          const zh = await twNames(ctx, symbols).catch(() => ({}));
          let worth = 0;
          let paid = 0;
          let whole = true;
          const holdings = held.map(p => {
            const q = quotes?.get(p.symbol);
            const price = q?.price > 0 ? q.price : p.last || null;
            const avg = p.qty ? p.cost / p.qty : 0;
            const value = price ? price * p.qty : null;
            const gain = value != null ? value - p.cost : null;
            if (value != null && fx[p.currency]) (worth += value * fx[p.currency]), (paid += p.cost * fx[p.currency]);
            else whole = false;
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
            ...(whole
              ? {
                  totalNTD: { holdings: Math.round(worth), cash: Math.round(cashTwd), account: Math.round(v.netWorth), gain: Math.round(worth - paid), gainPct: paid ? r2(((worth - paid) / paid) * 100) : 0 },
                  sinceStartNTD: { putIn: Math.round(v.deposits), gain: Math.round(v.totalReturn), gainPct: r2(v.totalReturnPct * 100), today: Math.round(v.dayChange), realised: Math.round(v.realized), unrealised: Math.round(v.unrealized), byMarket: resultByMarket(s, v) }
                }
              : {}),
            income: { last12MonthsNTD: Math.round(income.last12), thisYearNTD: Math.round(income.ytd), coming: pendingDividends(acct, now).slice(0, 10).map(e => ({ symbol: e.symbol, name: zh[e.symbol] || e.name, paid: dayOf(e.t), net: r2(e.net), currency: e.currency })) },
            plans: activePlans(acct).map(p => shownPlan(p, now)),
            alerts: activeAlerts(acct).map(shownAlert),
            ...(v.tds.length ? { timeDeposits: v.tds.map(shownTd) } : {}),
            ...(v.loans.length ? { loans: v.loans.map(l => ({ currency: l.currency, owed: r2(l.balance) })), maintenancePct: Number.isFinite(v.ratio) ? r2(v.ratio * 100) : null } : {}),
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
      title: 'Orbit Securities: one stock, ETF, fund, coin or currency',
      description: `One thing in full, by ticker or name (2330, 台積電, 0050, AAPL, bitcoin, USDTWD=X): the price now, the day and the year’s range; what the company or fund is (本益比, 殖利率, revenue, analysts, holdings); its price over a range; its dividends; 重大訊息 and whether it’s 處置／注意. Real market data; not investment advice. ${SIM}`,
      inputSchema: schema({ symbol: S('Ticker or name'), show: L('What to add (default facts and filings)', { enum: ['facts', 'chart', 'dividends', 'filings'] }), range: S('The chart’s range (default 1mo)', { enum: ['1d', '5d', '1mo', '6mo', 'ytd', '1y', '5y', 'max'] }) }, ['symbol']),
      annotations: RO,
      run: (a, ctx) => ask(ctx, 'stock', given({ q: a.symbol, show: a.range && !a.show ? ['chart'] : a.show, range: a.range }))
    },
    {
      name: 'securities_market',
      title: 'Orbit Securities: the markets',
      description: `The markets now. what: overview (each country’s index, gold, oil, currencies: “台股今天怎樣？”), movers (up and down most today, among Orbit’s picks), list (a list’s picks with prices, e.g. 台股, ETF, 外匯, 貴金屬, 加密貨幣), ipos (新股申購: open, coming, drawn, with the gap to the market price), watched (處置 and 注意 stocks), options (台指選: each strike’s call and put). Real market data; the account it trades is simulated (模擬資金).`,
      inputSchema: schema({ what: S('What to read', { enum: ['overview', 'movers', 'list', 'ipos', 'watched', 'options'] }), list: S('For list: its name; for options: an expiry, YYYYMM or YYYY-MM-DD (default the nearest)'), group: S('For movers: tw, us, crypto… (default: the market open now)'), limit: N('How many') }, ['what']),
      annotations: RO,
      run: (a, ctx) => ask(ctx, 'market', given({ what: a.what, list: a.list, group: a.group, limit: a.limit }))
    },
    {
      name: 'securities_order',
      title: 'Orbit Securities: place a simulated order',
      description: `Place an order in Orbit Securities. ${SIM} Market, limit or stop; quantity in shares (台股 a 張 is 1000; fewer is 零股, limit only), a limit on the exchange’s tick. margin: true buys on 融資; short: true lets it sell more than is held (融券, or a new futures or option position). Futures and options too, by the ticker securities_quote or orbit_search gives. It holds its cash or shares and fills by itself by the app’s own rules, the app open or not. Confirm symbol, side, quantity and price with the person first.`,
      inputSchema: schema({ symbol: S('Ticker or exact name, e.g. 2330, 台積電, AAPL'), side: S('Which way', { enum: ['buy', 'sell'] }), qty: N('Shares (contracts for futures and options)'), type: S('Default market', { enum: ['market', 'limit', 'stop'] }), limit: N('Limit price (for limit)'), stop: N('Trigger price (for stop)'), gtc: B('Good till cancelled (30 days) instead of today only'), margin: B('Buy on 融資 (needs a 信用帳戶)'), short: B('Allow selling more than is held') }, ['symbol', 'side', 'qty']),
      annotations: RW,
      run: async (a, ctx) => {
        const { q, rates } = await quoteFor(ctx, a.symbol);
        return edit(ctx, 'stock', async (acct, now) => {
          const type = ['limit', 'stop'].includes(a.type) ? a.type : 'market';
          const req = { side: a.side, type, qty: Number(a.qty), fresh: true, ...(type === 'market' ? {} : { [type]: Number(a[type]) }), ...(a.gtc ? { tif: 'gtc' } : {}), ...(a.margin ? { margin: true } : {}) };
          const s = replay(acct, now);
          const have = Math.max(0, available(acct, s).qty[q.symbol] || 0);
          if (a.side === 'sell' && !a.short && Number(a.qty) > have + 1e-9) fail(`Only ${have} of ${q.symbol} can be sold (held, less what other orders hold). To sell short, say short: true.`);
          // (On credit or short, the whole account's worth decides: counted as the app counts it.)
          let valuation = null;
          if (a.margin || a.short) {
            const now2 = await priced(ctx, s);
            if (now2.quotes) valuation = valuate(s, now2.quotes, now2.rates);
          }
          const out = placeOrder(acct, req, { quote: q, rates, valuation, now });
          if (out.error) refused(out);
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
      description: `Add (on: true) or remove (on: false) a symbol in Orbit Securities’ 自選股 watchlist (2330, 台積電, 6488.TWO, AAPL). ${SIM}`,
      inputSchema: schema({ symbol: S('Ticker or exact name'), on: B('true to add, false to remove') }, ['symbol', 'on']),
      annotations: RW,
      run: async (a, ctx) => {
        let s = await symbolOf(ctx, a.symbol);
        if (/^\d{4,6}[A-Z]?$/.test(s)) s = (await quoteFor(ctx, s).catch(() => null))?.q.symbol || `${s}.TW`;
        return edit(ctx, 'stock', (acct, now) => {
          const on = Boolean(acct.watch?.[s]?.on);
          const next = on === Boolean(a.on) ? acct : toggleWatch(acct, s, now);
          return { value: next, result: { simulated: true, symbol: s, watching: Boolean(a.on), watchlist: watched(next) } };
        });
      }
    },
    {
      name: 'securities_manage',
      title: 'Orbit Securities: plans, alerts, currency, 新股申購, 定存',
      description: `Change what stands in Orbit Securities. ${SIM} what: plan (定期定額: symbol, amount in NT$ a month, day; another for the same symbol changes it), plan_stop (symbol or id), alert (到價通知: symbol, when above|below, price), alert_remove (id), exchange (換匯: from, to, amount of from), ipo (新股申購: symbol, its code from securities_market ipos; holds the cost and NT$20 until the draw), deposit (定存: amount, months 1|3|6|9|12, renew), deposit_break (id). Ids are in securities_account. Confirm amounts with the person first.`,
      inputSchema: schema({ what: S('What to change', { enum: ['plan', 'plan_stop', 'alert', 'alert_remove', 'exchange', 'ipo', 'deposit', 'deposit_break'] }), symbol: S('Ticker or exact name'), id: S('The plan’s, alert’s or deposit’s id'), amount: N('Money: NT$ (plan, deposit) or of the from currency (exchange)'), day: N('plan: day of the month'), when: S('alert', { enum: ['above', 'below'] }), price: N('alert: the price'), from: S('exchange: e.g. TWD'), to: S('exchange: e.g. USD'), months: N('deposit: its term'), renew: B('deposit: roll over at the end') }, ['what']),
      annotations: RW,
      run: async (a, ctx) => {
        const done = (value, result) => ({ value, result: { simulated: true, ...result } });
        if (a.what === 'plan') {
          const { q, rates } = await quoteFor(ctx, a.symbol);
          const zh = await twNames(ctx, [q.symbol]).catch(() => ({}));
          return edit(ctx, 'stock', (acct, now) => {
            const out = setPlan(acct, { symbol: q.symbol, amount: a.amount, day: a.day, name: zh[q.symbol] || q.name, kind: q.kind, market: q.market, currency: q.currency, twd: rates[q.currency] }, now);
            if (out.error) refused(out);
            return done(out.account, { plan: shownPlan(out.plan, now) });
          });
        }
        if (a.what === 'alert') {
          const { q } = await quoteFor(ctx, a.symbol);
          return edit(ctx, 'stock', (acct, now) => {
            if ((a.when === 'above' && q.price >= a.price) || (a.when === 'below' && q.price <= a.price)) fail(`It’s already there: ${q.symbol} is ${q.price} now.`);
            const out = setAlert(acct, { symbol: q.symbol, op: a.when, price: a.price }, now);
            if (out.error) refused(out);
            return done(out.account, { alert: shownAlert(out.alert), priceNow: q.price });
          });
        }
        if (a.what === 'ipo') {
          if (!ctx.deps.stockRead || !ctx.deps.stockIpo) fail('新股申購 can’t be sent from here right now: apply in the app.');
          const code = String(a.symbol || '').trim().replace(/\.TWO?$/i, '');
          const lists = await Promise.all(ipoUrls(ctx.deps.now()).map((u, i) => ctx.deps.stockRead(ctx.env, u).then(parseIpoList, e => (i ? [] : Promise.reject(e))))).catch(() => fail('TWSE’s subscription list can’t be read just now.'));
          const it = lists.flat().find(x => (x.code === code || x.name === code) && ipoOpen(x, ctx.deps.now()));
          if (!it) fail(`No open subscription for “${code}” (securities_market what: ipos lists them; hours are 09:00 on the first day to 14:00 on the last).`);
          return edit(ctx, 'stock', async (acct, now) => {
            if (acct.events.some(e => e.type === 'ipo' && e.code === it.code && e.draw === it.draw)) fail(`${it.name} is already applied for.`);
            const have = withdrawable(acct, replay(acct, now), now).TWD || 0;
            if (have < ipoHold(it)) refused({ error: 'funds', need: ipoHold(it), have });
            // (The Worker keeps the moment it saw the application: only one it saw in its days counts.)
            const seen = await ctx.deps.stockIpo(ctx.env, ctx.docId, `${it.code}:${it.draw}`).catch(() => null);
            if (!seen) fail('The application couldn’t be sent; try again in a minute.');
            return done({ ...acct, events: [...acct.events, ipoApplyEvent(it, Math.min(seen, now))] }, { applied: { code: it.code, name: it.name, shares: it.qty, price: it.price, heldNTD: ipoHold(it), feeNTD: IPO_FEE, draw: dayOf(it.draw) }, next: 'Not drawn: the money comes back the day after the draw. It can’t be withdrawn from here.' });
          });
        }
        return edit(ctx, 'stock', async (acct, now) => {
          if (a.what === 'plan_stop') {
            const want = String(a.id || a.symbol || '').trim();
            const plan = activePlans(acct).find(p => [p.id, p.symbol, p.symbol.replace(/\.TWO?$/, ''), p.name].includes(want) || p.symbol === want.toUpperCase());
            if (!plan) fail(`No running plan for “${want}”.${activePlans(acct).length ? ` Running: ${activePlans(acct).map(p => `${p.name || p.symbol} (${p.id})`).join(', ')}.` : ''}`);
            const out = setPlan(acct, { ...plan, on: false }, now);
            return done(out.account, { stopped: { symbol: plan.symbol, name: plan.name } });
          }
          if (a.what === 'alert_remove') {
            const it = activeAlerts(acct).find(x => x.id === a.id);
            if (!it) fail(`No alert ${a.id}.`);
            return done(setAlert(acct, { id: it.id, on: false }, now).account, { removed: shownAlert(it) });
          }
          if (a.what === 'exchange') {
            const [from, to] = [a.from, a.to].map(c => String(c || '').trim().toUpperCase());
            const { rates, fxOpen } = await priced(ctx, { positions: {}, cash: {}, loans: {} }, [], [from, to]);
            const out = exchange(acct, { from, to, amount: a.amount }, { rates, fxOpen, now });
            if (out.error) refused(out);
            return done(out.account, { exchanged: { gave: `${from} ${out.event.amount}`, got: `${to} ${out.event.received}`, rate: r2(1 / out.event.rate) > 1 ? r2(1 / out.event.rate) : out.event.rate, spreadCostNTD: Math.round(out.event.spreadTWD) }, next: 'An exchange isn’t undone: change it back the other way (its spread is paid again).' });
          }
          if (a.what === 'deposit') {
            const out = openDeposit(acct, { amount: a.amount, months: a.months, renew: a.renew }, now);
            if (out.error) refused(out);
            return done(out.account, { opened: shownTd(out.event) });
          }
          if (a.what === 'deposit_break') {
            const out = breakDeposit(acct, String(a.id || ''), now);
            if (out.error) refused(out);
            return done(out.account, { closed: { amount: out.event.amount, interest: out.event.interest } });
          }
          fail('what is one of: plan, plan_stop, alert, alert_remove, exchange, ipo, deposit, deposit_break.');
        });
      }
    }
  ];
  return securities;
}
