// Orbit News' editor (Jay 12-15: "give it real quality, better headlines and short clear
// content … for News you can drop the AI-only-behind-a-tap rule, just keep it cost
// efficient"). On the proxy's :04 and :34 runs (run.js 'ai'), after the desk has laid the
// front: each story on it that is new, or has grown by half since it was last edited, is
// sent to the cheap model (ai-features.js 'news-edit'), fifteen a call, the most important
// first, at most EDIT_CALLS calls a run and the day's cap (DEV aiNewsEdit). What it wrote is
// kept in NEWS_EDIT by story id; the desk (news.js runDesk) puts it on each story it still
// still has (`ai`: { t, p }) and leaves a story it called junk off the page (news.js withEdits). Nothing else is sent:
// the outlets' headlines and one summary, never an article.
import { NEWS_PATH, NEWS_EDIT, grownSince, staleEdit, idOf } from './news.js';
import { aiOnce } from '../ai.js';

export const EDIT_EACH = 15;
export const EDIT_CALLS = 3;
// The page's stories looked at a run, the most important first: all of them (Jay 12-18,
// 運動's were never reached, sport weighing 0.6, and showed the outlets' own headlines).
export const EDIT_TOP = { tw: 400, intl: 400 };
// An edit is kept this long after its story was last on the front.
const EDIT_KEEP = 4 * 86_400_000;
const HEADLINES = 10;

// Which stories need the editor: never edited, grown since, or turned to other headlines
// (staleEdit); 快訊 first (the page
// leads with them: 12-15's lead, breaking, was 54th by weight and waited), then by weight.
const weightOf = s => (s.live ? 1e6 + s.live : 0) + (s.imp || 0);
export function toEdit(index, edits = {}, { top = EDIT_TOP } = {}) {
  const out = [];
  for (const region of ['tw', 'intl']) {
    const list = [...(index?.[region] || [])].sort((a, b) => weightOf(b) - weightOf(a)).slice(0, top[region]);
    for (const s of list) {
      const e = edits[s.id];
      if (!e || grownSince(s, e) || staleEdit(s, e)) out.push({ s, region, imp: weightOf(s) });
    }
  }
  // (Taiwan's and the world's by importance together: the front's lead first.)
  return out.sort((a, b) => b.imp - a.imp);
}

// What the model reads of a story: its outlets' headlines, one each first, and a summary.
export function briefOf(s) {
  const seen = new Set();
  const first = s.items.filter(([o]) => !seen.has(o) && seen.add(o));
  const shown = [...first, ...s.items.filter(x => !first.includes(x))].slice(0, HEADLINES);
  return { id: s.id, h: shown.map(([o, t]) => [o, t]), sum: String(s.sum || '').slice(0, 200), u: shown.map(x => idOf(x[2] || '')) };
}

export async function runNewsEdit({ store, env, ctx = { waitUntil() {} }, now = Date.now(), cap = 0, ask = aiOnce } = {}) {
  if (!(cap > 0)) return { off: 'paused' };
  const index = await store.json(NEWS_PATH).catch(() => null);
  if (!index?.tw?.length && !index?.intl?.length) return { off: 'no front yet' };
  const kept = (await store.json(NEWS_EDIT).catch(() => null))?.edits || {};
  const want = toEdit(index, kept);
  // Each language's most important first, the two taking turns, Taiwan's first: their
  // weights differ (the world's leads outweighed every Taiwan story, and the first
  // run edited 45 world stories and none of Taiwan's, 12-15).
  const batches = [];
  for (const lang of ['zh', 'en']) {
    const mine = want.filter(x => (x.region === 'tw') === (lang === 'zh'));
    for (let i = 0; i < mine.length; i += EDIT_EACH) batches.push({ lang, list: mine.slice(i, i + EDIT_EACH), turn: i / EDIT_EACH + (lang === 'en' ? 0.5 : 0) });
  }
  const runs = batches.sort((a, b) => a.turn - b.turn).slice(0, EDIT_CALLS);
  const briefs = runs.map(b => b.list.map(x => briefOf(x.s)));
  const answers = await Promise.all(runs.map((b, i) => ask(env, ctx, 'news-edit', { lang: b.lang, stories: briefs[i].map(({ u, ...x }) => x) }, cap).catch(e => ({ error: String(e?.message || e) }))));
  let edited = 0;
  let junk = 0;
  let capped = false;
  answers.forEach((r, i) => {
    if (r === null) return void (capped = true);
    if (!r?.out) return;
    for (const [j, { s }] of runs[i].list.entries()) {
      const e = r.out[s.id];
      if (!e) continue;
      kept[s.id] = { k: s.items.length, at: now, h: briefs[i][j].u, ...(e.x ? { x: 1 } : { t: e.t, p: e.p }), m: r.model };
      e.x ? junk++ : edited++;
    }
  });
  // (Only the front's and the last few days' are kept.)
  const on = new Set(['tw', 'intl'].flatMap(r => (index[r] || []).map(s => s.id)));
  for (const [id, e] of Object.entries(kept)) if (!on.has(id) && now - e.at > EDIT_KEEP) delete kept[id];
  await store.put(NEWS_EDIT, { at: now, edits: kept });
  return { asked: runs.reduce((a, b) => a + b.list.length, 0), edited, junk, waiting: Math.max(0, want.length - runs.reduce((a, b) => a + b.list.length, 0)), ...(capped ? { capped: true } : {}), errors: answers.filter(r => r?.error).length };
}
