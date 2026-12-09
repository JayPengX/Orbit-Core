// The security audit (2026-12-01): what runs beside the deploy's secrets is fixed, not fetched fresh.
// Each deploy ran "the newest wrangler 4.x" and Actions by moving tags with CLOUDFLARE_API_TOKEN in
// reach (Workers, D1 and the zone's DNS: everyone's data and every page); a poisoned release would
// have had it. So: Actions by commit, one exact wrangler (deploy/cf-site.mjs WRANGLER), each run's
// GitHub token given only what it needs, and a run's inputs never pasted into its shell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { WRANGLER } from '../deploy/cf-site.mjs';

const dir = new URL('../.github/workflows/', import.meta.url);
const flows = readdirSync(dir)
  .filter(f => f.endsWith('.yml'))
  .map(f => ({ f, text: readFileSync(new URL(f, dir), 'utf8') }));

// (Our own shared workflows, queue.yml and app-deploy.yml, come from main, as the kit does.)
test('every action is pinned to a commit', () => {
  for (const { f, text } of flows)
    for (const m of text.matchAll(/uses:\s*([^\s#]+)/g))
      if (!/^(\.|JayPengX\/Orbit-Core)\/\.github\/workflows\/[\w-]+\.yml(@main)?$/.test(m[1])) assert.match(m[1], /@[0-9a-f]{40}$/, `${f}: ${m[1]}`);
});

test('one exact wrangler everywhere, the one the sites deploy with', () => {
  assert.match(WRANGLER, /^wrangler@\d+\.\d+\.\d+$/);
  const version = WRANGLER.split('@')[1];
  for (const { f, text } of flows) {
    for (const m of text.matchAll(/wrangler@[\w.^~*-]+/g)) assert.equal(m[0], WRANGLER, f);
    for (const m of text.matchAll(/wranglerVersion:\s*['"]?([^'"\s]+)/g)) assert.equal(m[1], version, f);
  }
  const site = readFileSync(new URL('../deploy/cf-site.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(site, /'wrangler@\d+'/);
});

test('every workflow says what its GitHub token may do', () => {
  for (const { f, text } of flows) assert.match(text, /^permissions:/m, f);
});

test("a run's inputs reach its shell as variables, never pasted into the script", () => {
  for (const { f, text } of flows) {
    let inRun = false;
    let indent = 0;
    for (const line of text.split('\n')) {
      const lead = line.match(/^\s*/)[0].length;
      if (inRun && line.trim() && lead <= indent) inRun = false;
      // (A step's run has its script after it, or | and the lines below; a job named run has nothing.)
      const run = line.match(/^(\s*)(?:- )?run:\s*\S/);
      if (run) {
        inRun = true;
        indent = run[1].length;
        if (!/[|>]\s*$/.test(line)) assert.doesNotMatch(line, /\$\{\{\s*(inputs|github\.event)\./, `${f}: ${line.trim()}`);
        continue;
      }
      if (inRun) assert.doesNotMatch(line, /\$\{\{\s*(inputs|github\.event)\./, `${f}: ${line.trim()}`);
    }
  }
});
