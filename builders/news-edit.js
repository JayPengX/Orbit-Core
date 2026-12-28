// Orbit News' editor (Jay 12-15: "give it real quality, better headlines and short clear
// content … for News you can drop the AI-only-behind-a-tap rule, just keep it cost
// efficient"). Since 12-28 only when someone reads (Jay: "一個月125有點貴 … 我其實不常上去",
// it ran every half hour whether or not anyone looked): News, opened, asks the proxy's
// POST /news-edit for the stories on its screen that have no note yet (editOnOpen, below),
// and Orbit's home asks once on opening, so they're mostly written before News is. Each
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

// The stories one ask edits: the screen's first (the phone sends those it shows, the top
// first), two a call and the calls at once, so the answer is back in a few seconds (12-28,
// measured on the live proxy: four Chinese stories a call took about 10 s, the model writing
// them one after another; the 15-a-call run's took half a minute).
export const OPEN_MOST = 8;
export const OPEN_EACH = 2;
// (A world story's answer is twice as long, its English and its Chinese, 12-28: about 20 s for two
// a call on the live proxy. One a call.)
export const OPEN_EACH_EN = 1;
// Orbit's home (no stories named): those of the front's own top (WARM_TOP: what 頭條, 台灣 and
// 國際 open on) that need a note, once in WARM_GAP at most. Never deeper: the rest wait for a reader.
export const WARM_GAP = 30 * 60_000;
export const WARM_TOP = { tw: 8, intl: 4 };
// (The stories being edited in this isolate: a second ask for one waits for the first.)
const busy = new Map();

// `ids`: the stories the reader's screen shows that have no note (an ask names at most
// OPEN_MOST; the rest are dropped); none: Orbit's warm-up. `cap` 0: no new note, only those
// kept (a phone that isn't signed in, the day's cap reached, the proxy paced).
// → { edits: { id: { t, p } | { x: 1 } } for every story asked that has a note of its own,
//     asked, edited, junk, (capped), (cooled) }
export async function editOnOpen({ store, env, ctx = { waitUntil() {} }, now = Date.now(), cap = 0, ids = null, ask = aiOnce } = {}) {
  const named = Array.isArray(ids) ? [...new Set(ids.map(String).filter(id => /^[\w.-]{1,80}$/.test(id)))].slice(0, OPEN_MOST) : null;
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
  // Which to write: those asked (in the screen's order) that need it; Orbit's warm-up, the
  // front's few most important that do, once a half hour.
  const need = new Set(toEdit(index, kept).map(x => x.s.id));
  let pick;
  if (named) pick = named.filter(id => need.has(id) && byId.has(id));
  else {
    if (saved.warmAt != null && now - saved.warmAt < WARM_GAP) return { edits: {}, cooled: true };
    pick = toEdit(index, kept, { top: WARM_TOP }).slice(0, OPEN_MOST).map(x => x.s.id);
  }
  const wait = pick.filter(id => busy.has(id));
  pick = pick.filter(id => !busy.has(id));
  if (!(cap > 0)) pick = [];
  const t0 = Date.now();
  const reply = { asked: pick.length, edited: 0, junk: 0 };
  if (pick.length) {
    const calls = [];
    for (const lang of ['zh', 'en']) {
      const mine = pick.filter(id => (byId.get(id).region === 'tw') === (lang === 'zh'));
      const each = lang === 'en' ? OPEN_EACH_EN : OPEN_EACH;
      for (let i = 0; i < mine.length; i += each) calls.push({ lang, list: mine.slice(i, i + each).map(id => byId.get(id).s) });
    }
    const run = (async () => {
      const briefs = calls.map(c => c.list.map(briefOf));
      const answers = await Promise.all(calls.map((c, i) => ask(env, ctx, 'news-edit', { lang: c.lang, stories: briefs[i].map(({ u, ...x }) => x) }, cap).catch(e => ({ error: String(e?.message || e) }))));
      const fresh = {};
      answers.forEach((r, i) => {
        if (r === null) return void (reply.capped = true);
        if (!r?.out) return;
        for (const [j, s] of calls[i].list.entries()) {
          const e = r.out[s.id];
          if (!e) continue;
          fresh[s.id] = { k: s.items.length, at: now, h: briefs[i][j].u, ...noteOf(e, calls[i].lang), m: r.model };
          e.x ? reply.junk++ : reply.edited++;
        }
      });
      // (Read again just before it's written: another ask's notes since are kept.)
      const latest = (await store.json(NEWS_EDIT).catch(() => null)) || saved;
      const all = { ...(latest.edits || {}), ...fresh };
      const on = new Set(byId.keys());
      for (const [id, e] of Object.entries(all)) if (!on.has(id) && now - e.at > EDIT_KEEP) delete all[id];
      await store.put(NEWS_EDIT, { ...latest, at: now, edits: all, ...(named ? {} : { warmAt: now }) });
      Object.assign(kept, fresh);
    })();
    // (Finished and kept even if the phone has gone meanwhile: what was paid for isn't lost.)
    const done = run.catch(() => {}).finally(() => pick.forEach(id => busy.delete(id)));
    pick.forEach(id => busy.set(id, done));
    ctx.waitUntil?.(done);
    await done;
  } else if (!named && cap > 0) {
    // (Nothing to write: the warm-up still waits its half hour.)
    await store.put(NEWS_EDIT, { ...saved, warmAt: now }).catch(() => {});
  }
  // (One another ask was already writing: its answer too.)
  if (wait.length) await Promise.all(wait.map(id => busy.get(id))).catch(() => {});
  if (wait.length) Object.assign(kept, (await store.json(NEWS_EDIT).catch(() => null))?.edits || {});
  // (`ms`: how long the answer took, the calls at once: for the speed checks, ops as-phone.)
  return { edits: answer(named || pick), ...reply, ms: Date.now() - t0 };
}
