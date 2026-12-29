// ---- today.mjs ----
// 今天: whether anything needs Jay, each thing with its fix beside it, then the day in four figures, who's
// been using it, and the accounts used last.
import { h, ask, go, row, dot, ago, nf, nt, sec, card, acctRow, link, figure, bar, wait, failed, none } from './core.mjs';
import { hero, icons } from '#kit/ui.mjs';
import { needs, problemRow } from './problems.mjs';
import { useOf, dayBars } from './use.mjs';

const state = h('div');
const probs = h('ul', { class: 'a-probs' });
const figs = h('div', { class: 'a-figs' });
const trend = h('div');
const recent = h('div');
const TONE = { ok: ['#15803d', 'check'], warn: ['#b45309', 'flag'], bad: ['#b91c1c', 'flag'] };

function drawState(all) {
  const list = all.filter(p => !p.quiet);
  const down = all.length - list.length;
  const tone = !list.length ? 'ok' : list.some(p => p.tone === 'bad') ? 'bad' : 'warn';
  const [color, icon] = TONE[tone];
  state.replaceChildren(hero({ color, icon: icons[icon], eyebrow: '現在', title: list.length ? `${list.length} 件事要你看` : '一切正常', sub: list.length > 1 ? '最急的在最上面。' : list.length ? '' : '排程、部署和額度都沒有問題。', onTap: list.length ? null : () => go('system') }));
  probs.replaceChildren(...list.map(problemRow), ...(down ? [h('li', {}, [row({ lead: dot('warn'), title: `${down} 個外部來源讀不到`, sub: '通常會自己恢復，不用做什麼', onTap: () => go('sources') })])] : []));
}
function drawFigs({ o, u, use, m }) {
  const d = u?.aiDay;
  const mail = m?.counts;
  figs.replaceChildren(
    ...[
      use && figure({ label: '今天的裝置', value: nf(use.today), sub: `打開 ${nf(use.opens)} 次`, onTap: () => go('use') }),
      o && figure({ label: '帳戶', value: nf(o.accounts), sub: o.newWeek ? `這週多了 ${o.newWeek} 個` : `這週 ${o.active.week} 個用過`, onTap: () => go('accounts') }),
      d && figure({ label: '今天的 AI', value: nt(d.twd), sub: d.capTwd ? `上限 NT$${nf(d.capTwd)}` : '暫停中', extra: d.capTwd ? bar(d.twd / d.capTwd) : null, onTap: () => go('ai') }),
      mail && figure({ label: '今天寄的信', value: nf(mail.dayN), sub: `上限 ${nf(mail.dayMax)}`, extra: bar(mail.dayN / mail.dayMax), onTap: () => go('usage') })
    ].filter(Boolean)
  );
}

export default {
  id: 'today',
  title: '今天',
  line: () => new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }),
  build(root) {
    root.append(h('div', { class: 'a-top' }, [state, probs]), figs, trend, recent);
  },
  async load() {
    if (!state.childElementCount) state.replaceChildren(h('div', { class: 'q-skel a-hero-w' }));
    if (!figs.childElementCount) figs.replaceChildren(...Array.from({ length: 4 }, () => h('div', { class: 'a-fig' }, [h('span', { class: 'q-skel a-w3' }), h('span', { class: 'q-skel a-w4' }), h('span', { class: 'q-skel a-w3' })])));
    if (!recent.childElementCount) recent.replaceChildren(sec('最近用過的帳戶', wait(4)));
    const quiet = p => p.catch(() => null);
    const over = ask('overview');
    const [use] = await Promise.all([
      quiet(ask('use', { days: 35 }, 300_000)).then(r => r && useOf(r)),
      needs().then(drawState, e => (probs.replaceChildren(), state.replaceChildren(failed(e, () => this.load())))),
      over.then(o => recent.replaceChildren(sec('最近用過的帳戶', o.recent.length ? card(o.recent.map(w => acctRow(w, ago(w.last)))) : none('user', '還沒有人用過。'), { act: link('全部', () => go('accounts')) })), e => recent.replaceChildren(failed(e, () => this.load())))
    ]);
    const [o, u, m] = await Promise.all([quiet(over), quiet(ask('usage')), quiet(ask('mail'))]);
    drawFigs({ o, u, use, m });
    trend.replaceChildren(...(use ? [sec('最近兩週', h('button', { type: 'button', class: 'a-chart', 'aria-label': '看使用統計', onclick: () => go('use') }, [dayBars(use.days.slice(-14)), h('p', { class: 'a-key' }, [h('i', { class: 'one' }), h('span', { text: '每天的裝置' }), h('i', { class: 'two' }), h('span', { text: '其中新的' })])]), { act: link('使用統計', () => go('use')) })] : []));
  }
};
