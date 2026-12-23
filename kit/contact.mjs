// ---- 聯絡 Orbit: write to Jay from any app, and follow it there like a support case (Jay 2026-12-07, 12-08) ----
//
// Jay: "people can write, have in-app screenshot and we get the logs … I can
// … come back with them inside the app", "not only bug report but people
// should be able to reach me via the in app system, and email should still be
// there … two options"; 12-08: "make it an actual useful support kind of thing
// … people or me as admin can close it". The Pass sheet's 一般 › 聯絡 Orbit
// (orbit.mjs) opens this sheet: the person's conversations first (each with
// where it stands: 等待回覆, Orbit 已回覆, 已結束; a new answer marked), then a
// new message: what it's about, the words, up to 3 screenshots picked from the
// photos (a page can't photograph the screen itself on a phone: the person
// takes the screenshot, then picks it), and, unless switched off, what went
// wrong lately on this phone (orbit.mjs contactLog: errors and device details,
// never a pass, a token or a place). A conversation opens in its own sheet:
// every message, the pictures both ways (full screen: ui.mjs picViewer), a
// reply with screenshots, and 結束對話. Jay closes a case too (結案); writing
// again opens it. It goes to Jay's mailbox (Orbit-Core inbox.js, /eco
// { op: 'contact' }); his answers come with a notice and a dot on the account
// until read. The mail address is the second way, under the form.
//
//   openContact(s, { log, seen, sent })  s: the app's session; log(): the report
//                                  to attach; seen(): the answers marked read here;
//                                  sent(): after a message goes out (orbit.mjs
//                                  askReplyNotices: may Jay's answers come as a notice?)

import { h, sheet, toggle, toast, icons, picViewer, confirm, heroStyle } from './ui.mjs';
import { pickPicture, aiBar } from './ai.mjs';
import { HELLO } from './domain.mjs';
import { familyMark } from './brand.mjs';
import { ORBIT_ACCENT } from './orbit.mjs';

export const SHOTS_MAX = 3;
// A screenshot as sent: its long side at most this, a JPEG under SHOT_BYTES.
const SHOT_EDGE = 1600;
const SHOT_BYTES = 1_400_000;
const TEXT_MAX = 4000;

// A picture made small enough to send: { data (base64), type, url (to show) }.
export async function shrinkShot(file) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, SHOT_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = h('canvas');
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  let blob = null;
  for (const q of [0.85, 0.72, 0.6, 0.45]) {
    blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', q));
    if (blob && blob.size <= SHOT_BYTES) break;
  }
  if (!blob || blob.size > SHOT_BYTES) throw new Error('too big');
  const data = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  return { data, type: 'image/jpeg', url: URL.createObjectURL(blob) };
}

// What a message is about: its words, its glyph and colour (a row's tile, the choice's).
const KINDS = [
  ['bug', '回報問題', 'Problem', 'wrench', 'var(--q-red)'],
  ['idea', '建議', 'Idea', 'spark', 'var(--q-orange)'],
  ['ask', '其他', 'Other', 'chat', 'var(--q-blue)']
];
const kindOf = id => KINDS.find(k => k[0] === id) || KINDS[2];
const HINT = {
  bug: ['發生了什麼？在哪個畫面、做了什麼之後？', 'What happened? On which screen, after doing what?'],
  idea: ['想要什麼功能，或哪裡可以更好？', 'What would you like, or what could be better?'],
  ask: ['想問或想說的事', 'Your question or message']
};
// Where a case stands (inbox.js caseState), in the person's words, and its tag's tone.
const STATE = {
  open: ['等待回覆', 'Waiting for a reply', ''],
  answered: ['Orbit 已回覆', 'Orbit replied', 'blue'],
  closed: ['已結束', 'Closed', 'gray']
};
// The cases in order: a new answer first, then the ones under way, the closed last; newest first in each.
export function caseOrder(threads) {
  const rank = t => (t.unread ? 0 : t.state === 'closed' ? 2 : 1);
  return [...threads].sort((a, b) => rank(a) - rank(b) || (b.last || 0) - (a.last || 0));
}
// When, as a list says it: today's time, 昨天, the date this year, else the year too.
const dayKey = t => new Date(t).toDateString();
export function shortWhen(t, en = false, now = Date.now()) {
  const d = new Date(t);
  if (dayKey(t) === dayKey(now)) return d.toLocaleTimeString(en ? 'en' : 'zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (dayKey(t) === dayKey(now - 864e5)) return en ? 'Yesterday' : '昨天';
  return d.toLocaleDateString(en ? 'en' : 'zh-TW', { ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }), month: 'numeric', day: 'numeric' });
}
const clock = (t, en) => new Date(t).toLocaleTimeString(en ? 'en' : 'zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
// A day's line between messages: 今天, 昨天, or the date with its weekday.
const dayLine = (t, en, now = Date.now()) =>
  dayKey(t) === dayKey(now) ? (en ? 'Today' : '今天') : dayKey(t) === dayKey(now - 864e5) ? (en ? 'Yesterday' : '昨天') : new Date(t).toLocaleDateString(en ? 'en' : 'zh-TW', { month: 'long', day: 'numeric', weekday: 'short' });

// The screenshots being added: thumbnails with ✕ and, unless `button` is off (the
// reply bar has its own), an add tile until there are SHOTS_MAX.
function shotPicker(T, onNote, { button = true, onChange = () => {} } = {}) {
  const shots = [];
  const row = h('div', { class: 'q-contact-shots' });
  const paint = () => {
    row.replaceChildren(
      ...shots.map((p, i) =>
        h('span', { class: 'q-contact-shot' }, [
          h('img', { src: p.url, alt: T(`截圖 ${i + 1}`, `Screenshot ${i + 1}`), onclick: () => picViewer(shots.map((x, n) => ({ src: x.url, name: T(`截圖 ${n + 1}`, `Screenshot ${n + 1}`) })), { start: i }) }),
          h('button', { type: 'button', class: 'q-contact-shot-x', 'aria-label': T('移除', 'Remove'), html: icons.x, onclick: () => (URL.revokeObjectURL(p.url), shots.splice(i, 1), paint()) })
        ])
      ),
      button && shots.length < SHOTS_MAX ? h('button', { type: 'button', class: 'q-contact-add', onclick: add }, [h('span', { class: 'q-contact-add-ic', html: icons.camera }), h('span', { text: shots.length ? T(`再加一張（${shots.length}/${SHOTS_MAX}）`, `Add another (${shots.length}/${SHOTS_MAX})`) : T('加入截圖', 'Add a screenshot') })]) : null
    );
    row.hidden = !button && !shots.length;
    onChange(shots.length);
  };
  async function add() {
    if (shots.length >= SHOTS_MAX) return void onNote(T(`最多 ${SHOTS_MAX} 張`, `Up to ${SHOTS_MAX}`));
    const files = await pickPicture({ multiple: true });
    for (const f of files.slice(0, SHOTS_MAX - shots.length))
      try {
        shots.push(await shrinkShot(f));
      } catch {
        onNote(T('這張圖讀不出來，換一張試試', 'That picture couldn’t be read; try another'));
      }
    paint();
  }
  paint();
  return {
    row,
    add,
    get count() {
      return shots.length;
    },
    get list() {
      return shots.map(({ data, type }) => ({ data, type }));
    },
    clear: () => (shots.splice(0).forEach(p => URL.revokeObjectURL(p.url)), paint())
  };
}

const failWords = (e, T) => (e?.code === 'RATE_LIMITED' ? T('今天傳了很多則，晚一點再試', 'That’s a lot for today; try again later') : T('沒傳出去，等一下再試', 'Not sent; try again soon'));
const tile = (id, cls = 'sm') => {
  const [, , , ic, tint] = kindOf(id);
  return h('span', { class: `q-tile ${cls}`, style: `--t:${tint}`, 'aria-hidden': 'true', html: icons[ic] });
};

export function openContact(s, { log = () => null, seen = () => {}, sent = () => {} } = {}) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  let kind = 'bug';
  let withLog = true;
  let threads = [];
  let caseSheet = null;
  // A picture of a case, read once (the person's own cases only: inbox.js `do: 'file'`).
  const pics = new Map();
  const picUrl = (t, p) => {
    if (!pics.has(p.key))
      pics.set(
        p.key,
        s.op('contact', { do: 'file', thread: t.id, key: p.key }).then(r => URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: r.type }))).catch(e => (pics.delete(p.key), Promise.reject(e)))
      );
    return pics.get(p.key);
  };

  // ---- A new message: what it's about, the words and screenshots in one card, diagnostics, 送出 ----
  const note = h('p', { class: 'q-sheet-note', role: 'status' });
  const input = h('textarea', { class: 'q-contact-text', rows: '4', maxlength: String(TEXT_MAX), placeholder: T(HINT.bug[0], HINT.bug[1]), 'aria-label': T('想說的話', 'Your message') });
  const grow = () => ((input.style.height = ''), (input.style.height = `${Math.min(Math.max(input.scrollHeight, 112), 280)}px`));
  input.addEventListener('input', grow);
  const shots = shotPicker(T, w => (note.textContent = w));
  const hint = h('p', { class: 'q-contact-hint', text: T('先截下畫面，再從相簿選，最多 3 張。', 'Take a screenshot first, then pick it from your photos (up to 3).') });
  const logToggle = toggle({ checked: true, label: T('附上除錯資料', 'Attach diagnostics'), onChange: on => (withLog = on) });
  const logRow = h('div', { class: 'q-cell q-contact-log' }, [
    h('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-gray)', html: icons.history }),
    h('span', { class: 'q-cell-text' }, [h('span', { text: T('附上除錯資料', 'Attach diagnostics') }), h('small', { text: T('最近的錯誤和裝置資訊，不含你的資料', 'Recent errors and device details, none of your data') })]),
    logToggle
  ]);
  const kinds = h('div', { class: 'q-contact-kinds', role: 'radiogroup', 'aria-label': T('關於什麼', 'About') });
  const paintKinds = () =>
    kinds.replaceChildren(
      ...KINDS.map(([id, zh, e]) =>
        h('button', { type: 'button', class: `q-contact-kind${id === kind ? ' on' : ''}`, role: 'radio', 'aria-checked': String(id === kind), style: `--t:${kindOf(id)[4]}`, onclick: () => pick(id) }, [tile(id), h('span', { text: T(zh, e) })])
      )
    );
  const pick = id => {
    kind = id;
    input.placeholder = T(HINT[id][0], HINT[id][1]);
    hint.hidden = id !== 'bug';
    // (Diagnostics help with a problem; for an idea they're off unless switched on.)
    withLog = id === 'bug';
    logToggle.setAttribute('aria-checked', String(withLog));
    paintKinds();
  };
  paintKinds();
  const send = h('button', { class: 'q-btn primary q-contact-send', type: 'button' }, [h('span', { html: icons.send }), h('span', { text: T('送給 Jay', 'Send to Jay') })]);
  const cases = h('div', { class: 'q-contact-cases' });
  const newHead = h('h3', { class: 'q-sheet-h', text: T('新的訊息', 'New message'), hidden: true });

  // ---- The conversations so far ----
  const lastOf = t => t.msgs[t.msgs.length - 1] || {};
  const snippet = t => {
    const m = lastOf(t);
    const words = String(m.text || '').replace(/\s+/g, ' ') || (m.files ? T(`${m.files} 張圖`, `${m.files} picture${m.files > 1 ? 's' : ''}`) : '');
    return m.by === 'me' ? `Orbit：${words}` : `${T('你', 'You')}：${words}`;
  };
  const stateTag = t => {
    const [zh, e, tone] = t.unread ? ['新回覆', 'New reply', 'blue'] : STATE[t.state] || STATE.open;
    return h('span', { class: `q-tag q-contact-state${tone ? ` ${tone}` : ''}`, text: T(zh, e) });
  };
  // "Sports：建議" → the app ("Sports") and what it's about ("建議").
  const subjectParts = t => {
    const m = /^(.*?)：(.*)$/.exec(t.subject || '');
    return m ? [m[1], m[2]] : ['', t.subject || ''];
  };
  const paintCases = () => {
    newHead.hidden = !threads.length;
    const open = caseOrder(threads).filter(t => t.state !== 'closed');
    const done = caseOrder(threads).filter(t => t.state === 'closed');
    const row = t => {
      const [app, what] = subjectParts(t);
      return h('button', { type: 'button', class: `q-cell q-contact-case${t.unread ? ' new' : ''}${t.state === 'closed' ? ' closed' : ''}`, onclick: () => openCase(t.id) }, [
        tile(t.kind),
        h('span', { class: 'q-cell-text' }, [
          h('span', { class: 'q-contact-case-top' }, [h('span', { class: 'q-contact-case-sub' }, [app ? h('b', { text: app }) : null, h('span', { text: what })]), h('span', { class: 'q-contact-case-at', text: shortWhen(t.last, en) })]),
          h('span', { class: 'q-contact-case-bot' }, [h('small', { text: snippet(t) }), t.unread ? h('i', { class: 'q-contact-dot', 'aria-label': T('新回覆', 'New reply') }) : stateTag(t)])
        ])
      ]);
    };
    // (replaceChildren is the DOM's own: an empty slot would print "null", so they're dropped.)
    cases.replaceChildren(
      ...(threads.length
        ? [
            h('h3', { class: 'q-sheet-h', text: T('你的對話', 'Your conversations') }),
            open.length ? h('div', { class: 'q-rows q-pass-group' }, open.map(row)) : null,
            done.length
              ? open.length
                ? h('details', { class: 'q-contact-done' }, [h('summary', { text: T(`已結束的對話（${done.length}）`, `Closed (${done.length})`) }), h('div', { class: 'q-rows q-pass-group' }, done.map(row))])
                : h('div', { class: 'q-rows q-pass-group' }, done.map(row))
              : null
          ].filter(Boolean)
        : [])
    );
  };
  const load = () =>
    s
      .op('contact', { do: 'list' })
      .then(r => {
        threads = r?.threads || [];
        paintCases();
        caseSheet?.paint();
        seen();
      })
      .catch(() => {});

  send.addEventListener('click', async () => {
    const text = input.value.trim();
    const list = shots.list;
    if (!text && !list.length) return void ((note.textContent = T('寫幾句話，或加一張截圖', 'Write a few words or add a screenshot')), input.focus());
    send.disabled = true;
    note.textContent = T('傳送中…', 'Sending…');
    try {
      const r = await s.op('contact', { do: 'send', kind, text, app: s.app, lang: s.lang, shots: list, ...(withLog ? { log: log() } : {}) });
      input.value = '';
      grow();
      shots.clear();
      note.textContent = '';
      toast(T('已送出，回覆會出現在這裡', 'Sent. Replies will appear here'));
      if (r?.thread) ((threads = [r.thread, ...threads.filter(t => t.id !== r.thread.id)]), paintCases(), openCase(r.thread.id));
      sent();
    } catch (e) {
      note.textContent = failWords(e, T);
    } finally {
      send.disabled = false;
    }
  });

  // ---- One conversation, in its own sheet: a chat, the reply bar at its foot ----
  function openCase(id) {
    const msgs = h('div', { class: 'q-contact-msgs', role: 'log' });
    const cnote = h('p', { class: 'q-sheet-note', role: 'status' });
    const t0 = () => threads.find(t => t.id === id);
    const cam = h('button', { type: 'button', class: 'q-contact-cam', 'aria-label': T('加入截圖', 'Add a screenshot'), html: icons.camera });
    let bar = null;
    const more = shotPicker(T, w => (cnote.textContent = w), { button: false, onChange: n => (bar?.refresh(), cam.classList.toggle('full', n >= SHOTS_MAX)) });
    cam.addEventListener('click', () => more.add());
    const end = h('button', { class: 'q-contact-end', type: 'button' }, [h('span', { html: icons.check }), h('span', { text: T('問題解決了？結束對話', 'Solved? Close this conversation') })]);
    const avatar = () => h('span', { class: 'q-contact-av', 'aria-hidden': 'true', html: familyMark() });
    const bubble = (t, m, first, last) => {
      const own = m.pics?.filter(p => /^image\//.test(p.type)) || [];
      const all = t.msgs.flatMap(x => x.pics?.filter(p => /^image\//.test(p.type)) || []);
      const orbit = m.by === 'me';
      const body = h('div', { class: 'q-contact-msg' }, [
        m.text ? h('p', { text: m.text }) : null,
        own.length
          ? h(
              'div',
              { class: 'q-contact-pics' },
              own.map(p => {
                const b = h('button', { type: 'button', class: 'q-contact-pic', 'aria-label': p.name || T('圖片', 'Picture'), onclick: () => picViewer(all.map(q => ({ name: q.name, load: () => picUrl(t, q) })), { start: all.indexOf(p) }) });
                picUrl(t, p)
                  .then(u => b.append(h('img', { src: u, alt: '' })))
                  .catch(() => b.classList.add('failed'));
                return b;
              })
            )
          : m.files && !m.pics
            ? h('p', { class: 'q-contact-file' }, [h('span', { html: icons.camera }), h('span', { text: T(`${m.files} 張截圖`, `${m.files} screenshot${m.files > 1 ? 's' : ''}`) })])
            : null,
        ...(m.pics || []).filter(p => !/^image\//.test(p.type)).map(p => h('p', { class: 'q-contact-file' }, [h('span', { html: icons.list }), h('span', { text: p.name })]))
      ]);
      return h('div', { class: `q-contact-line ${orbit ? 'orbit' : 'mine'}${first ? ' first' : ''}${last ? ' last' : ''}` }, [
        orbit ? (last ? avatar() : h('span', { class: 'q-contact-av gap' })) : null,
        h('div', { class: 'q-contact-col' }, [
          first && orbit ? h('small', { class: 'q-contact-who', text: 'Orbit · Jay' }) : null,
          body,
          last ? h('small', { class: 'q-contact-meta', text: [clock(m.at, en), m.log ? T('含除錯資料', 'with diagnostics') : ''].filter(Boolean).join(' · ') }) : null
        ])
      ]);
    };
    const paint = () => {
      const t = t0();
      if (!t) return;
      const closed = t.state === 'closed';
      const out = [];
      t.msgs.forEach((m, i) => {
        const prev = t.msgs[i - 1];
        const next = t.msgs[i + 1];
        const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
        if (newDay) out.push(h('p', { class: 'q-contact-day', text: dayLine(m.at, en) }));
        // (One speaker's messages within 10 minutes run together: one name, one time, the tails at the end.)
        const joins = (a, b) => a && b && a.by === b.by && dayKey(a.at) === dayKey(b.at) && Math.abs(b.at - a.at) < 6e5;
        out.push(bubble(t, m, !joins(prev, m), !joins(m, next)));
      });
      if (closed)
        out.push(h('p', { class: 'q-contact-sys' }, [h('span', { html: icons.check }), h('span', { text: t.closedBy === 'them' ? T('你結束了這個對話。再寫一則就會重新打開。', 'You closed this conversation. Writing again opens it.') : T('Orbit 已經結束這個對話。再寫一則就會重新打開。', 'Orbit closed this conversation. Writing again opens it.') })]));
      else if (t.state === 'open') out.push(h('p', { class: 'q-contact-sys wait' }, [h('span', { html: icons.clock }), h('span', { text: T('Jay 看到後會在這裡回覆。', 'Jay will answer here.') })]));
      if (!closed) out.push(end);
      msgs.replaceChildren(...out);
      if (bar) bar.input.placeholder = closed ? T('再寫一則，就會重新打開', 'Write again to reopen it') : T('回覆 Jay…', 'Reply to Jay…');
    };
    const reply = async text => {
      const list = more.list;
      bar.busy(true);
      cnote.textContent = T('傳送中…', 'Sending…');
      try {
        const r = await s.op('contact', { do: 'send', thread: id, text, app: s.app, lang: s.lang, shots: list });
        bar.clear();
        more.clear();
        cnote.textContent = '';
        if (r?.thread) ((threads = threads.map(t => (t.id === id ? r.thread : t))), paint(), paintCases());
        sh.el.scrollTo({ top: sh.el.scrollHeight, behavior: 'smooth' });
        sent();
      } catch (e) {
        cnote.textContent = failWords(e, T);
      } finally {
        bar.busy(false);
      }
    };
    bar = aiBar({ code: true, lead: cam, max: TEXT_MAX, placeholder: T('回覆 Jay…', 'Reply to Jay…'), label: T('回覆', 'Reply'), ready: () => more.count > 0, onSend: reply });
    bar.classList.add('q-contact-bar');
    end.addEventListener('click', async () => {
      if (!(await confirm({ icon: 'check', tint: 'var(--q-green)', title: T('結束這個對話？', 'Close this conversation?'), body: T('之後還可以再寫，會重新打開。', 'You can still write later; that opens it again.'), ok: T('結束對話', 'Close it'), cancel: T('取消', 'Cancel') }))) return;
      end.disabled = true;
      try {
        const r = await s.op('contact', { do: 'close', thread: id });
        if (r?.thread) ((threads = threads.map(t => (t.id === id ? r.thread : t))), paint(), paintCases());
        toast(T('對話已結束', 'Conversation closed'));
      } catch {
        cnote.textContent = T('沒結束成，等一下再試', 'Couldn’t close it; try again soon');
      } finally {
        end.disabled = false;
      }
    });
    const t = t0();
    const [app, what] = subjectParts(t || { subject: T('對話', 'Conversation') });
    const foot = h('div', { class: 'q-sheet-foot q-contact-foot' }, [more.row, bar, cnote]);
    const title = h('span', { class: 'q-contact-title' }, [tile(t?.kind || 'ask'), h('span', { text: app ? `${app}・${what}` : what })]);
    const sh = sheet({ title, label: t?.subject || T('對話', 'Conversation'), cls: 'q-contact q-contact-case-sheet', detent: 'large', body: [msgs], foot, onClose: () => (caseSheet = null) });
    caseSheet = { paint };
    paint();
    requestAnimationFrame(() => (sh.el.scrollTop = sh.el.scrollHeight));
    return sh;
  }

  // (The sheet's hero, DESIGN §1: Orbit's own colour, who reads it and where the answer comes.)
  const hero = h('div', { class: 'q-hero-card q-contact-hero', style: heroStyle(ORBIT_ACCENT) }, [
    h('span', { class: 'q-contact-hero-av', 'aria-hidden': 'true', html: familyMark() }),
    h('div', {}, [h('b', { class: 'q-hc-title', text: T('直接寫給 Jay', 'Write to Jay') }), h('p', { class: 'q-hc-sub', text: T('問題、想法或建議都可以。回覆會出現在這裡。', 'Problems, ideas or questions. Replies show up here.') })])
  ]);
  const body = [
    hero,
    cases,
    newHead,
    kinds,
    h('div', { class: 'q-contact-compose' }, [input, shots.row]),
    hint,
    h('div', { class: 'q-rows q-pass-group q-contact-logs' }, [logRow]),
    h('p', { class: 'q-contact-mail' }, [h('span', { text: T('也可以寫信：', 'Or email: ') }), h('a', { href: `mailto:${HELLO}`, text: HELLO })])
  ];
  const foot = h('div', { class: 'q-sheet-foot q-contact-foot' }, [note, send]);
  const sh = sheet({ title: T('聯絡 Orbit', 'Contact Orbit'), body, foot, cls: 'q-contact' });
  load();
  return sh;
}
