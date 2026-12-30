// Orbit News' editor (Jay 12-15: "give it real quality, better headlines and short clear
// content … for News you can drop the AI-only-behind-a-tap rule, just keep it cost
// efficient"). Since 12-28 only when someone reads (Jay: "一個月125有點貴 … 我其實不常上去",
// it ran every half hour whether or not anyone looked): News, opened, asks the proxy's
// POST /news-edit for the story being read, then those on its screen, one an ask (editOnOpen,
// below; Jay 12-31: "drawing too much unrelated ones": Orbit's home no longer asks ahead). Each
// story asked that is new, has grown by half since it was last edited, or turned to other
// headlines is sent to the cheap model (ai-features.js 'news-edit'), a few a call, the calls
// at once, within its safety ceiling a day (DEV aiNewsEdit, shared work: never a person's points). What it wrote is kept in NEWS_EDIT by story
// id and answered at once to the phone; the desk (news.js runDesk) puts it on each story it
// still has (`ai`: { t, p }) and leaves a story it called junk off the page (news.js
// withEdits). Nothing else is sent: the outlets' headlines and one summary, never an article.
// (runNewsEdit, the old half-hourly run over the whole front, is left for a run by hand:
// build.yml's news-edit.)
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

// A note as kept: junk, or the title and points, a world story's Chinese too (`tz`, `pz`, 12-28),
// `z` once the editor has been asked for it (written or not: never asked again for it alone).
export const noteOf = (e, lang) => (e.x ? { x: 1 } : { t: e.t, p: e.p, ...(e.tz ? { tz: e.tz, pz: e.pz } : {}), ...(lang === 'en' ? { z: 1 } : {}) });
// What a phone is given of a note.
export const shownOf = e => (e.x ? { x: 1 } : { t: e.t, p: e.p, ...(e.tz ? { tz: e.tz, pz: e.pz } : {}) });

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
      // (A world story edited before 12-28 has no Chinese yet: once more, for it.)
      if (!e || grownSince(s, e) || staleEdit(s, e) || (region === 'intl' && !e.x && !e.z)) out.push({ s, region, imp: weightOf(s) });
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
      kept[s.id] = { k: s.items.length, at: now, h: briefs[i][j].u, ...noteOf(e, runs[i].lang), m: r.model };
      e.x ? junk++ : edited++;
    }
  });
  // (Only the front's and the last few days' are kept.)
  const on = new Set(['tw', 'intl'].flatMap(r => (index[r] || []).map(s => s.id)));
  for (const [id, e] of Object.entries(kept)) if (!on.has(id) && now - e.at > EDIT_KEEP) delete kept[id];
  await store.put(NEWS_EDIT, { at: now, edits: kept });
  return { asked: runs.reduce((a, b) => a + b.list.length, 0), edited, junk, waiting: Math.max(0, want.length - runs.reduce((a, b) => a + b.list.length, 0)), ...(capped ? { capped: true } : {}), errors: answers.filter(r => r?.error).length };
}

// ---- On opening (12-28) ------------------------------------------------------------------

// The most stories one ask names (the phone names one, the story in front of the reader; the AI
// apps' news_headlines eight), each its own call, the calls at once: a story is back as soon as
// it's written, never held by a slower one beside it (Jay 12-31).
export const OPEN_MOST = 8;
// (The stories being edited in this isolate: a second ask for one waits for the first.)
const busy = new Map();
let saving = Promise.resolve();

// `ids`: the stories asked (OPEN_MOST at most; none, nothing done). `cap` 0: no new note, only
// those kept (a phone that isn't signed in, the day's cap reached, the proxy paced).
// → { edits: { id: { t, p } | { x: 1 } } for every story asked that has a note of its own,
//     missing: those no longer on the front, off: one was left unwritten as `cap` is 0,
//     asked, edited, junk, (capped) }
export async function editOnOpen({ store, env, ctx = { waitUntil() {} }, now = Date.now(), cap = 0, ids = null, ask = aiOnce } = {}) {
  const named = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(id => /^[\w.-]{1,80}$/.test(id)))].slice(0, OPEN_MOST);
  if (!named.length) return { edits: {}, missing: [], asked: 0 };
  const index = await store.json(NEWS_PATH).catch(() => null);
  if (!index?.tw?.length && !index?.intl?.length) return { edits: {}, off: 'no front yet' };
  const saved = (await store.json(NEWS_EDIT).catch(() => null)) || {};
  const kept = saved.edits || {};
  const byId = new Map(['tw', 'intl'].flatMap(r => (index[r] || []).map(s => [s.id, { s, region: r }])));
  const answer = list => {
    const out = {};
    for (const id of list) {
      const e = kept[id];
      const s = byId.get(id)?.s;
      if (!e || !s || staleEdit(s, e) || (e.x && grownSince(s, e))) continue;
      out[id] = shownOf(e);
    }
    return out;
  };
  const need = new Set(toEdit(index, kept).map(x => x.s.id));
  let pick = named.filter(id => need.has(id));
  const wait = pick.filter(id => busy.has(id));
  pick = pick.filter(id => !busy.has(id));
  const reply = { missing: named.filter(id => !byId.has(id)), asked: 0, edited: 0, junk: 0 };
  if (!(cap > 0)) {
    if (pick.length) reply.off = true;
    pick = [];
  }
  reply.asked = pick.length;
  const t0 = Date.now();
  if (pick.length) {
    const run = (async () => {
      const calls = pick.map(id => ({ s: byId.get(id).s, lang: byId.get(id).region === 'tw' ? 'zh' : 'en', brief: briefOf(byId.get(id).s) }));
      const answers = await Promise.all(calls.map(({ lang, brief: { u, ...x } }) => ask(env, ctx, 'news-edit', { lang, stories: [x] }, cap).catch(e => ({ error: String(e?.message || e) }))));
      const fresh = {};
      answers.forEach((r, i) => {
        if (r === null) return void (reply.capped = true);
        const { s, lang, brief } = calls[i];
        const e = r?.out?.[s.id];
        if (!e) return;
        fresh[s.id] = { k: s.items.length, at: now, h: brief.u, ...noteOf(e, lang), m: r.model };
        e.x ? reply.junk++ : reply.edited++;
      });
      Object.assign(kept, fresh);
      if (!Object.keys(fresh).length) return;
      // (One save at a time here, each read again just before it's written: another ask's notes since are kept.)
      const save = saving.then(async () => {
        const latest = (await store.json(NEWS_EDIT).catch(() => null)) || saved;
        const all = { ...(latest.edits || {}), ...fresh };
        for (const [id, e] of Object.entries(all)) if (!byId.has(id) && now - e.at > EDIT_KEEP) delete all[id];
        await store.put(NEWS_EDIT, { ...latest, at: now, edits: all });
      });
      saving = save.catch(() => {});
      await save;
    })();
    // (Finished and kept even if the phone has gone meanwhile: what was paid for isn't lost.)
    const done = run.catch(() => {}).finally(() => pick.forEach(id => busy.delete(id)));
    pick.forEach(id => busy.set(id, done));
    ctx.waitUntil?.(done);
    await done;
  }
  // (One another ask was already writing: its answer too.)
  if (wait.length) {
    await Promise.all(wait.map(id => busy.get(id))).catch(() => {});
    Object.assign(kept, (await store.json(NEWS_EDIT).catch(() => null))?.edits || {});
  }
  // (`ms`: how long the answer took, the calls at once: for the speed checks, ops as-phone.)
  return { edits: answer(named), ...reply, ms: Date.now() - t0 };
}

// The front's own stories as the model is given them, for ops ai-try (its speed and words tried live).
export async function editTryExamples(store, from = 0, n = 3) {
  const index = await store.json(NEWS_PATH).catch(() => null);
  const list = toEdit(index || {}).slice(0, 60);
  return list.map(({ s, region }) => {
    const { u, ...x } = briefOf(s);
    return { name: `${region} ${s.id}`, input: { lang: region === 'tw' ? 'zh' : 'en', stories: [x] } };
  }).slice(from, from + n);
}
