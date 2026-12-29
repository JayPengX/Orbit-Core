// ---- kit/ai.mjs: the family's AI on a phone, one way in every app ----
// The proxy's AI door (ai.js) by feature name, and the pieces every AI tap
// is drawn with, so 用說的記帳, 問我的帳, 檢查我的句子… look and behave alike:
//
//   aiCall(feature, input, { answers })   one ask: { out, ask } | { error }
//   aiFlow(host, { feature, input, lists }) the whole exchange in `host`: a
//       thinking line, then the AI's question back (Jay 11-10) as chips to
//       tap (one of the person's own lists: its likeliest few, 其他 opens the
//       whole list; any question: 自己打 to answer in words), asked again
//       with the answers, until it answers → { out } | { error }
//   aiBar({ placeholder, onSend })        the box to type or dictate into, with its send button
//   pickList(items, { title, current })   the person's own list as a sheet (a search past 8) → id | null
//   picker(items, { value, onChange })    a field's value as a button that opens pickList (review rows)
//   askBox(ask, { lists })                a question with chips, AI's or code's own → { box, answer }
//   aiNote(text)                          the quiet line under what AI wrote ("AI 整理，送出前可以改")
//   aiSays(error)                         why an ask was turned away, in words
//   aiTap(label, onTap, { block })        an AI action on a tap (重點摘要, 白話解釋): quiet, the mark its one colour
//   aiThread()                            a chat's turns: history() sent with the next ask (input.history), add(q, a) after each answer
//
// Code first: an app parses what it can itself and calls these only for the rest.
import { h, sheet, search, cell, icons } from './ui.mjs';
import { workerJson, netState, aiAllowance, cachedWallet } from './orbit.mjs';
import { W } from './lang.mjs';

export async function aiCall(feature, input, { answers = [], timeout = 40_000 } = {}) {
  const r = await workerJson('/ai', 'v=1', { body: JSON.stringify({ feature, input: { ...input, answers } }), timeout, errors: true });
  // (No answer: offline only when the phone is; else the AI took too long, 「AI 現在沒有回應」.)
  return r || { error: globalThis.navigator?.onLine === false || netState?.() === 'offline' ? 'offline' : 'timeout' };
}

// A chat's memory, the same in every app (Jay 12-07: every AI chat like 問法律,
// history and context, one backbone): each answered turn added, the last ones
// sent with the next question as input.history (the proxy's ai.js readHistory
// keeps 8 turns, 2,400 characters). Never kept past the page.
export function aiThread({ turns = 8, each = 500 } = {}) {
  const said = [];
  return {
    history: () => said.slice(-turns),
    add(q, a) {
      if (!String(q || '').trim() || !String(a || '').trim()) return;
      said.push({ role: 'user', text: String(q).trim().slice(0, each) }, { role: 'model', text: String(a).trim().slice(0, each) });
    },
    clear: () => void (said.length = 0),
    get size() {
      return said.length / 2;
    }
  };
}

// A picture for the AI (a photo, a screenshot): drawn upright at most `side`
// pixels on its long edge, as a JPEG: { mime_type, data } (base64), or null
// when it can't be drawn (a HEIC outside Safari, a PDF).
export async function aiPicture(file, { side = 1600, quality = 0.85 } = {}) {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { mime_type: 'image/jpeg', data: c.toDataURL('image/jpeg', quality).split(',')[1] };
  } catch {
    return null;
  }
}
// A picture picked from the camera or the photos: the File, or null when
// none was (the sheet closed). One hidden input, made once. multiple: the
// Files (a contract's pages), [] when none; accept: other kinds too ('image/*,application/pdf').
let fileInput = null;
export function pickPicture({ camera = false, multiple = false, accept = 'image/*' } = {}) {
  return new Promise(resolve => {
    fileInput?.remove();
    fileInput = h('input', { type: 'file', accept, hidden: true, ...(multiple ? { multiple: true } : {}), ...(camera ? { capture: 'environment' } : {}) });
    fileInput.addEventListener('change', () => resolve(multiple ? [...(fileInput.files || [])] : fileInput.files?.[0] || null), { once: true });
    fileInput.addEventListener('cancel', () => resolve(multiple ? [] : null), { once: true });
    document.body.append(fileInput);
    fileInput.click();
  });
}

export function aiSays(error) {
  // Three ways an ask is turned away, each said plainly (Orbit-Core, Jay 12-28: one mechanism):
  // the person's own points ('used'), the whole family's AI today ('site': its money a day, or the
  // free AI everyone shares, ai-allow.js publicDay), a feature switched off ('off'). ('cap': a
  // shared feature's safety ceiling, which normal use never meets.)
  if (error === 'site' || error === 'cap') return W('今天全站的 AI 用完了，明天再來。', 'Orbit’s AI is done for today. Try again tomorrow.');
  if (error === 'off') return W('這個 AI 功能暫停中。', 'This AI feature is paused.');
  if (error === 'signin') return W('登入 Orbit Pass 後才能用 AI。', 'Sign in with your Orbit Pass to use AI.');
  // (No Orbit AI on this pass: without a verified email, Orbit-Core ai-allow.js ruleOf.)
  if (error === 'level') return !cachedWallet()?.mail ? W('在 Orbit Pass 加上 Email，就能用 Orbit AI。', 'Add an email to your Orbit Pass to use Orbit AI.') : W('這組 Orbit Pass 沒有 Orbit AI。', 'This Orbit Pass doesn’t include Orbit AI.');
  // (The account's Orbit AI points used up, Orbit-Core ai-allow.js: said by its period, calmly.)
  if (error === 'used') {
    const { per, left } = aiAllowance() || {};
    // (Some left, too few for this one: an ask's price is its own, and an account's 100 a day buy less as the money runs low.)
    if (left > 0) return per === 'day' ? W('剩下的 Orbit AI 點數不夠做這個，明天再來。', 'Not enough Orbit AI points left for this one. More tomorrow.') : W('剩下的 Orbit AI 點數不夠做這個。', 'Not enough Orbit AI points left for this one.');
    return per === 'month' ? W('你這個月的 Orbit AI 點數用完了。', 'That’s all of your Orbit AI points this month.') : per === 'total' ? W('這組 Orbit Pass 的 Orbit AI 點數用完了。', 'That’s all of this Orbit Pass’s Orbit AI points.') : W('你今天的 Orbit AI 點數用完了，明天再來。', 'That’s all of your Orbit AI points for today. More tomorrow.');
  }
  if (error === 'busy') return W('有點太快了，等幾秒再試。', 'A little fast. Try again in a few seconds.');
  if (error === 'paused') return W('AI 暫停中，稍後再試。', 'AI is paused for now. Try again later.');
  if (error === 'offline') return W('連不上網路，等一下再試。', 'You’re offline. Try again in a moment.');
  return W('AI 現在沒有回應，再試一次。', 'AI didn’t answer. Try again.');
}

// The mark that says AI wrote or asks something: Orbit AI's (icons.ai).
const mark = () => h('span', { class: 'q-ai-mark', 'aria-hidden': 'true', html: icons.ai || icons.spark });

export const aiNote = (text = W('AI 整理，存之前都可以改', 'Sorted by AI: change anything before saving')) => h('p', { class: 'q-ai-note' }, [mark(), h('span', { text })]);

// An AI action on a tap (重點摘要, 白話解釋): the app's own grey button with
// Orbit AI's mark, never a filled AI colour (Jay 11-14: the purple one was
// "disruptive and ugly"). The HTML for apps that draw strings (aiTapHtml).
export const aiTapHtml = (label, { block = false, attrs = '' } = {}) =>
  `<button type="button" class="q-ai-tap${block ? ' block' : ''}"${attrs ? ` ${attrs}` : ''}><span class="q-ai-mark" aria-hidden="true">${icons.ai || icons.spark}</span><span>${String(label).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}</span></button>`;
export const aiTap = (label, onTap, { block = false } = {}) => h('button', { type: 'button', class: `q-ai-tap${block ? ' block' : ''}`, onclick: onTap }, [mark(), h('span', { text: label })]);

// A thinking line: the spark breathing beside what it's doing.
export const aiThinking = (text = W('想一下…', 'Thinking…')) => h('div', { class: 'q-ai-think', role: 'status' }, [mark(), h('span', { text })]);

// The box to type or dictate into (the keyboard's own mic dictates): grows
// with what's written, Enter or the arrow sends (Shift+Enter: a new line).
// `code`: the app's own code answers first (AI only for what it can't), so the
// bar stays open with no Orbit AI on the account. Not an AI bar at all (聯絡 Orbit's
// reply): `lead` takes the mark's place (null: nothing), `ready()` lets it send with
// no words (a screenshot alone), `refresh()` after that changes.
export function aiBar({ placeholder = '', onSend = () => {}, value = '', label = placeholder, max = 400, code = false, lead, ready = () => false } = {}) {
  const input = h('textarea', { rows: '1', placeholder, 'aria-label': label, maxlength: String(max), enterkeyhint: 'send', autocomplete: 'off' });
  input.value = value;
  const send = h('button', { type: 'button', class: 'q-ai-send', 'aria-label': W('送出', 'Send'), html: icons.send });
  const can = () => !!input.value.trim() || !!ready();
  const fit = () => {
    // (Empty: the CSS's one line, so a long hint never grows the bar.)
    input.style.height = '';
    if (input.value) input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
    send.disabled = !can();
  };
  const go = () => {
    const t = input.value.trim();
    if (!can() || box.classList.contains('busy')) return;
    onSend(t);
  };
  input.addEventListener('input', fit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      go();
    }
  });
  send.addEventListener('click', go);
  // (data-ai-tap: shown locked with no Orbit AI on this account, a tap says why: orbit.mjs aiLock.)
  const box = h('div', { class: 'q-ai-bar', ...(code ? {} : { 'data-ai-tap': '' }) }, [lead === undefined ? mark() : lead, input, send]);
  send.disabled = !can();
  requestAnimationFrame(fit);
  return Object.assign(box, {
    input,
    refresh: fit,
    clear: () => ((input.value = ''), fit()),
    busy: on => (box.classList.toggle('busy', !!on), (input.readOnly = !!on))
  });
}

// The person's own list as a sheet: every item a row, a search past 8,
// the one in use ticked. → its id, or null when closed.
export function pickList(items, { title = W('選一個', 'Choose'), current = '' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const rows = h('div', { class: 'q-list q-pick-list' });
    const draw = (q = '') => {
      const k = q.trim().toLowerCase();
      const shown = items.filter(it => !k || String(it.name).toLowerCase().includes(k));
      rows.replaceChildren(
        ...(shown.length
          ? shown.map(it => cell({ icon: it.lead || null, tint: it.tint || '', title: it.name, sub: it.sub || '', onClick: () => (finish(it.id), s.close()), trailing: it.id === current ? h('span', { class: 'q-pick-on', 'aria-hidden': 'true', html: icons.check }) : null }))
          : [h('p', { class: 'q-list-foot', text: W('沒有符合的', 'Nothing matches') })])
      );
    };
    draw();
    const s = sheet({ title, detent: items.length > 8 ? 'large' : 'medium', body: [items.length > 8 ? search({ onInput: draw }) : null, rows], onClose: () => finish(null) });
  });
}

// A field's value as a button: tapped, the list opens; picked, onChange(id).
// `clear`: the list starts with `empty` (id ''), so a pick can be taken back.
export function picker(items, { value = '', title, empty = W('未選', 'None'), clear = false, onChange = () => {} } = {}) {
  const b = h('button', { type: 'button', class: 'q-picker' });
  const draw = () => {
    const it = items.find(x => x.id === value);
    b.replaceChildren(h('span', { class: it ? '' : 'q-picker-empty', text: it ? it.name : empty }), h('span', { class: 'q-picker-chev', 'aria-hidden': 'true', html: icons.chevron }));
  };
  b.addEventListener('click', async () => {
    const id = await pickList(clear ? [{ id: '', name: empty }, ...items] : items, { title, current: value });
    if (id == null) return;
    value = id;
    draw();
    onChange(id);
  });
  draw();
  return Object.assign(b, { set: v => ((value = v), draw()) });
}

// The AI's question back (or code's own, the same way): its words, a chip
// an option (a list's ids drawn by name), 其他 (the whole list) or 自己打
// (words). → { box, answer }: the box to put where the question goes, and
// the answer it gives once tapped, { q, a, id?, field? }.
export function askBox(ask, { lists = {}, titles = {} } = {}) {
  let resolve;
  const answer = new Promise(r => (resolve = r));
  const list = ask.field ? lists[ask.field] || [] : null;
  const nameOf = id => list?.find(x => x.id === id)?.name || id;
  // (An answer from 其他… or typed: shown as a lit chip once answered, the typing box put away.)
  const done = (a, id, shown = null) => {
    if (shown != null) {
      const lit = id != null && [...chips.querySelectorAll('.q-chip:not(.q-ai-more)')].find((c, i) => ask.options[i] === id);
      if (lit) lit.classList.add('on');
      else chips.insertBefore(h('button', { type: 'button', class: 'q-chip on' }, [shown]), chips.querySelector('.q-ai-more'));
      own.hidden = true;
    }
    box.classList.add('answered');
    box.querySelectorAll('button, textarea').forEach(b => (b.disabled = true));
    resolve({ q: ask.q, a, ...(id ? { id, field: ask.field } : {}) });
  };
  const said = id => `${nameOf(id)}（${ask.field} ${id}）`;
  const chips = h(
    'div',
    { class: 'q-chips q-ai-chips' },
    ask.options.map(o => h('button', { type: 'button', class: 'q-chip', onclick: e => (e.currentTarget.classList.add('on'), list ? done(said(o), o) : done(o)) }, [list ? nameOf(o) : o]))
  );
  const own = h('div', { class: 'q-ai-own', hidden: true });
  if (list) {
    if (list.length > ask.options.length)
      chips.append(
        h('button', {
          type: 'button',
          class: 'q-chip q-ai-more',
          onclick: async () => {
            const id = await pickList(list, { title: titles[ask.field] || ask.q });
            if (id != null) done(said(id), id, nameOf(id));
          }
        }, [W('其他…', 'Other…')])
      );
  } else {
    const bar = aiBar({ placeholder: W('自己打', 'Type your answer'), onSend: t => done(t, null, t) });
    own.append(bar);
    chips.append(h('button', { type: 'button', class: 'q-chip q-ai-more', onclick: () => ((own.hidden = false), bar.input.focus()) }, [W('自己打', 'Type it')]));
  }
  const box = h('div', { class: 'q-ai-ask', role: 'group', 'aria-label': ask.q }, [h('p', { class: 'q-ai-q' }, [mark(), h('span', { text: ask.q })]), chips, own]);
  return { box, answer };
}

// The whole exchange drawn in `host`: thinking, each question and its
// answer kept in view, then the answer. → { out, answers } | { error }.
// lists: the person's own lists by field ({ cat: [{ id, name }] }); titles: each list's sheet title.
export async function aiFlow(host, { feature, input, lists = {}, titles = {}, thinking } = {}) {
  const answers = [];
  for (;;) {
    const wait = aiThinking(thinking);
    host.append(wait);
    const r = await aiCall(feature, input, { answers: answers.map(({ q, a }) => ({ q, a })) });
    wait.remove();
    if (r.error) return { error: r.error };
    if (!r.ask) return { out: r.out, answers };
    const { box, answer } = askBox(r.ask, { lists, titles });
    host.append(box);
    box.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    answers.push(await answer);
  }
}

// ---- An AI answer, drawn (Jay 11-11: never a paragraph; "icon, images… native and beautiful") ----
// One look for every app's answer: the AI's one line under Orbit AI's mark
// (a picture beside it when the answer is about one thing: a face, a logo,
// the weather's art), then the app's own rows, each with its picture in
// front: a face (round), a logo, a tile (a glyph on its colour) or an emoji;
// a figure at the end, a bar under it (now, and before), the rows the line
// rests on lit. Code builds every row; the AI only wrote the line and said
// which rows to light.
//   aiAnswer({ line, pic, sections: [{ title, rows }], note, lang }) → Node
//   aiAnswerHtml(same) → string, for apps that draw with template strings
// row: { lead, label, sub, value, valueSub, bar: { now, was, max }, on, tone: 'up' | 'down' }
// lead / pic: a Node (aiAnswer only), { src, round, fit }, { glyph (svg), color }, or text (an emoji).
// A row may open something: href (+ external), attrs ({ 'data-x': … } or a string), onTap (aiAnswer only).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function leadHtml(lead, big = false) {
  if (!lead) return '';
  const cls = `q-aia-pic${big ? ' big' : ''}`;
  if (typeof lead === 'string') return `<span class="${cls} emoji" aria-hidden="true">${esc(lead)}</span>`;
  if (lead.src) return `<span class="${cls}${lead.round ? ' round' : ''}${lead.fit === 'cover' ? ' cover' : ''}"><img src="${esc(lead.src)}" alt="${esc(lead.alt || '')}" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('gone')"></span>`;
  if (lead.glyph) return `<span class="${cls} tile" style="--t:${esc(lead.color || 'var(--q-accent)')}" aria-hidden="true">${lead.glyph}</span>`;
  return '';
}
const pct = (v, max) => `${Math.max(0, Math.min(100, (Math.max(0, v) / max) * 100))}%`;
// (A row that opens something: `href` an <a>; `attrs` (data-*, as a string of
// attributes) or `onTap` (aiAnswer only) a <button>, with a chevron.)
const dataAttrs = a => (typeof a === 'string' ? a : Object.entries(a || {}).map(([k, v]) => `${esc(k)}="${esc(v)}"`).join(' '));
function rowHtml(r, lead) {
  const max = r.bar ? Math.max(1e-9, r.bar.max ?? Math.max(r.bar.now || 0, r.bar.was || 0)) : 0;
  const [tag, extra] = r.href ? ['a', ` href="${esc(r.href)}"${r.external ? ' target="_blank" rel="noopener"' : ''}`] : r.attrs || r.onTap ? ['button', ` type="button" ${dataAttrs(r.attrs)}`] : ['div', ''];
  const go = tag === 'div' ? '' : ' go q-press';
  return `<${tag} class="q-aia-row${r.on ? ' on' : ''}${lead ? '' : ' bare'}${go}"${extra}>${lead}<span class="q-aia-text"><span class="q-aia-label">${esc(r.label)}</span>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.value != null && r.value !== '' ? `<span class="q-aia-end"><b class="num${r.tone ? ` ${r.tone}` : ''}">${esc(r.value)}</b>${r.valueSub ? `<small class="num">${esc(r.valueSub)}</small>` : ''}</span>` : ''}${r.bar ? `<i class="q-aia-bar" aria-hidden="true">${r.bar.was != null ? `<i class="was" style="width:${pct(r.bar.was, max)}"></i>` : ''}<i class="now" style="width:${pct(r.bar.now, max)}"></i></i>` : ''}${tag === 'div' ? '' : `<span class="q-aia-chev" aria-hidden="true">${icons.chevron || '›'}</span>`}</${tag}>`;
}
const lineHtml = (line, pic) => (line ? `<div class="q-aia-head">${`<span class="q-ai-mark" aria-hidden="true">${icons.ai || icons.spark}</span>`}<p class="q-aia-line">${esc(line)}</p>${pic}</div>` : '');
export function aiAnswerHtml({ line = '', pic = null, sections = [], note = '' } = {}) {
  const secs = sections
    .filter(s => s?.rows?.length)
    .map(s => `<div class="q-aia-sec">${s.title ? `<h4>${esc(s.title)}</h4>` : ''}${s.rows.map(r => rowHtml(r, leadHtml(r.lead))).join('')}</div>`)
    .join('');
  return `<div class="q-aia">${lineHtml(line, leadHtml(pic, true))}${secs}${note ? `<p class="q-ai-note"><span class="q-ai-mark" aria-hidden="true">${icons.ai || icons.spark}</span><span>${esc(note)}</span></p>` : ''}</div>`;
}
// (Node leads, an app's own pictures, put in where their place holds.)
export function aiAnswer(spec = {}) {
  const swap = x => (x?.lead instanceof Node ? { ...x, lead: null } : x);
  const html = aiAnswerHtml({
    ...spec,
    pic: spec.pic instanceof Node ? null : spec.pic,
    sections: (spec.sections || []).map(s => ({ ...s, rows: (s.rows || []).filter(Boolean).map(swap) }))
  });
  const box = h('div', { html });
  const el = box.firstElementChild;
  // (Each Node lead into its row, in order; a big picture beside the line.)
  const rows = [...el.querySelectorAll('.q-aia-row')];
  let i = 0;
  for (const s of spec.sections || []) for (const r of (s.rows || []).filter(Boolean)) {
    const row = rows[i++];
    if (row && typeof r.onTap === 'function') row.addEventListener('click', r.onTap);
    if (row && r.lead instanceof Node) {
      const wrap = h('span', { class: 'q-aia-pic node' }, [r.lead]);
      row.prepend(wrap);
      row.classList.remove('bare');
    }
  }
  if (spec.pic instanceof Node) el.querySelector('.q-aia-head')?.append(h('span', { class: 'q-aia-pic big node' }, [spec.pic]));
  return el;
}

// While an answer is made: its shape, never nothing (Jay 11-11): the mark and
// a line's shimmer (or what it's doing, `text`), then rows as the answer will
// draw them (a picture, a label, a figure). aiAnswerWait({ rows, pics, text }) → Node; …Html → string.
export function aiAnswerWaitHtml({ rows = 3, pics = true, line = true, text = '' } = {}) {
  const row = i => `<div class="q-aia-row${pics ? '' : ' bare'}">${pics ? '<span class="q-aia-pic q-skel"></span>' : ''}<span class="q-aia-text"><span class="q-skel q-aia-sk" style="width:${[62, 48, 70, 54][i % 4]}%"></span></span><span class="q-aia-end"><span class="q-skel q-aia-sk num"></span></span></div>`;
  return `<div class="q-aia q-aia-wait" aria-busy="true" role="status" aria-label="${esc(W('想一下…', 'Thinking…'))}">${line || text ? `<div class="q-aia-head"><span class="q-ai-mark" aria-hidden="true">${icons.ai || icons.spark}</span>${text ? `<p class="q-aia-line q-aia-doing">${esc(text)}</p>` : '<span class="q-aia-line"><span class="q-skel q-aia-sk"></span><span class="q-skel q-aia-sk short"></span></span>'}</div>` : ''}${rows ? `<div class="q-aia-sec">${Array.from({ length: rows }, (_, i) => row(i)).join('')}</div>` : ''}</div>`;
}
export const aiAnswerWait = (o = {}) => h('div', { html: aiAnswerWaitHtml(o) }).firstElementChild;

