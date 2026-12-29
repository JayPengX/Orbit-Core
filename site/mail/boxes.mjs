// ---- boxes.mjs ----
// The domain's addresses, each an inbox of its own (Jay 12-29: adding one gave a name, not an inbox):
// one made in one sheet, its name and colour changed, one stopped; and the mailbox's own 設定.
import { S, on, site, call, busy, sure, ic, h, toast, sheet, field, boxOf, at, DOMAIN } from './core.mjs';
import { pickPlace, refresh, copy } from './list.mjs';
import { toggle } from '#kit/ui.mjs';

const COLORS = { indigo: '靛色', teal: '青色', orange: '橘色', pink: '粉紅', blue: '藍色', green: '綠色', purple: '紫色', brown: '棕色' };
const pickColor = (now, onPick) => {
  const row = h('div', { class: 'm-colors eight', role: 'group', 'aria-label': '顏色' });
  row.append(...Object.entries(COLORS).map(([id, zh]) => h('button', { type: 'button', style: `--c:var(--q-${id})`, 'aria-label': zh, title: zh, 'aria-pressed': String(id === now), onclick: e => { for (const b of row.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); onPick(id); } })));
  return h('div', { class: 'ow-field' }, [h('span', { text: '顏色' }), row]);
};
const orbitRow = (checked, onChange) => h('div', { class: 'ow-list' }, [h('div', { class: 'ow-row' }, [h('span', { class: 'ow-row-t' }, [h('b', { text: '加上 Orbit 標誌' }), h('small', { text: '關著：寄出的信像一般的信' })]), toggle({ checked, label: '加上 Orbit 標誌', onChange })])]);

export function addBox() {
  document.querySelector('.m-sheet [data-q-close]')?.click();
  const used = new Set(S.boxes.map(b => b.color));
  const set = { color: Object.keys(COLORS).find(c => !used.has(c)) || 'indigo', orbit: false };
  const user = h('input', { class: 'q-field', autocapitalize: 'none', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false', maxlength: '40', placeholder: 'shop', 'aria-label': '地址' });
  const name = h('input', { class: 'q-field', maxlength: '60', placeholder: '對方看到的寄件人，例如「Jay」', autocomplete: 'off' });
  const say = h('p', { class: 'm-addr-say', role: 'status' });
  const go = h('button', { type: 'submit', class: 'q-btn primary large block', text: '建立信箱', disabled: '' });
  const why = u => {
    if (!u) return ['', '打一個名字，後面就是你的網域。'];
    if (!/^[a-z0-9]([a-z0-9._-]{0,38}[a-z0-9])?$/.test(u)) return ['bad', '只能用英文小寫、數字和 . _ -，頭尾要是字母或數字。'];
    if (S.reserved.includes(u)) return ['bad', '這個地址 Orbit 自己要用，換一個。'];
    const has = S.boxes.find(b => b.user === u);
    if (has && !has.off) return ['bad', '這個地址已經有了。'];
    return ['ok', has ? `${at(u)} 之前停用過，建立後舊信會回來。` : `${at(u)} 可以用。`];
  };
  const look = () => {
    user.value = user.value.toLowerCase().replace(/\s/g, '').replace(new RegExp(`@${DOMAIN.replace('.', '\\.')}$`), '');
    const [tone, text] = why(user.value);
    say.className = `m-addr-say ${tone}`;
    say.textContent = text;
    go.disabled = tone !== 'ok';
  };
  user.oninput = look;
  const form = h('form', { class: 'ow-form' }, [
    h('div', { class: 'ow-field' }, [h('span', { text: '地址' }), h('div', { class: 'm-addr' }, [user, h('b', { text: `@${DOMAIN}` })]), say]),
    field('顯示名稱', name),
    pickColor(set.color, c => (set.color = c)),
    orbitRow(set.orbit, v => (set.orbit = v)),
    go
  ]);
  form.onsubmit = e => {
    e.preventDefault();
    if (go.disabled) return;
    busy(go, async () => {
      try {
        const r = await call('box-add', { user: user.value, name: name.value.trim(), ...set });
        S.boxes = r.boxes;
        sh.close();
        pickPlace(`box:${r.user}`);
        ready(r.user);
      } catch (x) {
        say.className = 'm-addr-say bad';
        say.textContent = x.message;
      }
    });
  };
  const sh = sheet({ title: '新增信箱', cls: 'm-sheet', body: [form] });
  look();
  user.focus();
}
// Made: its address to hand out, and a mail to see it land.
function ready(user) {
  const test = h('button', { type: 'button', class: 'q-btn large block', text: '寄一封測試信給它' });
  test.onclick = () =>
    busy(test, async () => {
      try {
        const r = await call('box-new', { from: 'hello', to: at(user), look: 'plain', subject: `測試 ${at(user)}`, body: '收到這封信，表示這個信箱可以用了。' });
        if (r.failed.length) throw new Error(`沒寄出：${r.failed[0].why}`);
        toast('已寄出，通常一分鐘內會到');
        sh.close();
        for (const s of [8, 20, 45]) setTimeout(() => refresh().catch(() => {}), s * 1000);
      } catch (e) {
        toast(e.message);
      }
    });
  const sh = sheet({ title: '信箱好了', cls: 'm-sheet', body: [h('div', { class: 'ow-form m-ready' }, [h('i', { html: ic('check') }), h('b', { text: at(user) }), h('p', { class: 'ow-muted', text: '現在就能收信和寄信。' }), h('button', { type: 'button', class: 'q-btn primary large block', text: '複製地址', onclick: () => copy(at(user)) }), test])] });
}

export function editBox(user) {
  const b = boxOf(user);
  const n = S.all.filter(t => t.box === user && t.ch === 'mail' && !t.trash).length;
  if (b.off) {
    const back = h('button', { type: 'button', class: 'q-btn primary large block', text: '重新啟用' });
    back.onclick = () =>
      busy(back, async () => {
        try {
          S.boxes = (await call('box-add', { user })).boxes;
          sh.close();
          pickPlace(`box:${user}`);
          toast(`${at(user)} 又能收信了`);
        } catch (e) {
          toast(e.message);
        }
      });
    const sh = sheet({ title: at(user), cls: 'm-sheet', body: [h('div', { class: 'ow-form' }, [h('p', { class: 'ow-muted', text: `這個地址停用了，寄來的信會被退回。留著 ${n} 封舊信。` }), back])] });
    return;
  }
  const set = { color: b.color, orbit: !!b.orbit };
  const name = h('input', { class: 'q-field', maxlength: '60', value: b.name || '', autocomplete: 'off' });
  const save = h('button', { type: 'button', class: 'q-btn primary large block', text: '儲存' });
  save.onclick = () =>
    busy(save, async () => {
      try {
        S.boxes = (await call('box-edit', { user, name: name.value.trim(), ...set })).boxes;
        sh.close();
        on.paint();
        toast('已儲存');
      } catch (e) {
        toast(e.message);
      }
    });
  const stop = h('button', { type: 'button', class: 'q-btn plain danger block', text: '停用這個地址' });
  stop.onclick = async () => {
    if (!(await sure({ title: `停用 ${at(user)}？`, body: `之後寄來的信會被退回。現有的 ${n} 封信會留在「已停用」，隨時可以重新啟用。`, ok: '停用', danger: true }))) return;
    busy(stop, async () => {
      try {
        S.boxes = (await call('box-remove', { user })).boxes;
        sh.close();
        pickPlace('in');
        toast(`${user}@ 已停用`);
      } catch (e) {
        toast(e.message);
      }
    });
  };
  const sh = sheet({
    title: '信箱設定',
    cls: 'm-sheet',
    body: [
      h('div', { class: 'ow-form' }, [
        h('div', { class: 'ow-list' }, [h('button', { type: 'button', class: 'ow-row', onclick: () => copy(at(user)) }, [h('span', { class: 'ow-row-ic', html: ic('copy') }), h('span', { class: 'ow-row-t' }, [h('b', { text: at(user) }), h('small', { text: '點一下複製' })])])]),
        field('顯示名稱', name),
        pickColor(b.color, c => (set.color = c)),
        orbitRow(set.orbit, v => (set.orbit = v)),
        save,
        user === 'hello' ? h('p', { class: 'ow-muted', text: 'App 裡的「聯絡 Orbit」會寄到這裡，所以不能停用。' }) : stop
      ])
    ]
  });
}

export function settings() {
  document.querySelector('.m-sheet [data-q-close]')?.click();
  const face = h('div');
  site.faceId(face);
  const sh = sheet({
    title: '設定',
    cls: 'm-sheet',
    body: [
      h('div', { class: 'ow-form' }, [
        face,
        h('div', { class: 'ow-list' }, [
          h('a', { class: 'ow-row', href: `https://admin.${DOMAIN}/`, target: '_blank', rel: 'noopener' }, [h('span', { class: 'ow-row-ic', html: ic('shield') }), h('span', { class: 'ow-row-t' }, [h('b', { text: '管理面板' })])]),
          h('button', { type: 'button', class: 'ow-row', onclick: () => (sh.close(), site.signOut()) }, [h('span', { class: 'ow-row-ic', html: ic('lock') }), h('span', { class: 'ow-row-t' }, [h('b', { text: '登出' })])])
        ])
      ])
    ]
  });
}
