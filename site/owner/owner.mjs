// ---- owner.mjs ----
// What Jay's two own sites share: the panel (site/admin/, admin.<domain>) and the mailbox (site/mail/,
// mail.<domain>). The sign-in (Face ID, or the admin key pasted once), the calls to the Worker, a yes-or-no,
// and the frame (owner.css): a page a phone fills, a side bar on a computer.
//
//   const site = ownerSite({ id: 'mail', name: 'Orbit 信箱', words: { CODE: '…' }, start: async () => {…}, again });
//   site.begin();                         signed in already: start(); else the sign-in
//   await site.call('box', { q })         an admin op; its error thrown in plain words (`words`, `code`)
//   (`again`: signed in again after the sign-in ended while the page was open)
//   site.faceId(root)                     設定's card: this site's Face ID keys, add and remove
//
// The sign-in (the Worker's 14-day `adm` token) lives in this tab alone (sessionStorage), the key itself
// nowhere: with Face ID on, opening the site again is one tap (owner-keys.js).
import { API } from '#kit/domain.mjs';
import { h, icons, toast } from '#kit/ui.mjs';
import { passkeyHere, makePasskey, usePasskey, forgetPasskey, passkeyName, deviceName, cancelled } from '#kit/passkey.mjs';

export const ic = name => icons[name] || '';
const session = {
  get: k => {
    try {
      return sessionStorage.getItem(k) || '';
    } catch {
      return '';
    }
  },
  set: (k, v) => {
    try {
      v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k);
    } catch {}
  }
};
// What this device's unlock is called.
export const faceName = (on = deviceName()) => (on === 'iPhone' || on === 'iPad' ? 'Face ID' : on === 'Mac' ? 'Touch ID' : on === 'Windows' ? 'Windows Hello' : '通行密鑰');

const WORDS = {
  FORBIDDEN: '管理金鑰不對，或登入過期了。',
  RATE_LIMITED: '太頻繁了，等一下再試。',
  ECO_BUSY: '剛好有別的更新，再試一次。',
  ADMIN_FAILED: '伺服器出錯了，再試一次。',
  ADMIN_NO_SESSION: '伺服器還沒設好登入，請用管理金鑰。',
  OWNER_KEY_EXPIRED: '等太久了，再按一次。',
  OWNER_KEY_UNKNOWN: '這把通行密鑰已經失效，請用管理金鑰登入。',
  OWNER_KEY_INVALID: '沒有通過驗證，再試一次。'
};

// ---- Small things both use ----
// A button at work: off until it's done.
export async function busy(btn, fn) {
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
}
// The family's own dialog (the kit's q-ask look): sure({ title, body, ok, danger }) → true | false;
// `only`: one button, nothing to refuse. (orbit.mjs's ask() is this, but loading it sets an app's page up.)
export const sure = ({ title, body = '', ok = '好', cancel = '取消', danger = false, only = false }) =>
  new Promise(resolve => {
    const d = h('dialog', { class: `q-ask${danger ? ' danger' : ''}`, 'aria-label': title });
    let done = false;
    const end = v => {
      if (done) return;
      done = true;
      d.classList.add('out');
      setTimeout(() => (d.close(), d.remove(), resolve(v)), 140);
    };
    const yes = h('button', { class: `q-btn ${danger ? 'danger' : 'primary'}`, type: 'button', text: ok, onclick: () => end(true) });
    d.append(h('h2', { class: 'q-ask-title', text: title }), ...(body ? [h('p', { class: 'q-ask-body', text: body })] : []), h('div', { class: 'q-ask-actions' }, [only ? null : h('button', { class: 'q-btn', type: 'button', text: cancel, onclick: () => end(false) }), yes]));
    d.addEventListener('cancel', e => (e.preventDefault(), end(only)));
    d.addEventListener('click', e => e.target === d && end(only));
    document.body.append(d);
    d.showModal();
    (danger ? d.querySelector('.q-btn:not(.danger)') : yes)?.focus();
  });
// A field with its name over it and a line under it: field('顯示名稱', input, '…').
export const field = (name, input, line = '') => h('label', { class: 'ow-field' }, [h('span', { text: name }), input, line ? h('small', { text: line }) : null]);
export const iconBtn = (icon, label, onclick, cls = '') => h('button', { type: 'button', class: `ow-ib ${cls}`.trim(), 'aria-label': label, title: label, html: ic(icon) || icon, onclick });

// (Sheets are cards in the middle on anything wider than a phone: orbit.mjs screenFit's mark, read here
// without loading an app's page.)
function fit() {
  document.documentElement.classList.toggle('q-float', innerWidth >= 600 && innerHeight > 520);
}
// (A phone's keyboard covers the page's foot and moves nothing: what's left in view, for a page written in
// (--ow-vh, --ow-vt). Not while pinched in: that's the page's own view.)
function fitKeys() {
  const vv = globalThis.visualViewport;
  if (!vv || !matchMedia('(pointer: coarse)').matches) return;
  const set = () => {
    const root = document.documentElement.style;
    const up = Math.abs(vv.scale - 1) < 0.01 && innerHeight - vv.height > 80;
    up ? root.setProperty('--ow-vh', `${Math.round(vv.height)}px`) : root.removeProperty('--ow-vh');
    up ? root.setProperty('--ow-vt', `${Math.round(vv.offsetTop)}px`) : root.removeProperty('--ow-vt');
    document.documentElement.classList.toggle('ow-kb', up);
  };
  vv.addEventListener('resize', set);
  vv.addEventListener('scroll', set);
}

export function ownerSite({ id, name, words = {}, start, again = () => {} }) {
  const KEY = `orbit.${id}`;
  const HAS = `orbit.${id}.face`;
  const rp = () => location.hostname;
  const said = { ...WORDS, ...words };
  let token = session.get(KEY);
  // (The key itself, held only while this page is open, and only after it was typed: making a passkey needs it.)
  let typed = '';
  const keep = v => ((token = v), session.set(KEY, v));
  // (Whether this device has a passkey here: only which button the sign-in leads with.)
  const has = {
    get: () => {
      try {
        return localStorage.getItem(HAS) === '1';
      } catch {
        return false;
      }
    },
    set: on => {
      try {
        on ? localStorage.setItem(HAS, '1') : localStorage.removeItem(HAS);
      } catch {}
    }
  };
  async function post(body) {
    const res = await fetch(`${API}/eco`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'admin', ...body }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    const code = data?.error?.code || data?.code || data?.error || `HTTP ${res.status}`;
    throw Object.assign(new Error(said[code] || `出錯了：${code}`), { code });
  }
  async function call(action, extra = {}) {
    try {
      return await post({ token, action, ...extra });
    } catch (e) {
      // (A sign-in that ended: asked again, the page as it was behind it.)
      if (e.code === 'FORBIDDEN' && token.includes('.')) (keep(''), gate('登入過期了，再登入一次。'));
      throw e;
    }
  }

  // ---- The sign-in ----
  let started = false;
  async function enter() {
    document.querySelector('.ow-gate')?.remove();
    document.documentElement.classList.remove('ow-out');
    if (started) return void again();
    started = true;
    await start();
  }
  function gate(why = '') {
    if (document.querySelector('.ow-gate')) return;
    document.documentElement.classList.add('ow-out');
    const can = passkeyHere();
    const face = faceName();
    const err = h('p', { class: 'ow-err', role: 'alert', text: why });
    const box = h('div', { class: 'ow-gate-in' });
    const root = h('main', { class: 'ow-gate' }, [h('div', { class: 'ow-gate-card' }, [h('img', { class: 'ow-mark', src: `/Orbit-Core/icons/${id}-180.png`, alt: '', width: 72, height: 72 }), h('h1', { text: name }), box, err])]);
    // The challenge is fetched before the tap: Safari opens Face ID only straight from one.
    let ahead = null;
    const fetchAhead = () => (ahead = post({ action: 'owner-key-begin' }).catch(e => (err.textContent = e.message, null)));
    const useFace = btn =>
      busy(btn, async () => {
        err.textContent = '';
        try {
          const c = await (ahead || fetchAhead());
          if (!c || c.exp < Date.now() + 5_000) return void ((err.textContent = said.OWNER_KEY_EXPIRED), fetchAhead());
          const credential = await usePasskey(c.challenge, { rp: rp() });
          const r = await post({ action: 'owner-key-login', challenge: c.challenge, credential }).catch(e => {
            if (e.code === 'OWNER_KEY_UNKNOWN') (forgetPasskey(credential.id), has.set(false), byKey());
            throw e;
          });
          keep(r.token);
          has.set(true);
          await enter();
        } catch (e) {
          if (!cancelled(e)) err.textContent = e.message;
          fetchAhead();
        }
      });
    const byFace = () => {
      const go = h('button', { type: 'button', class: 'q-btn primary large block', text: `用 ${face} 登入` });
      go.onclick = () => useFace(go);
      box.replaceChildren(go, h('button', { type: 'button', class: 'q-btn plain block', text: '改用管理金鑰', onclick: byKey }));
    };
    const byKey = () => {
      const input = h('input', { class: 'q-field', type: 'password', name: 'password', autocomplete: 'current-password', placeholder: '管理金鑰', 'aria-label': '管理金鑰', required: '' });
      const go = h('button', { type: 'submit', class: 'q-btn primary large block', text: '登入' });
      const form = h('form', { class: 'ow-gate-form' }, [h('input', { class: 'ow-user', type: 'text', name: 'username', autocomplete: 'username', value: 'Orbit', readonly: '', tabindex: '-1', 'aria-hidden': 'true' }), input, go]);
      form.onsubmit = e => {
        e.preventDefault();
        busy(go, async () => {
          err.textContent = '';
          try {
            const key = input.value.trim();
            const r = await post({ token: key, action: 'session' });
            keep(r.token);
            typed = key;
            if (can && !has.get()) await offer();
            else await enter();
          } catch (x) {
            err.textContent = x.message;
          }
        });
      };
      box.replaceChildren(form, ...(can ? [h('button', { type: 'button', class: 'q-btn plain block', text: `用 ${face} 登入`, onclick: byFace })] : []));
      if (matchMedia('(pointer: fine)').matches) input.focus();
    };
    // The key typed: one tap makes the next time Face ID's.
    async function offer() {
      const add = await adder().catch(() => null);
      if (!add) return enter();
      const go = h('button', { type: 'button', class: 'q-btn primary large block', text: `開啟 ${face}` });
      go.onclick = () =>
        busy(go, async () => {
          try {
            await add();
            await enter();
            toast(`下次用 ${face} 就能登入`);
          } catch (e) {
            if (!cancelled(e)) err.textContent = e.message;
          }
        });
      box.replaceChildren(h('p', { class: 'ow-gate-say', text: `下次用 ${face} 登入，不用再貼金鑰。` }), go, h('button', { type: 'button', class: 'q-btn plain block', text: '先不要', onclick: () => enter().catch(e => toast(e.message)) }));
    }
    document.body.append(root);
    if (can) fetchAhead();
    if (can && has.get()) byFace();
    else byKey();
  }
  // Making a passkey: what's needed fetched first, the tap goes straight to Face ID. → add() → the keys kept.
  async function adder() {
    const begin = await post({ token: typed, action: 'owner-key-add-begin' });
    return async () => {
      const credential = await makePasskey(begin, { rp: rp() });
      const r = await post({ token: typed, action: 'owner-key-add', challenge: begin.challenge, credential, device: deviceName() });
      has.set(true);
      return r.keys;
    };
  }

  // ---- 設定's Face ID ----
  function faceId(root) {
    const face = faceName();
    const list = h('div', { class: 'ow-list' });
    const err = h('p', { class: 'ow-err', role: 'alert' });
    const day = t => (t ? new Date(t).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' }) : '');
    let ready = null;
    const paint = keys => {
      const mine = keys.filter(k => k.rp === rp());
      list.replaceChildren(
        ...mine.map(k =>
          h('div', { class: 'ow-row' }, [
            h('span', { class: 'ow-row-ic', html: ic('key') }),
            h('span', { class: 'ow-row-t' }, [h('b', { text: k.on || passkeyName(k, 'zh') }), h('small', { text: [k.on ? passkeyName(k, 'zh') : '', k.used ? `上次 ${day(k.used)}` : `${day(k.t)} 加入`].filter(Boolean).join(' · ') })]),
            iconBtn('trash', '移除', async () => {
              if (!(await sure({ title: '移除這把通行密鑰？', body: '這台裝置之後要貼管理金鑰才能登入。', ok: '移除', danger: true }))) return;
              try {
                paint((await call('owner-key-remove', { id: k.id })).keys);
                forgetPasskey(k.id);
                if (k.on === deviceName()) has.set(false);
              } catch (e) {
                toast(e.message);
              }
            })
          ])
        )
      );
      if (!passkeyHere()) return;
      const add = h('button', { type: 'button', class: 'ow-row', html: `<span class="ow-row-ic">${ic('plus')}</span><span class="ow-row-t"><b>${mine.length ? '加入這台裝置' : `開啟 ${face}`}</b></span>` });
      add.onclick = () =>
        busy(add, async () => {
          err.textContent = '';
          try {
            if (!typed) return askKey();
            const go = await (ready || adder());
            ready = null;
            paint(await go());
            toast(`下次用 ${face} 就能登入`);
          } catch (e) {
            ready = null;
            if (!cancelled(e)) err.textContent = e.message;
          }
        });
      list.append(add);
    };
    // (Only the key itself may add one: asked for once, then the next tap is Face ID's.)
    const askKey = () => {
      const input = h('input', { class: 'q-field', type: 'password', autocomplete: 'current-password', placeholder: '管理金鑰', 'aria-label': '管理金鑰' });
      const go = h('button', { type: 'submit', class: 'q-btn primary', text: '繼續' });
      const form = h('form', { class: 'ow-inline' }, [input, go]);
      form.onsubmit = e => {
        e.preventDefault();
        busy(go, async () => {
          err.textContent = '';
          typed = input.value.trim();
          try {
            const add = await adder();
            ready = Promise.resolve(add);
            const tap = h('button', { type: 'button', class: 'q-btn primary block', text: `用 ${face} 確認` });
            tap.onclick = () =>
              busy(tap, async () => {
                try {
                  paint(await add());
                  form.remove();
                  toast(`下次用 ${face} 就能登入`);
                } catch (x) {
                  if (!cancelled(x)) err.textContent = x.message;
                }
              });
            form.replaceChildren(tap);
          } catch (x) {
            typed = '';
            err.textContent = x.message;
          }
        });
      };
      root.querySelector('.ow-inline')?.remove();
      list.after(form);
      input.focus();
    };
    root.replaceChildren(list, err);
    call('owner-keys')
      .then(r => paint(r.keys))
      .catch(e => (err.textContent = e.message));
  }

  return {
    call,
    faceId,
    signOut: () => (keep(''), (typed = ''), location.reload()),
    begin() {
      fit();
      fitKeys();
      addEventListener('resize', fit);
      if (!token) return gate();
      enter().catch(e => (token ? toast(e.message) : null));
    }
  };
}
