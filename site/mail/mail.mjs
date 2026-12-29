// ---- mail.mjs ----
// The mailbox started: its parts wired to each other, its address (#t=<thread>: a mail open, what an
// alert's link points to), what a phone's finger does, and the minute's look for new mail.
import { $, S, on, site, toast, ic, h } from './core.mjs';
import { startList, refresh, paint, mark, pickPlace } from './list.mjs';
import { startThread, openThread, closeThread, peek } from './thread.mjs';
import { write } from './compose.mjs';
import { addBox, editBox, settings } from './boxes.mjs';
import { edgeBack, pullToRefresh } from '#kit/ui.mjs';

const phone = () => matchMedia('(max-width: 799px)').matches;
const idIn = () => location.hash.match(/^#t=(\w+)/)?.[1] || '';
const show = () => (idIn() ? openThread(idIn()) : closeThread());
// (Opened from a link: ‹ has nothing to go back to, so it goes to the list itself.)
let deep = false;
const back = () => (deep ? ((deep = false), history.replaceState(null, '', location.pathname), closeThread()) : history.back());

Object.assign(on, {
  list: refresh,
  paint,
  peek,
  write,
  addBox,
  editBox,
  settings,
  open(id) {
    if (S.openId === id) return;
    // (A computer steps from mail to mail in one place: one way back, not one a mail.)
    if (idIn()) history.replaceState(null, '', `#t=${id}`);
    else history.pushState(null, '', `#t=${id}`);
    openThread(id);
  },
  go: where => (on.close(), pickPlace(where)),
  close: () => (idIn() ? back() : closeThread()),
  async archive(t, done) {
    try {
      const app = t.ch === 'app';
      await mark(t, app ? { closed: done, done } : { done });
      if (S.openId === t.id) on.close();
      toast(app ? (done ? '已結案，對方會看到' : '已重新打開') : done ? '已封存' : '已移回收件匣', { ms: 4000, action: { label: '復原', onTap: () => on.archive({ ...t, done }, !done) } });
    } catch (e) {
      toast(e.message);
    }
  },
  async start() {
    $('box').hidden = false;
    startList();
    startThread();
    $('write').innerHTML = `${ic('pencil')}<span>寫信</span>`;
    $('write').onclick = () => write();
    $('blank').append(h('span', { class: 'm-none-ic', html: ic('mail') }), h('p', { text: '選一封信' }));
    addEventListener('popstate', show);
    pullToRefresh(() => refresh().catch(e => toast(e.message)), { disabled: () => !!S.openId || !phone() });
    edgeBack({ target: () => (phone() && S.openId ? $('read') : null), back });
    await refresh();
    if (idIn()) ((deep = true), openThread(idIn()));
    setInterval(() => document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && refresh().catch(() => {}), 60_000);
    addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh().catch(() => {}));
  }
});
site.begin();
