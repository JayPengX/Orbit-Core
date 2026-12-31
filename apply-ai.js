// 大學選系's AI on the family's door (ai.js runs them). The tool isn't an Orbit app (Jay 12-08), but someone
// signed in there with an Orbit Pass that has Orbit AI gets it in place of copying prompts out (Jay 12-08:
// "Remove copy for AI, if someone has an orbit account with AI access just port the AI in … make AI useful").
// Its page asks through the Pass's own frame (Orbit-Core site/connect/, the `apply` session), so the Pass's
// level and allowance decide as for any app (ai-allow.js).
//
//   apply-grade  a 非選擇題 marked by 大考中心's own 評分原則: each part given or not, the score, why, and
//                what to write for full marks. Sonnet judges (Sol behind it, Flash last), as hard as the question
//                needs (KINDS); the printed question and the printed guide go as pictures where words lose them.
//                Written by hand (像真的考試): the answer comes as pictures of its box, read before it is marked,
//                and what was read goes back with the mark, so a misread word shows.
//   apply-ask    升學顧問: a question about the student's own situation, answered from what the tool worked out
//                (its 完整報告: scores, each 志願's gates against 115, 分發, what to improve, other 校系). Every
//                number from those facts; every 校系 named by its code from them, drawn by the tool as a tap.
//
// Code first: the tool works out every 落點 itself; the AI only reads it and weighs words.
import { str, list, S, N, obj, arr, text, numbersWorked, CALC, CALC_RULE, fileOf } from './ai-util.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ZH = '繁體中文（台灣用語，全形標點）';
// 大考中心's PDFs space out every character (「昆 蟲 （ 或 蟲 子 ）」): the spaces between CJK taken out.
const CJK = '\\u3000-\\u303f\\u3400-\\u9fff\\uff00-\\uffef';
const unspace = t => String(t ?? '').replace(new RegExp(`(?<=[${CJK}])[ \\t]+(?=[${CJK}])`, 'g'), '');
const half = x => Math.round(Number(x) * 2) / 2;
// Small counts (3 件事, 第 2 個) are a sentence's own, not a figure from the facts.
const COUNTS = ' 0 1 2 3 4 5 6 7 8 9 10';

// What each kind of 非選擇題 takes to mark well (Jay 12-31): a name or two words needs no thinking, a proof or a calculation
// needs working out, an essay is placed by its level. firstMs: how long it may think before its first word.
//   effort, timeoutMs, firstMs · answer: the longest answer kept (字) · fix: how long its advice may be · how: what a marker does
const KINDS = {
  short: { effort: 'low', timeoutMs: 40_000, firstMs: 25_000, answer: 1500, fix: 80,
    how: 'A short answer with one right content: is that content there or not? A synonym or an alternative in the guide counts; a wrong technical term does not.' },
  reason: { effort: 'medium', timeoutMs: 60_000, firstMs: 40_000, answer: 1500, fix: 80,
    how: 'An explanation in words, a choice with its reason, or something drawn or marked on a figure. Find each thing the guide pays for in the answer, in whatever words or place it stands; a reason that would fit any answer pays nothing. For a drawing, compare its position, direction, shape and labels with the guide’s own.' },
  work: { effort: 'high', timeoutMs: 85_000, firstMs: 70_000, answer: 2000, fix: 120,
    how: 'Worked mathematics or science. First work the question out yourself from the question, and use that to read the guide where its formulas came out of the PDF broken. Then follow the student’s own steps one by one: another valid method earns the same as the guide’s, an equivalent form of the answer (fraction, decimal, other letters, other order) is right, and a wrong step costs its own part, not every later part that follows correctly from it, unless the guide says so. A right final answer with no working gets only what the guide gives for that. Units count where the guide asks for them.' },
  translate: { effort: 'medium', timeoutMs: 60_000, firstMs: 40_000, answer: 1500, fix: 300,
    how: 'Chinese to English, 2 sentences, 4 points each, one row per sentence. Any natural sentence with the same meaning and correct grammar is right: the guide’s words are examples, not the only ones. Take 0.5 off for each error (grammar, spelling, wrong or missing word), the same error once only; a missing capital or full stop 0.5, once. why: name the errors, quoting the English. fix: both sentences corrected, changing as little of the student’s own as possible.' },
  essay: { effort: 'medium', timeoutMs: 85_000, firstMs: 45_000, answer: 3000, fix: 300,
    how: 'An essay, marked as a whole: decide its level (等第) by the guide’s own descriptions first, then the points inside that level. Most real essays sit in the middle levels; the top level is rare and the bottom one is for off-topic or nearly empty pages. Judge what is on the page: does it do each thing the task asks, with something concrete, in order, in good language. An unfinished essay is marked on what is there. Take length, paragraph, 錯別字 or punctuation penalties off the row they belong to. why: the level and the one thing that decided it. fix: the two changes that would raise it most, each pointing at a sentence of the student’s own.' }
};
// (英文's 混合題 are a word or a phrase; 國寫's 大題 are numbered 一 and 二.)
export function kindOf({ exam = '', n = '', pts = 0, rubric = '' }) {
  if (/作文/.test(n) || /國寫/.test(exam)) return 'essay';
  if (/中譯英/.test(n)) return 'translate';
  if (/英文/.test(exam)) return 'short';
  if (/數學/.test(exam)) return 'work';
  if (/物理|化學|自然/.test(exam) && (pts > 2 || /計算|列式|過程|解法/.test(rubric))) return 'work';
  return pts <= 2 && !/理由|說明|繪|畫|標示|推論|依據/.test(rubric.replace(/說明如下|評分原則說明/g, '')) ? 'short' : 'reason';
}
// What each essay's rows are, so its parts add up as 大考中心's do.
const rowsOf = (exam, n) =>
  /國寫/.test(exam) ? (n === '一' ? 'Rows: 第一小題 (4), 第二小題 (21).' : 'One row, 25.') : 'Four rows of 5: 內容, 組織, 文法句構, 字彙拼字.';
const lengthOf = t => `${(t.match(/[\u3400-\u9fff]/g) || []).length} 個中文字, ${(t.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length} English words, ${t.split(/\n+/).filter(x => x.trim()).length} paragraphs`;
const picsSaid = (n, from) => (n === 1 ? `picture ${from + 1}` : `pictures ${from + 1}–${from + n}`);

export const APPLY_FEATURES = {
  'apply-grade': {
    app: 'apply',
    tap: true,
    models: ['sonnet', 'sol', 'flash'],
    effort: 'medium',
    how: input => KINDS[input.kind],
    // (A question with its passage 2,500, its guide 4,000 and an essay 3,000, with what a marker is told.)
    maxIn: 15_000,
    perMinute: 10,
    input(raw) {
      const pts = half(raw?.pts);
      const exam = str(raw?.exam, 60), n = str(raw?.n, 12);
      const rubric = unspace(raw?.rubric).trim().slice(0, 4000);
      const kind = kindOf({ exam, n, pts, rubric });
      const answer = String(raw?.answer ?? '').trim().slice(0, KINDS[kind].answer);
      const question = unspace(raw?.question).trim().slice(0, 2500);
      const pics = (l, max) => list(l, max).map(f => fileOf(f, /^image\/(jpeg|png|webp)$/, 1_500_000)).filter(Boolean);
      const images = pics(raw?.images, 3), guideImages = pics(raw?.guideImages, 3), answerImages = answer ? [] : pics(raw?.answerImages, 3);
      if ((!answer && !answerImages.length) || !(pts > 0 && pts <= 30) || !rubric || (!question && !images.length)) return null;
      return { exam, n, pts, kind, question, rubric, answer, images, ...(guideImages.length ? { guideImages } : {}), ...(answerImages.length ? { answerImages } : {}) };
    },
    parts: ({ exam, n, pts, kind, question, rubric, answer, images = [], guideImages = [], answerImages = [] }) => {
      const g0 = images.length, a0 = g0 + guideImages.length;
      return [
        {
          text: [
            'You mark one written answer (非選擇題) from Taiwan’s university entrance exam the way a 大考中心 marker does: strictly by the official scoring guide below, never by your own idea of a good answer.',
            `${exam || 'The exam'}${n ? `, question ${n}` : ''}, worth ${pts} points.`,
            KINDS[kind].how,
            ...(kind === 'essay' ? [rowsOf(exam, n)] : []),
            ...(images.length ? [`The question as printed, with its figures: ${picsSaid(images.length, 0)} (where the words below and the print differ, the print is right; other questions on it are not yours to mark).`] : []),
            ...(guideImages.length ? [`The guide as printed, with its formulas and drawings: ${picsSaid(guideImages.length, g0)} (where its text below is broken, the print is right).`] : []),
            ...(answerImages.length ? [`The answer is handwritten: ${picsSaid(answerImages.length, a0)}, the student’s own page, in reading order. Pale red or green print (lines, grids, headings, tables, axes, a worked example, 【請用黑色墨水的筆作答】) is the exam’s blank form, not the student’s; the student’s is the dark ink. An essay on the green grid runs top to bottom, columns from right to left.`,
              'read: FIRST copy out what the student wrote, word for word, in its order and lines, mistakes kept: never correct, complete or improve it, and never take it from the guide. Write □ for each character you cannot make out. Leave crossed-out words out. A drawing, a ticked box or a line: say what it is in brackets, as ［勾選：左欄第二項］ or ［作圖：…］. A page with no ink: "". Then mark only what you read; a □ earns nothing for the word it hides. Neatness never costs points.'] : ['read: "".']),
            `The guide is 大考中心’s own text, taken from a PDF (line breaks and symbols may be off). If it covers other questions too, use only the part for ${n ? `第 ${n} 題` : 'this question'}. It may give a full-mark answer (滿分參考答案), accepted alternatives in parentheses (或…), and rules for partial points (評分原則, often as 等級 or numbered rules).`,
            'points: each thing the guide gives points for, in its order: need (what it asks for, at most 24 字), max (what that part is worth), got (what the student earns for it, in steps of 0.5, never more than max). The maxes add up to the question’s worth. When the guide gives no breakdown, one row for the whole question.',
            'score: the sum of got. A blank, off-topic or copied-question answer gets 0. Accept any wording that means the same as the guide or one of its alternatives; a 錯字 that leaves the meaning clear costs nothing unless the guide says so; an extra claim that contradicts the right one loses that part.',
            'why: one sentence (at most 60 字) on why the score is what it is, naming the part that lost points (or that every part is there).',
            `fix: what to write for full marks, building on what they got right (at most ${KINDS[kind].fix} 字); "" when the score is full.`,
            `Write need, why and fix in ${ZH}, to the student as 你, in plain words a high-school student uses. Formulas in plain text (x², √3, 5/2), no LaTeX.`,
            '',
            'Question:',
            question || '(in the pictures)',
            '',
            'Scoring guide (大考中心):',
            rubric,
            '',
            `Student’s answer${answer && kind === 'essay' ? ` (counted: ${lengthOf(answer)})` : ''}:`,
            answerImages.length ? `(handwritten: ${picsSaid(answerImages.length, a0)})` : answer
          ].join('\n')
        },
        ...[...images, ...guideImages, ...answerImages].map(f => ({ inlineData: { mimeType: f.mime, data: f.data } }))
      ];
    },
    schema: obj({ read: S, points: arr(obj({ need: S, max: N, got: N })), score: N, why: S, fix: S }),
    clean(raw, { pts, kind, answerImages }) {
      const points = list(raw?.points, 8)
        .map(p => ({ need: str(p?.need, 40), max: half(p?.max), got: half(p?.got) }))
        .filter(p => p.need && p.max > 0 && Number.isFinite(p.got))
        .map(p => ({ ...p, got: Math.min(Math.max(0, p.got), p.max) }));
      // (Parts that don't add up to the question's worth are a misread breakdown: the score stands alone.)
      const whole = points.length && Math.abs(points.reduce((n, p) => n + p.max, 0) - pts) < 0.01;
      const score = Math.min(pts, Math.max(0, whole ? points.reduce((n, p) => n + p.got, 0) : half(raw?.score)));
      const why = str(raw?.why, 160);
      if (!Number.isFinite(score) || !why) return null;
      const long = KINDS[kind] || KINDS.reason;
      const out = { score, pts, points: whole ? points : [], why, fix: score >= pts ? '' : str(raw?.fix, long.fix * 2) };
      if (!answerImages?.length) return out;
      // (Nothing read is nothing marked: a score for words the model never saw is a guess.)
      const read = String(raw?.read ?? '').replace(/\n{3,}/g, '\n\n').trim().slice(0, long.answer);
      return read ? { ...out, read } : { ...out, score: 0, points: whole ? points.map(p => ({ ...p, got: 0 })) : [], read: '' };
    }
  },

  'apply-ask': {
    app: 'apply',
    tap: true,
    // (Follow-ups read with the chat's earlier turns: ai.js readHistory.)
    chat: true,
    models: ['sonnet', 'sol', 'flash'],
    effort: 'low',
    maxIn: 11_500,
    perMinute: 6,
    timeoutMs: 45_000,
    input(raw) {
      const q = str(raw?.question, 300);
      const facts = String(raw?.facts ?? '').trim().slice(0, 9000);
      if (!q || facts.length < 40) return null;
      return { q, facts, today: DAY.test(raw?.today) ? raw.today : '' };
    },
    parts: ({ q, facts, today }) =>
      text(
        [
          'You are a calm, honest 升學顧問 for one Taiwanese high-school student applying to university in 116 學年度 (個人申請, and 分科測驗 then 分發入學). The facts below are their own data and what their tool worked out from the official 116 校系分則 and the 115 results: their scores, each 志願’s first-stage gates (一階) against 115’s lowest, the 分發 estimate, their 學習歷程, what would raise the most 校系, other 校系 within their filters.',
          today ? `Today is ${today}.` : '',
          'Answer what they ask, concretely, from these facts: name the 校系 and subjects, compare them, and end with what to do next. Sound judgment: six 志願 spread over safe (穩過, 應該過), edge (邊緣) and one or two reach ones, never two 甄試 on the same day; a failed 檢定 can’t be made up by other subjects; the subject that moves the most 校系 is the one to study; a 學習歷程 item their 志願 look at and they lack is worth making now.',
          'Never invent: no 116 五標, cut-offs, 錄取機率, rules or dates that aren’t in the facts. The tool’s labels are estimates from 115; say so when it matters. When the facts can’t answer, say in one sentence what’s missing; for a 校系 not in the facts, tell them to 收藏 it in 找校系 (the tool then works out its 落點 and you see it next time).',
          `Every number you write must be one of the facts’ own, or one you worked out in calc. ${CALC_RULE}`,
          `answer: plain text in ${ZH}, to the student as 你, no markdown (no #, *, |): short paragraphs, or lines starting with 「・」 for a list; at most 300 字, the most important first. Name a 校系 by its short school name and 系 (東吳法律), never its code: the tool shows each one in codes as a tap under your answer.`,
          'codes: the six-digit codes (in the facts, in parentheses after each 校系) of the 校系 your answer names, in the order named, at most 8; [] when none.',
          'Facts:',
          facts,
          `Question: ${q}`
        ]
          .filter(Boolean)
          .join('\n')
      ),
    schema: obj({ answer: S, codes: arr(S), calc: CALC }),
    clean(raw, { facts }) {
      let answer = String(raw?.answer ?? '')
        .replace(/[#*|`]/g, '')
        // (a code written into the words anyway: the tap under the answer says it)
        .replace(/\s*[（(]\d{6}[）)]/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      // Too long: cut at the last sentence that fits, never mid-sentence.
      if (answer.length > 900) answer = answer.slice(0, 900).replace(/[^。！？\n]*$/, '').trim();
      if (!answer || !numbersWorked(answer, facts + COUNTS, raw?.calc)) return null;
      const have = new Set(facts.match(/(?<!\d)\d{6}(?!\d)/g) || []);
      const codes = [...new Set(list(raw?.codes, 12).map(c => str(c, 8)).filter(c => have.has(c)))].slice(0, 8);
      return { answer, codes };
    }
  }
};
