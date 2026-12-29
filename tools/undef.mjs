// node tools/undef.mjs <repo folder>: a name used that nothing defines, in the code a repo ships
// (its tests and tools aside). `node --check` passes one, and it stops the app only when that line
// runs: every CPBL and TPBL day in Sports for a day, 首頁's stations in Beats (12-29). push.sh runs
// it, about 2 s, with Orbit-Class's own eslint; not installed beside this repo, nothing is checked.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const repo = resolve(process.argv[2] || '.');
const need = createRequire(new URL('../../Orbit-Class/package.json', import.meta.url));
let ESLint, globals;
try {
  ({ ESLint } = need('eslint'));
  globals = need('globals');
} catch {
  console.log('undef: Orbit-Class has no eslint installed (npm install there), not checked.');
  process.exit(0);
}
const files = execFileSync('git', ['-C', repo, 'ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n')
  .filter(f => /\.(m?js|jsx)$/.test(f) && !/^(tests?|tools|scripts|brand)\/|\.(test|config)\.|\.min\.|^public\/(demo|data|assets)\//.test(f));
const names = Object.keys({ ...globals.browser, ...globals.node, ...globals.serviceworker, ...globals.worker });
const known = Object.fromEntries([...names, 'google', 'HTMLRewriter', 'WebSocketPair', '__APP_VERSION_DATE__', '__APP_VERSION_HASH__'].map(k => [k.trim(), 'readonly']));
const lint = new ESLint({
  cwd: repo,
  overrideConfigFile: true,
  allowInlineConfig: false,
  errorOnUnmatchedPattern: false,
  overrideConfig: { files: ['**/*.{js,mjs,jsx}'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: known }, rules: { 'no-undef': 'error' } }
});
const bad = (await lint.lintFiles(files)).flatMap(r => r.messages.filter(m => m.ruleId === 'no-undef' || m.fatal).map(m => `Error: ${r.filePath.slice(repo.length + 1)}:${m.line} ${m.message}`));
if (bad.length) console.log(bad.join('\n'));
process.exit(bad.length ? 1 : 0);
