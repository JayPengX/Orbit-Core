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
//   openContact(s, { log, seen })  s: the app's session; log(): the report
//                                  to attach; seen(): the answers marked read here

import { h, sheet, segmented, toggle, toast, icons, picViewer, confirm } from './ui.mjs';
import { pickPicture } from './ai.mjs';
import { HELLO } from './domain.mjs';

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

const KINDS = [
  ['bug', '回報問題', 'A problem'],
  ['idea', '建議', 'An idea'],
  ['ask', '其他', 'Something else']
];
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
const when = (t, en) => new Date(t).toLocaleString(en ? 'en' : 'zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

// The screenshots being added: a row of thumbnails with ✕, and 加入截圖 until there are SHOTS_MAX.
function shotPicker(T, onNote) {
  const shots = [];
  const row = h('div', { class: 'q-contact-shots' });
  const paint = () =>
    row.replaceChildren(
      ...shots.map((p, i) =>
        h('span', { class: 'q-contact-shot' }, [
          h('img', { src: p.url, alt: T(`截圖 ${i + 1}`, `Screenshot ${i + 1}`), onclick: () => picViewer(shots.map((x, n) => ({ src: x.url, name: T(`截圖 ${n + 1}`, `Screenshot ${n + 1}`) })), { start: i }) }),
          h('button', { type: 'button', class: 'q-contact-shot-x', 'aria-label': T('移除', 'Remove'), text: '✕', onclick: () => (URL.revokeObjectURL(p.url), shots.splice(i, 1), paint()) })
        ])
      ),
      shots.length < SHOTS_MAX ? h('button', { type: 'button', class: 'q-contact-add', onclick: add }, [h('span', { class: 'q-contact-add-ic', html: icons.camera || '' }), h('span', { text: shots.length ? T('再加一張', 'Add another') : T('加入截圖', 'Add a screenshot') })]) : null
    );
  async function add() {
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
    get list() {
      return shots.map(({ data, type }) => ({ data, type }));
    },
    clear: () => (shots.splice(0).forEach(p => URL.revokeObjectURL(p.url)), paint())
  };
}

const failWords = (e, T) => (e?.code === 'RATE_LIMITED' ? T('今天傳了很多則，晚一點再試', 'That’s a lot for today; try again later') : T('沒傳出去，等一下再試', 'Not sent; try again soon'));

export function openContact(s, { log = () => null, seen = () => {} } = {}) {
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

  const note = h('p', { class: 'q-sheet-note', role: 'status' });
  const input = h('textarea', { class: 'q-field q-contact-text', rows: '5', maxlength: String(TEXT_MAX), placeholder: T(HINT.bug[0], HINT.bug[1]), 'aria-label': T('想說的話', 'Your message') });
  const shots = shotPicker(T, w => (note.textContent = w));
  const logRow = h('div', { class: 'q-cell q-contact-log' }, [
    h('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-gray)', html: icons.history }),
    h('span', { class: 'q-cell-text' }, [h('span', { text: T('附上除錯資料', 'Attach diagnostics') }), h('small', { text: T('最近的錯誤和裝置資訊', 'Recent errors and device details') })]),
    toggle({ checked: true, label: T('附上除錯資料', 'Attach diagnostics'), onChange: on => (withLog = on) })
  ]);
  const send = h('button', { class: 'q-btn primary q-contact-send', type: 'button', text: T('送出', 'Send') });
  const cases = h('div', { class: 'q-contact-cases' });
  const newHead = h('h3', { class: 'q-sheet-h', text: T('新的訊息', 'New message'), hidden: true });
  const seg = segmented(
    KINDS.map(([id, zh, e]) => ({ id, label: T(zh, e) })),
    {
      value: kind,
      label: T('關於什麼', 'About'),
      onChange: id => {
        kind = id;
        input.placeholder = T(HINT[id][0], HINT[id][1]);
        // (Diagnostics help with a problem; for an idea they're off unless switched on.)
        withLog = id === 'bug';
        logRow.querySelector('.q-switch')?.setAttribute('aria-checked', String(withLog));
      }
    }
  );

  // ---- The conversations so far ----
  const lastOf = t => t.msgs[t.msgs.length - 1] || {};
  const snippet = t => {
    const m = lastOf(t);
    const words = String(m.text || '').replace(/\s+/g, ' ') || (m.files ? T(`${m.files} 張圖`, `${m.files} picture${m.files > 1 ? 's' : ''}`) : '');
    return m.by === 'me' ? `Orbit：${words}` : words;
  };
  const stateTag = t => {
    const [zh, e, tone] = t.unread ? ['新回覆', 'New reply', 'blue'] : STATE[t.state] || STATE.open;
    return h('span', { class: `q-tag q-contact-state${tone ? ` ${tone}` : ''}`, text: T(zh, e) });
  };
  const paintCases = () => {
    newHead.hidden = !threads.length;
    cases.replaceChildren(
      ...(threads.length
        ? [
            h('h3', { class: 'q-sheet-h', text: T('你的對話', 'Your conversations') }),
            h(
              'div',
              { class: 'q-rows q-pass-group' },
              caseOrder(threads).map(t =>
                h('button', { type: 'button', class: `q-cell q-contact-case${t.unread ? ' new' : ''}${t.state === 'closed' ? ' closed' : ''}`, onclick: () => openCase(t.id) }, [
                  h('span', { class: 'q-cell-text' }, [h('span', { class: 'q-contact-case-top' }, [h('span', { class: 'q-contact-case-sub', text: t.subject }), stateTag(t)]), h('small', { text: snippet(t) })]),
                  h('span', { class: 'q-contact-case-at', text: when(t.last, en) })
                ])
              )
            )
          ]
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
    if (!text && !list.length) return void (note.textContent = T('寫幾句話，或加一張截圖', 'Write a few words or add a screenshot'));
    send.disabled = true;
    note.textContent = T('傳送中…', 'Sending…');
    try {
      const r = await s.op('contact', { do: 'send', kind, text, app: s.app, lang: s.lang, shots: list, ...(withLog ? { log: log() } : {}) });
      input.value = '';
      shots.clear();
      note.textContent = '';
      toast(T('已送出，回覆會出現在這裡', 'Sent. Replies will appear here'));
      if (r?.thread) ((threads = [r.thread, ...threads.filter(t => t.id !== r.thread.id)]), paintCases());
    } catch (e) {
      note.textContent = failWords(e, T);
    } finally {
      send.disabled = false;
    }
  });

  // ---- One conversation, in its own sheet ----
  function openCase(id) {
    const msgs = h('div', { class: 'q-contact-msgs' });
    const status = h('p', { class: 'q-contact-status' });
    const cnote = h('p', { class: 'q-sheet-note', role: 'status' });
    const reply = h('textarea', { class: 'q-field q-contact-text small', rows: '3', maxlength: String(TEXT_MAX), 'aria-label': T('回覆', 'Reply') });
    const more = shotPicker(T, w => (cnote.textContent = w));
    const go = h('button', { class: 'q-btn primary q-contact-send', type: 'button', text: T('送出', 'Send') });
    const end = h('button', { class: 'q-btn q-contact-end', type: 'button', text: T('問題解決了，結束對話', 'Solved — close this conversation') });
    const t0 = () => threads.find(t => t.id === id);
    const bubble = (t, m) => {
      const own = m.pics?.filter(p => /^image\//.test(p.type)) || [];
      const all = t.msgs.flatMap(x => x.pics?.filter(p => /^image\//.test(p.type)) || []);
      return h('div', { class: `q-contact-msg ${m.by === 'me' ? 'orbit' : 'mine'}` }, [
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
            ? h('p', { text: T(`（${m.files} 張截圖）`, `(${m.files} screenshot${m.files > 1 ? 's' : ''})`) })
            : null,
        ...(m.pics || []).filter(p => !/^image\//.test(p.type)).map(p => h('p', { class: 'q-contact-file' }, [h('span', { html: icons.list }), h('span', { text: p.name })])),
        h('small', { text: [m.by === 'me' ? 'Orbit' : T('你', 'You'), when(m.at, en), m.log ? T('含除錯資料', 'with diagnostics') : ''].filter(Boolean).join(' · ') })
      ]);
    };
    const paint = () => {
      const t = t0();
      if (!t) return;
      const closed = t.state === 'closed';
      msgs.replaceChildren(...t.msgs.map(m => bubble(t, m)));
      status.hidden = !closed;
      status.textContent = closed ? (t.closedBy === 'them' ? T('你結束了這個對話。再寫一則就會重新打開。', 'You closed this conversation. Writing again opens it.') : T('Orbit 已經結束這個對話。再寫一則就會重新打開。', 'Orbit closed this conversation. Writing again opens it.')) : '';
      end.hidden = closed;
      reply.placeholder = closed ? T('再寫一則…', 'Write again…') : T('回覆…', 'Reply…');
    };
    go.addEventListener('click', async () => {
      const text = reply.value.trim();
      const list = more.list;
      if (!text && !list.length) return void (cnote.textContent = T('寫幾句話，或加一張截圖', 'Write a few words or add a screenshot'));
      go.disabled = true;
      cnote.textContent = T('傳送中…', 'Sending…');
      try {
        const r = await s.op('contact', { do: 'send', thread: id, text, app: s.app, lang: s.lang, shots: list });
        reply.value = '';
        more.clear();
        cnote.textContent = '';
        if (r?.thread) ((threads = threads.map(t => (t.id === id ? r.thread : t))), paint(), paintCases());
        msgs.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' });
      } catch (e) {
        cnote.textContent = failWords(e, T);
      } finally {
        go.disabled = false;
      }
    });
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
    const sh = sheet({ title: t?.subject || T('對話', 'Conversation'), cls: 'q-contact q-contact-case-sheet', detent: 'large', body: [msgs, status, reply, more.row, go, cnote, end], onClose: () => (caseSheet = null) });
    caseSheet = { paint };
    paint();
    msgs.lastElementChild?.scrollIntoView({ block: 'end' });
    return sh;
  }

  const body = [
    h('p', { class: 'q-contact-lede', text: T('有問題、想法或建議，直接寫給 Jay。回覆會出現在這裡，也會通知你。', 'Problems, ideas or questions go straight to Jay. Replies show up here, with a notice.') }),
    cases,
    newHead,
    seg,
    input,
    shots.row,
    h('p', { class: 'q-contact-hint', text: T('先截下畫面，再從相簿選（最多 3 張）。', 'Take a screenshot of the problem first, then pick it from your photos (up to 3).') }),
    h('div', { class: 'q-rows q-pass-group' }, [logRow]),
    send,
    note,
    h('p', { class: 'q-contact-mail' }, [h('span', { text: T('也可以寫信：', 'Or email: ') }), h('a', { href: `mailto:${HELLO}`, text: HELLO })])
  ];
  const sh = sheet({ title: T('聯絡 Orbit', 'Contact Orbit'), body, cls: 'q-contact' });
  load();
  return sh;
}
