// ---- 大學選系 (Apply, jaypengx.com/apply/) -------------------------------------------------
// Its departments, 落點, what-ifs and 考古題 are the app's own answers (Apply ask.mjs, asked through ctx.deps.ask):
// sent the 級分 to judge by and what is asked about, never whose they are. What the person saved is read and
// changed here, one code (Apply src/app.js packState): z + base64url(4-byte length, raw deflate of the JSON), or
// j + base64url(JSON); a phone takes the copy with the newer `at`.
import { fail, schema, S, N, B, L, RO, RW, DEL, UNDO, askFor, dayArg, dayOf, isDay, obj, rid } from './common.js';

const unb64u = t => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const b64u = u8 => {
  let b = '';
  for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const through = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
export async function unpackApply(code) {
  const c = String(code || '').trim();
  const raw = c[0] === 'j' ? unb64u(c.slice(1)) : c[0] === 'z' ? await through(unb64u(c.slice(1)).subarray(4), new DecompressionStream('deflate-raw')) : null;
  const st = raw && JSON.parse(new TextDecoder().decode(raw));
  return st?.v === 1 ? st : null;
}
export async function packApply(st) {
  const raw = new TextEncoder().encode(JSON.stringify(st));
  const z = await through(raw, new CompressionStream('deflate-raw'));
  const out = new Uint8Array(z.length + 4);
  new DataView(out.buffer).setUint32(0, raw.length, true);
  out.set(z, 4);
  return `z${b64u(out)}`;
}

const SUBJECTS = ['國', '英', '數A', '數B', '社', '自'];
const EXTRA = { 聽: '英聽 A/B/C/F', 識: 'APCS 觀念 1–5', 實: 'APCS 實作 1–5' };
const AST = ['數甲', '數乙', '物', '化', '生', '歷', '地', '公'];
const PLAN_MAX = 6;
const MOCK_MAX = 30;
const scoresOf = sc => Object.fromEntries([...SUBJECTS, ...Object.keys(EXTRA)].filter(k => sc?.[k] != null && sc[k] !== '').map(k => [k, sc[k]]));
const G = max => ({ type: ['integer', 'null'], minimum: 0, maximum: max });
const SCORES = (what, extra = {}) => ({ type: 'object', additionalProperties: false, description: `${what} 級分 1–15 by subject: 國 國文, 英 英文, 數A, 數B, 社 社會, 自 自然. ${Object.entries(EXTRA).map(([k, v]) => `${k} ${v}`).join(', ')}.`, properties: { ...Object.fromEntries(SUBJECTS.map(k => [k, G(15)])), 聽: { type: ['string', 'null'], enum: ['A', 'B', 'C', 'F', null] }, 識: G(5), 實: G(5) }, ...extra });
const CODE = '校系代碼: six digits for 個人申請, four for 分發入學';
const FILTERS = {
  path: S('申請 (個人申請, default) or 分發 (分發入學, by 分科)', { enum: ['申請', '分發'] }),
  where: L('北 中 南 東 離島, or cities: 臺南市'),
  fields: L('學群: 資訊 工程 數理化 醫藥衛生 生命科學 生物資源 地球環境 建築設計 藝術 社會心理 大眾傳播 外語 文史哲 教育 法政 管理 財經 遊憩運動'),
  school: S('公立 or 私立', { enum: ['公立', '私立'] })
};

export function applyTools({ current, writeApp, pub, finder }) {
  const ask = (ctx, q, args) => askFor(ctx, 'apply', 'apply', q, args);
  async function saved(ctx) {
    const { doc, value } = await current(ctx, 'apply');
    if (!doc.exists || value == null) return { doc, st: null };
    const st = typeof value === 'string' ? await unpackApply(value).catch(() => null) : value?.v === 1 ? value : typeof value?.code === 'string' ? await unpackApply(value.code).catch(() => null) : null;
    return st ? { doc, st } : fail('大學選系’s saved code can’t be read here.');
  }
  const mockIn = st => (st?.src && st.src !== 'test' ? (st.mocks || []).find(m => m.id === st.src) : null) || null;
  // What a 落點 is judged on, and nothing else of the person's (`given`: other 級分, asked about instead).
  const youOf = (st, given) => {
    if (given && Object.values(given).some(v => v != null && v !== '')) return { scores: given, ...(st?.stdYear ? { stdYear: st.stdYear } : {}) };
    if (!st) return null;
    const m = mockIn(st);
    return { scores: st.scores, stdYear: st.stdYear, ...(st.stdYear === 'custom' ? { stdCustom: st.stdCustom } : {}), ...(m ? { mock: { s: m.s, std: m.std } } : {}), ast: { src: st.astSrc, pick: st.astPick, own: st.ast } };
  };
  const judgedOn = (st, given) => (given ? 'the scores given' : !st ? null : mockIn(st) ? `模考：${mockIn(st).n}` : Object.keys(scoresOf(st.scores)).length ? '學測級分' : null);
  async function change(ctx, fn) {
    const { doc, st } = await saved(ctx);
    if (!st) fail('大學選系 has nothing saved on this Pass yet: open jaypengx.com/apply/ and sign in once first.');
    const result = await fn(st);
    // (How it looks, and which device has met the Pass, stay each device's own.)
    const { theme, paired, ...rest } = st;
    const savedVersion = await writeApp(ctx, 'apply', doc, await packApply({ ...rest, at: Math.max(ctx.deps.now(), (Number(st.at) || 0) + 1) }));
    return { ...result, savedVersion, note: `Saved. 大學選系 shows it the next time it reads the Pass (at once when opened). ${UNDO}` };
  }
  const mocksShown = st => (st.mocks || []).map(m => ({ id: m.id, name: m.n, date: m.d, scores: scoresOf(m.s), ...(m.std ? { standards: m.std } : {}), ...(st.src === m.id ? { inUse: true } : {}) })).sort((x, y) => String(x.date).localeCompare(String(y.date)));
  // The question's own pictures (a figure, a table, a formula 大考中心 drew), for an AI that can look.
  async function withPictures(ctx, out) {
    const paths = [...new Set(out.questions.flatMap(q => q.pictures || []))].filter(p => /^exams\/img\/[\w-]+\.webp$/.test(p)).slice(0, 6);
    const images = (await Promise.all(paths.map(async p => ({ path: p, data: await pub(ctx, 'siteFile64', `apply/${p}`) })))).filter(x => x.data);
    return { ...out, ...(images.length ? { images: images.map(x => ({ name: x.path, mimeType: 'image/webp', data: x.data })) } : {}) };
  }

  finder('apply', async (q, ctx) => (await ask(ctx, 'find', { q, limit: 20 })).depts.map(d => ({ kind: '校系', name: d.name, about: `${d.city}，校系代碼 ${d.code}`, open: { tool: 'apply_dept', args: { codes: [d.code] } } })));

  return [
    {
      name: 'apply_saved',
      title: '大學選系: scores, 模考, chosen 校系 and practice',
      description: '大學選系 (116 學年度 university applications): the person’s 學測 級分, 分科, each 模考 with that exam’s 五標, which of them 落點 is judged on, the six 志願 in order and the 候選 with each one’s chance (reach), clashing 甄試 days, and 考古題 practice so far. Use for “我選了哪些校系”, “我的志願穩嗎”, “我模考進步了嗎”.',
      inputSchema: schema({}),
      annotations: RO,
      run: async (a, ctx) => {
        const { st } = await saved(ctx);
        if (!st) return { note: 'Nothing saved in 大學選系 yet.' };
        const plan = st.plan || [];
        const fav = (st.fav || []).filter(c => !plan.includes(c));
        const r = plan.length || fav.length ? await ask(ctx, 'list', { codes: [...plan, ...fav], you: youOf(st) }).catch(() => null) : { depts: [], clashes: [] };
        const by = new Map((r?.depts || []).map(({ schoolId, limit, ...d }) => [d.code, d]));
        const ex = obj(st.ex);
        const wrong = {};
        for (const k of ex.wrong || []) wrong[k.split('#')[0]] = (wrong[k.split('#')[0]] || 0) + 1;
        return {
          scores: scoresOf(st.scores),
          ...(st.astSrc === 'own' && st.ast ? { ast: st.ast } : {}),
          judgedOn: judgedOn(st),
          ...(st.stdYear ? { standardsYear: st.stdYear } : {}),
          mocks: mocksShown(st),
          plan: plan.map((c, i) => ({ order: i + 1, code: c, ...by.get(c) })),
          candidates: fav.map(c => ({ code: c, ...by.get(c) })),
          ...(r?.clashes?.length ? { clashes: r.clashes } : {}),
          practice: { bySubject: Object.fromEntries(Object.entries(obj(ex.acc)).map(([k, [right, done]]) => [k, { right, answered: done }])), papers: Object.entries(obj(ex.hist)).flatMap(([paper, hs]) => (hs || []).map(h => ({ paper, date: h.d, got: h.g, of: h.m, minutes: Math.round((h.t || 0) / 60) }))), wrongByPaper: wrong },
          ...(r ? {} : { note: '校系 names and chances couldn’t be read just now; the codes are 校系代碼.' })
        };
      }
    },
    {
      name: 'apply_find',
      title: '大學選系: find 校系, and the chance at each',
      description: 'University departments (校系) by name and filters, each with the person’s chance: reach 有把握, 差一點, 很難 or 沒資料, and why, against last year’s lowest. Judged on their saved scores, or on `scores`. Names as students say them: 高雄法律, 高法, 交大資工. Use for “我能上哪些南部公立的法律系”, “which CS departments are within reach”.',
      inputSchema: schema({ query: S('Words: a school, a department, both'), ...FILTERS, reach: L('Only these chances', { enum: ['有把握', '差一點', '很難', '沒資料'] }), without: L('No 面試, 筆試, or 到校 (nothing on campus)', { enum: ['面試', '筆試', '到校'] }), skip: L('Leave out departments that screen on these subjects', { enum: [...SUBJECTS, '聽'] }), kinds: L('組別 (default 一般 公費 APCS)', { enum: ['一般', '公費', 'APCS', '術科', '扶弱', '青儲'] }), scores: SCORES('Judge on these instead of the saved ones:'), sort: S('safe surest first (default), hard hardest first, date earliest 甄試, quota most places', { enum: ['safe', 'hard', 'easy', 'date', 'quota'] }), limit: N('How many (default 15, max 40)'), from: N('Skip this many') }),
      annotations: RO,
      run: async ({ query, scores, ...a }, ctx) => {
        const { st } = await saved(ctx);
        return { judgedOn: judgedOn(st, scores), ...(await ask(ctx, 'find', { ...a, q: query, you: youOf(st, scores) })) };
      }
    },
    {
      name: 'apply_dept',
      title: '大學選系: a 校系 in full, or up to four side by side',
      description: 'One 校系 in full: 檢定, 篩選倍率 with last year’s lowest, the person’s chance and why, 二階 percentages, 審查資料, interview, every date (payment, upload, 甄試, 放榜), fee, places, the same department by 分發, the official page. Several codes: to compare. Use for “政大法律怎麼考”, “比較這兩個系”, “甄試是哪一天”.',
      inputSchema: schema({ codes: L(`Up to four. ${CODE}`), query: S('Or a name: 中央資工'), scores: SCORES('Judge on these instead of the saved ones:') }),
      annotations: RO,
      run: async (a, ctx) => {
        if (!a.codes?.length && !a.query) fail('Give a 校系 code, or a school and department name.');
        const { st } = await saved(ctx);
        return { judgedOn: judgedOn(st, a.scores), ...(await ask(ctx, 'dept', { codes: a.codes, q: a.query, you: youOf(st, a.scores) })) };
      }
    },
    {
      name: 'apply_improve',
      title: '大學選系: what more 級分 would do, and which path',
      description: 'For each subject, how many departments 1–5 more 級分 would improve or open; what blocks most departments; what other scores (`whatIf`) would change; and whether 個人申請 or 分發入學 suits these scores. Use for “我該先讀哪一科”, “英文考到 13 差多少”, “申請還是分科”.',
      inputSchema: schema({ whatIf: SCORES('Only the subjects that change, on the same scale as the scores in use:'), only: S('志願, 候選, or all departments under the filters (default)', { enum: ['志願', '候選', '全部'] }), ...FILTERS }),
      annotations: RO,
      run: async ({ whatIf, only, ...a }, ctx) => {
        const { st } = await saved(ctx);
        if (!st) fail('No scores are saved in 大學選系 yet; apply_find takes scores directly.');
        const codes = only === '志願' ? st.plan || [] : only === '候選' ? (st.fav || []).filter(c => !(st.plan || []).includes(c)) : [];
        if (only && only !== '全部' && !codes.length) fail(`${only} is empty.`);
        return { judgedOn: judgedOn(st), ...(await ask(ctx, 'improve', { ...a, codes, scores: whatIf, you: youOf(st) })) };
      }
    },
    {
      name: 'apply_questions',
      title: '大學選系: real past exam questions (考古題)',
      description: '大考中心’s own 學測 and 分科 questions, 111–115: random ones of a subject, one paper’s by number, or the person’s 錯題本. Answers and marking guides only with `answers`. To quiz: ask without answers, put the question as it is, then send what they say to apply_answer. Use for “考我五題數A”, “複習我的錯題”, “115 學測社會第 20 題”.',
      inputSchema: schema({ subject: S('國綜 國寫 英文 數學A 數學B 社會 自然 數學甲 數學乙 物理 化學 生物 歷史 地理 公民與社會'), from: S('錯題本: only ones the person got wrong', { enum: ['錯題本'] }), year: N('111–115'), exam: S('學測 or 分科', { enum: ['學測', '分科'] }), topic: S('A part of the subject: 機率統計, 詞彙題, 歷史'), type: S('單選 多選 選填 非選擇題 (written)', { enum: ['單選', '多選', '選填', '非選擇題'] }), paper: S('One paper’s id: gsat-115-ma'), numbers: { type: 'array', items: { type: ['integer', 'string'] }, description: 'Its question numbers' }, count: N('How many (default 5, max 20)'), pictures: B('Also questions with figures, sent as pictures'), answers: B('Give the answers and marking guides too'), list: B('List the papers instead') }),
      annotations: RO,
      run: async ({ from, pictures, ...a }, ctx) => {
        let keys;
        if (from === '錯題本') {
          const { st } = await saved(ctx);
          const all = obj(st?.ex).wrong || [];
          if (!all.length) return { questions: [], note: '錯題本 is empty.' };
          const fits = a.subject || a.year || a.exam ? new Set((await ask(ctx, 'questions', { subject: a.subject, year: a.year, exam: a.exam, list: true })).papers.map(p => p.paper)) : null;
          keys = all.filter(k => !fits || fits.has(k.split('#')[0]));
          if (!keys.length) return { questions: [], note: '錯題本 has none of these.' };
        }
        const out = await ask(ctx, 'questions', keys ? { keys, count: a.count, answers: a.answers } : { ...a, withPictures: pictures });
        return out.questions ? withPictures(ctx, { ...out, ...(keys ? { inWrongBook: keys.length } : {}) }) : out;
      }
    },
    {
      name: 'apply_answer',
      title: '大學選系: mark an answer to a past question',
      description: 'Marks the person’s own answer by 大考中心’s rules and records it as 練習 does: their right-answer rate, and the 錯題本 (wrong goes in, right comes out). Send only what the person answered, never your own. A written question (非選擇題) comes back with the official guide for you to mark by, and isn’t recorded.',
      inputSchema: schema({ paper: S('The question’s paper: gsat-115-ma'), number: { type: ['integer', 'string'], description: 'Its number' }, answer: S('The option (B, 2), all of a 多選 (ACD), or 選填’s blanks in order (−12)') }, ['paper', 'number', 'answer']),
      annotations: RW,
      run: async (a, ctx) => {
        const { key, subject, ...r } = await ask(ctx, 'mark', { paper: a.paper, number: a.number, answer: a.answer });
        if (r.written) return { ...r, note: 'Mark it by the guide, part by part. Nothing was recorded.' };
        const { st } = await saved(ctx);
        if (!st) return { ...r, note: 'Not recorded: 大學選系 has nothing saved on this Pass yet.' };
        return change(ctx, now => {
          const ex = (now.ex = obj(now.ex));
          const acc = (ex.acc = obj(ex.acc));
          const [right, done] = acc[subject] || [0, 0];
          acc[subject] = [right + (r.right ? 1 : 0), done + 1];
          const wrong = (ex.wrong || []).filter(k => k !== key);
          ex.wrong = (r.right ? wrong : [...wrong, key]).slice(-400);
          return { ...r, 錯題本: ex.wrong.length };
        });
      }
    },
    {
      name: 'apply_scores_set',
      title: '大學選系: set scores, add or change a 模考',
      description: 'Changes the person’s scores: `scores` their 學測 級分 (or target), `ast` their 分科 (0–60), `mock` a 模考 added, changed or removed (翰林’s 五標 are filled in by name), `use` which of them 落點 is judged on. Only the subjects given change; null means 沒考. Use for “我三模國文 12 英文 9，記下來”.',
      inputSchema: schema({
        scores: SCORES('學測'),
        ast: { type: 'object', additionalProperties: false, description: `分科 0–60 級分: ${AST.join(' ')}. null: not taking it.`, properties: Object.fromEntries(AST.map(k => [k, G(60)])) },
        mock: { type: 'object', additionalProperties: false, description: 'A 模考: its id (from apply_saved) to change one, else its name', properties: { id: S('Which one'), name: S('第一次學測模擬考 … 第四次學測模擬考 are 翰林’s; or its own name'), date: S('YYYY-MM-DD'), scores: SCORES('Its'), standards: { type: 'object', description: 'Its 五標, if the person has them: { 國: { 頂標, 前標, 均標, 後標, 底標 } }' }, remove: B('Delete this 模考') } },
        use: S('學測, or a 模考’s id: what 落點 is judged on')
      }),
      annotations: DEL,
      run: async (a, ctx) => {
        if (!a.scores && !a.ast && !a.mock && !a.use) fail('Nothing to change: give scores, ast, mock or use.');
        const { st: before } = await saved(ctx);
        const was = a.mock && before && (a.mock.id ? (before.mocks || []).find(m => m.id === a.mock.id) : (before.mocks || []).find(m => m.n === a.mock.name && (!a.mock.date || m.d === a.mock.date)));
        if (a.mock?.id && !was) fail(`No 模考 with id ${a.mock.id}; apply_saved lists them.`);
        if (a.mock?.remove && !was) fail('Which 模考? Give its id (apply_saved lists them).');
        if (a.mock && !a.mock.remove && !a.mock.name && !was) fail('A 模考 needs its name.');
        const put = (sc, over) => ({ ...sc, ...Object.fromEntries(Object.entries(over || {}).map(([k, v]) => [k, v ? String(v) : ''])) });
        if (a.mock?.date && !isDay(a.mock.date)) dayArg(a.mock.date, ctx.deps.now());
        const rec = a.mock && !a.mock.remove ? await ask(ctx, 'mock', { name: a.mock.name || was?.n, date: a.mock.date ? dayArg(a.mock.date, ctx.deps.now()) : was?.d, scores: put(was?.s, a.mock.scores), standards: a.mock.standards || was?.std }) : null;
        return change(ctx, st => {
          const said = {};
          st.mocks = st.mocks || [];
          if (a.scores) said.scores = scoresOf((st.scores = put(st.scores, a.scores)));
          if (a.ast) {
            const own = { ...obj(st.ast) };
            for (const [k, v] of Object.entries(a.ast)) if (v == null) delete own[k];
            else own[k] = String(v);
            st.ast = own;
            st.astSrc = 'own';
            said.ast = own;
          }
          if (a.mock?.remove) {
            st.mocks = st.mocks.filter(m => m.id !== was.id);
            if (st.src === was.id) st.src = 'test';
            said.removed = { name: was.n, date: was.d, scores: scoresOf(was.s) };
          } else if (rec) {
            const at = was ? st.mocks.findIndex(m => m.id === was.id) : -1;
            if (at < 0 && st.mocks.length >= MOCK_MAX) fail(`${MOCK_MAX} 模考 are kept at most; remove one first.`);
            const m = { id: was?.id || rid('', 8), n: rec.n, d: rec.d || dayOf(ctx.deps.now()), s: rec.s, std: rec.std };
            if (at < 0) st.mocks.push(m);
            else st.mocks[at] = m;
            // (As the app: a 模考 just saved is the one 落點 is judged on.)
            if (at < 0 && !a.use) st.src = m.id;
            said.mock = { id: m.id, name: m.n, date: m.d, scores: scoresOf(m.s), standardsFrom: was && !a.mock.standards && was.std ? 'as it was' : rec.standardsFrom || 'none: 學測’s 五標 are used' };
          }
          if (a.use) {
            const to = /^(學測|test)/.test(a.use) ? 'test' : st.mocks.find(m => m.id === a.use || m.n === a.use)?.id || fail(`No 模考 “${a.use}”; apply_saved lists them.`);
            st.src = to;
          }
          return { ...said, judgedOn: judgedOn(st) };
        });
      }
    },
    {
      name: 'apply_list_set',
      title: '大學選系: change the 志願 or 候選',
      description: 'Adds or removes 校系 in the 候選 (candidates) or the six 志願 (choices, in order), or puts the 志願 in a new order. 個人申請 codes only, from apply_find. A 志願 taken out stays a 候選, as in the app. Use for “把中央資工加到候選”, “政大排第一志願”.',
      inputSchema: schema({ list: S('候選 or 志願', { enum: ['候選', '志願'] }), add: L('校系 codes to add'), remove: L('校系 codes to take out'), order: L('志願 only: its codes in the new order, all of them') }, ['list']),
      annotations: DEL,
      run: async (a, ctx) => {
        const add = [...new Set(a.add || [])];
        const remove = a.remove || [];
        if (!add.length && !remove.length && !a.order?.length) fail('Give codes to add, remove, or an order.');
        const { st: before } = await saved(ctx);
        const named = await ask(ctx, 'list', { codes: [...new Set([...add, ...(before?.plan || [])])] });
        const by = new Map(named.depts.map(d => [d.code, d]));
        for (const c of add) if (!/^\d{6}$/.test(c) || !by.get(c) || by.get(c).unknown) fail(`No 個人申請 校系 with code ${c}; apply_find gives the codes.`);
        return change(ctx, st => {
          let plan = [...(st.plan || [])];
          const fav = new Set(st.fav || []);
          if (a.list === '志願') {
            for (const c of remove) if (plan.includes(c)) (plan = plan.filter(x => x !== c)), fav.add(c);
            for (const c of add) if (!plan.includes(c)) plan.push(c), fav.add(c);
            if (plan.length > PLAN_MAX) fail(`${PLAN_MAX} 志願 at most: take one out first.`);
            for (const c of add) {
              const d = by.get(c);
              if (d.limit && plan.filter(x => by.get(x)?.schoolId === d.schoolId).length > d.limit) fail(`${d.name}: that school takes at most ${d.limit} applications from one person.`);
            }
            if (a.order?.length) {
              if (a.order.length !== plan.length || new Set(a.order).size !== plan.length || a.order.some(c => !plan.includes(c))) fail(`order must be these codes, each once: ${plan.join(', ')}.`);
              plan = [...a.order];
            }
          } else {
            const stuck = remove.find(c => plan.includes(c));
            if (stuck) fail(`${stuck} is a 志願; take it out of the 志願 first.`);
            for (const c of remove) fav.delete(c);
            for (const c of add) fav.add(c);
          }
          st.plan = plan;
          st.fav = [...fav];
          return { 志願: plan.map((c, i) => ({ order: i + 1, code: c, name: by.get(c)?.name })), 候選: st.fav.filter(c => !plan.includes(c)).map(c => ({ code: c, ...(by.get(c)?.name ? { name: by.get(c).name } : {}) })) };
        });
      }
    }
  ];
}
