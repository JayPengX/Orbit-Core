// Assemble one complete, independently addressable release from sibling
// checkouts. The only output is a new directory for the /__dev/* route.
import { execFileSync } from 'node:child_process';
import { mkdir, rename, cp, readFile, writeFile, mkdtemp, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { BUILDS, SHORT, TRIAL } from '../kit/brand.mjs';
import { stampApp } from '../kit/stamp-app.mjs';

const [source, target, branch = 'development'] = process.argv.slice(2);
if (!Object.hasOwn(BUILDS, branch)) throw Error('Unreviewed build');
const base = BUILDS[branch];
const slot = base === '/__dev' ? 'dev' : 'development';
if (!source || !target) throw Error('usage: node deploy/development.mjs <repo parent> <new output directory>');
const root = resolve(source);
const out = resolve(target);
const core = join(root, 'Orbit-Core');
const work = await mkdtemp(join(tmpdir(), 'orbit-development-'));
await mkdir(out, { recursive: true });
const head = repo => execFileSync('git', ['-C', join(root, repo), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const edit = async (path, change) => writeFile(path, change(await readFile(path, 'utf8')));
const separate = text => text.replaceAll('orbit.kit', 'orbit.' + slot + 'Kit');
const kit = join(work, 'kit');
await cp(join(core, 'kit'), kit, { recursive: true });
await cp(join(core, 'site/app'), join(out, 'app'), { recursive: true });
for (const name of ['boot.js', 'orbit.mjs', 'sw.js']) await edit(join(kit, name), separate);
await edit(join(kit, 'sw.js'), text => text.replace('const CACHE =', "if (SW.prefix) SW.prefix = '" + slot + "-' + SW.prefix;\nif (SW.cache) SW.cache = '" + slot + "-' + SW.cache;\nconst CACHE ="));
execFileSync(process.execPath, [join(kit, 'stamp.mjs'), out, head('Orbit-Core'), '--development'], { stdio: 'inherit' });
await edit(join(out, 'app/index.html'), text => separate(text).replace('orbit-release-stable', 'orbit-release-development').replaceAll("'/Orbit-Core/kit/", "'" + base + "/Orbit-Core/kit/"));
await edit(join(out, 'app/sw.js'), text => text.replace("'/Orbit-Core/kit/", "'" + base + "/Orbit-Core/kit/"));
// A broken development boot must never make the regular app inaccessible.
await edit(join(out, 'app/index.html'), text => text.replace('<head>', `<head>
<script>
try {
  if (!localStorage.getItem('orbit.refresh') || !localStorage.getItem('orbit.account') ||
      localStorage.getItem('orbit.account') !== localStorage.getItem('orbit.release.account')) {
    location.replace('/app/');
  }
} catch { location.replace('/app/'); }
setTimeout(function () {
  if (!window.ORBIT_HOST && !document.querySelector('#door:not([hidden])')) location.replace('/app/?stable=1');
}, 25000);
</script>`));
await mkdir(join(out, 'Orbit-Core'));
await rename(join(out, 'kit'), join(out, 'Orbit-Core/kit'));
const { version, files } = JSON.parse(await readFile(join(out, 'Orbit-Core/kit/version.json')));
const commits = { 'Orbit-Core': head('Orbit-Core') };
for (const [slug, repo] of Object.entries(SHORT)) {
  const dest = join(out, slug);
  const built = slug === 'class';
  commits[repo] = head(repo);
  await cp(join(root, repo, built ? 'dist' : 'public'), dest, { recursive: true });
  // Use the published law data and the NBA schedule copied by the build.
  if (slug === 'law') await edit(join(dest, 'app.mjs'), text => {
    if (!text.includes("siteReader('./data/')")) throw Error('Check the law data URL before publishing');
    return text.replace("siteReader('./data/')", "siteReader('/law/data/')");
  });
  if (slug === 'sports') await stat(join(dest, 'nba-elta.json'));
  await edit(join(dest, 'index.html'), text => {
    if (!text.includes('../Orbit-Core/kit/') || !text.includes('orbit.kitFiles')) throw Error('Missing kit loader in ' + repo);
    const page = separate(text);
    return built ? page.replace("('../Orbit-Core/kit/',null)", "('../Orbit-Core/kit/'," + JSON.stringify({ version, files }) + ")") : page;
  });
  if (!built) await stampApp({ root: dest, version: commits[repo], kitDir: kit, kit: { version, files } });
  const check = JSON.parse(await readFile(join(dest, 'version.json')));
  if (!check.version || !commits[repo].startsWith(check.version)) throw Error('Stale build for ' + repo);
}
// The round (deploy/round.mjs: its number and when it started), what the Pass's switch is kept for.
const round = Number(process.env.DEV_ROUND), start = Number(process.env.DEV_ROUND_START);
if (!Number.isInteger(round) || round < 1 || !Number.isInteger(start) || start < 1) throw Error('No round: run deploy/round.mjs first');
// The branch deployed and the name the Pass shows for it (development.yml's inputs; none: TRIAL's).
const git = process.env.DEV_GIT;
if (!git) throw Error('No branch: DEV_GIT');
const name = { zh: process.env.DEV_NAME_ZH || TRIAL.zh, en: process.env.DEV_NAME_EN || process.env.DEV_NAME_ZH || TRIAL.en };
await writeFile(join(out, 'release.json'), JSON.stringify({ channel: 'development', branch, git, name, round, start, commits }) + '\n');
