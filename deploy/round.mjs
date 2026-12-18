// 開發版's rounds (kit/brand.mjs buildChoice), numbered as the development build is published.
// A round is one batch of experiments: it starts with the oldest commit on any repo's `development`
// that main doesn't have (collect-development.sh writes each repo's to .ahead) and keeps its number
// while that commit is the oldest. Merged (every repo level with main) it ends; the next batch's
// oldest commit is a new start, so the next number. The count is kept in the published build itself
// (release.json, read back here), never in git.
//   node deploy/round.mjs <.ahead> <the published release.json's URL>  → "<round> <start>"
import { readFile } from 'node:fs/promises';

// The previous build's { round, start } (or none) and this build's start → its round.
export function nextRound(previous, start) {
  if (!Number.isInteger(start) || start < 1) throw Error('No start');
  const last = Number.isInteger(previous?.round) && previous.round > 0 ? previous.round : 0;
  return last && previous.start === start ? last : last + 1;
}
// .ahead's lines → the oldest time (seconds).
export function startOf(text) {
  const times = String(text).split('\n').map(Number).filter(t => Number.isInteger(t) && t > 0);
  if (!times.length) throw Error('Nothing ahead');
  return Math.min(...times);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [ahead, url] = process.argv.slice(2);
  const start = startOf(await readFile(ahead, 'utf8'));
  // (None published yet: round 1. Any other failure stops the build: a guess would renumber.)
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok && res.status !== 404) throw Error(`release.json ${res.status}`);
  const previous = res.ok ? await res.json() : null;
  console.log(nextRound(previous, start), start);
}
