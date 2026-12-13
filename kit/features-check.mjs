// A test tool (never served): every feature in a repo's FEATURES.md must still be in
// its code. Each line names the files and the marks (a function, a class, a string)
// that make it; a refactor that drops one fails here instead of vanishing silently.
// To remove a feature on purpose, delete its line in FEATURES.md in the same commit.
//   import { checkFeatures } from '#kit/features-check.mjs'; checkFeatures(new URL('..', import.meta.url));
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export function checkFeatures(rootUrl) {
  const root = fileURLToPath(rootUrl);
  // - Feature name — `path/a.mjs`, `path/b.css`: `mark one`, `mark two`
  const rows = readFileSync(join(root, 'FEATURES.md'), 'utf8').split('\n').filter(l => /^- .+ — `[^`]+`.*: `/.test(l));
  test('FEATURES.md lists features', () => assert.ok(rows.length > 0));
  for (const row of rows) {
    const [name, rest] = row.slice(2).split(' — ');
    const [filesPart, marksPart] = rest.split(/`:\s/);
    const files = [...(filesPart + '`').matchAll(/`([^`]+)`/g)].map(m => m[1]);
    const marks = [...marksPart.matchAll(/`([^`]+)`/g)].map(m => m[1]);
    test(`feature kept: ${name}`, () => {
      const text = files.map(f => {
        assert.ok(existsSync(join(root, f)), `${name}: ${f} is gone`);
        return readFileSync(join(root, f), 'utf8');
      }).join('\n');
      for (const m of marks) assert.ok(text.includes(m), `${name}: "${m}" is gone from ${files.join(', ')}`);
    });
  }
}
