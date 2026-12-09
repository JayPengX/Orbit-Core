// Publishes one repo's built site to Cloudflare (Workers static assets) on the
// family's own domain (kit/domain.mjs DOMAIN). Run by each repo's deploy
// workflow after its build, with CLOUDFLARE_API_TOKEN set:
//   node <Orbit-Core>/deploy/cf-site.mjs <Repo> <built dir>
//
// Each repo is its own assets-only Worker on routes of its paths, so a push
// still deploys only that repo, and a file asked for is served straight from
// Cloudflare (free: no Worker runs, nothing read from GitHub). Routes win
// over orbit-site's custom domains on the same hosts (site.js), which hold
// the hosts' DNS and certificates.
//   an app (kit/brand.mjs SHORT)  orbit.<d>/<slug>…  → orbit-<slug>
//   Orbit-Core                    orbit.<d>/… bar the apps: / (the family's home),
//                                 (the owner's panel: orbit-admin, admin.<domain>;
//                                 the mailbox: orbit-mail, mail.<domain>),
//                                 /app/ (Orbit, every app in one: kit/suite.mjs),
//                                 /privacy/, /terms/ (the policy and terms),
//                                 /Orbit-Core/ (the kit and the pictures);
//                                 <d>/Orbit-Core/ → orbit-core
// Each page at one address, nothing forwarded (Jay 11-14: no legacy forwards).
//   Orbit-Showcase                <d>/… (Jay's homepage at /, /showcase/) → orbit-home
//
// Paths work as they did on GitHub Pages: /law/ is /law/index.html, /law
// moves to /law/, /law/index.html answers as it is (no redirect a service
// worker would trip on). Every file may be read from any site (Pages' CORS).
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DOMAIN } from '../kit/domain.mjs';
import { SHORT } from '../kit/brand.mjs';

const MAX_FILES = 100_000; // the paid plan's limit per Worker
const MAX_BYTES = 25 * 1024 * 1024; // one file's limit

// What a repo publishes: its Worker, [built path ('' = the build), path on
// the site], what of the build stays out of its '' place, its routes.
export function siteFor(repo, domain = DOMAIN) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d) throw new Error('no domain (kit/domain.mjs)');
  const orbit = `orbit.${d}`;
  if (repo === 'Orbit-Core') {
    return {
      name: 'orbit-core',
      put: [['', '/Orbit-Core'], ['index.html', '/index.html'], ['app', '/app'], ['privacy', '/privacy'], ['terms', '/terms'], ['favicon.ico', '/favicon.ico'], ['icons/apple-touch-icon.png', '/apple-touch-icon.png'], ['icons/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']],
      // (The root's pages only at the root: not a second copy under /Orbit-Core/.)
      skip: ['index.html', 'app', 'admin', 'mail', 'privacy', 'terms'],
      // (Each Orbit's own path on Android, /app/o/<id>/: /app/'s files, rewritten, never a copy. kit/orbit-mine.mjs ownPath.)
      rewrites: ['/app/o/:id/ /app/index.html 200', '/app/o/:id/* /app/:splat 200'],
      // The whole orbit. host bar the apps' paths (theirs are more
      // specific, so they win): the root, the family page, the kit, the root
      // icons, and a 404 for anything else. The kit on the bare host too
      // (the showcase loads it).
      routes: [`${orbit}/*`, `${d}/Orbit-Core*`]
    };
  }
  // The owner's panel on a host of its own (Jay 12-01), never the apps' address: no app's script runs
  // on its origin, so none can reach its sign-in. At its root, with the kit and the pictures beside it
  // at the paths it reads them by; its /api is the proxy's (wrangler.toml), as on orbit.<domain>.
  if (repo === 'Orbit-Core-admin') {
    return {
      name: 'orbit-admin',
      put: [['admin', '/'], ['', '/Orbit-Core'], ['favicon.ico', '/favicon.ico']],
      skip: ['index.html', 'app', 'admin', 'mail', 'privacy', 'terms'],
      routes: [`admin.${d}/*`]
    };
  }
  // Jay's mailbox on a host of its own too (Jay 12-07; inbox.js): the same sign-in as the panel's, the
  // mail looks beside it (the panel's mail-look.mjs, one copy), the kit and the pictures at their paths.
  if (repo === 'Orbit-Core-mail') {
    return {
      name: 'orbit-mail',
      put: [['mail', '/'], ['admin/mail-look.mjs', '/mail-look.mjs'], ['', '/Orbit-Core'], ['favicon.ico', '/favicon.ico']],
      skip: ['index.html', 'app', 'admin', 'mail', 'privacy', 'terms'],
      routes: [`mail.${d}/*`]
    };
  }
  if (repo === 'Orbit-Showcase') {
    // (The homepage's folder, 大學選系 at /apply/ in it, only at the root: not a second copy under /showcase/.)
    return { name: 'orbit-home', put: [['', '/showcase'], ['home', '/']], skip: ['home'], routes: [`${d}/*`] };
  }
  const slug = Object.keys(SHORT).find(s => SHORT[s] === repo);
  if (!slug) throw new Error(`${repo} has no short name (kit/brand.mjs)`);
  return { name: `orbit-${slug}`, put: [['', `/${slug}`]], routes: [`${orbit}/${slug}*`] };
}

// Pages' folders: /a/ is /a/index.html, /a goes to /a/.
export function folderRules(files) {
  const rules = [];
  for (const f of files) {
    if (!f.endsWith('/index.html')) continue;
    const dir = f.slice(0, -'index.html'.length);
    rules.push(`${dir} ${dir}index.html 200`);
    if (dir !== '/') rules.push(`${dir.slice(0, -1)} ${dir} 301`);
  }
  return rules;
}

// The one wrangler every deploy runs, here and in every workflow (tests/ci-pins.test.mjs): an exact
// version, two weeks old when set, never "the newest 4.x" fetched at deploy time with the Cloudflare
// token beside it (a poisoned release would have had the token: the security audit, 2026-12-01).
// Moved on by hand: a version at least two weeks old, the same string everywhere.
export const WRANGLER = 'wrangler@4.164.0';

// Every file of every site: readable by any page (the showcase loads the kit
// from the bare domain); never taken for another type than it's sent as; and
// shown in a frame only by a page of its own site (Orbit's /app/ holds each
// app in one), never under someone else's page made to catch a tap; and only
// over https for a year after the first visit (HSTS: a café's Wi-Fi can't hand
// a phone a plain-http copy to sign in on; this host alone, never its
// subdomains: the security audit, 2026-12-01).
export const SITE_HEADERS = "/*\n  Access-Control-Allow-Origin: *\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: frame-ancestors 'self'\n  Strict-Transport-Security: max-age=31536000\n";

// A repo's own _headers (its paths as on its own site, e.g. /samples/*),
// moved under each place the build is put (/beats/samples/*).
export function ownHeaders(text, put, skip = []) {
  const blocks = [];
  let cur = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) cur?.rules.push(line.trimEnd());
    else blocks.push((cur = { path: line.trim(), rules: [] }));
  }
  const out = [];
  for (const [from, to] of put) {
    const at = to === '/' ? '' : to;
    // (A folder put on its own path carries its part: /admin/* with ['admin', '/admin'].)
    const mine = from === '' ? b => b.path.startsWith('/') && !skip.some(f => b.path.startsWith(`/${f}/`)) : b => b.path.startsWith(`/${from}/`);
    for (const b of blocks) if (mine(b) && b.rules.length) out.push(at + (from === '' ? b.path : b.path.slice(from.length + 1)), ...b.rules);
  }
  return out.length ? out.join('\n') + '\n' : '';
}

async function walk(dir, base = '') {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = `${base}/${e.name}`;
    if (e.isDirectory()) out.push(...(await walk(join(dir, e.name), rel)));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

async function main() {
  const [repo, built, ...flags] = process.argv.slice(2);
  if (!repo || !built) throw new Error('usage: node deploy/cf-site.mjs <Repo> <built dir> [--dry]');
  const site = siteFor(repo);
  const stage = resolve(process.env.RUNNER_TEMP || '/tmp', `cf-${site.name}`);
  const out = join(stage, 'site');
  await rm(stage, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const [from, to] of site.put) {
    const src = join(resolve(built), from);
    const dest = join(out, to);
    if ((await stat(src)).isDirectory()) await cp(src, dest, { recursive: true, dereference: true });
    else await mkdir(join(dest, '..'), { recursive: true }).then(() => cp(src, dest));
  }
  for (const junk of ['_redirects', '_headers', '.assetsignore']) for (const [, to] of site.put) await rm(join(out, to, junk), { force: true }).catch(() => {}); // (a file put, e.g. /favicon.ico: nothing under it)
  for (const [from, to] of site.put) if (from === '') for (const s of site.skip || []) await rm(join(out, to, s), { recursive: true, force: true });
  const own = await readFile(join(resolve(built), '_headers'), 'utf8').catch(() => '');
  const files = await walk(out);
  if (files.length > MAX_FILES) throw new Error(`${files.length} files: over ${MAX_FILES}`);
  for (const f of files) if ((await stat(join(out, f))).size > MAX_BYTES) throw new Error(`${f} is over 25 MB`);
  const redirects = [...(site.rewrites || []), ...folderRules(files)];
  await writeFile(join(out, '_redirects'), redirects.join('\n') + '\n');
  await writeFile(join(out, '_headers'), ownHeaders(own, site.put, site.skip) + SITE_HEADERS);
  const zone = DOMAIN.trim().toLowerCase();
  const config = {
    name: site.name,
    compatibility_date: '2025-01-01',
    workers_dev: false,
    preview_urls: false,
    assets: { directory: './site', html_handling: 'none', not_found_handling: 'none' },
    routes: site.routes.map(pattern => ({ pattern, zone_name: zone }))
  };
  await writeFile(join(stage, 'wrangler.json'), JSON.stringify(config, null, 2));
  console.log(`${repo} → ${site.name}: ${files.length} files, ${redirects.length} redirects, routes ${site.routes.join(' ')}`);
  if (flags.includes('--dry')) return console.log('staged at', stage);
  const deploy = () => {
    const run = spawnSync('npx', ['--yes', WRANGLER, 'deploy', '--config', join(stage, 'wrangler.json')], { stdio: 'inherit', cwd: stage });
    if (run.status !== 0) process.exit(run.status || 1);
  };
  const was = RENAMED[site.name];
  if (was) await takeOver(was, site.name, zone, async () => {
    await writeFile(join(stage, 'wrangler.json'), JSON.stringify({ ...config, routes: [] }, null, 2));
    deploy();
    await writeFile(join(stage, 'wrangler.json'), JSON.stringify(config, null, 2));
  });
  deploy();
}

// A site Worker renamed (12-09: each named for what it serves; orbit-pass held Orbit-Core's site, never
// the Pass): the new one goes up with no routes, each of the old one's routes is handed to it in one
// step (no moment with nothing on it: the kit is every app's), and the old one is deleted. Gone already: nothing.
export const RENAMED = { 'orbit-core': 'orbit-pass' };
export async function takeOver(from, to, zoneName, upNew) {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const cf = (path, init = {}) => fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }).then(r => r.json());
  const account = process.env.CLOUDFLARE_ACCOUNT_ID || (await cf('/accounts')).result?.[0]?.id;
  if (!token || !account) throw new Error('no Cloudflare token or account');
  if (!(await cf(`/accounts/${account}/workers/scripts/${from}/settings`)).success) return console.log(`${from}: not there, nothing to take over`);
  const zone = (await cf(`/zones?name=${zoneName}`)).result?.[0]?.id;
  if (!zone) throw new Error(`no zone ${zoneName}`);
  await upNew();
  const routes = ((await cf(`/zones/${zone}/workers/routes`)).result || []).filter(r => r.script === from);
  for (const r of routes) {
    const done = await cf(`/zones/${zone}/workers/routes/${r.id}`, { method: 'PUT', body: JSON.stringify({ pattern: r.pattern, script: to }) });
    if (!done.success) throw new Error(`${r.pattern} not handed to ${to}: ${JSON.stringify(done.errors)}`);
    console.log(`${r.pattern}: ${from} → ${to}`);
  }
  const gone = await cf(`/accounts/${account}/workers/scripts/${from}`, { method: 'DELETE' });
  console.log(`${from} deleted: ${gone.success}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
