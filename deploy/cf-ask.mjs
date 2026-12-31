// Deploys a repo's `ask.mjs` (its own code answering the AI apps' door: deploy/ask-worker.mjs) as
// the Worker orbit-ask-<slug>, from the app's files as they are in git, before the site's build
// minifies them. Run by app-deploy.yml when a repo has one:
//   node <Orbit-Core>/deploy/cf-ask.mjs <Repo> [--dry]
// It has no route and no workers.dev address: only a service binding (wrangler.toml) reaches it.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BRANDS, SHORT } from '../kit/brand.mjs';
import { WRANGLER, siteFor } from './cf-site.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// (大學選系 is on the homepage's host, its Worker `apply`.)
export function askFor(repo) {
  const slug = repo === 'Apply' ? 'apply' : Object.keys(SHORT).find(s => SHORT[s] === repo);
  if (!slug) throw new Error(`${repo} has no short name (kit/brand.mjs)`);
  const app = Object.keys(BRANDS).find(id => BRANDS[id].slug === slug) || slug;
  return { slug, app, name: `orbit-ask-${slug}`, site: siteFor(repo).name };
}

export function askConfig(repo) {
  const { name, site } = askFor(repo);
  return {
    name,
    main: 'worker.mjs',
    compatibility_date: '2025-01-01',
    compatibility_flags: ['nodejs_als'],
    workers_dev: false,
    preview_urls: false,
    observability: { enabled: true },
    services: [
      { binding: 'PROXY', service: 'orbit-workers-proxy' },
      { binding: 'SITE', service: site }
    ],
    durable_objects: { bindings: [{ name: 'ASK', class_name: 'Ask' }] },
    migrations: [{ tag: 'ask-1', new_sqlite_classes: ['Ask'] }]
  };
}

// The Worker's entry, in the repo (`.ask/`), so the app's `#kit/…` reads as it does in the app.
export async function stageAsk(repo, root) {
  const { slug, app } = askFor(repo);
  const dir = join(root, '.ask');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const shared = relative(dir, join(here, 'ask-worker.mjs')).replace(/\\/g, '/');
  await writeFile(join(dir, 'worker.mjs'), `import { makeAsk } from '${shared.startsWith('.') ? shared : `./${shared}`}';\nconst { worker, Ask } = makeAsk(() => import('../ask.mjs'), '${slug}', '${app}');\nexport { Ask };\nexport default worker;\n`);
  await writeFile(join(dir, 'wrangler.json'), JSON.stringify(askConfig(repo), null, 2));
  return dir;
}

async function main() {
  const [repo, ...flags] = process.argv.slice(2);
  if (!repo) throw new Error('usage: node deploy/cf-ask.mjs <Repo> [--dry]');
  const dir = await stageAsk(repo, resolve('.'));
  if (flags.includes('--dry')) return console.log('staged at', dir);
  const run = spawnSync('npx', ['--yes', WRANGLER, 'deploy', '--config', join(dir, 'wrangler.json')], { stdio: 'inherit' });
  await rm(dir, { recursive: true, force: true });
  if (run.status !== 0) process.exit(run.status || 1);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
