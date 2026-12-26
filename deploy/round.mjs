// 開發版's rounds (kit/brand.mjs buildChoice), numbered as the development build is published.
// A round is one batch of experiments: it starts with the oldest commit on any repo's `development`
// that main doesn't have (collect-development.sh writes each repo's to .ahead) and keeps its number
// while that commit is the oldest. Merged (every repo level with main) it ends; the next batch's
// oldest commit is a new start, so the next number. The count is kept in the published build itself
// (release.json, read back here), never in git.
//   node deploy/round.mjs <.ahead> <the published release.json's URL> [<the checkouts' folder> [--again]]
//   → "<round> <start>", or "skip": nothing new to publish (planRound; --again: a push to main or a
//   run by hand, which publishes again a round whose branches haven't moved, for main's fixes).
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { TRIAL } from '../kit/brand.mjs';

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

// What to publish (12-26, the trial's build every hour and on main's pushes): the published build
// (previous), this one's heads ({ repo: sha }), the oldest time ahead of main (0: nothing ahead) and now.
//   - the same trial branch and the same commits as the published build: nothing new ("skip"), unless
//     `again` (main moved: its fixes are merged into the round);
//   - nothing ahead on the published build's branch: that round is over already (release-worker.mjs
//     says so), nothing to publish;
//   - nothing ahead, the published build from another branch (12-26: orbit-2's last round, which
//     still read as open): main published on the trial's branch, a round of its own that is never
//     open (nothing to try), so phones on the old one go back to 穩定版;
//   - else the round of the oldest commit ahead (nextRound).
export function planRound(previous, heads, start, { again = false, now = Math.floor(Date.now() / 1000), branch = TRIAL.branch } = {}) {
  const same = previous?.git === branch;
  const commits = previous?.commits || {};
  if (same && !again && Object.keys(heads).length && Object.entries(heads).every(([repo, sha]) => commits[repo] === sha)) return null;
  if (!start) {
    if (same) return null;
    start = now;
  }
  return { round: nextRound(previous, start), start };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [ahead, url, dir, flag] = process.argv.slice(2);
  const start = await readFile(ahead, 'utf8').then(startOf, () => 0);
  // (None published yet: round 1. Any other failure stops the build: a guess would renumber.)
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok && res.status !== 404) throw Error(`release.json ${res.status}`);
  const previous = res.ok ? await res.json() : null;
  const heads = {};
  if (dir) for (const repo of (await readdir(dir)).filter(n => /^Orbit-[A-Za-z]+$/.test(n)))
    heads[repo] = execFileSync('git', ['-C', join(dir, repo), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const plan = planRound(previous, heads, start, { again: flag === '--again' });
  console.log(plan ? `${plan.round} ${plan.start}` : 'skip');
}
