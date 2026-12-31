// ---- Orbit Words (單字) --------------------------------------------------------------
import { TPE, DAY, obj, fail, schema, S, N, B, RO, RW } from './common.js';

export function wordsTools({ pub, kept, view, edit, finder }) {
  // (Orbit-Words lib/words.mjs packProgress: w[key] = [box, due day, answers, right, at (s), …, outcome at 10];
  // marks[key] = [1 marked / 0, when (s)], the later winning; a day is Taiwan's day number.)
  const MASTERED = 4;
  const keyOf = w => String(w || '').normalize('NFKC').toLowerCase().replace(/’/g, "'").trim();
  const dayNum = t => Math.floor((t + TPE) / DAY);
  const rowOf = a => (Array.isArray(a) ? { box: a[0] || 0, due: a[1] || 0, answers: a[2] || 0, right: a[3] || 0, at: (a[4] || 0) * 1000, missed: a[10] === 2 } : null);
  // The list's own senses (Orbit-Words data/words.json: [word, part of speech, level, senses, KK]).
  const dictionary = ctx => kept('words', 6 * 3_600_000, async () => {
    const rows = await pub(ctx, 'siteJson', 'words/data/words.json');
    return Array.isArray(rows) ? new Map(rows.filter(Array.isArray).map(r => [keyOf(r[0]), r])) : null;
  });
  const senseOf = (d, k) => {
    const r = d?.get(k);
    return r ? { meaning: String(r[3] || '').split('\n').join('；'), ...(r[4] ? { kk: `[${r[4]}]` } : {}), level: r[2] } : {};
  };
  const shownWord = (k, r, today) => ({ word: k, box: r.box, mastered: r.box >= MASTERED, answers: r.answers, right: r.right, due: r.due <= today ? 'today' : new Date(r.due * DAY).toISOString().slice(0, 10), ...(r.missed ? { lastMissed: true } : {}) });
  finder('words', async (q, ctx) => {
    const d = await dictionary(ctx);
    if (!d) throw new Error('unread');
    const k = keyOf(q);
    const hits = d.has(k) ? [d.get(k)] : [...d.values()].filter(r => (/^[a-z' -]{3,}$/.test(k) ? keyOf(r[0]).startsWith(k) : /[\u3400-\u9fff]/.test(k) && String(r[3] || '').includes(k)));
    return hits.slice(0, 20).map(r => ({ kind: 'word', name: r[0], about: String(r[3] || '').split('\n')[0], open: { tool: 'words_word', args: { word: r[0] } } }));
  });
  const words = [
    {
      name: 'words_progress',
      title: 'Orbit Words: progress',
      description: 'Orbit Words (單字, 學測/英檢 vocabulary): words learnt, mastered (box 4+), due for review today, missed last time, bookmarked, and the levels being studied.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', (v, now) => {
          const today = dayNum(now);
          const rows = Object.values(obj(v.w)).map(rowOf).filter(r => r?.box);
          return { learnt: rows.length, mastered: rows.filter(r => r.box >= MASTERED).length, dueToday: rows.filter(r => r.due <= today).length, missedLastTime: rows.filter(r => r.missed).length, bookmarked: Object.values(obj(v.marks)).filter(m => m?.[0] === 1).length, levels: v.levels || [], mode: v.mode || null };
        })
    },
    {
      name: 'words_list',
      title: 'Orbit Words: words to review',
      description: 'Words in Orbit Words by group: due (該複習, due today or before), missed (答錯, last answer wrong), learning (not yet mastered) or marked (收藏, bookmarked); each with its Chinese meaning and KK as the app teaches it, its box and answers. For quizzing the person or planning review.',
      inputSchema: schema({ group: S('due | missed | learning | marked', { enum: ['due', 'missed', 'learning', 'marked'] }), limit: N('At most this many (default 50, max 300)') }, ['group']),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const today = dayNum(now);
          const marks = obj(v.marks);
          const all = Object.entries(obj(v.w)).map(([k, x]) => [k, rowOf(x)]).filter(([, r]) => r);
          const fits = {
            due: ([, r]) => r.box && r.due <= today,
            missed: ([, r]) => r.box && r.missed,
            learning: ([, r]) => r.box && r.box < MASTERED && !r.missed,
            marked: ([k]) => marks[k]?.[0] === 1
          }[a.group] || fail('group is due, missed, learning or marked.');
          let list = all.filter(fits);
          if (a.group === 'marked') for (const [k, m] of Object.entries(marks)) if (m?.[0] === 1 && !obj(v.w)[k]) list.push([k, { box: 0, due: today, answers: 0, right: 0 }]);
          list = list.sort((x, y) => x[1].due - y[1].due);
          const n = Math.max(1, Math.min(300, Number(a.limit) || 50));
          const d = await dictionary(ctx);
          return { group: a.group, count: list.length, words: list.slice(0, n).map(([k, r]) => ({ ...shownWord(k, r, today), ...senseOf(d, k) })) };
        })
    },
    {
      name: 'words_word',
      title: 'Orbit Words: one word',
      description: 'One English word in Orbit Words: its meaning in Chinese and KK as the app teaches it, and how the person is doing with it (box 0–6, 4+ mastered; answers, right, when it’s next due, bookmarked).',
      inputSchema: schema({ word: S('The English word') }, ['word']),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'vocab', async (v, now) => {
          const k = keyOf(a.word);
          const r = rowOf(obj(v.w)[k]);
          const d = await dictionary(ctx);
          return { ...(r ? shownWord(k, r, dayNum(now)) : { word: k, learnt: false }), ...senseOf(d, k), ...(d && !d.has(k) ? { inList: false } : {}), bookmarked: obj(v.marks)[k]?.[0] === 1 };
        })
    },
    {
      name: 'words_bookmark',
      title: 'Orbit Words: bookmark a word',
      description: 'Bookmark (收藏, on: true) or un-bookmark (on: false) an English word in Orbit Words, so it shows in its 收藏 deck. Doesn’t change how well the word is known.',
      inputSchema: schema({ word: S('The English word'), on: B('true to bookmark, false to remove') }, ['word', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'vocab', (v, now) => {
          const k = keyOf(a.word);
          if (!k || k.length > 40) fail('word is one English word or phrase.');
          v.marks = { ...obj(v.marks), [k]: [a.on ? 1 : 0, Math.round(now / 1000)] };
          return { value: v, result: { word: k, bookmarked: Boolean(a.on) } };
        })
    }
  ];
  return words;
}
