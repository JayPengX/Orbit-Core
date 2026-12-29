// ---- mail-ai.js: the mailbox's AI, Jay's mail agent (Jay 2026-12-09) ----
//
// Jay: "Port AI into my email tool, so I can let AI write it and it should know the rules and be able
// to choose and modify preset and all that basically my mail agent". In the mailbox (site/mail/) Jay
// says what he wants (寫一封電子報…, 改成活動的樣式, 顏色換成綠色, 套用「每月電子報」, 存成範本);
// the AI answers with changes to the draft, never a mail sent: Jay sees the preview and sends it himself.
//
//   mail-write  { ask, form, mode: 'compose' | 'reply', thread?, history? }
//     → { say, use, set: { field: value }, style: { knob: choice }, save }
//     compose: any field of the draft (mail-look.mjs: look, accent, lang, from, to, subject, eyebrow,
//       headline, when, where, body, pic, button, link, sign, pre, footer), the look's knobs (MAIL_STYLE),
//       a 範本 to start from (`use`, applied first) and a name to keep the result under (`save`).
//     reply: the answer's words alone (`set.body`), from the thread it answers.
//
// What it may not make up is checked here, not asked of it: every number it writes is one Jay's words,
// the draft, the thread or the 範本 gave (a date, a price, a time); a recipient only as Jay wrote it; a
// link or a picture only one given, or Orbit's own pages; never an Orbit Pass code. A change that breaks
// one is dropped and said. Jay's alone (admin), so no Pass allowance: the day's cap `aiMail` (kit DEV).
import { str, list, S, obj, arr, text, nums, cnNumber } from './ai-util.js';
import { MAIL_LOOKS, MAIL_STYLE, MAIL_ACCENTS, styleClean } from './site/admin/mail-look.mjs';
import { addressesOf } from './mail.js';
import { DOMAIN } from './kit/domain.mjs';

const ZH = '繁體中文（台灣用語，全形標點）';
const SITE = `https://orbit.${DOMAIN}`;
// The draft's fields and how long each may be (mail-look.mjs TPL_KEYS, `to` and `name` beside them).
export const MAIL_FIELDS = { look: 20, accent: 20, lang: 4, from: 40, to: 2000, name: 60, subject: 200, eyebrow: 60, headline: 120, when: 80, where: 120, body: 8000, pic: 500, button: 40, link: 500, sign: 60, pre: 150, footer: 300 };
const WORDS = ['subject', 'eyebrow', 'headline', 'when', 'where', 'body', 'button', 'sign', 'pre', 'footer', 'name'];
// Small counts (第 2 點, 3 件事) and a list's own numbers are the sentence's, not a fact.
const COUNTS = ' 0 1 2 3 4 5 6 7 8 9 10';
const own = u => {
  try {
    const h = new URL(u).hostname;
    return h === DOMAIN || h.endsWith(`.${DOMAIN}`);
  } catch {
    return false;
  }
};
// Numbers as values: 09 is 9, 兩點 is 2, and a time's :00 is the hour's own.
const numSet = t => new Set([...nums(t), ...(String(t).match(/[零〇一二兩三四五六七八九十百千萬]+/g) || []).map(cnNumber)].map(n => String(Number(n))));
const URLS = /https?:\/\/[^\s)\]」』，。>]+/g;
// Multi-line words kept as written (str() would fold the lines).
const keep = (v, n) => String(v ?? '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

export const MAIL_FEATURES = {
  'mail-write': {
    app: 'mail',
    // (Follow-ups read with the chat's earlier turns: 再短一點, 改成英文.)
    chat: true,
    models: ['sonnet', 'sol', 'flash'],
    effort: 'low',
    maxIn: 14_000,
    timeoutMs: 60_000,
    // The op (`box-ai`) gives the mailbox's own: its addresses, the 範本 and, for a reply, the thread.
    input(raw) {
      const ask = keep(raw?.ask, 1200);
      const mode = raw?.mode === 'reply' ? 'reply' : 'compose';
      if (!ask && mode !== 'reply') return null;
      const form = {};
      for (const [k, n] of Object.entries(MAIL_FIELDS)) if (typeof raw?.form?.[k] === 'string' && raw.form[k].trim()) form[k] = keep(raw.form[k], Math.min(n, 4000));
      const style = styleClean(raw?.form?.style);
      const boxes = list(raw?.boxes, 30).map(b => ({ user: str(b?.user, 40), name: str(b?.name, 60), orbit: b?.orbit === true })).filter(b => b.user);
      const tpls = list(raw?.tpls, 30).map(t => ({ id: str(t?.id, 24), name: str(t?.name, 40), f: t?.f && typeof t.f === 'object' ? t.f : {} })).filter(t => t.id && t.name);
      const thread = raw?.thread && typeof raw.thread === 'object'
        ? { subject: str(raw.thread.subject, 200), who: str(raw.thread.who, 120), msgs: list(raw.thread.msgs, 8).map(m => ({ by: m?.by === 'me' ? 'me' : 'them', at: str(m?.at, 20), text: keep(m?.text, 1500) })).filter(m => m.text) }
        : null;
      if (mode === 'reply' && !thread?.msgs.length) return null;
      return { ask, mode, form, style, boxes, tpls, thread, today: /^\d{4}-\d{2}-\d{2}$/.test(raw?.today) ? raw.today : '' };
    },
    parts: input => text(input.mode === 'reply' ? replyPrompt(input) : composePrompt(input)),
    schema: obj({
      say: S,
      use: S,
      set: arr(obj({ k: { type: 'string', enum: Object.keys(MAIL_FIELDS) }, v: S })),
      style: arr(obj({ k: { type: 'string', enum: Object.keys(MAIL_STYLE) }, v: S })),
      save: S
    }),
    clean: (raw, input) => cleanMail(raw, input)
  }
};

const RULES = [
  `Write as Jay, in ${ZH} unless the draft's lang is en or Jay asks for English: warm, plain words a high-school student reads at once, short paragraphs, the point first. No 敬啟者, 順頌時祺 or other stock phrases, no filler (希望這封信對你有幫助), no emoji unless Jay asks.`,
  'Never make anything up. A date, a time, a place, a price, a number, a name, a feature, a link, a picture or an address goes in only when Jay wrote it (his words, this chat, the draft, the thread or the 範本). When the mail needs one he didn’t give, leave that field "" (or write around it without the fact) and say in `say` what to fill in. Never write an Orbit Pass code.',
  'Recipients (`to`): only addresses Jay wrote, exactly; never guess one.',
  'An address marked [ordinary] writes as a person: 簡單 (plain) or 純文字 (text), mark "none". One marked [orbit] may use any look; pick the look by what the mail is for (below).',
  'Body: a blank line starts a paragraph, "- " a point, "1. " a numbered one, "## " a small heading, "> " a boxed note, "---" a line, **bold** sparingly, [words](https://…) a link. In 更新 (digest) each "- 標題：說明" point is a card. 純文字 (text): plain sentences only, none of these marks.',
  'Subject at most 30 字 and says what the mail is; pre (the inbox line under it) at most 50 字 and adds to the subject, never repeats it; headline short. One button at most, with a link Jay gave or Orbit’s own page (' + `${SITE}/app/` + ').',
  'Change only what Jay asks; a field you don’t list in `set` stays as it is. To empty a field, set it to "". When he asks for a new mail (寫一封…), the draft may still hold a sample: write every field the look shows and empty the ones this mail doesn’t need (a button with no link, an eyebrow).'
];

function composePrompt({ ask, form, style, boxes, tpls, today }) {
  const looks = Object.entries(MAIL_LOOKS).map(([k, l]) => `${k} (${l.zh}): ${l.about.zh}; fields ${l.fields.join(', ')}${l.band ? '; has a banner' : ''}`);
  const knobs = Object.entries(MAIL_STYLE).map(([k, s]) => `${k} (${s.zh}): ${Object.entries(s.opts).map(([v, n]) => `${v}=${n}`).join(', ')}`);
  return [
    `You are Jay's mail agent in his mailbox at ${DOMAIN}. Jay makes Orbit, a family of Taiwanese web apps (Sports, Transit, Weather, Class, Money, News, Words, Beats, Law, Securities), and writes from Orbit's addresses to the people who use it, and from his personal ones to anyone. You change his draft; he looks at the preview and sends it himself.`,
    today ? `Today is ${today} (Asia/Taipei).` : '',
    'Rules:',
    ...RULES.map(r => `- ${r}`),
    'Looks (look):',
    ...looks.map(l => `- ${l}`),
    `Colours (accent): ${MAIL_ACCENTS.map(a => `${a.id}=${a.zh}`).join(', ')}, or any #rrggbb.`,
    'Style knobs (style, each a choice; left out keeps the look’s own):',
    ...knobs.map(k => `- ${k}`),
    `Addresses (from): ${boxes.map(b => `${b.user}@${DOMAIN}${b.name ? ` (${b.name})` : ''} [${b.orbit ? 'orbit' : 'ordinary'}]`).join(', ') || `hello@${DOMAIN} [orbit]`}.`,
    tpls.length ? `範本 Jay kept (use: its id to start from it; its fields replace the draft, then your set on top):\n${tpls.map(t => `- ${t.id} 「${t.name}」 ${MAIL_LOOKS[t.f.look]?.zh || ''} · ${str(t.f.subject, 60)}`).join('\n')}` : '範本: none kept yet.',
    `The draft now: ${JSON.stringify({ ...form, style })}`,
    'Answer:',
    '- set: the fields you change, each { k, v } (look and accent by id, lang zh or en, from a user above without @).',
    '- style: the knobs you change, each { k, v }; [] for none.',
    '- use: a 範本 id when Jay asks to use one, else "".',
    '- save: a name (at most 20 字) when Jay asks to keep the result as a 範本, else "".',
    `- say: to Jay, one or two short sentences in ${ZH}: what you did, and what he should fill in or check (a missing date, a link). No markdown.`,
    `Jay: ${ask}`
  ]
    .filter(Boolean)
    .join('\n');
}

function replyPrompt({ ask, form, thread, today }) {
  return [
    `You are Jay's mail agent in his mailbox at ${DOMAIN}. Jay makes Orbit, a family of Taiwanese web apps. Write his answer to the conversation below; he reads it and sends it himself.`,
    today ? `Today is ${today} (Asia/Taipei).` : '',
    'Rules:',
    ...RULES.slice(0, 2).map(r => `- ${r}`),
    `- Answer in the language they wrote in (${ZH} for Chinese). Thank them when they reported something; answer each thing they asked; never promise a fix, a date or a feature Jay didn't say. Plain sentences, no headings or marks, no signature (the mailbox adds his name).`,
    `Conversation: ${thread.subject ? `「${thread.subject}」 ` : ''}with ${thread.who || 'them'}, oldest first:`,
    ...thread.msgs.map(m => `[${m.by === 'me' ? 'Jay' : 'them'}${m.at ? ' ' + m.at : ''}] ${m.text}`),
    form.body ? `Jay's draft so far: ${form.body}` : '',
    'Answer: set [{ k: "body", v: the answer }]; style [], use "", save ""; say: one short sentence to Jay in ' + ZH + ' (what to check before sending, "" when nothing).',
    `Jay: ${ask || '幫我回這封信。'}`
  ]
    .filter(Boolean)
    .join('\n');
}

/** What the AI may change, checked: the draft's fields, its knobs, a 範本 to start from and a name to keep it under. */
export function cleanMail(raw, input) {
  const { ask, form, boxes, tpls, thread, mode, today, history = '' } = input;
  const use = mode === 'compose' && tpls.some(t => t.id === raw?.use) ? raw.use : '';
  const tpl = tpls.find(t => t.id === use);
  // Everything Jay gave: what a number, an address or a link may come from.
  const given = [ask, history, today, ...Object.values(form), ...(tpl ? Object.values(tpl.f).filter(v => typeof v === 'string') : []), ...(thread?.msgs || []).map(m => m.text), thread?.subject || ''].join('\n');
  const urlOk = u => own(u) || given.includes(u);
  const have = numSet(given + COUNTS);
  const set = {};
  const dropped = [];
  for (const x of list(raw?.set, 24)) {
    const k = x?.k;
    if (!Object.hasOwn(MAIL_FIELDS, k) || (mode === 'reply' && k !== 'body')) continue;
    let v = keep(x.v, MAIL_FIELDS[k]);
    if (k === 'look') v = MAIL_LOOKS[v] ? v : null;
    else if (k === 'accent') v = /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : MAIL_ACCENTS.some(a => a.id === v) ? v : null;
    else if (k === 'lang') v = v === 'en' || v === 'zh' ? v : null;
    else if (k === 'from') v = boxes.some(b => b.user === v.replace(/@.*$/, '')) ? v.replace(/@.*$/, '') : null;
    else if (k === 'to') {
      // (Only an address Jay wrote, letter for letter.)
      const all = addressesOf(v);
      const ok = all.filter(a => given.toLowerCase().includes(a.toLowerCase()));
      if (ok.length < all.length) dropped.push('收件人');
      v = ok.join(', ');
    } else if (k === 'link' || k === 'pic') v = !v || (/^https:\/\//.test(v) && urlOk(v)) ? v : null;
    else if (WORDS.includes(k)) {
      // A link it wasn't given: its words stay, the address goes.
      v = v.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, t, u) => (urlOk(u) ? m : t)).replace(URLS, u => (urlOk(u) ? u : ''));
      // Numbers: Jay's own; a list's 1. 2. 3. and small counts are the text's.
      const bare = v.replace(/^\s*\d+\.\s/gm, '').replace(/:00(?!\d)/g, '');
      if (!nums(bare).every(n => have.has(String(Number(n))))) v = null;
    }
    if (v == null) {
      dropped.push(k);
      continue;
    }
    set[k] = v;
  }
  if (mode === 'reply' && !set.body) return null;
  const style = mode === 'compose' ? styleClean(Object.fromEntries(list(raw?.style, 12).map(x => [x?.k, x?.v]))) : {};
  const save = mode === 'compose' ? str(raw?.save, 40) : '';
  let say = String(raw?.say ?? '').replace(/[#*`|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
  // (Nothing left of it but its words dropped: no answer, the next model is asked.)
  if (!Object.keys(set).length && !Object.keys(style).length && !use && !save && !say) return null;
  if (dropped.length) say = `${say ? say + ' ' : ''}（有些內容用了你沒給的資料，先拿掉了：${[...new Set(dropped.map(k => FIELD_ZH[k] || k))].join('、')}。）`;
  return { say, use, set, style, save };
}
const FIELD_ZH = { look: '樣式', accent: '顏色', lang: '語言', from: '寄件人', to: '收件人', name: '名字', subject: '主旨', eyebrow: '眉標', headline: '標題', when: '時間', where: '地點', body: '內容', pic: '大圖', button: '按鈕', link: '連結', sign: '署名', pre: '收件匣預覽文字', footer: '頁尾' };
