// ---- 聯絡 Orbit: write to Jay from any app, and read his answers there (Jay 2026-12-07) ----
//
// Jay: "people can write, have in-app screenshot and we get the logs … I can
// … come back with them inside the app", "not only bug report but people
// should be able to reach me via the in app system, and email should still be
// there … two options". The Pass sheet's 一般 › 聯絡 Orbit (orbit.mjs) opens
// this sheet: what it's about (a problem, an idea, anything else), the words,
// up to 3 screenshots picked from the photos (a page can't photograph the
// screen itself on a phone: the person takes the screenshot, then picks it),
// and, unless switched off, what went wrong lately on this phone (orbit.mjs
// contactLog: errors and device details, never a pass, a token or a place).
// It goes to Jay's mailbox (Orbit-Core inbox.js, /eco { op: 'contact' }); his
// answers come back into the same conversation here, with a notice and a dot
// on the account until read. The mail address is the second way, under it.
//
//   openContact(s, { log, seen, tell })  s: the app's session; log(): the report
//                                        to attach; seen(): the answers marked read here

import { h, sheet, segmented, toggle, toast, icons } from './ui.mjs';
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
const when = (t, en) =>
  new Date(t).toLocaleString(en ? 'en' : 'zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export function openContact(s, { log = () => null, seen = () => {} } = {}) {
  const en = s.lang === 'en';
  const T = (zh, e) => (en ? e : zh);
  let kind = 'bug';
  let thread = null;
  let withLog = true;
  const shots = [];
  const note = h('p', { class: 'q-sheet-note', role: 'status' });
  const input = h('textarea', { class: 'q-field q-contact-text', rows: '5', maxlength: String(TEXT_MAX), placeholder: T(HINT.bug[0], HINT.bug[1]), 'aria-label': T('想說的話', 'Your message') });
  const replying = h('div', { class: 'q-contact-replying', hidden: true });
  const shotRow = h('div', { class: 'q-contact-shots' });
  const logRow = h('div', { class: 'q-cell q-contact-log' }, [
    h('span', { class: 'q-cell-icon', style: '--q-cell-tint:var(--q-gray)', html: icons.history }),
    h('span', { class: 'q-cell-text' }, [h('span', { text: T('附上除錯資料', 'Attach diagnostics') }), h('small', { text: T('最近的錯誤和裝置資訊', 'Recent errors and device details') })]),
    toggle({ checked: true, label: T('附上除錯資料', 'Attach diagnostics'), onChange: on => (withLog = on) })
  ]);
  const send = h('button', { class: 'q-btn primary q-contact-send', type: 'button', text: T('送出', 'Send') });
  const past = h('div', { class: 'q-contact-past' });
  const seg = segmented(
    KINDS.map(([id, zh, e]) => ({ id, label: T(zh, e) })),
    {
      value: kind,
      label: T('關於什麼', 'About'),
      onChange: id => {
        kind = id;
        input.placeholder = T(HINT[id][0], HINT[id][1]);
        // (Diagnostics help with a problem; for an idea they're off unless switched on.)
        const sw = logRow.querySelector('.q-switch');
        withLog = id === 'bug';
        sw.setAttribute('aria-checked', String(withLog));
      }
    }
  );
  const paintShots = () => {
    shotRow.replaceChildren(
      ...shots.map((p, i) =>
        h('span', { class: 'q-contact-shot' }, [
          h('img', { src: p.url, alt: T(`截圖 ${i + 1}`, `Screenshot ${i + 1}`) }),
          h('button', { type: 'button', class: 'q-contact-shot-x', 'aria-label': T('移除', 'Remove'), text: '✕', onclick: () => (URL.revokeObjectURL(p.url), shots.splice(i, 1), paintShots()) })
        ])
      ),
      shots.length < SHOTS_MAX
        ? h('button', { type: 'button', class: 'q-contact-add', onclick: addShots }, [h('span', { class: 'q-contact-add-ic', html: icons.camera || '' }), h('span', { text: shots.length ? T('再加一張', 'Add another') : T('加入截圖', 'Add a screenshot') })])
        : null
    );
  };
  async function addShots() {
    const files = await pickPicture({ multiple: true });
    for (const f of files.slice(0, SHOTS_MAX - shots.length))
      try {
        shots.push(await shrinkShot(f));
      } catch {
        note.textContent = T('這張圖讀不出來，換一張試試', 'That picture couldn’t be read; try another');
      }
    paintShots();
  }
  paintShots();
  const setThread = t => {
    thread = t;
    replying.hidden = !t;
    seg.hidden = Boolean(t);
    replying.replaceChildren(...(t ? [h('span', { text: T(`回覆「${t.subject}」`, `Replying to “${t.subject}”`) }), h('button', { type: 'button', class: 'q-chip', text: T('改寫新的', 'New message'), onclick: () => setThread(null) })] : []));
    if (t) input.focus();
  };
  const bubble = m =>
    h('div', { class: `q-contact-msg ${m.by === 'me' ? 'orbit' : 'mine'}` }, [
      h('p', { text: m.text || (m.files ? T(`（${m.files} 張截圖）`, `(${m.files} screenshot${m.files > 1 ? 's' : ''})`) : '') }),
      h('small', { text: [m.by === 'me' ? 'Orbit' : T('你', 'You'), when(m.at, en), m.by !== 'me' && m.files ? T(`${m.files} 張截圖`, `${m.files} pic`) : '', m.log ? T('含除錯資料', 'with diagnostics') : ''].filter(Boolean).join(' · ') })
    ]);
  const paintPast = threads => {
    past.replaceChildren(
      ...(threads.length
        ? [
            h('h3', { class: 'q-sheet-h', text: T('你的對話', 'Your conversations') }),
            ...threads.map(t =>
              h('section', { class: `q-contact-thread${t.unread ? ' new' : ''}` }, [
                h('header', {}, [h('strong', { text: t.subject }), t.unread ? h('span', { class: 'q-tag', text: T('新回覆', 'New reply') }) : null]),
                ...t.msgs.slice(-6).map(bubble),
                h('button', { type: 'button', class: 'q-chip', text: T('回覆', 'Reply'), onclick: () => (setThread(t), input.scrollIntoView({ block: 'center', behavior: 'smooth' })) })
              ])
            )
          ]
        : [])
    );
  };
  const load = () =>
    s
      .op('contact', { do: 'list' })
      .then(r => {
        paintPast(r?.threads || []);
        seen();
      })
      .catch(() => {});
  send.addEventListener('click', async () => {
    const text = input.value.trim();
    if (!text && !shots.length) return void (note.textContent = T('寫幾句話，或加一張截圖', 'Write a few words or add a screenshot'));
    send.disabled = true;
    note.textContent = T('傳送中…', 'Sending…');
    try {
      const r = await s.op('contact', {
        do: 'send',
        thread: thread?.id || '',
        kind,
        text,
        app: s.app,
        lang: s.lang,
        shots: shots.map(({ data, type }) => ({ data, type })),
        ...(withLog ? { log: log() } : {})
      });
      input.value = '';
      for (const p of shots.splice(0)) URL.revokeObjectURL(p.url);
      paintShots();
      setThread(null);
      note.textContent = '';
      toast(T('已送出，回覆會出現在這裡', 'Sent. Replies will appear here'));
      if (r?.thread) load();
    } catch (e) {
      note.textContent = e?.code === 'RATE_LIMITED' ? T('今天傳了很多則，晚一點再試', 'That’s a lot for today; try again later') : T('沒傳出去，等一下再試', 'Not sent; try again soon');
    } finally {
      send.disabled = false;
    }
  });
  const body = [
    h('p', { class: 'q-contact-lede', text: T('有問題、想法或建議，直接寫給 Jay。回覆會出現在這裡，也會通知你。', 'Problems, ideas or questions go straight to Jay. Replies show up here, with a notice.') }),
    seg,
    replying,
    input,
    shotRow,
    h('p', { class: 'q-contact-hint', text: T('先截下畫面，再從相簿選（最多 3 張）。', 'Take a screenshot of the problem first, then pick it from your photos (up to 3).') }),
    h('div', { class: 'q-rows q-pass-group' }, [logRow]),
    send,
    note,
    h('p', { class: 'q-contact-mail' }, [h('span', { text: T('也可以寫信：', 'Or email: ') }), h('a', { href: `mailto:${HELLO}`, text: HELLO })]),
    past
  ];
  const sh = sheet({ title: T('聯絡 Orbit', 'Contact Orbit'), body, cls: 'q-contact' });
  load();
  return sh;
}
