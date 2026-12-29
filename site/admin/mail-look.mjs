// How Orbit's emails look: one renderer, so the mailbox's preview is the
// mail that's sent (Jay 2026-11-14: "use our domain to send email … presets
// or format so sending is easy and look fancy"; 12-09: "more customization …
// a lot and good, and plain text emails"). The Worker renders from the same
// fields before it sends (inbox.js `box-new`, `box-reply`, importing this
// file; here, not in the kit, as no app sends mail); the alert mails are
// `alertMail` (mail-alerts.js).
//
// Mail clients keep only the oldest HTML: tables, inline styles, no scripts,
// a picture by its https address. Every look is one 600 px column that
// shrinks on a phone, with a plain-text copy beside it; 純文字 (`text`) is
// the plain text alone, no HTML at all.
//
//   mailRender({ look, lang, accent, style, subject, eyebrow, headline, body, pic, when, where,
//                button, link, code, sign, pre, footer, from, quote, bare })
//     → { subject, html, text }   (html '' for the 純文字 look)
//   accent: a colour's id (MAIL_ACCENTS) or any '#rrggbb'.
//   style: { font, size, align, head, ground, corner, btn, mark, foot } (MAIL_STYLE), each
//     left out taken from the look, then the family's.
//   quote: { who, at, text }, the message a reply answers, quiet under the words.
//   bare: an ordinary mail, nothing of Orbit's (the 簡單 look from an address that isn't Orbit's: bareFrom).
//   body: plain words; a blank line starts a paragraph, "- " a point, "1. " a numbered one,
//   "## " a small heading, "> " a boxed note, "---" a line, **bold**, [words](https://…),
//   an https address a link, and a picture's address alone on a line the picture. In 更新
//   (digest) each "- 標題：說明" point is a card.

import { BRANDS, FAMILY } from '#kit/brand.mjs';
import { DOMAIN } from '#kit/domain.mjs';

const SITE = `https://orbit.${DOMAIN}`;
const LOGO = `${SITE}/app/icons/apple-touch-icon.png`;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang TC','Noto Sans TC','Microsoft JhengHei',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Songti TC','Noto Serif TC','PMingLiU',serif";
const ROUND = `ui-rounded,'SF Pro Rounded','Hiragino Maru Gothic ProN','Arial Rounded MT Bold',${FONT}`;
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Noto Sans Mono CJK TC',monospace";

// ---- Colours: one of Jay's own picking gets its ink and gradient worked out ----
const isHex = s => /^#[0-9a-f]{6}$/i.test(String(s || ''));
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hexOf = c => `#${c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const mixHex = (h, to, f) => {
  const a = rgbOf(h);
  const b = rgbOf(to);
  return hexOf(a.map((v, i) => v + (b[i] - v) * f));
};
const lum = h => {
  const [r, g, b] = rgbOf(h).map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// Words on a colour: white, or dark on a light one (a yellow of Jay's picking).
export const onColor = h => (lum(h) > 0.36 ? '#0f172a' : '#ffffff');

// The colours a mail can wear: Orbit's indigo, each app's own (kit/brand.mjs), a few more, or any.
export const MAIL_ACCENTS = [
  { id: 'orbit', zh: 'Orbit', en: 'Orbit', color: '#4f46e5', ink: '#3730a3', to: FAMILY.from },
  // (An app wearing Orbit's own colour, Law, is left out: two of one swatch.)
  ...Object.entries(BRANDS)
    .filter(([, b]) => b.color !== '#4f46e5')
    // (Class's own key is 'orbit': it goes by its slug, or it would wear Orbit's indigo.)
    .map(([id, b]) => ({ id: id === 'orbit' ? b.slug : id, zh: b.short, en: b.short, color: b.color, ink: b.ink, to: b.to, slug: b.slug })),
  { id: 'rose', zh: '玫瑰', en: 'Rose', color: '#e11d48', ink: '#9f1239', to: '#4c0519' },
  { id: 'night', zh: '夜色', en: 'Night', color: '#334155', ink: '#0f172a', to: '#020617' }
];
function ownAccent(h) {
  const color = h.toLowerCase();
  let ink = color;
  for (let i = 0; i < 14 && lum(ink) > 0.1; i++) ink = mixHex(ink, '#000000', 0.15);
  return { id: color, zh: '自訂', en: 'Custom', color, ink, to: mixHex(color, '#000000', 0.45) };
}
export const accentOf = id => (isHex(id) ? ownAccent(id) : MAIL_ACCENTS.find(a => a.id === id) || MAIL_ACCENTS[0]);
const accentId = id => (isHex(id) ? String(id).toLowerCase() : MAIL_ACCENTS.some(a => a.id === id) ? id : 'orbit');

// What Jay can change on a look, a few choices each; a choice left out is the look's own (`def`), then the family's.
export const MAIL_STYLE = {
  font: { zh: '字體', opts: { sans: '現代', serif: '典雅', round: '圓潤', mono: '打字機' } },
  size: { zh: '字級', opts: { s: '小', m: '中', l: '大' } },
  align: { zh: '對齊', opts: { left: '靠左', center: '置中' } },
  head: { zh: '橫幅', opts: { grad: '漸層', solid: '純色', soft: '淡色', line: '細線' } },
  ground: { zh: '底色', opts: { gray: '淺灰', white: '白', warm: '米色', tint: '淡彩', dark: '深色' } },
  corner: { zh: '圓角', opts: { round: '圓', soft: '微圓', square: '方' } },
  btn: { zh: '按鈕', opts: { pill: '膠囊', box: '方塊', outline: '外框', link: '文字' } },
  mark: { zh: '標誌', opts: { orbit: 'Orbit', app: '顏色的 App', none: '不放' } },
  foot: { zh: '頁尾', opts: { on: '顯示', off: '不放' } }
};
const STYLE_DEF = { font: 'sans', size: 'm', align: 'left', head: 'grad', ground: 'gray', corner: 'round', btn: 'pill', mark: 'orbit', foot: 'on' };
export function styleClean(s) {
  const out = {};
  for (const [k, v] of Object.entries(s && typeof s === 'object' ? s : {})) if (Object.hasOwn(MAIL_STYLE, k) && Object.hasOwn(MAIL_STYLE[k].opts, v)) out[k] = v;
  return out;
}
export const styleOf = (look, s) => ({ ...STYLE_DEF, ...(MAIL_LOOKS[look]?.def || {}), ...styleClean(s) });
// The knobs a look has (純文字 none; 橫幅 only where there's a banner).
export const styleKeys = look => (look === 'text' ? [] : Object.keys(MAIL_STYLE).filter(k => k !== 'head' || MAIL_LOOKS[look]?.band));

// The looks: what each is for, the fields it shows, its own style, and words to start from.
const APP = `${SITE}/app/`;
export const MAIL_LOOKS = {
  // (Jay 12-09: "give me option to send regular plain text emails".)
  text: {
    zh: '純文字',
    en: 'Plain text',
    about: { zh: '只有文字，沒有任何格式，和手機寫的信一樣', en: 'Words only, no formatting, like a mail from a phone' },
    fields: ['body', 'sign'],
    sample: {
      zh: { subject: '明天的會改到三點', body: '嗨，\n\n明天下午的會改到三點，地點一樣。\n\n有問題再跟我說。', sign: 'Jay' },
      en: { subject: 'Tomorrow’s meeting moved to 3', body: 'Hi,\n\nTomorrow’s meeting moved to 3 pm, same place.\n\nLet me know if that doesn’t work.', sign: 'Jay' }
    }
  },
  // (Jay 12-08: a reply should be able to look like an ordinary mail: words, a name, a small mark.)
  plain: {
    zh: '簡單',
    en: 'Simple',
    about: { zh: '像一般的信：文字和署名，沒有橫幅', en: 'Like an ordinary email: words and a name, no banner' },
    fields: ['body', 'pic', 'sign'],
    def: { ground: 'white' },
    sample: {
      zh: { subject: '謝謝你的來信', body: '嗨，\n\n謝謝你寫信給我。你說的我都看過了，有需要再直接回這封信。', sign: 'Jay' },
      en: { subject: 'Thanks for writing', body: 'Hi,\n\nThanks for writing. I’ve read it all; just reply to this mail if there’s anything else.', sign: 'Jay' }
    }
  },
  note: {
    zh: '短信',
    en: 'Personal note',
    about: { zh: '像一封親手寫的信，沒有橫幅', en: 'Like a handwritten letter, no banner' },
    fields: ['headline', 'body', 'pic', 'sign'],
    def: { font: 'serif' },
    sample: {
      zh: { subject: '謝謝你試用 Orbit', headline: '嗨，', body: '謝謝你這幾天幫我試 Orbit。你回報的問題我都修好了，有空再打開看看。\n\n有任何想法，直接回這封信就好。', sign: 'Jay' },
      en: { subject: 'Thanks for trying Orbit', headline: 'Hi,', body: 'Thank you for testing Orbit these past few days. Everything you reported is fixed, so have another look when you can.\n\nAny thoughts, just reply to this mail.', sign: 'Jay' }
    }
  },
  announce: {
    zh: '公告',
    en: 'Announcement',
    about: { zh: '大標題的彩色橫幅，一顆按鈕', en: 'A bold coloured banner and one button' },
    fields: ['eyebrow', 'headline', 'body', 'pic', 'button'],
    band: true,
    sample: {
      zh: { subject: 'Orbit 有新功能了', headline: '一個 App，所有 Orbit', body: '從今天起，所有 Orbit App 都在同一個 App 裡：一次登入，下面的分頁就能切換。\n\n- 行程和計時會跟著你換 App\n- 每個 App 都記得你停在哪裡\n\n加到主畫面，就像一般的 App。', button: '打開 Orbit', link: APP },
      en: { subject: 'Something new in Orbit', headline: 'Every Orbit app, in one', body: 'From today every Orbit app lives in one app: sign in once and switch with the tabs at the bottom.\n\n- Trips and timers follow you between apps\n- Each app remembers where you left it\n\nAdd it to your home screen like any app.', button: 'Open Orbit', link: APP }
    }
  },
  digest: {
    zh: '更新',
    en: 'Update digest',
    about: { zh: '這陣子的更新，一則一張卡片', en: 'Recent changes, one card each' },
    fields: ['eyebrow', 'headline', 'body', 'pic', 'button'],
    band: true,
    sample: {
      zh: { subject: 'Orbit 這週的更新', headline: '這週的 Orbit', body: '這週改了這些：\n\n- Transit：公車到站更準，誤點直接標出來\n- Weather：接下來兩小時的雨，幾點下、幾點停\n- News：同一則新聞，各家怎麼報一眼看懂', button: '看看新的 Orbit', link: APP },
      en: { subject: 'Orbit this week', headline: 'This week in Orbit', body: 'What changed this week:\n\n- Transit: bus arrivals are closer, delays marked\n- Weather: the next two hours of rain, when it starts and stops\n- News: one story as every outlet tells it', button: 'See what’s new', link: APP }
    }
  },
  news: {
    zh: '電子報',
    en: 'Newsletter',
    about: { zh: '像雜誌的一期：小標分段、引言框、圖片', en: 'Like an issue of a magazine: sections, a boxed note, pictures' },
    fields: ['eyebrow', 'headline', 'body', 'pic', 'button', 'sign'],
    sample: {
      zh: { subject: 'Orbit 電子報 · 12 月', eyebrow: '電子報 · 12 月', headline: '這個月的 Orbit', body: '這個月 Orbit 多了不少東西，挑三件最常用的說。\n\n## 公車更準了\nTransit 的到站時間改用公車的即時位置算，誤點會直接標出來。\n\n## 下雨前先知道\nWeather 會說接下來兩小時的雨幾點開始、幾點停。\n\n> 小提醒：把 Orbit 加到主畫面，用起來就像一般的 App。\n\n---\n\n有想法就直接回這封信，我都會看。', button: '打開 Orbit', link: APP, sign: 'Jay' },
      en: { subject: 'Orbit newsletter · December', eyebrow: 'Newsletter · December', headline: 'Orbit this month', body: 'Plenty arrived in Orbit this month; here are the three you’ll use most.\n\n## Buses, closer\nTransit now times arrivals from each bus’s live position, and marks delays.\n\n## Rain, before it starts\nWeather tells you when the next two hours of rain start and stop.\n\n> Tip: add Orbit to your home screen and it works like any app.\n\n---\n\nAny thoughts, just reply; I read every one.', button: 'Open Orbit', link: APP, sign: 'Jay' }
    }
  },
  event: {
    zh: '活動',
    en: 'Event',
    about: { zh: '時間、地點一眼看到，一顆報名按鈕', en: 'When and where at a glance, one button to join' },
    fields: ['eyebrow', 'headline', 'when', 'where', 'body', 'pic', 'button'],
    band: true,
    sample: {
      zh: { subject: '邀請你來 Orbit 見面會', headline: 'Orbit 見面會', when: '12 月 20 日（六）下午 2:00', where: '台北，地點報名後通知', body: '想聊聊 Orbit、提點子，或只是來喝杯咖啡都歡迎。\n\n- 現場示範新功能\n- 有問題可以直接問 Jay', button: '我要參加', link: APP },
      en: { subject: 'Come to the Orbit meet-up', headline: 'Orbit meet-up', when: 'Sat 20 Dec, 2:00 pm', where: 'Taipei, place sent when you sign up', body: 'Come talk about Orbit, bring ideas, or just have a coffee.\n\n- New features shown live\n- Ask Jay anything', button: 'I’ll come', link: APP }
    }
  },
  alert: {
    zh: '提醒',
    en: 'Notice',
    about: { zh: '重要的事放在醒目的框裡：暫停、變更、到期', en: 'The important thing in a box that stands out: a pause, a change, a date' },
    fields: ['eyebrow', 'headline', 'body', 'button', 'sign'],
    sample: {
      zh: { subject: '12 月 15 日凌晨 Orbit 暫停一小時', headline: '12 月 15 日凌晨 Orbit 暫停一小時', body: '為了更新伺服器，**12 月 15 日凌晨 2:00 到 3:00** Orbit 會暫停服務。\n\n- 這段時間打不開 App\n- 你的資料不會受影響\n\n造成不便，請見諒。', sign: 'Orbit' },
      en: { subject: 'Orbit pauses for an hour on 15 Dec', headline: 'Orbit pauses for an hour on 15 Dec', body: 'To update the servers, Orbit pauses **from 2:00 to 3:00 am on 15 December**.\n\n- The apps won’t open meanwhile\n- Your data isn’t touched\n\nSorry for the trouble.', sign: 'Orbit' }
    }
  },
  invite: {
    zh: '邀請',
    en: 'Invitation',
    about: { zh: '邀請加入，附 Orbit Pass', en: 'An invitation, with an Orbit Pass' },
    fields: ['eyebrow', 'headline', 'body', 'pic', 'code', 'button'],
    band: true,
    sample: {
      zh: { subject: '邀請你加入 Orbit', headline: '邀請你加入 Orbit', body: '公車、天氣、課表、記帳、新聞，每天用得到的 App 都在這裡，一組通行碼全部通用。', code: '', button: '開始使用', link: APP },
      en: { subject: 'You’re invited to Orbit', headline: 'You’re invited to Orbit', body: 'Buses, weather, classes, money and news: the apps you use every day, one pass for all of them.', code: '', button: 'Get started', link: APP }
    }
  },
  thanks: {
    zh: '感謝',
    en: 'Thank you',
    about: { zh: '置中的大字，溫暖的底色', en: 'Big centred words on a warm card' },
    fields: ['headline', 'body', 'pic', 'sign'],
    band: true,
    def: { align: 'center' },
    sample: {
      zh: { subject: '謝謝你', headline: '謝謝你！', body: '因為有你的回饋，Orbit 每天都變得更好一點。', sign: 'Jay 與 Orbit' },
      en: { subject: 'Thank you', headline: 'Thank you!', body: 'Your feedback makes Orbit a little better every day.', sign: 'Jay and Orbit' }
    }
  }
};

const WORDS = {
  zh: { wrote: (at, who) => `${at}，${who} 寫道：`, sent: `寄自 ${DOMAIN}`, why: '你會收到這封信，是因為寄件人把你的信箱加進了收件人。', pass: '你的 Orbit Pass', alerts: 'Orbit 管理警示', open: '打開管理面板', allOk: '全部恢復正常', fixed: '已恢復', still: '還沒好', settings: '在管理面板 › 設定 › 警示信 可以關掉或改信箱。', when: '時間', where: '地點', map: '看地圖', join: '打開連結', kind: { announce: '公告', digest: '更新', news: '電子報', event: '活動', alert: '重要通知', invite: '邀請' } },
  en: { wrote: (at, who) => `On ${at}, ${who} wrote:`, sent: `Sent from ${DOMAIN}`, why: 'You got this because the sender added your address.', pass: 'Your Orbit Pass', alerts: 'Orbit admin alerts', open: 'Open the admin panel', allOk: 'All clear', fixed: 'Recovered', still: 'Still on', settings: 'Turn these off or change the address in admin › 設定 › 警示信.', when: 'When', where: 'Where', map: 'Map', join: 'Open the link', kind: { announce: 'Announcement', digest: 'Update', news: 'Newsletter', event: 'Event', alert: 'Notice', invite: 'Invitation' } }
};

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LINK = /\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|https:\/\/[^\s<]+[^\s<.,，。)）]/g;
// A line's own markup, escaped first: **bold**, [words](https://…) and https links.
function inline(s, color) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(LINK, (all, label, u) => `<a href="${u || all}" style="color:${color};text-decoration:underline">${label || all}</a>`);
}
// Plain words → blocks: [{ p: [lines] } | { list } | { ol } | { h } | { quote: [lines] } | { hr } | { img, alt }].
export function blocksOf(body) {
  const out = [];
  for (const chunk of String(body || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map(l => l.trimEnd()).filter(l => l.trim());
    let cur = null;
    const flush = () => (cur && out.push(cur), (cur = null));
    const add = (kind, v) => {
      if (!cur || !(kind in cur)) (flush(), (cur = { [kind]: [] }));
      cur[kind].push(v);
    };
    for (const l of lines) {
      const t = l.trim();
      let m;
      if (/^(-{3,}|\*{3,}|_{3,}|—{2,})$/.test(t)) (flush(), out.push({ hr: true }));
      else if ((m = /^#{1,3}\s+(.+)$/.exec(t))) (flush(), out.push({ h: m[1] }));
      else if ((m = /^!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)$/.exec(t) || /^()(https:\/\/\S+\.(?:png|jpe?g|gif|webp)(?:\?\S*)?)$/i.exec(t))) (flush(), out.push({ img: m[2], alt: m[1] }));
      else if ((m = /^>\s?(.*)$/.exec(t))) add('quote', m[1]);
      else if ((m = /^[-•・*]\s+(.*)$/.exec(t))) add('list', m[1]);
      else if ((m = /^\d{1,2}(?:[.)]\s+|[、）]\s*)(.+)$/.exec(t))) add('ol', m[1]);
      else add('p', t);
    }
    flush();
  }
  return out;
}
// A digest point's title and words ("標題：說明", "Title: words").
const splitItem = s => {
  const m = /^(.{1,40}?)[：:]\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : ['', s];
};

const P = (html, style = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;${style}">${html}</p>`;
const picHtml = (src, alt = '', gap = 22) => `<img src="${esc(src)}" alt="${esc(alt)}" width="100%" style="display:block;width:100%;max-width:100%;height:auto;border:0;border-radius:14px;margin:0 0 ${gap}px">`;
function bodyHtml(blocks, a, { look, font = FONT, size = 16, color = '#1f2937', align = 'left' } = {}) {
  const ta = align === 'center' ? 'text-align:center;' : '';
  const tint = mixHex(a.color, '#ffffff', 0.9);
  return blocks
    .map((b, i) => {
      if (b.p) return P(b.p.map(l => inline(l, a.ink)).join('<br>'), `font-family:${font};font-size:${size}px;color:${color};${ta}`);
      if (b.h)
        return align === 'center'
          ? `<h2 style="margin:26px 0 10px;font:800 ${size + 4}px/1.35 ${font};color:#0f172a;text-align:center">${inline(b.h, a.ink)}</h2>`
          : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 12px"><tr><td width="4" style="background:${a.color};border-radius:2px"></td><td style="padding-left:12px;font:800 ${size + 4}px/1.35 ${font};color:#0f172a">${inline(b.h, a.ink)}</td></tr></table>`;
      if (b.hr) return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 26px"><tr><td style="height:1px;line-height:1px;font-size:1px;background:#e5e7eb">&nbsp;</td></tr></table>`;
      if (b.img) return picHtml(b.img, b.alt, 20);
      if (b.quote)
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate"><tr><td width="4" style="background:${a.color};border-radius:4px 0 0 4px"></td><td bgcolor="${tint}" style="padding:14px 18px;background:${tint};border-radius:0 14px 14px 0;font-family:${font};font-size:${size}px;line-height:1.65;color:#1f2937;${ta}">${b.quote.map(l => inline(l, a.ink)).join('<br>')}</td></tr></table>`;
      const items = b.list || b.ol;
      if (look === 'digest')
        return (
          items
            .map((it, n) => {
              const [t, w] = splitItem(it);
              return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;border-collapse:separate"><tr><td width="36" valign="top" style="padding:14px 0 14px 14px;background:#f6f7fb;border-radius:14px 0 0 14px"><div style="width:26px;height:26px;border-radius:13px;background:${a.color};color:${onColor(a.color)};font:700 13px/26px ${FONT};text-align:center">${n + 1}</div></td><td style="padding:14px 16px 14px 12px;background:#f6f7fb;border-radius:0 14px 14px 0;font-family:${font};font-size:${size - 1}px;line-height:1.6;color:#1f2937">${t ? `<strong style="color:#0f172a">${inline(t, a.ink)}</strong><br>` : ''}${inline(w, a.ink)}</td></tr></table>`;
            })
            .join('') + (i < blocks.length - 1 ? '<div style="height:6px"></div>' : '')
        );
      const mark = n => (b.ol ? `<td valign="top" style="padding:0 10px 8px 2px;font:700 ${size}px/1.7 ${font};color:${a.ink}">${n + 1}.</td>` : `<td valign="top" style="padding:0 10px 8px 2px"><div style="width:7px;height:7px;border-radius:4px;background:${a.color};margin-top:${Math.round(size * 0.62)}px"></div></td>`);
      return `<table role="presentation" cellpadding="0" cellspacing="0" ${align === 'center' ? 'align="center" ' : ''}style="margin:0 ${align === 'center' ? 'auto' : '0'} 16px">${items.map((it, n) => `<tr>${mark(n)}<td style="padding:0 0 8px;font-family:${font};font-size:${size}px;line-height:1.7;color:${color};text-align:left">${inline(it, a.ink)}</td></tr>`).join('')}</table>`;
    })
    .join('');
}
// The button: a capsule (Orbit's), a square-cornered one, an outline, or a plain link.
const button = (label, link, a, center = false, kind = 'pill', font = FONT) => {
  if (!label || !/^https:\/\//.test(link || '')) return '';
  if (kind === 'link') return `<p style="margin:8px 0 6px;${center ? 'text-align:center' : ''}"><a href="${esc(link)}" style="font:700 16px/1.4 ${font};color:${a.ink};text-decoration:none">${esc(label)} →</a></p>`;
  const r = kind === 'box' ? '10px' : '999px';
  const td = kind === 'outline' ? `<td style="border-radius:${r};border:2px solid ${a.ink}">` : `<td style="border-radius:${r};background:${a.ink}" bgcolor="${a.ink}">`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" ${center ? 'align="center" ' : ''}style="margin:8px ${center ? 'auto' : '0'} 6px"><tr>${td}<a href="${esc(link)}" style="display:inline-block;padding:${kind === 'outline' ? '11px 24px' : '13px 26px'};font:600 15px/1 ${font};color:${kind === 'outline' ? a.ink : '#ffffff'};text-decoration:none;border-radius:${r}">${esc(label)} →</a></td></tr></table>`;
};
const ORBIT_MARK = { src: LOGO, name: 'Orbit' };
const brandRow = (color = '#ffffff', m = ORBIT_MARK, font = FONT) =>
  m ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px"><img src="${m.src}" width="32" height="32" alt="" style="display:block;border:0;border-radius:9px"></td><td style="font:700 17px/1 ${font};letter-spacing:.2px;color:${color}">${esc(m.name)}</td></tr></table>` : '';
// The page around a look: the ground, the card, the footer.
function frame({ lang, preheader, inner, foot, ground = '#eef0f7', card = 'background:#ffffff;border-radius:22px;overflow:hidden;border:1px solid #e3e6f0', footColor = '#8a90a6' }) {
  return `<!doctype html><html lang="${lang === 'en' ? 'en' : 'zh-Hant'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title></title><style>@media (max-width:620px){.q-pad{padding-left:22px!important;padding-right:22px!important}.q-h1{font-size:26px!important}}a{color:inherit}</style></head><body style="margin:0;padding:0;background:${ground};-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${ground}" style="background:${ground}"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;${card}">${inner}</table>${foot ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td align="center" style="padding:18px 20px 6px;font:12px/1.6 ${FONT};color:${footColor}">${foot}</td></tr></table>` : ''}</td></tr></table></body></html>`;
}
// A banner: a gradient, a flat colour, a pale tint, or white under a thin line of the colour.
function band(a, html, pad = '30px 36px 34px', head = 'grad') {
  const bg = head === 'soft' ? mixHex(a.color, '#ffffff', 0.86) : head === 'line' ? '#ffffff' : a.color;
  const css = head === 'grad' ? `background:${a.color};background-image:linear-gradient(135deg,${a.color} 0%,${a.to} 100%)` : head === 'line' ? `background:#ffffff;border-top:6px solid ${a.color};border-bottom:1px solid #eef0f4` : `background:${bg}`;
  return `<tr><td class="q-pad" bgcolor="${bg}" style="padding:${pad};${css}">${html}</td></tr>`;
}
// The words' colours on a banner.
function headInk(a, head) {
  if (head === 'soft' || head === 'line') return { text: '#0f172a', sub: a.ink };
  return onColor(head === 'grad' ? mixHex(a.color, a.to, 0.3) : a.color) === '#ffffff' ? { text: '#ffffff', sub: 'rgba(255,255,255,.78)' } : { text: '#0f172a', sub: 'rgba(15,23,42,.66)' };
}
const cell = (html, pad = '30px 36px 28px') => `<tr><td class="q-pad" style="padding:${pad}">${html}</td></tr>`;
const eyebrow = (s, color, font = FONT, extra = '') => `<div style="font:700 12px/1.2 ${font};letter-spacing:1.6px;text-transform:uppercase;color:${color};margin:0 0 12px;${extra}">${esc(s)}</div>`;
const h1 = (s, color, extra = '', font = FONT, size = 30) => `<h1 class="q-h1" style="margin:0;font:800 ${size}px/1.25 ${font};letter-spacing:-.3px;color:${color};${extra}">${esc(s)}</h1>`;

// Plain words of the same mail (every client shows one or the other).
function textOf({ headline, info = [], blocks, button: label, link, code, sign, foot, quote }) {
  const out = [];
  if (headline) out.push(headline, '');
  if (info.length) out.push(...info.map(([k, v]) => `${k}：${v}`), '');
  for (const b of blocks) {
    if (b.p) out.push(...b.p, '');
    else if (b.list) out.push(...b.list.map(i => `• ${i}`), '');
    else if (b.ol) out.push(...b.ol.map((i, n) => `${n + 1}. ${i}`), '');
    else if (b.h) out.push(`【${b.h}】`);
    else if (b.quote) out.push(...b.quote.map(l => `｜${l}`), '');
    else if (b.hr) out.push('────────', '');
    else if (b.img) out.push(b.alt ? `${b.alt}：${b.img}` : b.img, '');
  }
  if (code) out.push(code, '');
  if (label && link) out.push(`${label}: ${link}`, '');
  if (sign) out.push(`— ${sign}`, '');
  if (quote) out.push(quote.head, ...quote.lines.map(l => `> ${l}`), '');
  if (foot) out.push('--', foot);
  return out
    .join('\n')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .trimEnd();
}
// The 純文字 look in the mailbox's preview: the words as a mail app shows them.
export const textView = text => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:22px;background:#ffffff;color:#1f2937;font:16px/1.6 ${FONT};white-space:pre-wrap;overflow-wrap:anywhere">${esc(text)}</body></html>`;

export function mailRender(input = {}) {
  const look = MAIL_LOOKS[input.look] ? input.look : 'announce';
  const lang = input.lang === 'en' ? 'en' : 'zh';
  const W = WORDS[lang];
  const a = accentOf(input.accent);
  const has = k => MAIL_LOOKS[look].fields.includes(k);
  const val = (k, n = 200) => (has(k) ? String(input[k] || '').trim().slice(0, n) : '');
  const headline = val('headline');
  const blocks = blocksOf(input.body);
  const sign = val('sign', 60);
  const code = val('code', 40);
  const subject = String(input.subject || headline || MAIL_LOOKS[look][lang]).trim().slice(0, 200);
  const q = input.quote?.text ? { head: W.wrote(String(input.quote.at || ''), String(input.quote.who || '')), lines: String(input.quote.text).replace(/\r/g, '').split('\n').slice(0, 40) } : null;
  // 純文字: the words as typed, the name under them, what it answers quoted. No HTML.
  if (look === 'text') {
    const text = [String(input.body || '').replace(/\r/g, '').trim(), sign, q ? [q.head, ...q.lines.map(l => `> ${l}`)].join('\n') : ''].filter(Boolean).join('\n\n');
    return { subject, html: '', text };
  }
  const bare = look === 'plain' && input.bare === true;
  const S = styleOf(look, input.style);
  if (bare) Object.assign(S, { mark: 'none', foot: 'off' });
  const font = { sans: FONT, serif: SERIF, round: ROUND, mono: MONO }[S.font];
  const size = { s: 15, m: 16, l: 18 }[S.size];
  const hsize = { s: 26, m: 30, l: 34 }[S.size];
  const center = S.align === 'center' || look === 'thanks';
  const ta = center ? 'text-align:center;' : '';
  const T = { look, font, size, align: center ? 'center' : 'left' };
  const tint = mixHex(a.color, '#ffffff', 0.9);
  const mark = S.mark === 'none' ? null : S.mark === 'app' && a.slug ? { src: `${SITE}/${a.slug}/icons/apple-touch-icon.png`, name: `Orbit ${a.zh}` } : ORBIT_MARK;
  const markAt = (color, gap = 30) => (mark ? `${center ? `<div align="center">${brandRow(color, mark, font)}</div>` : brandRow(color, mark, font)}<div style="height:${gap}px"></div>` : '');
  const picUrl = val('pic', 500);
  const pic = /^https:\/\/\S+$/.test(picUrl) ? picHtml(picUrl) : '';
  const eb = val('eyebrow', 60) || W.kind[look] || '';
  const btn = has('button') ? button(input.button, input.link, a, center || look === 'invite', S.btn, font) : '';
  const signHtml = sign ? `<p style="margin:22px 0 0;font:600 ${size}px/1.4 ${font};color:#0f172a;${ta}">${esc(sign)}</p>` : '';
  const when = val('when', 80);
  const where = val('where', 120);
  const info = [when && [W.when, when], where && [W.where, where]].filter(Boolean);
  const hi = headInk(a, S.head);
  const top = (pad = '30px 36px 34px') => band(a, `${markAt(hi.text)}${eyebrow(eb, hi.sub, font, ta)}${h1(headline || subject, hi.text, ta, font, hsize)}`, pad, S.head);
  let inner;
  if (look === 'plain') {
    const small = mark ? `<div style="height:26px"></div><table role="presentation" cellpadding="0" cellspacing="0" ${center ? 'align="center" ' : ''}><tr><td style="padding-right:8px"><img src="${mark.src}" width="20" height="20" alt="" style="display:block;border:0;border-radius:6px"></td><td style="font:600 13px/1 ${FONT};color:#64748b">${esc(mark.name)} · ${DOMAIN}</td></tr></table>` : '';
    inner = cell(`${pic}${bodyHtml(blocks, a, T)}${signHtml}${small}`, S.ground === 'white' ? '8px 24px 24px' : '30px 34px 28px');
  } else if (look === 'note') {
    inner =
      `<tr><td style="height:5px;background:${a.color};background-image:linear-gradient(90deg,${a.color},${a.to})"></td></tr>` +
      cell(`${markAt('#0f172a', 26)}${pic}${headline ? P(esc(headline), `font-family:${font};font-size:${size + 3}px;color:#0f172a;${ta}`) : ''}${bodyHtml(blocks, a, { ...T, color: '#27303f' })}${sign ? `<p style="margin:26px 0 0;font:italic ${size + 4}px/1.4 ${font};color:${a.ink};${ta}">— ${esc(sign)}</p>` : ''}`, '30px 40px 36px');
  } else if (look === 'thanks') {
    const warm = mixHex(a.color, '#fff7ed', 0.9);
    inner =
      band(a, mark ? `<div align="center">${brandRow(hi.text, mark, font)}</div>` : '', mark ? '22px 36px' : '8px 36px', S.head) +
      cell(`${pic}<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${warm}" style="padding:30px 24px;background:${warm};border-radius:18px"><div style="font:400 44px/1 ${FONT};color:${a.color};margin:0 0 10px">♥</div>${h1(headline, '#0f172a', 'text-align:center', font, hsize)}<div style="height:14px"></div>${bodyHtml(blocks, a, T)}${sign ? `<p style="margin:6px 0 0;font:600 ${size - 1}px/1.4 ${font};color:${a.ink};text-align:center">— ${esc(sign)}</p>` : ''}</td></tr></table>`);
  } else if (look === 'news') {
    inner =
      `<tr><td style="height:6px;background:${a.color}"></td></tr>` +
      cell(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${brandRow('#0f172a', mark, font)}</td><td align="right" style="font:700 12px/1.3 ${font};letter-spacing:1.2px;color:${a.ink}">${esc(eb)}</td></tr></table>`, '22px 36px 0') +
      cell(`${h1(headline || subject, '#0f172a', ta, font, hsize + 2)}<div style="height:3px;width:56px;background:${a.color};margin:18px ${center ? 'auto' : '0'} 24px;border-radius:2px;font-size:1px;line-height:3px">&nbsp;</div>${pic}${bodyHtml(blocks, a, T)}${btn}${signHtml}`, '24px 36px 32px');
  } else if (look === 'alert') {
    const box = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-collapse:separate"><tr><td width="6" style="background:${a.color};border-radius:14px 0 0 14px"></td><td bgcolor="${tint}" style="padding:20px 22px;background:${tint};border-radius:0 14px 14px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="top" style="padding-right:14px"><div style="width:34px;height:34px;border-radius:17px;background:${a.color};color:${onColor(a.color)};font:800 20px/34px ${FONT};text-align:center">!</div></td><td>${eyebrow(eb, a.ink, font)}${h1(headline || subject, '#0f172a', 'font-size:' + (hsize - 6) + 'px', font, hsize - 6)}</td></tr></table></td></tr></table>`;
    inner = cell(`${markAt('#0f172a', 22)}${box}${bodyHtml(blocks, a, T)}${btn}${signHtml}`, '28px 36px 30px');
  } else {
    const codeBox = code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px"><tr><td align="center" style="padding:18px;border:2px dashed ${a.color};border-radius:16px;background:#f8f9ff"><div style="font:600 12px/1 ${FONT};letter-spacing:1px;color:#6b7280;margin:0 0 10px">${esc(W.pass)}</div><div style="font:700 26px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:3px;color:#0f172a">${esc(code)}</div></td></tr></table>` : '';
    const row = (k, v, extra, last) => `<tr><td style="padding:14px 0;${last ? '' : 'border-bottom:1px solid rgba(15,23,42,.08)'}"><div style="font:700 11px/1 ${FONT};letter-spacing:1.4px;color:${a.ink};margin:0 0 7px">${esc(k)}</div><div style="font:700 ${size + 2}px/1.45 ${font};color:#0f172a">${esc(v)}</div>${extra}</td></tr>`;
    const whereLink = !where ? '' : /^https:\/\//.test(where) ? `<a href="${esc(where)}" style="font:600 13px/2.2 ${FONT};color:${a.ink};text-decoration:none">${esc(W.join)} →</a>` : /\d|路|街|號|站|館|樓|區|Road|Rd|St\b|Ave/.test(where) ? `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(where)}" style="font:600 13px/2.2 ${FONT};color:${a.ink};text-decoration:none">${esc(W.map)} →</a>` : '';
    const card = info.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-collapse:separate"><tr><td bgcolor="${tint}" style="padding:4px 20px;background:${tint};border-radius:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${[when && row(W.when, when, '', !where), where && row(W.where, where, whereLink, true)].filter(Boolean).join('')}</table></td></tr></table>` : '';
    inner = top() + cell(`${pic}${card}${bodyHtml(blocks, a, T)}${look === 'invite' ? codeBox : ''}${btn}`);
  }
  const quoteRow = q ? cell(`<div style="border-left:3px solid #e2e8f0;padding:2px 0 2px 14px;font:14px/1.6 ${FONT};color:#64748b"><div style="margin:0 0 6px">${esc(q.head)}</div>${q.lines.map(esc).join('<br>')}</div>`, look === 'plain' ? '0 24px 24px' : '0 36px 30px') : '';
  const footer = has('body') && S.foot === 'on' ? String(input.footer || '').trim().slice(0, 300) : '';
  const footHtml = S.foot === 'off' ? '' : footer ? inline(footer, '#8a90a6') : esc(`${W.sent} · ${W.why}`);
  const footText = S.foot === 'off' ? '' : footer || `${W.sent} · ${W.why}`;
  const R = { round: 22, soft: 12, square: 0 }[S.corner];
  const ground = { gray: '#eef0f7', white: '#ffffff', warm: '#f6f1e8', tint: mixHex(a.color, '#ffffff', 0.9), dark: '#0b1120' }[S.ground];
  const card = look === 'plain' && S.ground === 'white' ? 'background:#ffffff' : `background:#ffffff;border-radius:${R}px;overflow:hidden;${S.ground === 'dark' ? '' : 'border:1px solid #e3e6f0'}`;
  const first = blocks.find(b => b.p)?.p.join(' ') || '';
  return {
    subject,
    html: frame({ lang, preheader: String(input.pre || '').trim().slice(0, 150) || first.slice(0, 120), inner: inner + quoteRow, foot: footHtml, ground, card, footColor: S.ground === 'dark' ? '#94a3b8' : '#8a90a6' }),
    text: textOf({ headline: look === 'plain' ? '' : headline, info, blocks, button: btn ? input.button : '', link: input.link, code: look === 'invite' ? code : '', sign, foot: footText, quote: q })
  };
}

// ---- Jay's own templates (the mailbox's 範本), kept with the mail settings (mail.js) ----
const TPL_KEYS = { look: 20, accent: 20, lang: 4, name: 60, from: 40, subject: 200, eyebrow: 60, headline: 120, body: 8000, pic: 500, when: 80, where: 120, code: 40, button: 40, link: 500, sign: 60, pre: 150, footer: 300 };
export const TPL_MAX = 30;
export function tplsOf(list) {
  return (Array.isArray(list) ? list : [])
    .slice(0, TPL_MAX)
    .map(t => ({
      id: String(t?.id || '').replace(/[^\w-]/g, '').slice(0, 24),
      name: String(t?.name || '').trim().slice(0, 40),
      at: Number(t?.at) || 0,
      f: { ...Object.fromEntries(Object.entries(TPL_KEYS).filter(([k]) => typeof t?.f?.[k] === 'string').map(([k, n]) => [k, t.f[k].slice(0, n)])), style: styleClean(t?.f?.style) }
    }))
    .filter(t => t.id && t.name);
}

// ---- The mailbox's answers (inbox.js `box-reply`; site/mail/ previews the same) ----
// Plain words split from what they quote ("> ", "… 寫道：", "On … wrote:"): [own, quoted].
export function splitQuote(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const at = lines.findIndex((l, i) => i > 0 && (/^\s*>/.test(l) || /^(On .{4,200} wrote:|.{0,120}(寫道|写道)[：:]|-{2,}\s*(Original Message|原始郵件|轉寄的訊息))\s*$/i.test(l.trim())));
  return at < 0 ? [String(text || ''), ''] : [lines.slice(0, at).join('\n').trimEnd(), lines.slice(at).join('\n')];
}
// A mail from a personal address in the 簡單 look is an ordinary mail: no Orbit mark, no footer.
export const bareFrom = (look, box) => look === 'plain' && !box?.orbit;
// A reply's look: one of the looks, a colour (any), a name under it, its style.
export function replyLook(r = {}) {
  return { look: MAIL_LOOKS[r?.look] ? r.look : 'plain', accent: accentId(r?.accent), sign: String(r?.sign ?? 'Jay').trim().slice(0, 60), style: styleClean(r?.style) };
}
// A mail answer as mailRender takes it: the look chosen for it (else Jay's default), his
// words, the subject as Re:, and the message it answers quoted under it. The mailbox's
// preview renders the same (site/mail/), so what Jay sees is what goes.
export function replyMail(t, body = {}, set = {}) {
  const r = replyLook({ ...(set.reply || {}), ...Object.fromEntries(['look', 'accent', 'sign'].filter(k => typeof body[k] === 'string').map(k => [k, body[k]])), ...(body.style && typeof body.style === 'object' ? { style: body.style } : {}) });
  const last = [...(t.msgs || [])].reverse().find(x => x.by === 'them');
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const at = last ? new Date(last.at).toLocaleString(lang === 'en' ? 'en' : 'zh-TW', { timeZone: 'Asia/Taipei', hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return {
    ...r,
    lang,
    subject: /^re\s*:/i.test(t.subject || '') ? t.subject : `Re: ${t.subject || ''}`.trim(),
    body: String(body.text || '').slice(0, 20_000),
    ...(last && t.ch === 'mail' ? { quote: { who: t.who?.name || t.who?.addr || '', at, text: splitQuote(last.text)[0].slice(0, 4000) } } : {})
  };
}

// ---- The admin panel's alerts (mail-alerts.js) ----
const TONE = { bad: { dot: '#dc2626', bg: '#fef2f2', zh: '要處理', en: 'Needs you' }, warn: { dot: '#d97706', bg: '#fffbeb', zh: '注意', en: 'Heads-up' }, ok: { dot: '#16a34a', bg: '#f0fdf4', zh: '已恢復', en: 'Recovered' } };
// issues: [{ tone: 'bad'|'warn', title, detail, go, again }], fixed: [{ title }].
export function alertMail({ issues = [], fixed = [], admin = `${SITE}/admin/`, lang = 'zh', test = false } = {}) {
  const W = WORDS[lang === 'en' ? 'en' : 'zh'];
  const zh = lang !== 'en';
  const bad = issues.filter(i => i.tone === 'bad').length;
  const tone = bad ? 'bad' : issues.length ? 'warn' : 'ok';
  const a = { color: { bad: '#b91c1c', warn: '#b45309', ok: '#15803d' }[tone], to: '#0f172a', ink: '#1e293b' };
  const names = issues.map(i => i.title);
  const subject = test
    ? zh ? 'Orbit 警示信：測試' : 'Orbit alerts: a test'
    : issues.length
      ? `Orbit${zh ? '：' : ': '}${names.slice(0, 2).join(zh ? '、' : ', ')}${names.length > 2 ? (zh ? ` 等 ${names.length} 項` : ` and ${names.length - 2} more`) : ''}`
      : zh ? 'Orbit：全部恢復正常' : 'Orbit: all clear';
  const head = test ? (zh ? '警示信會寄到這裡' : 'Alerts arrive here') : issues.length ? (zh ? `${issues.length} 件事要注意` : `${issues.length} thing${issues.length > 1 ? 's' : ''} to look at`) : W.allOk;
  const row = (t, i) => {
    const T = TONE[t];
    const link = i.go ? `${admin}#${i.go}` : admin;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;border-collapse:separate"><tr><td width="6" style="background:${T.dot};border-radius:12px 0 0 12px"></td><td style="padding:14px 16px;background:${T.bg};border-radius:0 12px 12px 0;font-family:${FONT}"><div style="font:700 11px/1 ${FONT};letter-spacing:.8px;color:${T.dot};margin:0 0 6px">${esc(zh ? (i.again ? W.still : T.zh) : i.again ? W.still : T.en)}</div><a href="${esc(link)}" style="font:700 16px/1.4 ${FONT};color:#0f172a;text-decoration:none">${esc(i.title)}</a>${i.detail ? `<div style="font:14px/1.6 ${FONT};color:#475569;margin-top:4px">${esc(i.detail)}</div>` : ''}</td></tr></table>`;
  };
  const list = issues.map(i => row(i.tone, i)).join('') + fixed.map(i => row('ok', i)).join('');
  const testWords = zh ? '這是一封測試信。之後管理面板有要你知道的事（帳單或額度暴衝、排程一直失敗、外部來源壞掉、錯誤變多、AI 餘額快沒了），就會寄到這個信箱；同一件事一天最多寄一次，半夜先存著，早上 7 點一起寄。' : 'This is a test. From now on, whatever the admin panel needs you to know (a bill or quota spike, a job that keeps failing, a source that broke, errors piling up, AI money running low) comes to this address; the same thing at most once a day, and night-time news waits for 7 AM.';
  const inner =
    band(a, `${brandRow()}<div style="height:26px"></div>${eyebrow(W.alerts, 'rgba(255,255,255,.8)')}${h1(head, '#ffffff', 'font-size:26px')}`, '26px 32px 30px') +
    cell(`${test ? P(esc(testWords), `font-family:${FONT};color:#1f2937`) : ''}${list}${button(W.open, admin, a)}`, '24px 32px 28px');
  const text = [head, '', ...(test ? [testWords, ''] : []), ...issues.map(i => `${i.tone === 'bad' ? '●' : '○'} ${i.title}${i.detail ? ` — ${i.detail}` : ''}`), ...fixed.map(i => `✓ ${i.title} (${W.fixed})`), '', `${W.open}: ${admin}`, '', '--', `${W.sent} · ${W.settings}`].join('\n');
  return { subject, html: frame({ lang, preheader: issues.map(i => i.title).join(' · ') || head, inner, foot: `${esc(W.sent)} · ${esc(W.settings)}` }), text };
}

// ---- Orbit Pass's mails (pass-mail.js: a code, a notice) ----
// The same card as every Orbit mail (Jay 11-14: "make it fancier"): Orbit's
// band with the logo, the code large in its own box, the rest quiet. No
// picture but the logo, by its address, so nothing pushes it to junk.
// { head, code, lines, aside, lang } → html.
export function passMailHtml({ head = '', title = '', code = '', lines = [], aside = '', lang = 'zh' } = {}) {
  const zh = lang !== 'en';
  const a = accentOf('orbit');
  const codeBox = code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td align="center" bgcolor="#f5f6ff" style="padding:22px 12px 24px;background:#f5f6ff;border:1px solid #dfe2ff;border-radius:18px"><div style="font:600 12px/1 ${FONT};letter-spacing:1.6px;color:#6b7280;margin:0 0 14px">${zh ? '驗證碼' : 'YOUR CODE'}</div><div style="font:800 40px/1.1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:10px;padding-left:10px;color:#1e1b4b">${esc(code)}</div></td></tr></table>`
    : '';
  const said = lines.map(l => P(esc(l), `font-family:${FONT};color:#1f2937;${code ? 'font-size:15px;color:#475569;text-align:center' : ''}`)).join('');
  const quiet = aside ? `<div style="height:1px;background:#e5e7eb;margin:6px 0 18px"></div><p style="margin:0;font:13px/1.6 ${FONT};color:#8a90a6">${esc(aside)}</p>` : '';
  const open = code ? '' : button(zh ? '打開 Orbit' : 'Open Orbit', `${SITE}/app/`, a);
  const inner = band(a, `${brandRow()}<div style="height:28px"></div>${eyebrow('Orbit Pass', 'rgba(255,255,255,.78)')}${h1(head || title, '#ffffff', 'font-size:26px')}`, '26px 32px 30px') + cell(`${codeBox}${said}${open}${quiet}`, '28px 32px 30px');
  const foot = zh ? `Orbit Pass 自動寄出 · ${DOMAIN}` : `Sent by Orbit Pass · ${DOMAIN}`;
  return frame({ lang, preheader: code ? (zh ? `你的驗證碼 ${code}，10 分鐘內有效` : `Your code ${code}, good for 10 minutes`) : lines[0] || head, inner, foot: esc(foot) });
}

// ---- Any short mail of Orbit's in the same card (privacy-mail.js's reply) ----
// { lang, eyebrow, headline, paras: [text], buttons: [{ label, link, danger }],
//   note (small print under the buttons), foot (html under the card), preheader } → html.
// A danger button is outlined red, never filled.
export function cardMailHtml({ lang = 'zh', eyebrow: eb = 'Orbit', headline = '', paras = [], buttons = [], note = '', foot = '', preheader = '' } = {}) {
  const a = accentOf('orbit');
  const red = { color: '#dc2626', ink: '#b91c1c' };
  const btn = b =>
    b.danger && /^https:\/\//.test(b.link || '')
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px"><tr><td style="border-radius:999px;border:1.5px solid ${red.color}"><a href="${esc(b.link)}" style="display:inline-block;padding:12px 24px;font:600 15px/1 ${FONT};color:${red.ink};text-decoration:none;border-radius:999px">${esc(b.label)}</a></td></tr></table>`
      : button(b.label, b.link, a);
  const inner =
    band(a, `${brandRow()}<div style="height:28px"></div>${eb ? eyebrow(eb, 'rgba(255,255,255,.78)') : ''}${h1(headline, '#ffffff', 'font-size:26px')}`, '26px 32px 30px') +
    cell(`${paras.map(t => P(inline(t, a.ink), `font-family:${FONT};color:#1f2937`)).join('')}${buttons.map(btn).join('')}${note ? `<div style="height:1px;background:#e5e7eb;margin:18px 0 16px"></div><p style="margin:0;font:13px/1.6 ${FONT};color:#6b7280">${esc(note)}</p>` : ''}`, '28px 32px 30px');
  return frame({ lang, preheader: preheader || paras[0] || headline, inner, foot });
}
