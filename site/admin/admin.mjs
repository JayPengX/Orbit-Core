// ---- admin.mjs ----
// The panel started: its pages and the way between them. Every page has its address (#usage, #account/<ref>),
// so a link in an alert mail opens it and the phone's back goes back. A tab keeps its place while another shows.
import { h, on, site, forget, ic, iconBtn, toast, DOMAIN } from './core.mjs';
import today from './today.mjs';
import use from './use.mjs';
import { list, account } from './accounts.mjs';
import { systemPages } from './system.mjs';
import { settings, ai, backup } from './settings.mjs';
import { edgeBack, pullToRefresh } from '#kit/ui.mjs';

const $ = id => document.getElementById(id);
const PAGES = Object.fromEntries([today, use, list, account, ...systemPages, settings, ai, backup].map(p => [p.id, p]));
const TABS = [['today', 'home'], ['accounts', 'user'], ['system', 'shield'], ['settings', 'sliders']];
const MAIL = `https://mail.${DOMAIN}/`;
const tabOf = id => PAGES[id].up || id;
// { page, arg } from the address; one not known is 今天.
const at = () => {
  const [id, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  return Object.hasOwn(PAGES, id) ? { id, arg: rest.join('/') } : { id: 'today', arg: '' };
};
const hashOf = (id, arg) => `#${id}${arg ? `/${encodeURIComponent(arg)}` : ''}`;
let now = null;
// How many pages in this visit stand behind this one: ‹ goes back over them, or, opened from a link, to its tab.
let deep = 0;

function drawNav() {
  const item = (id, icon, cls = '') => h('button', { type: 'button', class: `a-tab ${cls}`.trim(), 'data-page': id, onclick: () => on.go(id) }, [icon ? h('i', { html: ic(icon) }) : null, h('span', { text: PAGES[id].title })]);
  $('nav').replaceChildren(
    h('div', { class: 'a-brand' }, [h('img', { src: '/Orbit-Core/icons/admin-192.png', alt: '', width: 32, height: 32 }), h('b', { text: 'Orbit 管理' })]),
    ...TABS.flatMap(([id, icon]) => [item(id, icon), ...Object.values(PAGES).filter(p => p.up === id && p.title).map(p => item(p.id, '', 'sub'))]),
    h('a', { class: 'a-tab a-mail', href: MAIL }, [h('i', { html: ic('mail') }), h('span', { text: '信箱' })])
  );
}
function show({ id, arg }) {
  const page = PAGES[id];
  if (now) now.top = scrollY;
  const first = !page.root;
  if (first) {
    page.root = h('section', { class: 'a-page', 'data-page': id });
    $('pages').append(page.root);
    page.build(page.root);
  }
  for (const p of Object.values(PAGES)) if (p.root) p.root.hidden = p !== page;
  document.title = page.title ? `${page.title} · Orbit 管理` : 'Orbit 管理';
  $('title').textContent = page.title || '帳戶';
  $('line').textContent = page.line?.() || '';
  $('line').hidden = !$('line').textContent;
  $('app').classList.toggle('deep', Boolean(page.up));
  $('back').replaceChildren(...(page.up ? [iconBtn('chevron', `回到${PAGES[page.up].title}`, on.back, 'back')] : []));
  for (const b of $('nav').querySelectorAll('[data-page]')) {
    const sub = b.classList.contains('sub');
    b.toggleAttribute('data-on', sub ? b.dataset.page === id : b.dataset.page === tabOf(id));
    b.dataset.page === id || (id === 'account' && b.dataset.page === 'accounts') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }
  on.acts(page.acts?.() || []);
  const same = now === page && page.arg === arg;
  page.arg = arg;
  now = page;
  // (A tab comes back where it stood; a page opened anew starts at its top.)
  if (!same) scrollTo(0, page.up ? 0 : page.top || 0);
  Promise.resolve(page.load(arg)).catch(e => toast(e.message));
}

Object.assign(on, {
  go(id, arg = '') {
    const next = hashOf(id, arg);
    if (location.hash === next || (!location.hash && id === 'today')) return void scrollTo({ top: 0, behavior: 'smooth' });
    // (Tab to tab is one place: the phone's back doesn't walk every tab.)
    const swap = !PAGES[id].up && !now?.up;
    swap ? history.replaceState({ deep }, '', next) : history.pushState({ deep: ++deep }, '', next);
    show({ id, arg });
  },
  back(to) {
    if (deep > 0 && typeof to !== 'string') return history.back();
    const up = typeof to === 'string' ? to : now.up;
    history.replaceState({ deep: 0 }, '', hashOf(up));
    deep = 0;
    show({ id: up, arg: '' });
  },
  reload: () => now && show({ id: now.id, arg: now.arg }),
  acts: list => $('acts').replaceChildren(...(now?.up || matchMedia('(min-width: 1000px)').matches ? [] : [h('a', { class: 'ow-ib', href: MAIL, 'aria-label': '信箱', title: '信箱', html: ic('mail') })]), ...list),
  async start() {
    $('app').hidden = false;
    drawNav();
    addEventListener('popstate', e => ((deep = e.state?.deep || 0), show(at())));
    pullToRefresh(() => (forget(), PAGES[now.id].load(now.arg)), { disabled: () => !matchMedia('(pointer: coarse)').matches });
    edgeBack({ target: () => (now?.up && !matchMedia('(min-width: 1000px)').matches ? now.root : null), back: () => on.back() });
    // (Back to the panel after a while: what it says is read again.)
    addEventListener('visibilitychange', () => document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && on.reload());
    show(at());
  }
});
site.begin();
