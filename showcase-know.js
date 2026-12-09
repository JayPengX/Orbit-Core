// What the showcase's 問 Orbit knows (ai-features.js `showcase-ask`): all of it, every ask
// (12-09, Jay: "showcase's ai is super stupid"). Until then the page's code picked two dozen
// cards by shared words and sent them; "這是誰做的？" got Weather's pins, "How do I track my
// spending?" Weather's rules, and the answers that leaned on a missing card failed their number
// check, so Flash-Lite answered most asks. Now the Worker reads the showcase's own
// data/know.json (Orbit-Showcase scripts/know.mjs: the start card, the structure tree, the page's
// story, every app's help, features and Jay's dated rules, the numbers from git), about 80k
// tokens a language, and the model reads all of it as one prefix the maker keeps an hour
// (ai-other.js CACHE_TTL): a read is a tenth of the price.
import { DOMAIN } from './kit/domain.mjs';

export const KNOW_URL = `https://${DOMAIN}/showcase/data/know.json`;
const HOLD_MS = 60 * 60_000;
let held = { at: 0, cards: null };
export const resetKnow = () => (held = { at: 0, cards: null });

// The cards, fresh within the hour (the edge keeps the file an hour too); a failed read keeps
// the last ones, or null.
export async function knowCards(now = Date.now(), get = globalThis.fetch) {
  if (held.cards && now - held.at < HOLD_MS && now >= held.at) return held.cards;
  try {
    const r = await get(KNOW_URL, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: 3600, cacheEverything: true } });
    const cards = r.ok ? (await r.json())?.cards : null;
    if (Array.isArray(cards) && cards.length > 50) held = { at: now, cards };
  } catch {}
  return held.cards;
}

// The order it reads in: how to start, the page's story, the structure tree, each app's help,
// what each app is, its features, Jay's rules, the numbers.
const KINDS = ['start', 'page', 'tree', 'help', 'about', 'feature', 'rule', 'facts'];
const HEADS = {
  start: 'WHAT ORBIT IS AND HOW TO START (written by hand from the apps’ own help)',
  page: 'THE SHOWCASE PAGE’S OWN STORY (Jay in his own words: who he is, his calls, what got better, his mistakes, his rules, his other tools)',
  tree: 'THE STRUCTURE TREE (each card: problem, idea, result, then how it is built; a card’s id can be named in ids)',
  help: 'EACH APP’S IN-APP HELP (what a person sees under 說明 / Help)',
  about: 'EACH APP’S PUBLIC PAGE',
  feature: 'EVERY FEATURE, BY APP (each repo’s FEATURES.md)',
  rule: 'JAY’S DATED RULES (each repo’s rules; a day is Taiwan’s 2026 day he said it, often quoting him)',
  facts: 'ORBIT IN NUMBERS (counted from git)'
};
// One language's knowledge as one text, the same bytes every time (a cache reads only an
// unchanged prefix): the cards in a fixed order. A tree card keeps its id (an answer names it);
// the rest are lines under their app, without the ids and titles nothing names (12-09: the
// whole of it must stay under Haiku's 100k-token price step).
const TITLED = new Set(['start', 'page', 'help']);
export function corpusOf(cards, en) {
  const lang = en ? 'en' : 'zh';
  const mine = (cards || []).filter(c => c && c.id && c.text && (!c.lang || c.lang === lang));
  const line = c => (c.kind === 'tree' ? `${c.id} | ${c.title} | ${c.text}` : `- ${TITLED.has(c.kind) && c.title ? `${c.title}: ` : ''}${c.text}`);
  return KINDS.map(kind => {
    const rows = mine.filter(c => c.kind === kind);
    if (!rows.length) return '';
    if (kind === 'tree') return `## ${HEADS[kind]}\n${rows.map(line).join('\n')}`;
    const apps = [...new Set(rows.map(c => c.app || ''))];
    return `## ${HEADS[kind]}\n${apps.map(app => `${app ? `### ${app}\n` : ''}${rows.filter(c => (c.app || '') === app).map(line).join('\n')}`).join('\n')}`;
  })
    .filter(Boolean)
    .join('\n\n');
}
// The tree's cards by id, for what's on the visitor's screen and the ids an answer may name.
export const treeOf = (cards, en) => new Map((cards || []).filter(c => c?.kind === 'tree' && c.lang === (en ? 'en' : 'zh')).map(c => [c.id, c.title]));
