// Orbit Law's AI on the family's door (ai.js runs them; the plan's three
// Law items, Jay 11-10 "go to do everything"):
//
//   law-doc-read       附上文件 in 問法律 (a tap): any paper's photo or PDF read into its words.
//   law-weekly         你追蹤的法案週報's lines (the nightly build): what a bill
//                      that moved this week, or a law just amended, changes,
//                      one plain line each, made once and shared. Haiku.
//
// Code first: the week itself (what moved, from Law's own data) never
// reaches a model. 拍合約幫你看 is 問法律 with the contract attached
// (law-chat.js docText; its own checker went 12-09, Jay: one Law AI).
import { str, list, S, obj, arr, text, numbersFrom, fileOf } from './ai-util.js';

const ZH = '繁體中文（台灣用語，全形標點）';

// 附上文件 in 問法律: a paper read into its words, for a question about it (law-chat.js chat.doc).
export const DOC_LIMITS = { chars: 6000 };
const DOC_KINDS = ['court', 'agency', 'police', 'contract', 'letter', 'school', 'other', 'none'];

export const LAW_FEATURES = {
  // 附上文件 (a tap): a photo or PDF of any paper the reader got (a court's or an agency's notice, a
  // ticket, a lawyer's letter, a contract, school rules) read into its words, for 問法律 to answer
  // about. The cheap model reads; the answer's model gets only the text (Jay 12-01: a page costs
  // about what typing it would).
  'law-doc-read': {
    app: 'law',
    tap: true,
    models: ['flash', 'sonnet', 'sol'],
    effort: { flash: 'low', sonnet: 'low' },
    timeoutMs: 60_000,
    maxIn: 3000,
    perPass: 12,
    perMinute: 4,
    input(raw) {
      const files = list(raw?.files, 8).map(f => fileOf(f, /^(image\/(jpeg|png|webp)|application\/pdf)$/, 5_500_000)).filter(Boolean);
      const pdfs = files.filter(f => f.mime === 'application/pdf');
      if (!files.length || (pdfs.length && files.length > 1) || files.reduce((n, f) => n + f.data.length, 0) > 5_600_000) return null;
      return { files, en: raw?.lang === 'en' };
    },
    parts: ({ files }) => [
      {
        text: [
          'This is a paper a person in Taiwan got and wants to ask about: a court\'s or an agency\'s notice, a fine or ticket, a police notice, a lawyer\'s letter (存證信函), a contract, school rules, or another paper. Photos are its pages in order.',
          `text: transcribe it exactly as printed, the same words in the same order (fix only line breaks and obvious scan noise); never summarise, reword or translate. At most ${DOC_LIMITS.chars} characters: past that, keep what bears on what it asks or decides (the decision, the amounts, the dates and deadlines, the articles cited, how to object) and write 〔略〕 where you cut.`,
          'Leave out names, addresses, phone numbers, ID numbers, plate numbers, case numbers tied to a person and account numbers: write 〔個資略〕 in their place.',
          'kind: court (a court\'s paper), agency (a government agency\'s), police, contract, letter (a lawyer\'s or anyone\'s letter), school, other, none (not a paper, or unreadable). title: the paper\'s own title, else a short plain name for it.'
        ].join('\n')
      },
      ...files.map(f => ({ inlineData: { mimeType: f.mime, data: f.data } }))
    ],
    schema: obj({ kind: { type: 'string', enum: DOC_KINDS }, title: S, text: S }),
    clean(raw) {
      const kind = DOC_KINDS.includes(raw?.kind) ? raw.kind : 'other';
      const text = String(raw?.text ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, DOC_LIMITS.chars);
      if (kind === 'none' || text.length < 10) return { kind: 'none', title: '', text: '' };
      return { kind, title: str(raw?.title, 40), text };
    }
  },

  // 你追蹤的法案週報: Law's build sends the week's moved bills and amended
  // laws (their purpose and changed articles, code-cut); each gets one line.
  'law-weekly': {
    build: 'law',
    models: ['haiku', 'luna', 'lite'],
    effort: { luna: 'low' },
    timeoutMs: 60_000,
    maxIn: 20_000,
    input(raw) {
      const items = list(raw?.items, 40)
        .map(x => ({ id: str(x?.id, 60), kind: x?.kind === 'law' ? 'law' : 'bill', name: str(x?.name, 80), about: str(x?.about, 320), arts: list(x?.arts, 6).map(a => str(a, 260)).filter(Boolean) }))
        .filter(x => x.id && x.name && (x.about || x.arts.length));
      return items.length ? { items } : null;
    },
    parts: ({ items }) =>
      text(
        [
          'For each item below, a bill in Taiwan’s 立法院 (kind bill: its stated purpose) or a law just amended (kind law: its changed articles), write ONE line saying what it changes for people, in plain words a high-school student understands.\nA bill’s about is its proposers’ stated purpose, sometimes several joined by ；. Text after 現行 describes today’s rule, not the change. A bill’s arts such as 第22條（8 案） only say which articles the proposals touch and how many proposals there are, not what they say. For a bill, name the concrete rule it would change (who must do what, what becomes allowed or required, which limit or condition moves). Words like 放寬、強化、完善、提高、協助、推動 without the rule they touch are only a goal, not a change. Never present a 現行 rule as the change, and never add effects or reasons it does not state (no 更明確, 更完整, 保障健康, 較容易, 有助於, 讓民眾…).',
          `line: ${ZH}, ≤ 32 字, starting with what changes (不是「本法案旨在」), no law name (the card shows it), no stage (the card shows it), no opinion. Every number you write must be in that item, written as the item writes it; never take a number or date from the id.`,
          'A law’s arts are snippets of changed articles; … marks text left out. Each change shows as 【new words】（原：the words they replaced）, 【new words】 alone (words added), 【刪去：words taken out】, or a whole article that is new. Say what the change does for people, not that words moved. Words added to a list (酒駕【毒駕】) widen who the rule covers: say who is now included. When there are several changes, lead with the one that changes who is covered or what people must do or pay; at most two, joined by ，. Taking out a limiting word widens who or what is covered: 認可之【刪去：民營】機構 means any approved institution may now do it, not only private ones (never write 不含民營). If a change depends on text hidden behind … (for example which 項 or 款 now apply), leave it out rather than guess.',
          'Return one item per id. If an item does not say concretely what changes (only a goal, or only article numbers and proposal counts), return line "" for it; never fill it with a guess or a restated goal. Example: 為了放寬自主都更 without saying which condition is loosened → "".',
          JSON.stringify(items)
        ].join('\n')
      ),
    schema: obj({ items: arr(obj({ id: S, line: S })) }),
    clean(raw, { items }) {
      const given = new Map(items.map(x => [x.id, JSON.stringify([x.name, x.about, x.arts])]));
      const names = new Map(items.map(x => [x.id, x.name]));
      const out = {};
      for (const it of list(raw?.items, 60)) {
        const src = given.get(String(it?.id || ''));
        const line = str(it?.line, 60);
        // (An item answered "" on purpose (only a goal, nothing concrete) is an answer: kept as '', so the next
        // model isn't asked to guess it and Law's build doesn't ask again each night. 12-09: nearly every batch
        // went Haiku → Luna → Flash-Lite, three paid calls, the last one's guess shown.)
        if (src && !line) {
          if (!(it.id in out)) out[it.id] = '';
          continue;
        }
        // (Past its length it was cut mid-word: left out, never shown cut.)
        if (!src || String(it.line).trim().length > 48 || line.includes(names.get(String(it.id))) || /旨在|本法案|本案/.test(line) || !numbersFrom(line, src)) continue;
        out[it.id] = line;
      }
      return Object.keys(out).length ? out : null;
    }
  }
};
