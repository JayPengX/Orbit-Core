// ---- compose.mjs ----
// Writing: one page for a new mail, an answer and a mail sent on. It starts as an ordinary mail, empty;
// the looks, colours, 範本 and the rest wait behind 樣式, the AI behind AI. A new mail left unsent is kept
// on this phone as a draft; an answer's words are kept while the page is open.
//   write({ mode: 'new' | 'reply' | 'forward', thread, msg, from, to })
import { S, on, call, busy, sure, ic, h, toast, sheet, field, openBoxes, boxOf, at, dot, whoName, full, kb, people, frameOf, iconBtn, skel } from './core.mjs';
import { drawAgain } from './thread.mjs';
import { bindSheet, segmented } from '#kit/ui.mjs';
import { MAIL_LOOKS, MAIL_ACCENTS, MAIL_STYLE, mailRender, replyMail, bareFrom, styleOf, styleKeys, textView, accentOf } from './mail-look.mjs';

// (As the Worker takes them: inbox.js OUT_FILES, OUT_BYTES.)
const OUT_FILES = 5;
const OUT_BYTES = 5_000_000;
const DRAFT = 'orbit.mail.draft.v2';
const FIELD_ZH = { look: '樣式', accent: '顏色', lang: '語言', from: '寄件人', to: '收件人', name: '名字', subject: '主旨', eyebrow: '眉標', headline: '標題', when: '時間', where: '地點', body: '內容', pic: '大圖', code: '邀請碼', button: '按鈕文字', link: '按鈕連結', sign: '署名', pre: '預覽文字', footer: '頁尾' };
// What a look adds to an ordinary mail's words, in the order it's read.
const EXTRA = ['eyebrow', 'headline', 'when', 'where', 'pic', 'code', 'button', 'link'];
const blank = () => ({ look: 'plain', accent: 'orbit', lang: 'zh', style: {}, sign: S.reply.sign ?? 'Jay', from: openBoxes()[0]?.user || 'hello', to: '', subject: '', body: '' });
const draft = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(DRAFT) || 'null');
    } catch {
      return null;
    }
  },
  set(f) {
    try {
      f ? localStorage.setItem(DRAFT, JSON.stringify(f)) : localStorage.removeItem(DRAFT);
    } catch {}
  }
};
const answers = new Map();
const readFile = f =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, data: String(r.result).replace(/^data:[^,]*,/, '') });
    r.onerror = () => rej(new Error(`${f.name} 讀不出來。`));
    r.readAsDataURL(f);
  });
const toList = raw => [...new Set(String(raw).replace(/[^,;\n，；<]*<([^>]+)>/g, ' $1 ').split(/[\s,;，；]+/).map(a => a.trim().toLowerCase()).filter(Boolean))];
const grow = t => {
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight}px`;
};

export function write({ mode = 'new', thread = null, msg = null, from = '', to = '' } = {}) {
  if (document.querySelector('.m-compose')) return;
  const app = thread?.ch === 'app';
  const isNew = mode === 'new';
  const reply = mode === 'reply';
  const kept = isNew && !to ? draft.get() : null;
  const known = u => u === 'privacy' || openBoxes().some(b => b.user === u);
  let f = isNew ? { ...blank(), ...kept, ...(from ? { from } : {}), ...(to ? { to } : {}) } : { ...blank(), ...S.reply, style: S.reply.style || {}, from: thread.box || 'hello', body: reply ? answers.get(thread.id) || '' : '' };
  if (!known(f.from)) f.from = 'hello';
  const files = [];

  // ---- The page ----
  const err = h('p', { class: 'ow-err m-c-err', role: 'alert' });
  const send = h('button', { type: 'button', class: 'q-btn primary small m-send', text: reply && app ? '回覆' : mode === 'forward' ? '轉寄' : '寄出' });
  const shut = h('button', { type: 'button', class: 'ow-ib', 'aria-label': '關閉', 'data-q-close': '', html: ic('x') });
  const title = isNew ? '新信件' : reply ? `回覆${app ? '' : ` ${whoName(thread)}`}` : '轉寄';
  const line = (name, node) => h('div', { class: 'm-line' }, [h('span', { text: name }), node]);

  // 寄件人: which address it goes from, by the name it goes in.
  const pick = h('select', { 'aria-label': '寄件人' });
  const fromDot = h('span', { class: 'm-from-dot' });
  const paintFrom = () => {
    const list = [...(f.from === 'privacy' ? [{ user: 'privacy', name: 'Orbit' }] : []), ...openBoxes()];
    pick.replaceChildren(...list.map(b => h('option', { value: b.user, text: at(b.user), ...(b.user === f.from ? { selected: '' } : {}) })));
    pick.value = f.from;
    fromDot.replaceChildren(dot(f.from));
  };
  pick.onchange = () => ((f.from = pick.value), delete f.name, paintFrom(), changed());

  // 收件人: whoever Jay has written with is offered as he types.
  const toIn = h('input', { type: 'text', inputmode: 'email', autocapitalize: 'none', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': '收件人', placeholder: 'name@example.com' });
  const near = h('div', { class: 'm-near', hidden: '' });
  const offer = () => {
    const parts = toIn.value.split(/[,;，；]/);
    const typed = parts.at(-1).trim().toLowerCase();
    const have = new Set(toList(toIn.value));
    const list = document.activeElement === toIn ? people().filter(p => !have.has(p.addr) && (!typed || `${p.name} ${p.addr}`.toLowerCase().includes(typed))).slice(0, 4) : [];
    near.hidden = !list.length;
    near.replaceChildren(...list.map(p => h('button', { type: 'button', onpointerdown: e => e.preventDefault(), onclick: () => ((toIn.value = [...parts.slice(0, -1).map(x => x.trim()), p.addr].filter(Boolean).join(', ')), (f.to = toIn.value), near.replaceChildren(), (near.hidden = true), changed(), (subject.value ? body : subject).focus()) }, [h('b', { text: p.name || p.addr }), p.name ? h('small', { text: p.addr }) : null])));
  };
  toIn.oninput = () => ((f.to = toIn.value), offer(), changed());
  toIn.onfocus = offer;
  toIn.onblur = () => setTimeout(offer, 120);

  const subject = h('input', { type: 'text', 'aria-label': '主旨', maxlength: '200', autocomplete: 'off' });
  subject.oninput = () => ((f.subject = subject.value), changed());
  const extras = h('div', { class: 'm-extras' });
  const body = h('textarea', { class: 'm-body', 'aria-label': '內容', placeholder: mode === 'forward' ? '要加一句話嗎？（可以空白）' : reply ? '回覆…' : '內容', rows: '3' });
  body.oninput = () => ((f.body = body.value), grow(body), changed());
  const sign = h('button', { type: 'button', class: 'm-sign', 'aria-label': '改署名', onclick: () => styleSheet() });
  const quick = h('div', { class: 'm-quick' });
  const filesBox = h('div', { class: 'm-c-files' });
  const chooser = h('input', { type: 'file', multiple: '', hidden: '' });
  const paintFiles = () =>
    filesBox.replaceChildren(...files.map((x, i) => h('span', {}, [h('i', { html: ic('clip') }), h('b', { text: x.name }), h('small', { text: kb(x.size) }), h('button', { type: 'button', 'aria-label': `移除 ${x.name}`, html: ic('x'), onclick: () => (files.splice(i, 1), paintFiles()) })])));
  chooser.onchange = async () => {
    err.textContent = '';
    try {
      for (const x of chooser.files) {
        if (files.length >= OUT_FILES) throw new Error(`一次最多 ${OUT_FILES} 個檔案。`);
        if (files.reduce((n, y) => n + y.size, 0) + x.size > OUT_BYTES) throw new Error(`檔案加起來最多 5 MB，${x.name} 放不下。`);
        files.push(await readFile(x));
      }
    } catch (e) {
      err.textContent = e.message;
    }
    chooser.value = '';
    paintFiles();
  };
  // (A computer shows a designed mail beside its words as it's written.)
  const live = h('div', { class: 'm-live', hidden: '' });

  const tools = h('div', { class: 'm-tools' });
  const tool = (icon, text, fn) => h('button', { type: 'button', class: 'm-tool', onclick: fn }, [h('i', { html: ic(icon) }), h('span', { text })]);
  const aiBox = h('div', { class: 'm-ai', hidden: '' });
  if (mode !== 'forward') tools.append(tool('clip', '附件', () => chooser.click()), tool('ai', 'AI', () => openAi()));
  if (mode !== 'forward' && !app) tools.append(tool('palette', '樣式', () => styleSheet()), tool('eye', '預覽', () => preview()));

  const d = h('dialog', { class: `m-compose ${mode}`, 'aria-label': title }, [
    h('header', { class: 'm-c-head' }, [shut, h('h2', { text: title }), send]),
    h('div', { class: 'm-c-main' }, [
      // (A tap in the empty room under the words is a tap in them.)
      h('div', { class: 'm-c-in', onclick: e => e.target.classList.contains('m-c-in') && body.focus() }, [
        app ? null : line('寄件人', h('label', { class: 'm-from' }, [fromDot, pick])),
        reply ? null : line('收件人', toIn),
        reply ? null : near,
        isNew ? line('主旨', subject) : null,
        extras,
        body,
        app || mode === 'forward' ? null : sign,
        reply ? quick : null,
        mode === 'forward' ? h('div', { class: 'm-orig' }, [h('b', { text: thread.subject || '（沒有主旨）' }), h('small', { text: `${msg?.by === 'me' ? '你' : whoName(thread)} · ${full(msg?.at || thread.last)}${msg?.files?.length ? ` · ${msg.files.length} 個附件` : ''}` }), h('p', { text: String(msg?.text || '').slice(0, 400) })]) : null,
        filesBox,
        err
      ]),
      live
    ]),
    h('footer', { class: 'm-c-foot' }, [aiBox, tools, chooser])
  ]);

  // ---- Kept, and shown ----
  let timer = 0;
  let sent = false;
  const written = () => [f.to, f.subject, f.body, ...EXTRA.map(k => f[k])].some(v => String(v || '').trim());
  const changed = () => {
    if (isNew) draft.set(written() ? f : null);
    else if (reply) answers.set(thread.id, f.body);
    clearTimeout(timer);
    timer = setTimeout(paintLive, 200);
  };
  const made = () => {
    const r = reply ? replyMail(thread, { text: f.body, look: f.look, accent: f.accent, sign: f.sign, style: f.style, lang: f.lang }, { reply: S.reply }) : f;
    return mailRender({ ...r, bare: bareFrom(r.look, boxOf(f.from)) });
  };
  const htmlOf = m => m.html || textView(m.text);
  const wide = matchMedia('(min-width: 1000px)');
  function paintLive() {
    const show = isNew && wide.matches && !['plain', 'text'].includes(f.look);
    live.hidden = !show;
    d.classList.toggle('wide', show);
    if (show) live.replaceChildren(frameOf(htmlOf(made())));
  }
  wide.addEventListener('change', paintLive);
  // Every field from the draft (a 範本's, the AI's), and the ones its look has.
  function paint() {
    paintFrom();
    toIn.value = f.to || '';
    subject.value = f.subject || '';
    body.value = f.body || '';
    const look = MAIL_LOOKS[f.look] || MAIL_LOOKS.plain;
    const eg = look.sample?.[f.lang === 'en' ? 'en' : 'zh'] || {};
    extras.replaceChildren(
      ...(isNew ? EXTRA.filter(k => look.fields.includes(k) && (k !== 'pic' || f.look !== 'plain' || f.pic)) : []).map(k => {
        const i = h('input', { type: 'text', 'aria-label': FIELD_ZH[k], autocomplete: 'off', value: f[k] || '', placeholder: k === 'pic' ? 'https://…（可以空白）' : eg[k] || '' });
        i.oninput = () => ((f[k] = i.value), changed());
        return line(FIELD_ZH[k], i);
      })
    );
    sign.textContent = f.sign || '加上署名';
    sign.classList.toggle('none', !f.sign);
    if (body.isConnected) grow(body);
    paintLive();
  }

  // ---- 樣式 ----
  function styleSheet() {
    const looks = h('div', { class: 'm-looks', role: 'group', 'aria-label': '樣式' });
    const colors = h('div', { class: 'm-colors', role: 'group', 'aria-label': '顏色' });
    const own = h('input', { type: 'color', value: /^#/.test(f.accent || '') ? f.accent : '#4f46e5', 'aria-label': '自訂顏色' });
    const ownBox = h('label', { class: 'own', title: '自訂顏色' }, [own]);
    own.oninput = () => ((f.accent = own.value), redo());
    colors.append(...MAIL_ACCENTS.map(a => h('button', { type: 'button', style: `--c:${a.color}`, 'aria-label': a.zh, title: a.zh, 'data-accent': a.id, onclick: () => ((f.accent = a.id), redo()) })), ownBox);
    const knobs = h('div', { class: 'm-knobs' });
    const signIn = h('input', { class: 'q-field', maxlength: '60', value: f.sign || '', placeholder: '不放署名' });
    signIn.oninput = () => ((f.sign = signIn.value), redo());
    const pre = h('input', { class: 'q-field', maxlength: '150', value: f.pre || '', placeholder: '收件匣裡主旨後面那一行' });
    pre.oninput = () => ((f.pre = pre.value), changed());
    const footer = h('input', { class: 'q-field', maxlength: '300', value: f.footer || '', placeholder: '信最下面的小字' });
    footer.oninput = () => ((f.footer = footer.value), changed());
    const more = h('details', { class: 'm-more' }, [h('summary', { text: '細部調整' }), h('div', { class: 'ow-form' }, [knobs, ...(isNew ? [field('預覽文字', pre), field('頁尾', footer)] : []), h('button', { type: 'button', class: 'q-btn small', text: '還原成原本的樣子', onclick: () => ((f.style = {}), redo()) })])]);
    const redo = () => {
      const color = accentOf(f.accent).color;
      const text = f.look === 'text';
      for (const b of looks.children) (b.setAttribute('aria-pressed', String(b.dataset.look === f.look)), b.firstChild.style.setProperty('--c', color));
      for (const b of colors.querySelectorAll('[data-accent]')) b.setAttribute('aria-pressed', String(b.dataset.accent === f.accent));
      const mine = /^#/.test(f.accent || '');
      ownBox.setAttribute('aria-pressed', String(mine));
      ownBox.style.setProperty('--c', mine ? f.accent : '');
      colors.hidden = more.hidden = text;
      const now = styleOf(f.look, f.style);
      knobs.replaceChildren(...styleKeys(f.look).map(k => h('div', { class: 'm-knob' }, [h('span', { text: MAIL_STYLE[k].zh }), h('div', { role: 'group', 'aria-label': MAIL_STYLE[k].zh }, Object.entries(MAIL_STYLE[k].opts).map(([v, label]) => h('button', { type: 'button', class: 'q-chip', text: label, 'aria-pressed': String(now[k] === v), onclick: () => ((f.style = { ...f.style, [k]: v }), redo()) })))])));
      paint();
      changed();
    };
    looks.append(...Object.entries(MAIL_LOOKS).map(([k, l]) => h('button', { type: 'button', 'data-look': k, title: l.about.zh, onclick: () => ((f.look = k), redo()) }, [h('span', { class: `m-look ${k}`, 'aria-hidden': 'true' }, [h('b'), h('u')]), l.zh])));
    const lang = segmented([{ id: 'zh', label: '中文' }, { id: 'en', label: 'English' }], { value: f.lang || 'zh', label: '信的語言', onChange: v => ((f.lang = v), redo()) });
    const keep = h('button', { type: 'button', class: 'q-btn block', text: '以後的回覆都用這個樣式' });
    keep.onclick = () =>
      busy(keep, async () => {
        try {
          S.reply = (await call('box-prefs', { reply: { look: f.look, accent: f.accent, sign: f.sign, style: f.style } })).reply;
          toast('已存成回覆的樣式');
        } catch (e) {
          toast(e.message);
        }
      });
    const sh = sheet({
      title: '樣式',
      cls: 'm-sheet m-tall',
      detent: 'large',
      body: [h('div', { class: 'ow-form m-style' }, [looks, colors, field('署名', signIn), h('div', { class: 'ow-field' }, [h('span', { text: '固定字句的語言' }), lang]), more, h('button', { type: 'button', class: 'q-btn block', text: '預覽', onclick: preview }), isNew ? h('button', { type: 'button', class: 'q-btn block', text: '範本', onclick: () => templates(() => sh.close()) }) : keep])]
    });
    redo();
  }
  function preview() {
    const m = made();
    const me = h('button', { type: 'button', class: 'q-btn block', text: '先寄給我自己看' });
    me.onclick = () =>
      busy(me, async () => {
        try {
          if (!S.me) throw new Error('先到管理面板的設定填你的信箱。');
          const r = await call('box-new', { ...f, to: '', test: true, files: outFiles() });
          toast(r.sent.length ? `已寄到 ${S.me}` : `沒寄出：${r.failed[0]?.why || ''}`);
        } catch (e) {
          toast(e.message);
        }
      });
    sheet({ title: '預覽', cls: 'm-sheet m-tall', detent: 'large', body: [h('div', { class: 'm-prev-h' }, [h('b', { text: m.subject || '（沒有主旨）' }), h('small', { text: `${f.name || boxOf(f.from).name || S.name} <${at(f.from)}>` })]), frameOf(htmlOf(m)), isNew ? me : null] });
  }

  // ---- 範本: Jay's own mails kept by name on the Worker (inbox.js `box-tpl`), any device ----
  function templates(done) {
    const list = h('div', { class: 'ow-list' });
    const none = h('p', { class: 'ow-muted', hidden: '', text: '還沒有範本。把寫好的信存起來，下次一鍵套用。' });
    const name = h('input', { class: 'q-field', maxlength: '40', placeholder: '範本名稱，例如「每月電子報」', 'aria-label': '範本名稱' });
    const save = h('button', { type: 'button', class: 'q-btn', text: '儲存' });
    let tpl = [];
    const paintTpl = r => {
      tpl = r.tpl || [];
      none.hidden = !!tpl.length;
      list.replaceChildren(
        ...tpl.map(t =>
          h('div', { class: 'ow-row' }, [
            h('button', { type: 'button', class: 'm-tpl', onclick: () => apply(t) }, [h('b', { text: t.name }), h('small', { text: `${MAIL_LOOKS[t.f.look]?.zh || '簡單'} · ${t.f.subject || '沒有主旨'}` })]),
            iconBtn('trash', `刪除 ${t.name}`, async () => (await sure({ title: `刪除「${t.name}」？`, body: '刪掉就找不回來了。', ok: '刪除', danger: true })) && run({ do: 'drop', id: t.id }))
          ])
        )
      );
    };
    const run = async b => {
      try {
        paintTpl(await call('box-tpl', b));
        return true;
      } catch (e) {
        toast(e.message);
        return false;
      }
    };
    const apply = async t => {
      if ([f.subject, f.headline, f.body].some(v => String(v || '').trim()) && !(await sure({ title: `套用「${t.name}」？`, body: '現在寫的內容會換成範本的，收件人不變。', ok: '套用' }))) return;
      use(t);
      sh.close();
      done?.();
      toast(`已套用「${t.name}」`);
    };
    save.onclick = () =>
      busy(save, async () => {
        const n = name.value.trim();
        if (!n) return void name.focus();
        if (tpl.some(t => t.name === n) && !(await sure({ title: `取代「${n}」？`, body: '同名的範本會換成現在這封。', ok: '取代' }))) return;
        const { to: _, ...rest } = f;
        if (await run({ do: 'save', name: n, f: rest })) ((name.value = ''), toast(`已存成「${n}」`));
      });
    list.append(h('div', { class: 'm-wait' }, [skel()]));
    const sh = sheet({ title: '範本', cls: 'm-sheet', body: [h('div', { class: 'ow-form' }, [list, none, h('div', { class: 'ow-field' }, [h('span', { text: '把現在這封存成範本' }), h('div', { class: 'ow-inline' }, [name, save])])])] });
    run({ do: 'list' });
  }
  const use = t => ((f = { ...blank(), ...t.f, style: t.f.style || {}, to: f.to }), known(f.from) || (f.from = 'hello'), paint(), changed());

  // ---- AI (mail-ai.js, Jay 12-09: "my mail agent"): Jay says what he wants, the draft changes, never sends ----
  let history = [];
  function openAi() {
    aiBox.hidden = !aiBox.hidden;
    if (aiBox.hidden) return void body.focus();
    const ask = h('textarea', { class: 'q-field', rows: '1', maxlength: '1200', 'aria-label': '跟 AI 說', placeholder: reply ? '要怎麼回？' : '想寫什麼？' });
    ask.oninput = () => grow(ask);
    const go = h('button', { type: 'button', class: 'ow-ib m-ai-go', 'aria-label': '送出', html: ic('send') });
    const say = h('p', { class: 'm-ai-say', role: 'status', hidden: '' });
    const chips = h('div', { class: 'm-ai-chips' }, (reply ? ['幫我擬一封', '短一點', '更親切', '改成英文'] : ['幫我潤飾', '短一點', '更親切', '改成英文', '挑一個適合的樣式']).map(c => h('button', { type: 'button', class: 'q-chip', text: c, onclick: () => run(c) })));
    const tell = (text, cls = '', undo = null) => ((say.hidden = false), (say.className = `m-ai-say ${cls}`), say.replaceChildren(text, ...(undo ? [h('button', { type: 'button', text: '復原', onclick: undo })] : [])));
    async function run(q) {
      const words = String(q || '').trim();
      if (!words && !reply) return void ask.focus();
      for (const b of [go, ...chips.children]) b.disabled = true;
      tell('AI 正在寫…', 'wait');
      const was = { ...f };
      try {
        const r = await call('box-ai', reply ? { mode: 'reply', thread: thread.id, ask: words, form: { body: f.body } } : { mode: 'compose', ask: words, form: { ...f, name: f.name || boxOf(f.from).name }, history });
        const did = [];
        if (r.use) {
          const t = (await call('box-tpl', { do: 'list' })).tpl.find(x => x.id === r.use);
          if (t) (use(t), did.push(`套用「${t.name}」`));
        }
        for (const [k, v] of Object.entries(r.set || {})) ((f[k] = v), did.push(FIELD_ZH[k] || k));
        if (Object.keys(r.style || {}).length) ((f.style = { ...f.style, ...r.style }), did.push('細部樣式'));
        if (r.save) {
          const { to: _, ...rest } = f;
          await call('box-tpl', { do: 'save', name: r.save, f: rest }).then(() => did.push(`存成範本「${r.save}」`), e => did.push(`範本沒存成：${e.message}`));
        }
        paint();
        changed();
        history = [...history, { role: 'user', text: words }, { role: 'model', text: `${r.say || ''}${did.length ? `（改了：${did.join('、')}）` : ''}` }].slice(-8);
        ask.value = '';
        grow(ask);
        tell(r.say || (did.length ? `改好了：${[...new Set(did)].join('、')}` : '這次沒有要改的地方。'), '', did.length ? () => ((f = was), paint(), changed(), tell('已復原。')) : null);
      } catch (e) {
        tell(e.message, 'bad');
      }
      for (const b of [go, ...chips.children]) b.disabled = false;
    }
    go.onclick = () => run(ask.value);
    ask.onkeydown = e => e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && (e.preventDefault(), run(ask.value));
    aiBox.replaceChildren(say, chips, h('div', { class: 'm-ai-in' }, [ask, go]));
    ask.focus();
  }

  // ---- Out ----
  const outFiles = () => files.map(({ name, type, data }) => ({ name, type, data }));
  const over = text => ((sent = true), close(), text && toast(text.say, text.more || {}));
  send.onclick = () =>
    busy(send, async () => {
      err.textContent = '';
      try {
        if (reply) {
          if (!f.body.trim() && !files.length) return void body.focus();
          const r = await call('box-reply', { id: thread.id, text: f.body.trim(), look: f.look, accent: f.accent, sign: f.sign, style: f.style, lang: f.lang, from: f.from, files: outFiles() });
          if (r.failed) throw new Error(`沒寄出：${r.failed}`);
          answers.delete(thread.id);
          over({ say: app ? (r.told === 'sent' ? '已回覆，也通知對方了' : '已回覆，對方打開 App 會看到') : '已寄出', more: { ms: 5000, action: { label: app ? '結案' : '封存', onTap: () => on.archive(r.thread, true) } } });
          drawAgain(r.thread);
        } else {
          const list = toList(f.to);
          if (!list.length) return void toIn.focus();
          if (list.length > 20) throw new Error('一次最多寄給 20 個信箱。');
          if (mode === 'forward') {
            const r = await call('box-forward', { id: thread.id, msg: msg?.id, to: list.join(','), text: f.body, from: f.from });
            if (r.failed.length) throw new Error(r.failed.map(x => `${x.to}：${x.why}`).join('、'));
            over({ say: `已轉寄給 ${r.sent.join('、')}` });
            call('box-thread', { id: thread.id }).then(x => drawAgain(x.thread)).catch(() => {});
          } else {
            if (!f.subject.trim() && !f.headline?.trim()) return void ((err.textContent = '信要有主旨。'), subject.focus());
            if (!f.body.trim() && !files.length && !(await sure({ title: '內容是空的，還是要寄？', ok: '寄出' }))) return;
            if (list.length > 1 && !(await sure({ title: `寄給 ${list.length} 個人？`, body: '每個人各收到一封，看不到別人的地址。', ok: '寄出' }))) return;
            const r = await call('box-new', { ...f, to: list.join(','), files: outFiles() });
            if (r.failed.length) {
              // (Those that went aren't sent twice: only the rest stay on the line.)
              f.to = r.failed.map(x => x.to).join(', ');
              paint();
              changed();
              if (r.sent.length) refresh();
              throw new Error(`${r.sent.length ? `寄出 ${r.sent.length} 封，` : ''}${r.failed.length} 封沒寄出：${r.failed.map(x => `${x.to}（${x.why}）`).join('、')}`);
            }
            draft.set(null);
            over({ say: r.sent.length > 1 ? `已寄出 ${r.sent.length} 封` : '已寄出' });
          }
        }
        refresh();
      } catch (e) {
        err.textContent = e.message;
        err.scrollIntoView({ block: 'nearest' });
      }
    });
  const refresh = () => on.list().catch(() => {});

  // Ready lines for an answer: a tap puts one in.
  if (reply)
    quick.append(
      ...(app
        ? [
            ['謝謝回報', '謝謝你的回報！我找到原因了，下一版會修好。'],
            ['已修好', '謝謝你告訴我，這個問題已經修好了，重新打開 App 就會是新的版本。'],
            ['謝謝建議', '謝謝你的建議，我記下來了，會認真考慮。'],
            ['想多問', '謝謝你！可以再多說一點嗎？例如在哪個畫面、做了什麼之後出現的？']
          ]
        : [
            ['謝謝來信', '謝謝你的來信！'],
            ['收到', '收到，我看一下再回覆你。'],
            ['已修好', '謝謝你告訴我，這個問題已經修好了。']
          ]
      ).map(([label, text]) => h('button', { type: 'button', class: 'q-chip', text: label, onclick: () => ((f.body = f.body ? `${f.body}\n${text}` : text), paint(), changed(), body.focus()) }))
    );

  const close = bindSheet(d, {
    onClose: () => {
      wide.removeEventListener('change', paintLive);
      clearTimeout(timer);
      if (!sent && isNew && written()) toast('已存成草稿', { ms: 5000, action: { label: '捨棄', onTap: () => draft.set(null) } });
    }
  });
  document.body.append(d);
  d.showModal();
  paint();
  // (Where the first word goes; a draft picked up again opens on its words.)
  const first = reply ? body : !f.to ? toIn : isNew && !f.subject ? subject : body;
  first.focus();
  if (first === body) body.setSelectionRange(body.value.length, body.value.length);
}
