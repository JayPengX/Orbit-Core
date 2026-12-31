// The AI apps' door, app by app (Jay 12-18: "大幅增加支援範圍，支援所有10個app的眾多功能"):
// tools named for what a person does in each Orbit app (記一筆, 新增待辦, 釘選地點, 追蹤…),
// beside mcp.js's general ones (orbit_read / orbit_change on a whole app's data).
//
// Each change is made the way that app itself makes it, so the app keeps it when it
// merges the Pass's copy with a phone's own (read in each app's own code, 12-18):
//   money    each record by id, newest `u` wins; a removal a tombstone { id, u, del: 1 }
//   orbit    (Orbit Class) the whole timetable, the copy a device last saw or newer
//   transit  the newer copy by `t`        sports  the newer copy by `t`
//   weather  each pin by its own `t`, a removal kept in `gone`, the copy's `t`
//   news     each follow's later word (minutes, negative: let go)
//   vocab    each bookmark's later choice (seconds)
//   beats    each song and list by `u`, a removal a mark { g }
//   law      the newer copy's set of what's followed (`t`)
//   stock    (Orbit Securities) read only: its account is replayed, never written here
// Every write goes over the version just read (doc-store's precondition) and the one it
// replaces is kept, so orbit_history / orbit_restore undo it.
import { toolkit, fail, schema, RO } from './mcp/common.js';
import { moneyTools } from './mcp/money.js';
import { classTools } from './mcp/class.js';
import { transitTools } from './mcp/transit.js';
import { weatherTools } from './mcp/weather.js';
import { newsTools } from './mcp/news.js';
import { wordsTools } from './mcp/words.js';
import { sportsTools } from './mcp/sports.js';
import { beatsTools } from './mcp/beats.js';
import { lawTools } from './mcp/law.js';
import { securitiesTools } from './mcp/securities.js';

export function makeAppTools(h) {
  const k = toolkit(h);
  const { current, pub, kept } = k;

  // ---- 大學選系 (Apply-116) ----------------------------------------------------------------
  // Its Pass copy is one code (Apply-116 src/app.js packState): z + base64url(4-byte length, raw deflate of the
  // JSON), or j + base64url(JSON). Its 校系 are named from the app's own data (its page's #app-data, gzipped).
  const unb64u = t => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const inflate = async (u8, kind) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer());
  async function applyState(code) {
    const c = String(code || '').trim();
    if (c[0] === 'j') return JSON.parse(new TextDecoder().decode(unb64u(c.slice(1))));
    if (c[0] === 'z') return JSON.parse(new TextDecoder().decode(await inflate(unb64u(c.slice(1)).subarray(4), 'deflate-raw')));
    return null;
  }
  const applyDepts = ctx => kept('apply', 12 * 3_600_000, async () => {
    const html = await pub(ctx, 'siteText', 'apply/');
    const b64 = /id="app-data"[^>]*>([^<]+)</.exec(html || '')?.[1];
    if (!b64) return null;
    const d = JSON.parse(new TextDecoder().decode(await inflate(unb64u(b64.trim().replace(/\+/g, '-').replace(/\//g, '_')), 'gzip')));
    const school = new Map((d.schools || []).map(x => [x.id, x.n]));
    return new Map((d.depts || []).map(x => [x.c, { school: school.get(x.sid) || x.sid, dept: x.n, groups: x.g || [] }]));
  });
  const SUBJECTS = ['國', '英', '數A', '數B', '社', '自', '聽', '識', '實'];
  const scoresOf = sc => Object.fromEntries(SUBJECTS.filter(k => sc?.[k] != null && sc[k] !== '').map(k => [k, sc[k]]));
  const apply = [
    {
      name: 'apply_saved',
      title: '大學選系: scores, mock exams and chosen 校系',
      description: '大學選系 (116 申請入學 planner): the person’s 學測 級分 as entered, each 模擬考 with its 級分 and that exam’s 五標 (頂標 前標 均標 後標 底標), the 志願 list in order and the 收藏 (saved 校系), each 校系 by its code with its school and department name.',
      inputSchema: schema({}),
      annotations: RO,
      run: async (a, ctx) => {
        const { doc, value } = await current(ctx, 'apply');
        if (!doc.exists || value == null) return { note: 'Nothing saved in 大學選系 yet.' };
        const st = typeof value === 'string' ? await applyState(value).catch(() => null) : value?.v === 1 ? value : typeof value?.code === 'string' ? await applyState(value.code).catch(() => null) : null;
        if (!st) fail('大學選系’s saved code can’t be read here.');
        const depts = await applyDepts(ctx);
        const named = c => ({ code: c, ...(depts?.get(c) || {}) });
        return {
          scores: scoresOf(st.scores),
          ...(st.stdYear ? { standardsYear: st.stdYear } : {}),
          mocks: (st.mocks || []).map(m => ({ name: m.n, date: m.d, scores: scoresOf(m.s), ...(m.std ? { standards: m.std } : {}) })),
          plan: (st.plan || []).map((c, i) => ({ order: i + 1, ...named(c) })),
          saved: (st.fav || []).map(named),
          ...(depts ? {} : { note: 'The 校系 names couldn’t be read just now; the codes are 甄選委員會 校系代碼.' })
        };
      }
    }
  ];

  k.finder('apply', async (q, ctx) => {
    const depts = await applyDepts(ctx);
    if (!depts) throw new Error('unread');
    const words = q.split(/\s+/).filter(Boolean);
    return [...depts].filter(([c, d]) => c === q || words.every(w => `${d.school}${d.dept}`.includes(w))).slice(0, 20).map(([c, d]) => ({ kind: '校系', name: `${d.school} ${d.dept}`, about: `校系代碼 ${c}`, open: { tool: 'apply_saved', args: {} } }));
  });

  const tools = [...moneyTools(k), ...classTools(k), ...transitTools(k), ...weatherTools(k), ...newsTools(k), ...wordsTools(k), ...sportsTools(k), ...beatsTools(k), ...lawTools(k), ...securitiesTools(k), ...apply];
  return { tools, finders: k.finders };
}
