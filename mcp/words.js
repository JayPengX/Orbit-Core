// ---- Orbit Words (單字) --------------------------------------------------------------
// The app's own rules (kit/words-*.mjs): its memory model, rounds, questions and wrong options, points
// and streak, so a review an AI runs counts as one done in the app.
import { DAY, obj, fail, schema, S, N, B, L, RO, RW } from './common.js';
import * as Wl from '../kit/words-learn.mjs';
import * as Wd from '../kit/words-days.mjs';
import * as Wr from '../kit/words-review.mjs';
import { sentenceQuestion, contestStats, totalOf, PAPERS } from '../kit/words-paper.mjs';

// (A day here is Taiwan's: a Worker's own clock is UTC's.)
Wl.useZone('taipei');
const APP = 'https://orbit.jaypengx.com/words/';
const urlOf = key => `${APP}#word=${encodeURIComponent(key)}`;
const GROUPS = { due: 'due', missed: 'wrong', learning: 'learning', marked: 'marked' };
// How a question can be asked in words: the app's by-ear and dictated ones need its voice.
const MODES = ['smart', 'meaning', 'word', 'sentence', 'cloze', 'letters'];
const SHORT = { meaning: 'm', word: 'w', sentence: 's', cloze: 'c', letters: 'l' };
const LONG = Object.fromEntries(Object.entries(SHORT).map(([k, v]) => [v, k]));
const pct = v => (v == null ? undefined : `${Math.round(v * 100)}%`);

export function wordsTools({ pub, kept, view, edit, finder }) {
  // The list and what goes with it, as the app reads them (Orbit-Words data/).
  const file = (ctx, name, make) => kept(`words:${name}`, 6 * 3_600_000, async () => {
    const raw = await pub(ctx, 'siteJson', `words/data/${name}.json`);
    return raw && typeof raw === 'object' ? make(raw) : null;
  });
  const listOf = ctx => file(ctx, 'words', rows => {
    if (!Array.isArray(rows)) return null;
    const words = Wl.loadWords(rows.filter(Array.isArray));
    return { words, byKey: new Map(words.map(w => [w.key, w])) };
  });
  const need = async ctx => (await listOf(ctx)) || fail('The word list can’t be read just now; try again in a minute.');
  const moreOf = ctx => file(ctx, 'more', Wl.loadMore);
  const hintsOf = ctx => file(ctx, 'hints', Wl.loadHints);
  const stateIn = v => Wl.unpackProgress(v) || Wl.unpackProgress({ v: 3, w: obj(v.w), marks: v.marks, levels: v.levels, mode: v.mode });
  const levelsOf = (s, a) => (a.levels?.length ? a.levels.map(Number).filter(l => Wl.LEVELS.includes(l)) : s.levels || [1, 2, 3]);
  const dueDay = p => new Date(p.d * DAY).toISOString().slice(0, 10);
  const meaningOf = w => String(w.zh || '').split('\n').join('；');
  const shown = (w, p, now) => ({
    word: w.word,
    meaning: meaningOf(w),
    ...(w.ph ? { kk: `[${w.ph}]` } : {}),
    level: w.level,
    ...(p?.b ? { box: p.b, mastered: p.b >= Wl.MASTERED, answers: p.n, right: p.r, due: p.d <= Wl.dayNum(now) ? 'today' : dueDay(p), ...(p.o === 2 ? { lastMissed: true } : {}) } : { new: true })
  });
  const today = (s, now) => {
    const g = Wd.goalStatus(s.days, now);
    return { answersToday: Wd.todayCount(s.days, now), dailyGoal: Wd.DAILY_GOAL, leftToday: g.left, streakDays: Wd.streakOf(s.days, now) };
  };

  finder('words', async (q, ctx) => {
    const d = await listOf(ctx);
    if (!d) throw new Error('unread');
    const k = Wl.keyOf(q);
    const hits = d.byKey.has(k) ? [d.byKey.get(k)] : d.words.filter(w => (/^[a-z' -]{3,}$/.test(k) ? w.key.startsWith(k) : /[\u3400-\u9fff]/.test(k) && w.zh.includes(k)));
    return hits.slice(0, 20).map(w => ({ kind: 'word', name: w.word, about: String(w.zh || '').split('\n')[0], open: { tool: 'words_word', args: { word: w.word } } }));
  });

  // A question's id says how it was asked and what was offered, in the order shown: nothing is kept between
  // asking and answering ("m-1f-8a-1f-20-3": from its meaning, word 0x1f of the list, those four offered).
  const idOf = q => [SHORT[q.type], q.word.i.toString(36), ...(q.choices || []).map(c => q.byKey.get(c.key).i.toString(36))].join('-');
  const readId = (id, words) => {
    const [t, i, ...rest] = String(id || '').split('-');
    const word = words[parseInt(i, 36)];
    if (!LONG[t] || !word) fail(`"${id}" is no question’s id: use the ids words_quiz gave.`);
    return { type: LONG[t], word, offered: rest.map(x => words[parseInt(x, 36)]).filter(Boolean) };
  };

  return [
    {
      name: 'words_progress',
      title: 'Words: progress and the day',
      description: 'How the person’s vocabulary study is going in Orbit Words (單字, 學測/英檢 lists): today’s answers against the day’s goal and the streak, words learnt, mastered (box 4+), due today and missed, each level’s count, this week’s accuracy and time, XP and level, words due the next 7 days, the words that slip most, 拼字比賽 scores, and 今日單字. e.g. "我背了幾個字？", "Am I keeping my streak?"',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const s = stateIn(v);
          const d = await listOf(ctx);
          const words = d?.words || [];
          const learnt = Object.values(s.progress).filter(p => p.b);
          const c = Wr.catCounts(words, s.progress, { marks: s.marks, now });
          const week = Wd.periodOf(s.days, s.log, 7, now);
          const rank = Wd.levelOf(Wd.xpOf(s.progress));
          const wotd = d && Wl.wordOfDay(words, now, s.levels);
          const contest = contestStats(s.ct, totalOf(PAPERS.full));
          return {
            ...today(s, now),
            bestStreak: Wd.bestStreak(s.days),
            learnt: learnt.length,
            mastered: learnt.filter(p => p.b >= Wl.MASTERED).length,
            dueToday: learnt.filter(p => p.d <= Wl.dayNum(now)).length,
            missedLastTime: learnt.filter(p => p.o === 2).length,
            bookmarked: Object.values(s.marks).filter(m => m?.[0] === 1).length,
            ...(d ? { studying: { due: c.due, learning: c.learning }, byLevel: Wr.levelBreakdown(words, s.progress) } : { unread: ['word list'] }),
            thisWeek: { answers: week.answers, right: week.right, accuracy: pct(week.accuracy), minutes: Math.round(week.seconds / 60) },
            xp: Wd.xpOf(s.progress),
            rank: `Lv.${rank.level} ${rank.title}`,
            dueNext7Days: Wr.forecast(s.progress, 7, now).map(x => x.n),
            slipMost: Wl.hardest(words, s.progress, 5).map(w => ({ word: w.word, meaning: Wl.shortMeaning(w.zh), forgotten: s.progress[w.key].l })),
            ...(contest ? { contest: { last: contest.last, best: contest.best, of: contest.max, taken: contest.n } } : {}),
            ...(wotd ? { wordOfTheDay: { word: wotd.word, meaning: meaningOf(wotd), level: wotd.level } } : {}),
            levels: s.levels || [],
            mode: s.mode || null,
            url: `${APP}#progress`,
            next: 'words_quiz asks the person today’s words.'
          };
        })
    },
    {
      name: 'words_list',
      title: 'Words: a list of words',
      description: 'Words in Orbit Words by group, each with its Chinese meaning, KK, level and how well it’s known: due (該複習), missed (答錯, last answer wrong), learning (not yet mastered), marked (收藏), new (not learnt yet, the likeliest to be missed first), mastered, or all. By level and by a part of the word or its meaning if given. e.g. "today’s review words" → due; "第五級我還不會的字" → new, levels [5]. To test the person, use words_quiz.',
      inputSchema: schema({ group: S('Which words', { enum: ['due', 'missed', 'learning', 'marked', 'new', 'mastered', 'all'] }), levels: L('Only these levels, 1–6 (new: the person’s own levels when left out)', { type: 'integer', minimum: 1, maximum: 6 }), find: S('Only words with this in them: English, or Chinese in the meaning'), limit: N('At most this many (default 50, max 300)') }, ['group']),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const s = stateIn(v);
          const { words } = await need(ctx);
          const n = Math.max(1, Math.min(300, Number(a.limit) || 50));
          const g = a.group;
          let list = GROUPS[g] ? Wr.reviewList(words, s.progress, GROUPS[g], { marks: s.marks, query: a.find || '', now }) : g === 'new' ? Wl.toStudy(words, s.progress, { levels: levelsOf(s, a), n: words.length }).filter(w => Wr.matches(w, a.find)) : g === 'mastered' || g === 'all' ? Wr.browse(words, s.progress, { state: g, query: a.find || '', marks: s.marks }) : fail('group is due, missed, learning, marked, new, mastered or all.');
          if (a.levels?.length) list = list.filter(w => a.levels.map(Number).includes(w.level));
          return { group: g, count: list.length, words: list.slice(0, n).map(w => shown(w, s.progress[w.key], now)), url: `${APP}#list` };
        })
    },
    {
      name: 'words_word',
      title: 'Words: one word in full',
      description: 'One English word as Orbit Words teaches it: every meaning in Chinese, KK, level, its forms, an example sentence, the words it’s mixed up with, and how the person is doing with it (box 1–5, 4+ mastered; answers, chance they still recall it, next review, their own misspellings). e.g. "abandon 是什麼意思？"',
      inputSchema: schema({ word: S('The English word') }, ['word']),
      annotations: RO,
      run: async (a, ctx) => {
        const [d, more, hints] = await Promise.all([listOf(ctx), moreOf(ctx), hintsOf(ctx)]);
        const k = Wl.keyOf(a.word);
        const w = d?.byKey.get(k);
        const mine = await view(ctx, 'vocab', (v, now) => {
          const s = stateIn(v);
          const p = s.progress[k];
          const info = Wr.wordInfo(p, now, Wl.personalFactor(s.cal));
          return {
            learnt: Boolean(p?.b),
            ...(p?.b ? { box: p.b, mastered: p.b >= Wl.MASTERED, answers: p.n, right: p.r, stillRecalls: pct(info.recall), due: p.d <= Wl.dayNum(now) ? 'today' : dueDay(p), ...(p.o === 2 ? { lastMissed: true } : {}), ...(p.l ? { forgotten: p.l } : {}), ...(p.c?.length ? { mixedUpWith: p.c } : {}), ...(p.x?.length ? { misspeltAs: p.x } : {}) } : {}),
            bookmarked: Wr.isMarked(s.marks, k)
          };
        });
        const m = more?.get(k);
        const common = hints?.get(k)?.common;
        return {
          word: w?.word || k,
          ...(w ? { meaning: meaningOf(w), ...(w.ph ? { kk: `[${w.ph}]` } : {}), level: w.level } : d ? { inList: false, note: 'Not one of the 學測 list’s words: Orbit Words doesn’t teach it.' } : { unread: ['word list'] }),
          ...(m?.forms?.length ? { forms: m.forms } : {}),
          ...(m?.en ? { example: { en: m.en, zh: m.zh } } : {}),
          ...(common?.length ? { easilyConfusedWith: common.map(x => ({ word: x, meaning: Wl.shortMeaning(d?.byKey.get(x)?.zh) })) } : {}),
          ...mine,
          ...(w ? { url: urlOf(k) } : {})
        };
      }
    },
    {
      name: 'words_quiz',
      title: 'Words: ask the person a round',
      description: 'A round of vocabulary questions from Orbit Words, picked as the app picks them (due and slipping words first, then new ones; wrong options the ones most easily mixed up). Ask them one or a few at a time, don’t give the answers away, then send what the person answered to words_answer, which marks it and records it: a real review. e.g. "考我單字", "quiz me on the words I missed" → from: missed.',
      inputSchema: schema({ count: N('How many, 1–30 (default 10)'), from: S('Which words: usual (default: due, then new) | due | missed | marked | new', { enum: ['usual', 'due', 'missed', 'marked', 'new'] }), words: L('Or exactly these words'), levels: L('Only these levels, 1–6 (default the person’s own)', { type: 'integer', minimum: 1, maximum: 6 }), mode: S('smart (default: by how well each is known) | meaning (English → Chinese) | word (Chinese → English) | sentence (fill the blank) | cloze (missing letters) | letters (unscramble)', { enum: MODES }) }),
      annotations: RO,
      run: async (a, ctx) => {
        const [d, more, hints] = await Promise.all([need(ctx), moreOf(ctx), hintsOf(ctx)]);
        const { words, byKey } = d;
        return view(ctx, 'vocab', (v, now) => {
          const s = stateIn(v);
          const size = Math.max(1, Math.min(30, Math.round(Number(a.count) || 10)));
          const levels = levelsOf(s, a);
          const factor = Wl.personalFactor(s.cal);
          const only = list => (a.levels?.length ? list.filter(w => levels.includes(w.level)) : list);
          const missing = (a.words || []).filter(w => !byKey.has(Wl.keyOf(w)));
          const from = a.from || 'usual';
          const list = a.words?.length
            ? a.words.map(w => byKey.get(Wl.keyOf(w))).filter(Boolean).slice(0, 30)
            : from === 'missed' || from === 'marked'
              ? Wl.spread(only(Wr.reviewList(words, s.progress, GROUPS[from], { marks: s.marks, now })).slice(0, size))
              : from === 'new'
                ? Wl.spread(Wl.toStudy(words, s.progress, { levels, n: size }))
                : Wl.pickRound(words, s.progress, { levels, size, now, skip: new Set(s.study), factor, dueOnly: from === 'due' });
          if (!list.length) return { questions: [], ...(missing.length ? { notInList: missing } : {}), note: from === 'due' ? 'Nothing is due today.' : 'No words there to ask.' };
          const used = {};
          const mode = a.mode || (MODES.includes(s.mode) ? s.mode : 'smart');
          const questions = list.map((w, i) => {
            const p = s.progress[w.key];
            // (By ear and dictated are the app's own voice: asked here from the meaning, and by its missing letters.)
            const smart = mode === 'smart' ? (p?.b ? Wl.smartType(p, Math.random, w, used) : 'meaning') : mode;
            let type = { listen: 'meaning', spell: /\s/.test(w.word) ? 'word' : 'cloze' }[smart] || smart;
            const inSentence = type === 'sentence' ? sentenceQuestion(w, more?.get(w.key), words) : null;
            if (type === 'sentence' && !inSentence) type = 'word';
            used[type] = (used[type] || 0) + 1;
            const q = inSentence ? { type, word: w, ...inSentence } : Wl.makeQuestion(w, type, words, { p, common: hints?.get(w.key)?.common || [] });
            const ask = {
              meaning: () => ({ ask: `${w.word} 是什麼意思？` }),
              word: () => ({ ask: `「${Wl.shortMeaning(w.zh)}」的英文是？` }),
              sentence: () => ({ ask: `${q.before}____${q.after}` }),
              cloze: () => ({ ask: `${Wl.clozeText(w.word, q.gaps)}：${Wl.shortMeaning(w.zh)}` }),
              letters: () => ({ ask: `${q.letters.join(' ')}：${Wl.shortMeaning(w.zh)}` })
            }[type]();
            return { n: i + 1, id: idOf({ ...q, byKey }), ...ask, ...(q.choices ? { choices: q.choices.map((c, j) => `${'ABCD'[j]}. ${c.text}`) } : { answerBy: 'typing the word' }), ...(p?.b ? {} : { newWord: true }) };
          });
          return { questions, ...(missing.length ? { notInList: missing } : {}), ...today(s, now), next: 'Send each answer to words_answer: { id, answer } (a letter, the text, or "" with unknown: true for 不認識).' };
        });
      }
    },
    {
      name: 'words_answer',
      title: 'Words: mark and record answers',
      description: 'Mark what the person answered to words_quiz’s questions and record it in Orbit Words, as if answered in the app: each word’s memory, next review, today’s count and streak. Says for each whether it was right, the right answer and its meaning. Send only what the person really answered, each once.',
      inputSchema: schema({ answers: { type: 'array', minItems: 1, maxItems: 30, description: 'What they answered', items: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: S('The question’s id, from words_quiz'), answer: S('Their answer: the choice’s letter (B) or its text, or the word they typed'), unknown: B('true: they said they don’t know it (不認識)'), correct: B('Only when they explained a meaning in their own words: whether you judge it right'), seconds: N('How long they took, if known') } } } }, ['answers']),
      annotations: RW,
      run: async (a, ctx) => {
        const { words, byKey } = await need(ctx);
        if (!Array.isArray(a.answers) || !a.answers.length) fail('answers is a list of { id, answer }.');
        if (a.answers.length > 30) fail('At most 30 answers at a time.');
        const read = a.answers.map(x => ({ x, ...readId(x.id, words) }));
        if (new Set(read.map(r => r.x.id)).size !== read.length) fail('The same question twice: send each once.');
        const marked = read.map(({ x, type, word, offered }) => {
          const said = String(x.answer ?? '').trim();
          if (!said && !x.unknown && x.correct == null) fail(`No answer for ${x.id}.`);
          const letter = /^[A-Da-d]$/.test(said) && offered.length ? offered['ABCD'.indexOf(said.toUpperCase())] : null;
          const label = w => (type === 'meaning' ? Wl.shortMeaning(w.zh) : w.word);
          const plain = t => t.replace(/^[A-D][.．、]\s*/, '').replace(/\s+/g, '');
          const picked = letter || offered.find(w => plain(label(w)) === plain(said) || Wl.sameWord(plain(said), w.word)) || (type === 'meaning' ? null : byKey.get(Wl.keyOf(said))) || null;
          const right = x.unknown ? false : picked ? picked.key === word.key : typeof x.correct === 'boolean' ? x.correct : type === 'meaning' ? null : Wl.sameWord(said, word.word);
          if (right == null) fail(`${x.id}: "${said}" isn’t one of the choices. Send the letter, or say whether it’s right (correct) if they answered in their own words.`);
          return { x, type, word, said, right, other: !right && picked && picked.key !== word.key ? picked : null };
        });
        return edit(ctx, 'vocab', (v, now) => {
          const s = stateIn(v);
          const before = Wd.streakOf(s.days, now);
          let earned = 0;
          const results = marked.map(({ x, type, word, said, right, other }, i) => {
            const was = s.progress[word.key];
            const res = Wd.takeAnswer(s, word, right, { type, ms: x.seconds > 0 ? Math.min(600, x.seconds) * 1000 : 0, other: other?.key, typed: !right && !other && (type === 'cloze' || type === 'letters') ? said : '', check: !was?.b && !was?.n, how: x.unknown ? 'u' : '', dev: 'ai-app', now: now + i });
            const xp = Wd.answerXp({ correct: right, firstMastery: res.firstMastery });
            earned += xp;
            return { word: word.word, right, ...(right ? {} : { theyAnswered: x.unknown ? '不認識' : other?.word || said }), meaning: meaningOf(word), ...(other ? { mixedUpWith: { word: other.word, meaning: Wl.shortMeaning(other.zh) } } : {}), nextReview: res.p.d <= Wl.dayNum(now) ? 'today' : dueDay(res.p), ...(res.firstMastery ? { mastered: true } : {}), xp };
          });
          const { study, ...rest } = s;
          const out = Wl.packProgress({ ...rest, study: study.filter(k => !s.progress[k]?.b), size: s.opt.size || 10 });
          const streak = Wd.streakOf(s.days, now);
          return {
            value: { ...v, ...out, levels: v.levels, mode: v.mode },
            result: { right: results.filter(r => r.right).length, of: results.length, results, xpEarned: earned, ...today(s, now), ...(streak > before ? { streakKept: true } : {}), next: 'A missed word is worth asking again at the end (words_quiz words: […]).' }
          };
        });
      }
    },
    {
      name: 'words_bookmark',
      title: 'Words: bookmark a word, or set what’s studied',
      description: 'Bookmark (收藏, on: true) or un-bookmark (on: false) an English word in Orbit Words, so it shows in its 收藏 deck; or set the levels studied (`levels`, 1–6) and the round’s size (`round`: 10, 20 or 30). Doesn’t change how well a word is known.',
      inputSchema: schema({ word: S('The English word'), on: B('true to bookmark (default), false to remove'), levels: L('The levels studied, e.g. [4, 5]', { type: 'integer', minimum: 1, maximum: 6 }), round: N('Words a round: 10, 20 or 30', { enum: [10, 20, 30] }) }),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'vocab', (v, now) => {
          const result = {};
          if (a.word != null) {
            const k = Wl.keyOf(a.word);
            if (!k || k.length > 40) fail('word is one English word or phrase.');
            v.marks = { ...obj(v.marks), [k]: [a.on === false ? 0 : 1, Math.round(now / 1000)] };
            Object.assign(result, { word: k, bookmarked: a.on !== false });
          }
          if (a.levels || a.round) {
            if (a.levels) {
              const levels = [...new Set(a.levels.map(Number))].filter(l => Wl.LEVELS.includes(l)).sort();
              if (!levels.length) fail('levels are 1 to 6.');
              v.levels = result.levels = levels;
            }
            if (a.round) {
              if (![10, 20, 30].includes(Number(a.round))) fail('round is 10, 20 or 30.');
              const { size, ...opt } = obj(v.opt);
              v.opt = Number(a.round) === 10 ? opt : { ...opt, size: Number(a.round) };
              result.round = Number(a.round);
            }
            // (When they were set, as the app counts it: the newer copy's settings stand.)
            v.st = Math.round(now / 1000);
          }
          if (!Object.keys(result).length) fail('Give a word to bookmark, or levels or round to set.');
          return { value: v, result };
        })
    }
  ];
}
