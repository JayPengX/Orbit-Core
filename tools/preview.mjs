// Preview any Orbit app on a phone-sized screen, signed in, with real data,
// without a Orbit Pass: a quick look (screenshots) after a change.
//
//   node tools/preview.mjs <app> [hash…] [--out dir] [--width 390] [--height 844]
//                          [--full] [--lang zh|en] [--dark] [--wait ms] [--click selector|js:code|xy:x,y]
//                          [--scale 2]  (the screen's pixels per point)
//                          [--css '<rules>']  (a stylesheet over the page, for posters)
//                          [--settle]  (--wait and each click's wait end early once the page has stopped changing)
//                          [--type 'selector=text']  (fills a field after the clicks)
//                          [--store 'key=value']  (a localStorage entry to start with; a reload keeps the page's own)
//                          [--geo lat,lon]  (where the phone is; Transit's default 新竹車站, Weather's Taipei 101)
//                          [--geo-path 'lat,lon;…' --geo-every ms]  (the phone moving, during --wait)
//                          [--safari]  (opened in Safari, not from the home screen: the install screen)
//                          [--signed-out]  (the sign-in screen, as a new device sees it)
//                          [--fresh]  (signed in on a pass someone handed over: the screen that replaces it)
//                          [--no-name] [--no-mail]  (a pass without one: the screen that asks for it)
//                          [--entry '{json}']  (a wallet entry to add: an economy scenario)
//                          [--clock 2026-10-06T10:05]  (the page's clock, Taipei time)
//                          [--radar 3 [--radar-in 20] [--radar-for 30]]  (Weather: a shower that hard, mm an hour, coming on the radar)
//                          [--seed n]  (Math.random a fixed sequence: the same picks in every run)
//                          [--snap '{json}']  (the wallet's snap to start with)
//                          [--ai-log file]  (each AI ask without a saved answer, a JSON line: build.yml as-phone)
//                          [--fixture 'text-in-url=file.json']  (repeatable: that saved answer; 'feature:<name>=' an AI feature's
//                          for any upstream URL containing the text, e.g. when Yahoo rate-limits;
//                          the file is read at each ask, so swapping it mid-run changes the game)
//                          [--timing]  (loading speed: when the loading screen went away, how
//                          many of the app's own files and how deep their import chain was)
//                          [--latency ms]  (each of the app's own files answers this much later:
//                          a phone's round trip to GitHub Pages, e.g. 150)
//                          [--root dir]  (the repos from there, e.g. a stamped copy)
//                          [--h2]  (the app's files over HTTP/2, as GitHub Pages serves them:
//                          no six-connection queue; a throwaway certificate)
//                          [--google-map]  (with --live, Orbit Transit: Google's map, as on the site)
//                          [--fake-yahoo]  (made-up Yahoo prices: spark and chart answers
//                          for any symbol, for when Yahoo answers 429)
//                          [--fail 'text-in-url[=503|timeout|empty|list|blank|html]']  (repeatable: a source down,
//                          hanging or answering garbage; a data-proxy batch's item alone)
//
//   app   sports | securities | words | orbit | weather | transit | beats | law | money | news (or the repo's folder name)
//         | mail  (the mailbox, site/mail/: made-up mail through inbox.js's own code, tools/mail-demo.mjs)
//         | admin [today use accounts account/<code> system sources errors usage settings ai backup]  (the admin panel, made-up accounts, --people n of them)
//
// Orbit Transit: /transit is answered by transit.js itself on made-up TDX
// answers around 新竹車站 (tests/fixtures/transit; until the TDX key is set no
// real one can be saved) with no Google key, so the map is NLSC's (real
// tiles) and search is OpenStreetMap's (real); the position is beside 新竹車站.
//
// Orbit Weather: /weather is answered by weather.js itself on the saved
// answers in tests/fixtures/weather (Taipei 101, 2026-10-02 evening; no keys
// needed), /weather/where by NLSC's real point query, and the page's position
// is Taipei 101 (--no-geo: location refused). With --live, the real proxy
// through Weather's dev door: today's forecast where the page is.
//   hash  the page's #hash to open (a tab), one screenshot each; none: the start
//
// What it does:
//   - serves the app's public/ (Orbit Class: its built dist/ after `npm run build`)
//     and the kit at /Orbit-Core/kit/, as Pages does
//     on localhost;
//   - opens it in Chromium (Playwright, preinstalled in the Claude Code cloud
//     container) as an iPhone-sized page already signed in: the Worker's /eco
//     calls get a made-up wallet and an empty app payload (or the one in
//     --payload file.json);
//   - answers the data proxy (/sports-proxy, single and ?batch=1) by fetching
//     the upstream URL itself (curl, through the container's HTTPS proxy), so
//     the page shows today's real scores, prices and odds;
//   - writes <out>/<app>-<hash>[-en][-<click>].png and prints the page's console errors.
//
// Needs Playwright (global in the container: /opt/node22/lib/node_modules).
import './fonts.mjs';
import { siteReader } from '../kit/data-pack.mjs';
import { layoutFaults } from './layout-faults.mjs';
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { execFile, execFileSync } from 'node:child_process';
import { readFile, stat, mkdir, mkdtemp, rm, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ASIA_HOST, asiaBaseballResponse } from '../asia-baseball.js';
import { F1_LIVE_HOST, f1LiveResponse, memoryLog, sampleLive } from '../f1-live.js';
import { trimF1Page, trimEltaVod, trimYtSearch, trimYtVideo } from '../sports.js';
import { handleWeather } from '../weather.js';
import { upstream as weatherFixtures } from '../tests/fixtures/weather/upstream.mjs';
// The F1 lap log the sports proxy's cron keeps (f1-live.js), here in
// memory: a look each minute while a session runs, from when the tool started.
const f1Log = memoryLog();
const f1Look = () => sampleLive(f1Log).then(r => process.env.DEBUG && console.log('f1 laps', r)).catch(() => {});
f1Look();
setInterval(f1Look, 60_000).unref();
import { handleTransit } from '../transit.js';
import { readPage, pageUrl } from '../law-page.js';
import { request as httpsRequest } from 'node:https';
import { constants as cryptoConstants } from 'node:crypto';
import { upstream as transitFixtures } from '../tests/fixtures/transit/upstream.mjs';
import { liveKeep } from './live-keep.mjs';

const require = createRequire(import.meta.url);
// The container's global one, or a Mac's in ~/.local/opt/playwright.
let playwright;
let playwrightDir = '';
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', `${process.env.HOME}/.local/opt/playwright/node_modules/playwright`]) {
  try {
    playwright = require(p);
    playwrightDir = require.resolve(`${p}/package.json`).replace(/package\.json$/, '');
    break;
  } catch {}
}
if (!playwright) throw new Error('Playwright not found');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const flag = name => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const fakeYahoo = flag('fake-yahoo');
// --webkit: Safari's engine instead of Chromium (on a Mac, close to the
// iPhone's Safari; what most of the apps' people use).
const engine = flag('webkit') ? 'webkit' : 'chromium';
const out = resolve(opt('out', '/tmp/orbit-preview'));
// --device ipad (an iPad: says Macintosh, with touch, 820×1180) or pc (a
// computer's browser, 1440×900, no touch); the default an iPhone.
const device = opt('device', 'iphone');
const SIZES = { iphone: [390, 844], ipad: [820, 1180], pc: [1440, 900] };
const UAS = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
};
const width = Number(opt('width', (SIZES[device] || SIZES.iphone)[0]));
const height = Number(opt('height', (SIZES[device] || SIZES.iphone)[1]));
const lang = opt('lang', 'zh');
// --snap '{json}': the wallet's snap (each app's figures).
const snapStart = JSON.parse(opt('snap', '{}'));
// --people n: admin only, its made-up accounts (12).
const adminPeople = Number(opt('people', 12));
const wait = Number(opt('wait', 6000));
const settle = flag('settle');
// --css '<rules>': a stylesheet over the page (a poster's touch-ups: tools/store-shots.mjs).
const extraCss = opt('css', '');
// (--scale 1: a quarter of the pixels drawn, for checks that read the page, not the picture.)
const scale = Number(opt('scale', 2));
const payloadFile = opt('payload', '');
// --keep-account file: what the app saves to its account during the run
// (its payload, as the Worker would keep it) written to that file, and read
// back on the next sign-in or reopen: a demo account built by using the app
// (follows, a watchlist, a timetable), for --payload later (tools/shots.mjs --account).
const keepAccount = opt('keep-account', '');
const aiLog = opt('ai-log', '');
const fixtures = [];
for (let f = opt('fixture', ''); f; f = opt('fixture', '')) {
  // (Split at the last '=': the text can be a URL's own, 'dates=20261017'.)
  const i = f.lastIndexOf('=');
  fixtures.push([f.slice(0, i), resolve(f.slice(i + 1))]);
}
// --radar mm/h: Orbit Weather's radar sees a shower that hard coming (radarFake, put on /weather's answers).
const radarMmh = Number(opt('radar', '')) || 0;
const radarIn = Number(opt('radar-in', '20'));
const radarFor = Number(opt('radar-for', '30'));
const radarStart = Date.now();
// The radar a /weather answer carries (weather-radar.js radarAt's shape), on the page's clock:
// a frame 10 minutes old, the shower here `inMin` minutes from now for `forMin`.
function radarFake(mmh, inMin, forMin) {
  const now = (clockAt ? clockTime(clockAt).getTime() : radarStart) + (Date.now() - radarStart);
  const at = Math.floor(now / 600_000) * 600_000 - 600_000;
  const from = Math.round((now + inMin * 60_000 - at) / 300_000);
  const rate = Array.from({ length: 25 }, (_, i) => (i >= from && i < from + Math.round(forMin / 5) ? (i === from || i === from + Math.round(forMin / 5) - 1 ? Math.round(mmh * 5) / 10 : mmh) : 0));
  const mm = Math.round(rate.slice(0, 12).reduce((a, v) => a + v, 0) * (5 / 6)) / 10;
  return { at, step: 5, rate, moving: true, mm, near: mm };
}
// --clock ISO: the page's time starts then (Taipei time, or the zone it names) (and runs on): a live session made up with --fixture, say.
const clockAt = opt('clock', '');
// (Taipei time unless it names its own zone: Z or ±hh:mm.)
const clockTime = text => new Date(/([zZ]|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}+08:00`);
const clicks = [];
for (let c; (c = opt('click', null)); ) clicks.push(c);
// --type 'selector=text': types into a field after the clicks (repeatable).
const typings = [];
for (let c; (c = opt('type', null)); ) typings.push([c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]);
// --store 'key=value': a localStorage entry the page starts with (repeatable).
const stores = [];
for (let c; (c = opt('store', null)); ) stores.push([c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]);
// --entry 'json': a wallet entry to add to the made-up account (repeatable),
// e.g. '{"id":"eco:rebase:v3","app":"eco","kind":"rebase","amount":-80000}'.
const extraEntries = [];
for (let c; (c = opt('entry', null)); ) extraEntries.push({ t: Date.now(), ...JSON.parse(c) });
// --setting 'key={json}': a wallet setting the account starts with (repeatable),
// e.g. 'ms.beats={"n":12}' or 'avatar={"id":"ms-beats"}'; --apps law,beats: apps it has opened.
// (The made-up account was asked about Face ID already: the offer never covers a screenshot.)
const extraSettings = { passkeyAsk: { value: true, t: Date.now() } };
for (let c; (c = opt('setting', null)); ) extraSettings[c.slice(0, c.indexOf('='))] = { value: JSON.parse(c.slice(c.indexOf('=') + 1)), t: Date.now() };
const openedApps = Object.fromEntries(opt('apps', '').split(',').filter(Boolean).map(a => [a, { first: Date.now(), last: Date.now() }]));
// --eval 'js': an expression run on the page after the clicks; its result is printed.
// --shot selector: also a picture of that element alone, whole (a sheet that scrolls inside), as <file>-shot.png.
const shotSel = opt('shot', null);
const evals = [];
for (let c; (c = opt('eval', null)); ) evals.push(c);
// --script file.mjs: its default export is run after the clicks and evals,
// given { page, context, base, out, errors, hash }: a scenario that taps
// through the app and prints what it found (the checklist's checks).
const scriptFile = opt('script', '');
const latency = Number(opt('latency', 0));
// --version-latency ms: version.json (the app's and the kit's) answered that much later: a phone whose
// app opens from its saved files before the update check answers.
const versionLatency = Number(opt('version-latency', 0));
const timing = flag('timing');
// --requests: every call the page makes beyond its own files (the Worker, the
// proxy, maps, fonts), with its method and, for a POST, its op: what an app
// costs each time it opens.
const requests = flag('requests');
// --reopen: each page opened twice in the same browser (its storage kept):
// the second is how an app opens on a phone that has used it before.
// --upgrade <date|ref>: an installed app updated. The first opening is the
// app (and the kit) as they were then (git, each repo's last commit before
// a date like '2026-10-03 12:00', or a commit), the second the current one,
// in the same browser: what was saved on the device then is what the new
// version opens on. Implies --reopen.
const upgrade = opt('upgrade', '');
// --deploy-at ms (with --upgrade): the update arrives while the old app is
// open: that long into the first opening the site switches to the current
// app and kit, and the same page is watched (--watch ms, 60 s by default) as
// it finds the update: each load, what the loading screen said, and whether
// the app ended up running. --cdn-lag ms: for that long after the switch
// every address whose file existed before is answered with the old file
// (GitHub Pages' CDN keys by path, so a new ?v= can get old bytes).
// --hidden-for ms: the app is out of sight (another app in front) from just
// before the deploy until that long after it, then comes back.
// --tap selector: tapped on the running app at the end (a part loaded on demand).
const deployAt = Number(opt('deploy-at', 0));
const cdnLag = Number(opt('cdn-lag', 0));
const hiddenFor = Number(opt('hidden-for', 0));
const watchFor = Number(opt('watch', 60_000));
const tapAtEnd = opt('tap', '');
const relaunchAfter = Number(opt('relaunch-after', 0));
// --flaky <share>: that share of upstream answers fails (502) during the
// first opening (every opening without --reopen / --upgrade): a phone on a
// poor connection. Whatever the app saved from a failed read shows on the next.
const flaky = Number(opt('flaky', 0));
// --fail 'text[=how]' (repeatable): every request whose address holds the
// text (an upstream inside the data proxy's ?url= too) answers that way:
// a status (503, the default), `timeout` (no answer for 90 s, then dropped),
// `empty` (200 and {}), `list` (200 and []), `blank` (200 and nothing) or
// `html` (200 and an error page): a source down, slow or answering garbage.
// In a data-proxy batch (without --live) only that item fails. With
// --reopen, the second opening only: the app opens on what it kept.
const FAIL_HOW = /^(\d{3}|timeout|empty|list|blank|html)$/;
const fails = [];
for (let f = opt('fail', ''); f; f = opt('fail', '')) {
  const i = f.lastIndexOf('=');
  fails.push(i > 0 && FAIL_HOW.test(f.slice(i + 1)) ? [f.slice(0, i), f.slice(i + 1)] : [f, '503']);
}
const failNow = { on: true };
const failOf = url => {
  if (!fails.length || !url || !failNow.on) return '';
  let plain = url;
  try {
    plain = decodeURIComponent(url);
  } catch {}
  return fails.find(([text]) => url.includes(text) || plain.includes(text))?.[1] || '';
};
const FAIL_BODY = { empty: '{}', list: '[]', blank: '', html: '<!doctype html><html><head><title>503 Service Temporarily Unavailable</title></head><body><h1>Service Temporarily Unavailable</h1></body></html>' };
const failAnswer = how => (how === 'timeout' ? new Promise(r => setTimeout(() => r({ status: 504, body: '' }), 90_000)) : Promise.resolve(/^\d+$/.test(how) ? { status: Number(how), body: '' } : { status: 200, body: FAIL_BODY[how] }));
// --net offline | slow[:ms]: the second opening (implies --reopen) with no
// connection at all (as a phone in airplane mode: navigator.onLine false,
// every request failing) or a poor one (every request that reaches the
// network, the app's own files the service worker doesn't keep included,
// answered that much later; 8000 ms by default). The service worker runs
// (it's what opens an app offline), so the first opening fills it.
const net = opt('net', '');
// --net-back ms: with --net offline, the connection comes back that long into the second opening.
const netBack = Number(opt('net-back', 0));
const netSlow = /^slow/.test(net) ? Number(net.split(':')[1]) || 8000 : 0;
if (net && net !== 'offline' && !netSlow) throw new Error('--net offline | slow[:ms]');
const netNow = { offline: false, slow: 0 };
const reopen = flag('reopen') || Boolean(upgrade) || Boolean(net);
// --freezes: every stretch over 100 ms the page couldn't answer a tap (its
// main thread busy), from the moment it starts: [when, how long] in ms.
const freezes = flag('freezes');
// --seed n: the page's Math.random a fixed sequence, so two runs (a screenshot in each language) draw the same picks.
const seed = opt('seed', '');
// --profile: where the page's main thread spent its time until the loading
// screen went (Chromium): each function's own time, the 15 largest.
const profileFor = Number(opt('profile-for', 0));
const profile = flag('profile') || profileFor > 0;
// --cpu N: (Chromium) the page's processor N times slower, about a phone's
// (4 for an older iPhone), for speed runs.
const cpu = Number(opt('cpu', 0));
// --shuffle: what the page shows the moment the loading screen goes, against
// what it shows at the end of --wait: anything that moved, came or went
// after it lifted (a reshuffle the person sees). By each card's first line.
const shuffle = flag('shuffle');
// --gate: the quality gate's look (tools/gate.mjs): what showed when the
// loading screen lifted, the main thread's stalls, then every tab in turn
// (tapped in the tab bar) checked for overflow, wrapped titles, letter
// logos, holes in grids, half-empty cards, bare empty text and leftover
// loading; a shot of each. Prints one `gate: {json}` line.
const gate = flag('gate');
// --taps (with --gate): every button on each tab tapped once (nothing that spends, deletes or signs out).
const gateTaps = flag('taps');
// --serve [--port 8123]: no browser of its own; the app is served signed in
// with the same made-up account and answers, for another browser to open
// (the iOS Simulator's Safari: http://localhost:8123/<repo>/). The page's
// calls to the Workers come back here (its fetch is pointed at /__ext).
const serve = flag('serve');
// --suite: Orbit's window (kit/suite.mjs): every app served at once, each at
// its own folder (/Orbit-Sports/…), and /app/ (Orbit-Core's site/app/), the
// page opened in Orbit's window. With --serve, a browser of your own hops
// between them (tools/suite-check.mjs).
const suite = flag('suite');
// --door (with --suite): Orbit's own page (/app/) opened instead of the app's
// (its home, tabs, switcher and setup); a --script is handed the hash as the
// scene to set up (tools/shots/orbit-scenes.mjs).
const door = flag('door');
const safari = flag('safari');
// --live: the page asks the real proxies (the Workers let a localhost page
// without a pass in: worker.js TRANSIT_DEV, sports.js
// SPORTS_DEV), still with the made-up account. Orbit Transit: today's real
// buses, trains and bikes. The data proxy: its real cache, limits and
// failures (asked without the made-up token), each batch item that failed
// or was slow printed.
const live = flag('live');
// --google-map: see the transit routes below.
const googleMap = flag('google-map') && live;
const port = Number(opt('port', 8123));
const inits = [];
const extRoutes = [];
const full = flag('full');
const signedOut = flag('signed-out');
// (--fresh: the pass is one the owner issued, until the screen replaces it.)
let freshPass = flag('fresh');
const dark = flag('dark');
const noGeo = flag('no-geo');
// (--no-name, --no-mail: a pass from before every pass had them, asked before the app opens: orbit.mjs aboutGate.)
const [noName, noMail] = [flag('no-name'), flag('no-mail')];
// --geo lat,lon: where the phone is (Transit's default: 新竹車站).
const geoAt = opt('geo')?.split(',').map(Number);
// --geo-path 'lat,lon;lat,lon;…' [--geo-every ms]: the phone moves along those points during --wait
// (Transit's navigation on board: its own pace from where it's been), one every --geo-every (default 2000).
const geoPath = (opt('geo-path') || '').split(';').filter(Boolean).map(x => x.split(',').map(Number));
const geoEvery = Number(opt('geo-every', 2000));
// --clock '2026-10-06T10:05': the page's clock starts then (Taipei time) and runs on.
const clock = opt('clock', '');
// --root dir: where the repos are (default: next to this one), e.g. a copy
// stamped by the kit's stamp-app.mjs, to see a deploy's loading.
const ROOT = resolve(opt('root', new URL('../../', import.meta.url).pathname));
// --h2: served over HTTP/2 (TLS, a certificate made for the run), as Pages
// and Cloudflare serve a phone: over HTTP/1.1 Chromium asks six files at a
// time, so a page that lists its modules up front queued here and nowhere
// else. The proxy's dev doors let an https localhost page in too.
const h2 = flag('h2');
// The repos as they were at --upgrade's date or ref, copied out of git.
async function snapshotRoot(when, repos) {
  const to = await mkdtemp(join(tmpdir(), 'orbit-upgrade-'));
  for (const [name, paths] of repos) {
    const src = join(ROOT, name);
    if (!existsSync(src)) continue;
    const git = (...a) => new Promise((ok, no) => execFile('git', ['-C', src, ...a], { maxBuffer: 256 * 1024 * 1024, encoding: 'buffer' }, (e, out) => (e ? no(e) : ok(out))));
    const sha = /^[0-9a-f]{7,40}$/.test(when) ? when : String(await git('rev-list', '-1', `--before=${when}`, 'HEAD')).trim();
    if (!sha) throw new Error(`${name}: nothing before ${when}`);
    await mkdir(join(to, name), { recursive: true });
    const tar = await git('archive', sha, ...paths);
    await new Promise((ok, no) => {
      const c = execFile('tar', ['-x', '-C', join(to, name)], e => (e ? no(e) : ok()));
      c.stdin.end(tar);
    });
    console.log(`upgrade: ${name} as of ${sha.slice(0, 7)} (${String(await git('log', '-1', '--format=%ci %s', sha)).trim().slice(0, 90)})`);
  }
  return to;
}
const [appArg, ...hashes] = args;

const APPS = { sports: ['Orbit-Sports', 'match'], securities: ['Orbit-Securities', 'stock'], words: ['Orbit-Words', 'vocab'], orbit: ['Orbit-Class', 'orbit'], weather: ['Orbit-Weather', 'weather'], transit: ['Orbit-Transit', 'transit'], beats: ['Orbit-Beats', 'beats'], law: ['Orbit-Law', 'law'], money: ['Orbit-Money', 'money'], news: ['Orbit-News', 'news'], admin: ['Orbit-Core', 'admin'], mail: ['Orbit-Core', 'mail'] };
// The admin panel's key in a preview: the run's own, never the owner's.
const ADMIN_KEY = 'preview-admin-key-0123456789abcdef0123456789';
// The old names still work.
const ALIAS = { fixtures: 'sports', hub: 'words', class: 'orbit' };
const key = Object.keys(APPS).find(k => k === (ALIAS[appArg] || appArg) || APPS[k][0].toLowerCase() === String(appArg).toLowerCase());
if (!key) throw new Error(`usage: node tools/preview.mjs <${Object.keys(APPS).join('|')}> [hash…]`);
const [repo, appId] = APPS[key];
// Jay's own two sites, answered by the Worker's own code on made-up accounts and mail.
const owner = key === 'admin' || key === 'mail';
const dir = key === 'orbit' ? join(ROOT, repo, 'dist') : owner ? join(ROOT, repo, 'site') : join(ROOT, repo, 'public');
if (!existsSync(dir)) throw new Error(`${dir} missing${key === 'orbit' ? ' (run npm run build in Orbit-Class)' : ''}`);

// What's served: the current repos, or --upgrade's old ones for the first opening.
const served = { root: ROOT, dir };
let lagUntil = 0;
// (--suite: Orbit's own page, Orbit-Core's site/, as it was too.)
const coreParts = suite ? ['kit', 'site'] : ['kit'];
const oldRoot = upgrade ? await snapshotRoot(upgrade, [[repo, [key === 'orbit' ? 'dist' : 'public', ...(key === 'orbit' ? [] : ['scripts', 'package.json'])]], ['Orbit-Core', coreParts]]) : null;
// Both stamped as a deploy is (the app's ?v= files and version.json, the
// kit's): unstamped, a page says it's 'dev' and never updates, so an
// installed app's update (the old page finding the new one, its service
// worker's kept files) went untried. The current one from a copy.
// (--kit-only: the app's own version the same in both, as when only the kit was pushed.)
const kitOnly = flag('kit-only');
async function stampRoot(root, version) {
  const app = join(root, repo);
  if (!['Orbit-Class', 'Orbit-Core'].includes(repo)) execFileSync('node', [join(root, 'Orbit-Core/kit/stamp-app.mjs'), kitOnly ? 'app' : version], { cwd: app, stdio: 'ignore' });
  const out = await mkdtemp(join(tmpdir(), 'orbit-kit-'));
  execFileSync('node', [join(root, 'Orbit-Core/kit/stamp.mjs'), out, `kit-${version}`], { stdio: 'ignore' });
  await rm(join(root, 'Orbit-Core/kit'), { recursive: true, force: true });
  await cp(join(out, 'kit'), join(root, 'Orbit-Core/kit'), { recursive: true });
  // (The kit's hashes baked into the page are this kit's, not the live site's.)
  const index = join(app, key === 'orbit' ? 'dist' : 'public', 'index.html');
  if (existsSync(index)) await import('node:fs/promises').then(async fs => fs.writeFile(index, String(await fs.readFile(index)).replace(/\('\.\.\/Orbit-Core\/kit\/',(?:null|\{.*?\}\})\)/, `('../Orbit-Core/kit/',${String(await fs.readFile(join(root, 'Orbit-Core/kit/version.json'))).trim()})`)));
}
let newRoot = null;
// --old-kit-local: the old kit is this one with a line changed in orbit.mjs and boot.js (a kit change
// tried both ways: the page that finds the update runs this kit's watch, not git's).
if (oldRoot && flag('old-kit-local')) {
  await rm(join(oldRoot, 'Orbit-Core/kit'), { recursive: true, force: true });
  await cp(join(ROOT, 'Orbit-Core/kit'), join(oldRoot, 'Orbit-Core/kit'), { recursive: true });
  for (const f of ['orbit.mjs', 'boot.js']) await import('node:fs/promises').then(async fs => fs.appendFile(join(oldRoot, 'Orbit-Core/kit', f), '\nglobalThis.__oldKit = 1;\n'));
}
if (oldRoot) {
  await stampRoot(oldRoot, 'old');
  newRoot = await mkdtemp(join(tmpdir(), 'orbit-new-'));
  for (const part of [key === 'orbit' ? 'dist' : 'public', ...(key === 'orbit' ? [] : ['scripts', 'package.json'])]) if (existsSync(join(ROOT, repo, part))) await cp(join(ROOT, repo, part), join(newRoot, repo, part), { recursive: true });
  for (const part of coreParts) await cp(join(ROOT, 'Orbit-Core', part), join(newRoot, 'Orbit-Core', part), { recursive: true });
  await stampRoot(newRoot, 'new');
}

// ---- A static server for the app ----
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
// --serve: the Workers' answers (the routes below, called as Playwright would).
async function external(req, res) {
  const u = new URL(req.url, 'http://x').searchParams.get('u') || '';
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString();
  const hit = extRoutes.find(([p]) => (p instanceof RegExp ? p.test(u) : u.startsWith(p.replace(/\*+$/, ''))));
  if (!hit) return res.writeHead(404).end();
  await hit[1]({
    request: () => ({ url: () => u, method: () => req.method, postData: () => body, postDataJSON: () => JSON.parse(body || 'null') }),
    fulfill: ({ status = 200, contentType = 'application/json', headers = {}, body: out = '' }) => res.writeHead(status, { 'Content-Type': contentType, ...headers }).end(out),
    abort: () => res.writeHead(502).end(),
    // --live: the call goes on to the Worker through its dev door (a localhost
    // origin), as a browser's would (without this, every answer came back empty).
    continue: async ({ url = u } = {}) => {
      const r = await fetch(url, { method: req.method, headers: { Origin: `http://localhost:${port}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
    }
  });
}
// (ESPN's and MLB's own data, which the page reads itself (kit DEVICE_FIRST), comes through here
// too: a browser of a tool's own, live-scroll's, has no way out but this server.)
const pointFetch = `(()=>{const f=window.fetch;window.fetch=(i,o={})=>{const u=typeof i==='string'?i:i.url;return (/^https:\\/\\/api\\.jaypengx\\.com\\//.test(u)${live ? "&&!/api\\.jaypengx\\.com\\/(transit|weather)/.test(u)" : ''})||/^https:\\/\\/(site\\.api\\.espn\\.com|site\\.web\\.api\\.espn\\.com|statsapi\\.mlb\\.com)\\//.test(u)?f('/__ext?u='+encodeURIComponent(u),{method:o.method||i.method||'GET',body:o.body,headers:o.headers}):f(i,o)}})();`;
const h2Cert = () => {
  const dir = join(tmpdir(), `orbit-h2-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
  return { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')), allowHTTP1: true };
};
// --suite: an address's own repo (or Orbit's door, /app/).
function suiteFile(path) {
  const [, seg = '', ...rest] = path.split('/');
  if (seg === 'app') return join(served.root, 'Orbit-Core/site/app', ...rest);
  const r = Object.values(APPS).find(([name]) => name === seg)?.[0];
  return r ? join(served.root, r, r === 'Orbit-Class' ? 'dist' : 'public', ...rest) : join(served.dir, path.replace(/^\/[^/]+\//, '/'));
}
const server = (h2 && !serve ? (fn => createSecureServer(h2Cert(), fn)) : createServer)(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (serve && path === '/__ext') return external(req, res).catch(() => res.end());
  // Served: no service worker (it would keep the page from these answers).
  if (serve && path.endsWith('/sw.js')) return res.writeHead(404).end();
  if (versionLatency && path.endsWith('/version.json')) await new Promise(r => setTimeout(r, versionLatency));
  // The kit's version.json is stamped only on Pages (kit/stamp.mjs): here
  // one the kit takes as the first it's seen (only noted, no reload).
  if (path === '/Orbit-Core/kit/version.json' && !existsSync(join(served.root, 'Orbit-Core/kit/version.json'))) return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end('{"version":"local"}');
  // The kit, as the apps load it from Orbit-Core's Pages (kit/loader.html).
  let file = path.startsWith('/Orbit-Core/kit/') ? join(served.root, path) : suite ? suiteFile(path) : join(served.dir, path.replace(/^\/[^/]+\//, '/'));
  // (The admin panel's side tools' icons, from their own sites: Apply's, /apply/.)
  if (key === 'admin' && path.startsWith('/apply/')) file = join(ROOT, 'Apply-116/dist', path.slice(7));
  // (The mailbox, /mail/: its mail looks are the panel's one copy, beside it on its own host: deploy/cf-site.mjs.)
  if (owner && path === '/Orbit-Core/mail/mail-look.mjs') file = join(served.dir, 'admin/mail-look.mjs');
  // (--cdn-lag: the CDN still on the old file at this path.)
  if (lagUntil > Date.now() && oldRoot) {
    const was = path.startsWith('/Orbit-Core/kit/') ? join(oldRoot, path) : join(oldRoot, repo, key === 'orbit' ? 'dist' : 'public', path.replace(/^\/[^/]+\//, '/'));
    if (existsSync(was) && !path.endsWith('/version.json')) file = was;
  }
  if (latency) await new Promise(r => setTimeout(r, latency));
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    // (--deploy-at: as Pages answers, kept 10 minutes by the browser.)
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': deployAt ? 'max-age=600' : 'no-store' });
    const data = await readFile(file);
    // Served: the made-up sign-in and the fetch pointed here, before anything else runs.
    res.end(serve && file.endsWith('.html') ? String(data).replace('<head>', `<head><script>${inits.join(';')};${pointFetch}</script>`) : data);
  } catch {
    // Orbit Law's data, never in git (60 MB built at deploy): what's not built here is read from the live site,
    // file by file as the page asks. The live site packs its files (kit/data-pack.mjs): each one is found in its
    // pack here, and the page is told nothing is packed (the live list would point it past the files built here).
    if (path === '/Orbit-Law/data/_packs.json') return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end('{}');
    if (path.startsWith('/Orbit-Law/data/')) {
      const rel = decodeURIComponent(path.slice('/Orbit-Law/data/'.length));
      const j = rel.endsWith('.json') ? await lawLive()(rel).catch(() => null) : null;
      if (j != null) return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(j));
      const body = rel.endsWith('.json') ? '' : await curlText(`https://orbit.jaypengx.com${path.replace(/^\/Orbit-Law\//, '/law/')}`);
      if (body && !/^\s*</.test(body)) return res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    }
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise(r => server.listen(serve ? port : 0, r));
const base = `${h2 && !serve ? 'https' : 'http'}://localhost:${server.address().port}/${repo}/`;

// ---- Upstream data, straight from the source ----
// Given up after 8 s, like the Worker (SPORTS_PROXY_UPSTREAM_TIMEOUT_MS).
const curl = url =>
  new Promise(resolve => {
    execFile('curl', ['-s', '--compressed', '-m', '8', '-w', '\n%{http_code}', ...(/yahoo\.com/.test(url) ? ['-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'] : []), ...(/^https:\/\/www\.youtube\.com\//.test(url) ? ['-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', '-H', 'Accept-Language: en-US,en;q=0.9', '-b', 'SOCS=CAI; CONSENT=YES+'] : []), url], { maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve({ status: 502, body: '' });
      const i = stdout.lastIndexOf('\n');
      resolve({ status: Number(stdout.slice(i + 1)) || 502, body: stdout.slice(0, i) });
    });
  });
const cache = new Map();
const STARTED = Date.now();
const DEBUG = Boolean(process.env.DEBUG);
// --fake-yahoo: plausible prices for any symbol (a seeded random walk around
// a known level), in Yahoo's spark and chart shapes.
const LEVELS = { '2330.TW': 1180, '0050.TW': 196, '0056.TW': 38, '2317.TW': 224, '2454.TW': 1385, '2412.TW': 128, '2882.TW': 66, 'AAPL': 238, 'NVDA': 186, 'MSFT': 512, 'TSLA': 428, 'GOOGL': 246, 'AMZN': 222, 'VOO': 612, 'VT': 136, 'QQQ': 598, '^TWII': 25800, '^GSPC': 6650, '^IXIC': 22500, '^DJI': 46300, 'BTC-USD': 112000, 'ETH-USD': 4100, 'XAU': 3850, 'GC=F': 3850, 'USDTWD=X': 30.6, 'JPYTWD=X': 0.207, 'EURTWD=X': 35.8, 'HKDTWD=X': 3.93, 'CNYTWD=X': 4.29, 'GBPTWD=X': 41.2, 'KRWTWD=X': 0.0219, 'AUDTWD=X': 20.1, 'CHFTWD=X': 38.4, 'CADTWD=X': 22.0, 'SGDTWD=X': 23.8 };
function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}
function fakeSeries(symbol, n, stepS) {
  const rand = seeded(symbol);
  const level = LEVELS[symbol] ?? 20 + rand() * 300;
  const vol = symbol.endsWith('=X') ? 0.002 : symbol.includes('-USD') ? 0.02 : 0.012;
  const closes = [];
  let p = level * (0.92 + rand() * 0.08);
  for (let i = 0; i < n; i++) closes.push((p *= 1 + (rand() - 0.48) * vol));
  const k = level / closes.at(-1);
  const end = Math.floor(Date.now() / 1000);
  return { closes: closes.map(c => +(c * k).toPrecision(6)), stamps: closes.map((_, i) => end - (n - 1 - i) * stepS) };
}
function fakeMeta(symbol, closes) {
  const tw = /\.TWO?$/.test(symbol);
  const fx = symbol.endsWith('=X');
  const now = Date.now() / 1000;
  const day = Math.floor((now + 8 * 3600) / 86400) * 86400 - 8 * 3600;
  const [start, end] = tw ? [day + 3600, day + 5.5 * 3600] : [day + 13.5 * 3600, day + 20 * 3600];
  return {
    symbol, currency: tw || fx ? 'TWD' : 'USD', instrumentType: fx ? 'CURRENCY' : symbol.includes('-USD') ? 'CRYPTOCURRENCY' : /^(00|VOO|VT|QQQ)/.test(symbol) ? 'ETF' : 'EQUITY',
    exchangeName: tw ? 'TAI' : 'NMS', fullExchangeName: tw ? 'Taiwan' : 'NasdaqGS', exchangeTimezoneName: tw ? 'Asia/Taipei' : 'America/New_York',
    regularMarketPrice: closes.at(-1), chartPreviousClose: closes.at(-2) ?? closes.at(-1), previousClose: closes.at(-2) ?? closes.at(-1),
    regularMarketDayHigh: Math.max(...closes.slice(-8)), regularMarketDayLow: Math.min(...closes.slice(-8)), fiftyTwoWeekHigh: closes.at(-1) * 1.25, fiftyTwoWeekLow: closes.at(-1) * 0.7,
    regularMarketVolume: 12_345_678, regularMarketTime: Math.floor(now), longName: symbol, shortName: symbol,
    currentTradingPeriod: { regular: { start, end } }
  };
}
function fakeYahooAnswer(url) {
  const u = new URL(url);
  if (u.pathname.includes('/v7/finance/spark')) {
    const result = (u.searchParams.get('symbols') || '').split(',').filter(Boolean).map(symbol => {
      const { closes, stamps } = fakeSeries(symbol, 60, 300);
      return { symbol, response: [{ meta: fakeMeta(symbol, closes), timestamp: stamps, indicators: { quote: [{ close: closes }] } }] };
    });
    return { status: 200, body: JSON.stringify({ spark: { result } }) };
  }
  if (u.pathname.includes('/v8/finance/chart/')) {
    const symbol = decodeURIComponent(u.pathname.split('/').pop());
    const range = u.searchParams.get('range') || '1d';
    const [n, step] = { '1d': [78, 300], '5d': [120, 1800], '1mo': [22, 86400], '6mo': [126, 86400], ytd: [190, 86400], '1y': [250, 86400], '2y': [500, 86400], '5y': [260, 7 * 86400], max: [300, 30 * 86400] }[range] || [250, 86400];
    const { closes, stamps } = fakeSeries(symbol, n, step);
    return { status: 200, body: JSON.stringify({ chart: { result: [{ meta: fakeMeta(symbol, closes), timestamp: stamps, indicators: { quote: [{ close: closes, open: closes, high: closes.map(c => c * 1.004), low: closes.map(c => c * 0.996), volume: closes.map(() => 1e6) }], adjclose: [{ adjclose: closes }] }, events: {} }], error: null } }) };
  }
  return { status: 404, body: '' };
}
// The pages the Worker answers trimmed to JSON (formula1.com's, ELTA.tv's
// season videos, YouTube's search and video pages): trimmed here the same way.
const pageTrim = (url, r) => {
  if (r.status !== 200) return r;
  const host = new URL(url).hostname;
  if (host === 'www.formula1.com') return { status: 200, body: JSON.stringify(trimF1Page(r.body)) };
  if (host === 'eltaott.tv') return { status: 200, body: JSON.stringify(trimEltaVod(r.body)) };
  if (host === 'www.youtube.com') {
    const out = (new URL(url).pathname === '/watch' ? trimYtVideo : trimYtSearch)(r.body);
    return out ? { status: 200, body: JSON.stringify(out) } : { status: 502, body: '' };
  }
  return r;
};
const flakyNow = { on: false, failed: 0 };
const upstream = url => {
  if (flakyNow.on && Math.random() < flaky) return (flakyNow.failed++, Promise.resolve({ status: 502, body: '' }));
  if (failOf(url)) return failAnswer(failOf(url));
  if (fakeYahoo && url.includes('finance.yahoo.com')) return Promise.resolve(fakeYahooAnswer(url));
  const fixture = fixtures.find(([text]) => url.includes(text));
  if (fixture) return readFile(fixture[1], 'utf8').then(body => ({ status: 200, body }));
  // Asian baseball: gathered here by the Worker's own module (asia-baseball.js).
  // F1's live timing: a fresh snapshot each time (run with NODE_USE_ENV_PROXY=1 behind a proxy).
  if (url.startsWith(`https://${F1_LIVE_HOST}/`)) return f1LiveResponse(new URL(url), { log: f1Log }).then(async r => ({ status: r.status, body: await r.text() }));
  if (url.startsWith(`https://${ASIA_HOST}/`)) {
    if (!cache.has(url)) cache.set(url, asiaBaseballResponse(new URL(url)).then(async r => ({ status: r.status, body: await r.text() })));
    return cache.get(url);
  }
  // Yahoo's quote and quoteSummary want the cookie and crumb: asked as the Worker asks (sports.js).
  if (!cache.has(url) && /^https:\/\/query[12]\.finance\.yahoo\.com\/(v7\/finance\/quote|v10\/finance\/quoteSummary\/)/.test(url)) {
    cache.set(url, import('../sports.js').then(m => m.fetchYahoo(new URL(url))).then(async r => ({ status: r.status, body: await r.text() }), () => ({ status: 502, body: '' })));
  }
  if (!cache.has(url)) {
    const t0 = Date.now();
    // DEBUG: status, size, when it was asked (ms from start) and how long it took.
    cache.set(url, curl(url).then(r => (DEBUG && console.log(r.status, r.body.length, `@${t0 - STARTED}`, `${Date.now() - t0}ms`, url.slice(0, 140)), pageTrim(url, r))));
  }
  return cache.get(url);
};

// ---- A made-up signed-in account ----
const now = Date.now();
const wallet = {
  v: 1,
  created: now - 120 * 86_400_000,
  ...(noName ? {} : { name: '小明' }),
  ...(noMail ? {} : { mail: { shown: 'de•••@example.com', t: now } }),
  entries: [
    { id: 'eco:start', t: now - 120 * 86_400_000, app: 'eco', kind: 'start', amount: 110000 },
    { id: 'eco:pay:1', t: now - 20 * 86_400_000, app: 'eco', kind: 'pay', amount: 7000 },
    ...extraEntries
  ],
  snap: snapStart,
  settings: extraSettings,
  apps: openedApps,
  inbox: {}
};
let payload = payloadFile ? await readFile(payloadFile, 'utf8') : null;
const b64 = s => Buffer.from(s).toString('base64url');
const refresh = `${b64(JSON.stringify({ d: '0123456789abcdef0123456789abcdef' }))}.preview`;

// WebKit's private session drops Cache Storage on a reload (the apps' kept
// data: a second opening read everything again, which Safari never does),
// so --reopen there runs in a profile of its own, thrown away after.
const persistent = engine === 'webkit' && reopen && !serve;
// WebKit missing here (the cloud container has only Chromium): downloaded
// once; when that can't be done, one clear line and out, not a stack.
if (engine === 'webkit' && !serve && !existsSync(playwright.webkit.executablePath())) {
  console.log('WebKit is not installed here: downloading it (npx playwright install webkit)…');
  let why = '';
  try {
    execFileSync(process.execPath, [join(playwrightDir, 'cli.js'), 'install', 'webkit'], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 300_000 });
  } catch (e) {
    why = String(e.stderr || e.message).split('\n').find(l => /fail|error/i.test(l))?.trim() || 'timed out';
  }
  if (!existsSync(playwright.webkit.executablePath())) {
    console.log(`webkit: couldn't download WebKit (${why || 'not found after install'}): run without --webkit (Chromium), or on a Mac with \`npx playwright install webkit\` first`);
    process.exit(1);
  }
}
// A phone on its side as an iPhone gives it: the notch's room each side and the home bar's under it (Chromium
// alone can play them; an iPhone SE, under 800 wide, has neither).
async function notch(page) {
  if (engine !== 'chromium' || device !== 'iphone' || width < height || height > 520 || width < 800) return;
  const side = width >= 852 ? 59 : width === 812 ? 50 : 47;
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, bottom: 21, top: 0 } });
}
const browser = serve || persistent ? null : await playwright[engine].launch();
const stub = { grantPermissions: async () => {}, setGeolocation: async () => {}, addInitScript: async (fn, arg) => void inits.push(`(${fn})(${JSON.stringify(arg)})`), route: async (p, h) => void extRoutes.push([p, h]) };
const contextOptions = {
  // No service workers: their fetches would miss the routes below (with
  // --net they run: an app opens offline on what its worker kept).
  serviceWorkers: net || upgrade ? 'allow' : 'block',
  viewport: { width, height },
  deviceScaleFactor: scale,
  isMobile: device !== 'pc',
  hasTouch: device !== 'pc',
  locale: lang === 'en' ? 'en-US' : 'zh-TW',
  timezoneId: 'Asia/Taipei',
  colorScheme: dark ? 'dark' : 'light',
  userAgent: UAS[device] || UAS.iphone,
  ignoreHTTPSErrors: true
};
const context = serve ? stub : persistent ? await playwright[engine].launchPersistentContext(await mkdtemp(join(tmpdir(), 'orbit-webkit-')), contextOptions) : await browser.newContext(contextOptions);
if (clock && !serve) await context.clock.install({ time: clockTime(clock) }).then(() => context.clock.resume());
if (appId === 'weather' && !noGeo) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(geoAt?.length === 2 ? { latitude: geoAt[0], longitude: geoAt[1], accuracy: 20 } : { latitude: 25.034, longitude: 121.565 });
}
if (appId === 'transit' && !noGeo) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(geoAt?.length === 2 ? { latitude: geoAt[0], longitude: geoAt[1], accuracy: 20 } : { latitude: 24.8026, longitude: 120.9702, accuracy: 20 });
}
if (freezes)
  await context.addInitScript(() => {
    const t0 = performance.now();
    let last = t0;
    globalThis.__freezes = [];
    const tick = () => {
      const now = performance.now();
      if (now - last > 100) globalThis.__freezes.push([Math.round(last - t0), Math.round(now - last)]);
      last = now;
      setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  });
if (seed)
  await context.addInitScript(n => {
    let a = n >>> 0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, Number(seed) || 1);
if (extraCss)
  await context.addInitScript(css => {
    const add = () => document.head?.append(Object.assign(document.createElement('style'), { textContent: css }));
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add);
  }, extraCss);
if (gate) await context.addInitScript({ path: new URL('./gate-page.js', import.meta.url).pathname });
if (shuffle)
  await context.addInitScript(() => {
    // (Transit's map too: its markers in view, by kind, and the strip of YouBike stations along its bottom.)
    const marks = () => {
      const n = {};
      for (const el of document.querySelectorAll('.ot-mk')) {
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) {
          const k = el.className.replace(/leaflet\S*|ot-mk|is-sel/g, '').trim().split(/\s+/)[0] || 'mk';
          n[k] = (n[k] || 0) + 1;
        }
      }
      return Object.keys(n).length ? [`map: ${Object.entries(n).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`] : [];
    };
    globalThis.__cards = () => [
      ...[...document.querySelectorAll('main section, [id^="panel-"]:not([hidden]) .q-card, [id^="panel-"]:not([hidden]) article, #near-bikes:not([hidden]) .ot-nb')]
        .filter(el => el.offsetParent && el.getBoundingClientRect().top < innerHeight * 3)
        .map(el => (el.innerText || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 3).join(' · ').slice(0, 60)),
      ...marks()
    ];
    const watch = setInterval(() => {
      const box = document.getElementById('loading');
      // Orbit Class: its booting class instead of a loading box.
      const classOpen = !box && document.body && !document.body.classList.contains('orbit-booting') && document.querySelector('.cx-hero');
      if ((box && box.hidden) || classOpen) {
        clearInterval(watch);
        globalThis.__atOpen = { t: Math.round(performance.now()), cards: globalThis.__cards() };
      }
    }, 30);
  });
// The moment the loading screen goes (--timing), taken in the page.
if (timing)
  await context.addInitScript(() => {
    const watch = () => {
      const box = document.getElementById('loading');
      if (!box) return void (document.readyState === 'loading' && requestAnimationFrame(watch));
      if (box.hidden) return void (globalThis.__loadingGone ??= performance.now());
      new MutationObserver((_, seen) => box.hidden && ((globalThis.__loadingGone ??= performance.now()), seen.disconnect())).observe(box, { attributes: true, attributeFilter: ['hidden'] });
    };
    document.addEventListener('readystatechange', watch, { once: true });
  });
// Opened from the home screen (iOS's navigator.standalone), as every app on a
// phone must be: --safari shows the page as Safari opens it (the kit's
// add-to-home-screen screen).
if (!safari) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
if (suite)
  await context.addInitScript(() => {
    try {
      sessionStorage.setItem('orbit.suite', '1');
    } catch {}
  });
if (device === 'ipad') await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 }));
await context.addInitScript(
  ([refresh, lang, stores]) => {
    try {
      // (Only as the page starts: a reload keeps what the page wrote since, as a phone
      // would; a trip replayed by the tester reloads into its own clock and fixes.)
      // (The admin panel keeps its sign-in in its tab alone: sessionStorage.)
      if (!sessionStorage.getItem('orbit.preview.seeded')) for (const [k, v] of stores) (k === 'orbit.admin' || k === 'orbit.mail' ? sessionStorage : localStorage).setItem(k, v);
      sessionStorage.setItem('orbit.preview.seeded', '1');
      if (refresh) localStorage.setItem('orbit.refresh', refresh);
      if (refresh) localStorage.setItem('orbit.account', '0123456789abcdef');
      localStorage.setItem('orbit.lang', lang);
    } catch {}
  },
  [signedOut ? '' : refresh, lang, owner && !signedOut ? [...stores, [`orbit.${key}`, ADMIN_KEY]] : stores]
);
// Orbit Weather's routes (see the top): weather.js on the fixtures, one KV
// for the run.
const weatherKv = new Map();
const weatherEnv = { GOOGLE_WEATHER_KEY: 'preview', CWA_KEY: 'preview', MOENV_KEY: 'preview', RATE_LIMIT_KV: { get: async k => weatherKv.get(k) ?? null, put: async (k, v) => void weatherKv.set(k, v) } };
// --radar <mm an hour>: a shower that hard on the radar, here in ~20 minutes for ~30
// (--radar-in, --radar-for: minutes), put on each /weather answer (radarFake).
const weatherFetch = weatherFixtures();
const curlText = url => new Promise(resolve => execFile('curl', ['-s', '-m', '20', url], { maxBuffer: 64 << 20 }, (err, stdout) => resolve(err ? '' : stdout)));
// Orbit Law's live data/ read as files (its packs opened here; kit/data-pack.mjs), made at first use.
let lawLiveRead = null;
const lawLive = () => (lawLiveRead ||= siteReader('https://orbit.jaypengx.com/law/data/', { keep: 200 }));
await context.route(live ? /^https:\/\/api\.jaypengx\.com\/push/ : /^https:\/\/api\.jaypengx\.com\/(weather|push)/, async route => {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (flakyNow.on && Math.random() < flaky && !u.pathname.startsWith('/push')) return (flakyNow.failed++, route.fulfill({ status: 502, contentType: 'application/json', headers: cors, body: '{}' }));
  if (u.pathname.startsWith('/push')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: u.pathname === '/push/key' ? '{"key":"BJAq2pf1eAmgD3fRzfyXE5dXeDlg2qUZDyIzQ-1SHCNkWr3UQvUtaHgtZ1eQPMl00SAGgejtNE5jkRQCS2Zi6lE"}' : '{"ok":true}' });
  const fetchFn = async (url, init) => (url.includes('api.nlsc.gov.tw') ? { ok: true, status: 200, text: async () => curlText(url) } : weatherFetch(url, init));
  const res = await handleWeather(new Request(req.url()), weatherEnv, cors, u.pathname, { session: { s: 'preview' }, fetchFn, cf: { latitude: '25.0478', longitude: '121.5319', city: 'Taipei' }, cache: null });
  let body = await res.text();
  if (radarMmh && u.pathname === '/weather')
    body = body
      .split('\n')
      .map(line => {
        try {
          return JSON.stringify({ ...JSON.parse(line), radar: radarFake(radarMmh, radarIn, radarFor) });
        } catch {
          return line;
        }
      })
      .join('\n');
  await route.fulfill({ status: res.status, contentType: 'application/json', headers: cors, body });
});
// Orbit Transit's routes (see the top): transit.js on the made-up TDX answers;
// or, with the real keys in Orbit-Core/.env (git-ignored; TDX_CLIENT_ID,
// TDX_CLIENT_SECRET, optionally GOOGLE_MAPS_KEY), on the real TDX and Google:
// today's buses, bikes and trains, still with the made-up account.
const dotEnv = existsSync(new URL('../.env', import.meta.url))
  ? Object.fromEntries(
      (await readFile(new URL('../.env', import.meta.url), 'utf8'))
        .split('\n')
        .map(l => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l))
        .filter(Boolean)
        .map(m => [m[1], m[2].replace(/^(['"])(.*)\1$/, '$2')])
    )
  : {};
const realTransit = Boolean(dotEnv.TDX_CLIENT_ID && dotEnv.TDX_CLIENT_SECRET);
const transitEnv = { ...(realTransit ? dotEnv : { TDX_CLIENT_ID: 'preview', TDX_CLIENT_SECRET: 'preview' }), TDX_PER_MIN: '10000', RATE_LIMIT_KV: { get: async k => weatherKv.get(k) ?? null, put: async (k, v) => void weatherKv.set(k, v) } };
const transitFetch = realTransit ? (url, init) => fetch(url, init) : transitFixtures();
if (realTransit) console.log('Orbit Transit: real TDX' + (dotEnv.GOOGLE_MAPS_KEY ? ' and Google' : '') + ' (keys from .env)');
// A live read of our Workers in a batch of runs (shots.mjs, ORBIT_LIVE_KEEP):
// through the batch's keep (tools/live-keep.mjs), each address asked once
// for every browser of the batch; the pass's token left off (the dev doors
// let a localhost page in without one).
const keptAnswer = async (route, url = route.request().url()) => {
  const req = route.request();
  const u = new URL(url);
  u.searchParams.delete('qt');
  liveKeep.tally('p');
  const post = req.postData();
  const r = await liveKeep.liveFetch(u.toString(), { method: req.method(), headers: { Origin: req.headers?.().origin || `http://localhost:${port}`, ...(post ? { 'Content-Type': req.headers?.()['content-type'] || 'application/json' } : {}) }, body: post || undefined }).catch(() => null);
  if (!r) return route.abort();
  return route.fulfill({ status: r.status, headers: { ...r.headers, 'Access-Control-Allow-Origin': '*' }, body: r.body });
};
// (--live: Transit's and Weather's dev doors, the batch's keep when there is one; else the browser asks them itself.)
if (live && liveKeep.on) await context.route(/^https:\/\/api\.jaypengx\.com\/(transit|weather)([/?]|$)/, route => keptAnswer(route));
if (!live) await context.route(/^https:\/\/api\.jaypengx\.com\/transit/, async route => {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (flakyNow.on && Math.random() < flaky && !u.pathname.startsWith('/push')) return (flakyNow.failed++, route.fulfill({ status: 502, contentType: 'application/json', headers: cors, body: '{}' }));
  const fetchFn = async (url, init) => (url.includes('nominatim.openstreetmap.org') ? { ok: true, status: 200, json: async () => JSON.parse((await curlText(url)) || '[]') } : transitFetch(url, init));
  const res = await handleTransit(new Request(req.url()), transitEnv, cors, u.pathname, { session: { s: 'preview' }, fetchFn, cache: null });
  await route.fulfill({ status: res.status, contentType: 'application/json', headers: cors, body: await res.text() });
});
// Orbit Law's /law-page, read here (no Pass): the Worker's own reader, over
// Node's https with legacy TLS renegotiation allowed (ppg.ly.gov.tw needs it).
const legacyFetch = (url, init = {}) =>
  new Promise((ok, no) => {
    const r = httpsRequest(url, { method: 'GET', headers: init.headers, secureOptions: cryptoConstants.SSL_OP_LEGACY_SERVER_CONNECT, signal: init.signal }, res => {
      const parts = [];
      res.on('data', c => parts.push(c));
      res.on('end', () => ok(new Response(res.statusCode === 204 || res.statusCode === 304 ? null : Buffer.concat(parts), { status: res.statusCode, headers: Object.entries(res.headers).flatMap(([k, v]) => (Array.isArray(v) ? v.map(x => [k, x]) : [[k, String(v)]])) })));
      res.on('error', no);
    });
    r.on('error', no);
    r.end();
  });
await context.route(/^https:\/\/api\.jaypengx\.com\/law-page/, async route => {
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const url = pageUrl(new URL(route.request().url()).searchParams.get('u'));
  if (!url) return route.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: '{"error":"host"}' });
  const out = await readPage(url, legacyFetch).catch(() => ({ error: 'upstream', status: 0 }));
  const status = out.error === 'host' ? 400 : out.error ? 502 : 200;
  await route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(out.error ? { error: out.error, status: out.status } : { ...out, cached: false }) });
});
// The /stock Worker's store for the run.
const stockDocs = new Map();
// (Orbit Law's /law-live, what IVOD streams now, and /law-audio, a 代表會's recording, are public: the real Worker answers them.)
await context.route(/^https:\/\/api\.jaypengx\.com\/(?!weather|push|transit|sports-proxy|law-page|law-live|law-audio|data\/)/, async route => {
  const req = route.request();
  const body = req.postDataJSON?.() || {};
  // The AI (/law-ask, /law-chat, the family's /ai) has no dev door (it costs): a
  // saved answer only when one is given (--fixture 'law-ask=file.json', '/ai=file.json'), for a sheet's layout.
  // ('feature:<name>' matches an /ai ask's feature or a /law-ask's mode instead of the URL.)
  const aiPath = new URL(req.url()).pathname;
  // The settings: the defaults, the recovery email able to send (its ops are answered below).
  if (aiPath === '/config') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ passMail: true }) });
  const aiFixture = fixtures.find(([text]) => ['/law-ask', '/law-chat', '/ai', '/class-news'].includes(aiPath) && (text.startsWith('feature:') ? [body.feature, body.mode].includes(text.slice(8)) : req.url().includes(text)));
  // --ai-log file: each AI ask without a saved answer, as the phone sent it (for tools/shots/ai/, build.yml as-phone).
  if (!aiFixture && aiLog && ['/law-ask', '/law-chat', '/ai', '/class-news'].includes(aiPath)) writeFileSync(aiLog, `${JSON.stringify({ path: aiPath, body })}\n`, { flag: 'a' });
  if (aiFixture) return route.fulfill({ status: 200, contentType: aiFixture[1].endsWith('.ndjson') ? 'application/x-ndjson' : 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(aiFixture[1], 'utf8') });
  // --live: plain translation (/tr, /news-tr) from the real Worker through its dev door, so an English page shows the English it will get.
  if (live && ['/tr', '/news-tr'].includes(aiPath)) {
    const r = await fetch(`https://api.jaypengx.com${aiPath}`, { method: 'POST', headers: { Origin: 'http://localhost:8080', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    return route.fulfill({ status: r?.status || 502, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: r ? await r.text() : '{}' });
  }
  // Orbit Securities' orders, plans and 新股申購 (stock-fill.js): the
  // Worker's own code on a store of the run's, today's real data.
  if (new URL(req.url()).pathname === '/stock') {
    const { handleStock } = await import('../stock-fill.js');
    const res = await handleStock(new Request('https://x/stock', { method: 'POST', body: JSON.stringify(body) }), { ECO_TOKEN_SECRET: 'preview' }, { 'Access-Control-Allow-Origin': '*' }, { a: 'stock', d: 'preview' }, {
      json: (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers }),
      errorJson: (code, status) => new Response(JSON.stringify({ error: { code } }), { status }),
      fsGet: async (env, c, id) => (stockDocs.has(`${c}/${id}`) ? { exists: true, payload: stockDocs.get(`${c}/${id}`) } : { exists: false }),
      fsWrite: async (env, c, id, data) => void stockDocs.set(`${c}/${id}`, data),
      now: () => Date.now(),
      read: async url => {
        const x = await upstream(url);
        if (x.status !== 200) throw new Error(String(x.status));
        return JSON.parse(x.body);
      }
    });
    return route.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() });
  }
  // A write's wallet settings kept (newest wins per key, as the Worker does): a look worn stays worn.
  if (body.op === 'write' && keepAccount && typeof body.payload === 'string') {
    payload = body.payload;
    mkdirSync(resolve(keepAccount, '..'), { recursive: true });
    writeFileSync(keepAccount, payload);
  }
  if (body.op === 'write' && body.wallet?.settings) for (const [k, v] of Object.entries(body.wallet.settings)) if (!wallet.settings[k] || (v?.t ?? 0) >= wallet.settings[k].t) wallet.settings[k] = v;
  const reply = { token: 'preview', wallet, active: true, live: { app: appId } };
  // The app's data, as the Worker gives it: on a sign-in, and on a read
  // that names the app ('' when nothing is saved).
  if (req.method() === 'POST' && (body.op === 'refresh' || body.op === 'login' || body.op === 'redeem')) Object.assign(reply, { payload: payload ?? '', inbox: [] });
  if (req.method() === 'GET' && new URL(req.url()).searchParams.get('app')) Object.assign(reply, { payload: payload ?? '', inbox: [] });
  if (body.op === 'pair-create') Object.assign(reply, { code: 'ABCD2345', exp: Date.now() + 600_000 });
  // The recovery email (pass-mail.js): any code 6 digits long is right here.
  if (body.op === 'mail-begin' || body.op === 'mail-recover-begin') Object.assign(reply, { sent: true, exp: Date.now() + 600_000 });
  if (body.op === 'mail-confirm') wallet.mail = { shown: 'de•••@example.com', t: Date.now() };
  if (body.op === 'name') wallet.name = body.name;
  if (body.op === 'mail-recover') Object.assign(reply, { fresh: true, recovered: true, payload: '' });
  if (body.op === 'rotate') (freshPass = false), Object.assign(reply, { passcode: 'K7Q2M9XR4T', payload: payload ?? '', inbox: [] });
  if (freshPass && (body.op === 'refresh' || body.op === 'login' || body.op === 'redeem')) Object.assign(reply, { fresh: true, payload: '' });
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(reply) });
});
// The admin panel (site/admin, `admin [view…]`): eco-admin.js's own
// handler on made-up accounts in this run's memory, opened with a throwaway
// key of the run's (never the owner's, never the live Worker's).
if (owner) {
  const { handleAdmin } = await import('../eco-admin.js');
  const { WALLET_COLLECTION } = await import('../eco.js');
  const { createHash, randomBytes } = await import('node:crypto');
  const docs = new Map();
  const DAY = 86_400_000;
  const APPS_USED = ['stock', 'match', 'vocab', 'orbit', 'weather', 'transit', 'apply'];
  // (Names their owners gave them; two left unnamed, as an account made before 12-09.)
  const NAMES = ['小明', 'Amy Lin', '阿哲', '', '陳小花', 'Kevin', '柚子', '王大同', '', 'Mia', '林老師', '小魚'];
  // Twelve accounts (--people n: that many, e.g. 2 for 容量's few-people view): made over the last 40 days, a few apps each, and pay.
  for (let i = 0; i < adminPeople; i++) {
    const made = now - (40 - i * 3) * DAY;
    const apps = Object.fromEntries(APPS_USED.filter((a, j) => (i + j) % 3 !== 0).map((a, j) => [a, { first: made, last: now - ((i * 7 + j) % 9) * DAY - i * 3_600_000 }]));
    // (Relief for two; one overdrawn.)
    const entries = [
      { id: 'eco:start', t: made, app: 'eco', kind: 'start', amount: 200_000 },
      { id: 'eco:pay:2026-10-19', t: now - 1 * DAY, app: 'eco', kind: 'pay', amount: 10_000 },
      ...(i % 4 === 0 ? [{ id: `eco:rank:${i}`, t: now - 2 * DAY, app: 'eco', kind: 'rank', amount: 20_000, note: 'L3' }] : []),
      ...(i === 5 || i === 10 ? [{ id: `eco:relief:2026-10-19`, t: now - 2 * DAY, app: 'eco', kind: 'relief', amount: 5_000 }] : []),
      ...(i === 8 ? [{ id: 'eco:admin:1', t: now - 4 * DAY, app: 'eco', kind: 'admin', amount: -215_000, note: '更正重複入帳' }] : [])
    ];
    // (Taxes as Securities reports them, on every other account.)
    const snap = i % 2 ? {} : { stock: { gov: { trade: 450 + i * 37, withheld: i % 3 ? 0 : 1_350, nhi: i === 4 ? 422 : 0 } } };
    const passkeys = i % 3 ? undefined : { keys: [{ id: `pk${i}`, via: 'icloud', on: 'iPhone', be: true, t: made + DAY, used: now - i * 3_600_000 }] };
    const w = { v: 1, v2: made, created: made, entries, snap, settings: { notify: { value: { on: true, off: [] }, t: made } }, ...(passkeys ? { passkeys } : {}), ...(i % 2 ? {} : { mail: { addr: `demo${i}@example.com`, t: made + 3_600_000 } }), apps, inbox: {}, sec: { ...(i === 3 ? { ai: { n: null, per: 'day', until: 0, at: made } } : {}), ...(NAMES[i] ? { name: NAMES[i] } : {}) } };
    docs.set(`${WALLET_COLLECTION}/${createHash('sha256').update(`PREVIEW${i}`).digest('hex')}`, { payload: JSON.stringify(w), updateTime: new Date(made).toISOString() });
  }
  const kv = new Map();
  const env = { ECO_ADMIN_TOKEN: ADMIN_KEY, ECO_TOKEN_SECRET: 'preview-token-secret', RATE_LIMIT_KV: { get: async k => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), list: async () => ({ keys: [] }), delete: async k => void kv.delete(k) } };
  // (The bill as the guard keeps it, at the live shares of 2026-11-03, and its
  // Workers' errors of the day. Made up, never the account's.)
  {
    const { PLAN, STATE_KEY } = await import('../guard.js');
    const share = { requests: 0.057, cpuMs: 0.19, kvRead: 0.012, kvWrite: 0.018, kvList: 0.013, kvBytes: 0.007, doRequests: 0.019, r2ClassA: 0.069, r2ClassB: 0.052, r2Bytes: 0.032, d1RowsRead: 0.00001, d1RowsWritten: 0.0014, d1Bytes: 0.0003 };
    const from = now - 22 * DAY;
    const period = { from, start: from + DAY, end: from + 32 * DAY };
    const use = Object.fromEntries(Object.keys(PLAN).map(k => [k, Math.round((share[k] || 0) * PLAN[k])]));
    const projected = Object.fromEntries(Object.entries(use).map(([k, v]) => [k, /Bytes$/.test(k) ? v : Math.round((v * 32) / 22)]));
    kv.set(STATE_KEY, JSON.stringify({ at: now - 120_000, armed: true, stopAt: 0.9, plan: PLAN, use, projected, period, cpuWay: 'sum', partial: {} }));
    env.GUARD = { fetch: async () => new Response(JSON.stringify({ at: now - 600_000, workers: { 'orbit-workers-proxy': { requests: 48_200, errors: 31, by: { clientDisconnected: 22, exceededCpu: 9 } }, 'orbit-site': { requests: 21_000, errors: 0, by: {} } } })) };
    // (Transit's month of Google and TDX, made up: a share of each spent by our tools, counted apart.)
    const { billingMonth } = await import('../transit.js');
    const twToday = new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
    kv.set(`transit:use:${billingMonth(now)}`, JSON.stringify({ maps: 420, autocomplete: 380, details: 40, textSearch: 60, routes: 260, matrix: 700, 'dev:maps': 90, 'dev:routes': 110, 'dev:matrix': 380, [`tdx:b:${twToday}`]: 300, [`tdx:a:${twToday}`]: 300, [`dev:tdx:a:${twToday}`]: 400 }));
  }
  // (Made-up Gemini calls over the week, the panel's AI 今天 and Google's day: D1 over node:sqlite.)
  env.STORE = (await import('../tests/fake-d1.mjs')).fakeD1((await import('../doc-store.js')).SCHEMA);
  const { logCall } = await import('../gemini-use.js');
  const usage = { promptTokenCount: 1800, cachedContentTokenCount: 400, candidatesTokenCount: 220, thoughtsTokenCount: 90 };
  for (let i = 0; i < 60; i++) await logCall(env, { feature: ['law-ask', 'law-chat', 'money-read', 'nl-edit'][i % 4], model: i % 4 === 1 ? 'gemini-3.7-flash' : 'gemini-3.5-flash-lite', status: i === 7 ? 429 : 200, usage, at: Date.now() - i * 2.7 * 3_600_000 });
  // (使用, made up: 35 days of usage beacons, usage.js over the same D1.)
  {
    const { takeUsage, countPass, flushUsage } = await import('../usage.js');
    const { weekOf } = await import('../kit/usage.mjs');
    const apps = ['money', 'transit', 'match', 'orbit', 'weather', 'news', 'suite'];
    const tabs = { money: ['today', 'month', 'add'], transit: ['map', 'plan', 'near'], match: ['today', 'follow'], orbit: ['now', 'week', 'todo'], weather: ['now', 'week'], news: ['top', 'side'], suite: ['home'] };
    const boom = "Cannot read properties of undefined (reading '…') @app.js:drawDay";
    const LIKES = { match: ['league:nba', 'league:nba', 'league:cpbl', 'league:mlb', 'league:epl', 'watch:elta', 'follow:nba'], transit: ['ride:trip', 'ride:bus', 'ride:metro', 'ride:bike', 'plan:now', 'plan:arrive'], weather: ['metric:rain', 'metric:day', 'metric:uv', 'metric:air'], news: ['topic:pol', 'topic:cs', 'topic:world', 'outlet:cna', 'from:brief', 'region:tw'], money: ['entry:typed', 'entry:photo', 'entry:say'], orbit: ['tap:add', 'tap:week'], suite: ['tap:menu'] };
    const used = (app, i, d) => Object.fromEntries([0, 1, 2].map(k => [LIKES[app][(i * (k + 1) + d) % LIKES[app].length], 1 + ((i + k) % 3)]));
    const dims = i => ({ where: ['orbit', 'home', 'web'][i % 3], dev: ['phone', 'phone', 'tablet', 'computer'][i % 4], os: ['ios', 'ios', 'android', 'mac'][i % 4], lang: i % 5 ? 'zh' : 'en', theme: i % 3 ? 'dark' : 'light', signed: i % 4 ? 'yes' : 'no' });
    for (let d = 34; d >= 0; d--) {
      const t = now - d * DAY;
      const people = 6 + Math.round(10 * (1 - d / 35)) + (d % 7 === 0 ? 3 : 0);
      for (let i = 0; i < people; i++) {
        const app = apps[(i + d) % apps.length];
        const firstWeek = weekOf(new Date(t - (i % 5) * 7 * DAY + 8 * 3_600_000).toISOString().slice(0, 10));
        takeUsage({ v: 1, app, open: 1 + (i % 3), day: [1, 1], week: [i % 3 === 0 ? 1 : 0, i % 3 === 0 ? 1 : 0], month: [i % 9 === 0 ? 1 : 0, i % 9 === 0 ? 1 : 0], fresh: [i === 0 ? 1 : 0, i === 0 ? 1 : 0], dims: dims(i + d), coh: firstWeek, tabs: Object.fromEntries(tabs[app].map((k, j) => [k, 1 + ((i + j) % 4)])), step: i % 6 === 0 ? { 'pass:signin-shown': 1, ...(i % 12 === 0 ? { 'pass:signin-ok': 1 } : {}) } : {}, load: 400 + ((i * 397 + d * 131) % 4200), sec: 60 + ((i * 53) % 900), use: used(app, i, d), has: app === 'match' ? { 'league:nba': 1, ...(i % 2 ? { 'league:cpbl': 1 } : { 'league:epl': 1 }), 'service:elta': 1 } : {}, perf: { tap: 40, slow: i % 4, stuck: i % 11 === 0 ? 1 : 0 }, mine: i % 5 === 4, err: i % 9 === 0 ? { [boom]: 1 } : {}, at: i % 9 === 0 ? { [boom]: { os: i % 2 ? 'ios27' : 'android154', tab: tabs[app][0], kit: '5a0739' } } : {} }, t + ((i * 7) % 15) * 3_600_000 - 8 * 3_600_000);
        if (i % 2) countPass({ app, apps: i === 1 ? {} : { [app]: { last: t - (1 + (i % 9)) * DAY } }, mine: i % 5 === 4, now: t });
      }
    }
    await flushUsage(env, null, { force: true });
  }
  // (外部來源, made up: a day of the proxy's and phones' calls, one source
  // broken for two hours, one unsteady; the jobs' heartbeats; R2's and Law's ages.)
  {
    const { noteSource, flushSources } = await import('../sources.js');
    const { beat } = await import('../ops.js');
    const { useLawSite } = await import('../law.js');
    const H = 3_600_000;
    const day = (src, side, perHour, { failEvery = 0, err = '', downFor = 0, from = 23 } = {}) => {
      for (let h = from; h >= 0; h--)
        for (let i = 0; i < perHour; i++) {
          const t = now - h * H - i * Math.floor(H / perHour);
          const bad = (downFor && h < downFor) || (failEvery && i % failEvery === 0);
          noteSource(src, side, !bad, 180 + (i % 7) * 60, bad ? err : '', t);
        }
    };
    day('tdx', 'worker', 6);
    day('hccg-bus', 'worker', 20, { downFor: 2, err: 'hisatisfy.hccg.gov.tw 503 /ibus_gis/getStopRouteTime' });
    day('tpe-bus', 'worker', 12);
    day('youbike', 'phone', 10, { failEvery: 6, err: 'apis.youbike.com.tw no answer' });
    day('cwa', 'worker', 8);
    day('cwa-radar', 'cron', 6);
    day('google-weather', 'worker', 3);
    day('espn', 'phone', 30);
    day('espn', 'worker', 8);
    day('yahoo', 'worker', 15, { failEvery: 25, err: 'query1.finance.yahoo.com 429 /v8/finance/chart/2330.TW' });
    day('news', 'cron', 60);
    day('gemini', 'relay', 1, { from: 9 });
    day('google-maps', 'worker', 4);
    day('openf1', 'worker', 2, { failEvery: 2, err: 'api.openf1.org 401 /v1/sessions' , from: 5 });
    day('host:api.example.org', 'worker', 1, { from: 3 });
    await flushSources(env, null, { force: true });
    for (const job of ['build:news', 'radar', 'build:daily', 'build:watch']) await beat(env, job, async () => (job === 'build:news' ? { items: 812, fresh: 40, failed: ['nypost: 403'] } : { ok: 1 }));
    for (const job of ['notices', 'mail-alerts', 'store-backup', 'tidy', 'free-watch', 'meter']) await beat(env, job, async () => ({ ok: 1 }));
    const night = d => new Date(now - d * DAY).toISOString().slice(0, 10);
    env.DATA = { head: async () => ({ uploaded: new Date(now - 2 * DAY) }), get: async () => null, list: async ({ prefix = '' } = {}) => ({ objects: prefix ? [1, 2, 3].map(d => ({ key: `${prefix}${night(d)}.jsonl.gz`, size: 412_000 - d * 900, customMetadata: { docs: '96' } })) : [] }) };
    const part = (h, n) => ({ built: now - h * H, n });
    useLawSite({ fetch: async () => new Response(JSON.stringify({ built: now - 9 * H, parts: { laws: part(9, 11843), bills: part(9, 3120), notices: part(9, 64), ly: part(9, 113), agenda: part(9, 40), councils: part(57, 22), agency: part(9, 18400), local: part(9, 9120), rulings: part(9, 2400), cons: part(9, 830), gov: part(9, 310) } })) });
  }
  const stamp = () => new Date().toISOString();
  const deps = {
    now: () => Date.now(),
    json: (data, status = 200) => new Response(JSON.stringify(data), { status }),
    errorJson: (code, status) => new Response(JSON.stringify({ error: { code } }), { status }),
    rateLimitResponse: async () => null,
    sha256Hex: async text => createHash('sha256').update(String(text)).digest('hex'),
    generateCode: n => randomBytes(n).toString('hex').toUpperCase().slice(0, n),
    fsGet: async (e, c, id) => (docs.has(`${c}/${id}`) ? { exists: true, ...docs.get(`${c}/${id}`) } : { exists: false }),
    fsWrite: async (e, c, id, payload) => (docs.set(`${c}/${id}`, { payload, updateTime: stamp() }), { updateTime: stamp() }),
    fsDelete: async (e, c, id) => void docs.delete(`${c}/${id}`),
    fsList: async (e, c, limit = 300) => [...docs].filter(([k]) => k.startsWith(`${c}/`)).slice(0, limit).map(([k, v]) => ({ id: k.slice(c.length + 1), ...v })),
    fsCollections: async () => [...new Set([...docs.keys()].map(k => k.split('/')[0]))],
    fsBatch: async (e, ops) => {
      for (const op of ops) op.delete ? docs.delete(op.delete.join('/')) : op.update && docs.set(`${op.update[0]}/${op.update[1]}`, { payload: op.update[2], updateTime: stamp() });
    }
  };
  // (The kept versions of an account's data, and one deleted lately: made up.)
  deps.store = {
    kept: async () => [{ id: 'c0ffee00c0ffee00', at: now - 3 * DAY }],
    versions: async () => [1, 5, 26, 50, 74].flatMap((h, i) => [{ coll: 'vocab-progress-sync', updated: `u${i}`, at: now - h * 3_600_000, why: i === 1 ? 'shrink' : 'hour', size: 18_000 - i * 700 }, ...(i % 2 ? [] : [{ coll: 'eco-wallets', updated: `w${i}`, at: now - h * 3_600_000, why: 'hour', size: 5_200 }])]),
    version: async () => null
  };
  if (key === 'admin') {
    // (The apps' errors as the kit sends them, the alert mails' address, two makers' balances: made up.)
    const { errorsOp } = await import('../app-errors.js');
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X)';
    for (const [app, message, n] of [['transit', "Cannot read properties of undefined (reading 'stops')", 24], ['money', 'The quota has been exceeded.', 3], ['news', 'Load failed', 1]]) for (let i = 0; i < n; i++) await errorsOp({ env, deps: { ...deps, now: () => now - (24 - i) * 3_600_000 }, headers: {}, ip: `${app}${i}`, body: { app, kit: '20261228-1', ua, errors: [{ message, stack: `TypeError: ${message}\n    at draw (https://orbit.example/${app}/app.js:212:18)`, page: `/${app}/#home` }] } });
    docs.set('orbit-config/mail', { payload: JSON.stringify({ to: 'me@example.com', on: true, quiet: true }), updateTime: stamp() });
    docs.set('orbit-config/ai-money', { payload: JSON.stringify({ rate: 32.1, rateAt: now, anthropic: { usd: 6.4, at: now - 4 * DAY }, openai: { usd: 4.1, at: now - 9 * DAY }, google: { twd: 40, at: now - 6 * DAY } }), updateTime: stamp() });
    // (Every key and binding there, as on the live Worker: none is used here.)
    const { SECRETS, BINDINGS } = await import('../ops.js');
    for (const k of [...SECRETS, ...BINDINGS]) env[k] ??= 'preview';
    (await import('../ai-day.js')).useAiDay(async () => ({ twd: 30, rate: 32.1 }));
  }
  if (key === 'mail') await (await import('./mail-demo.mjs')).seedMail(env, deps);
  await context.route(/^https:\/\/api\.jaypengx\.com\/eco/, async route => {
    const body = route.request().postDataJSON?.() || {};
    const res = await handleAdmin({ env, deps, headers: {}, request: new Request('https://x/eco'), ip: '127.0.0.1', body });
    return route.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() });
  });
}
// The sports proxy: the main Worker's /sports-proxy.
const SPORTS = /^https:\/\/api\.jaypengx\.com\/sports-proxy/;
// Every item asked of the proxy (its time): the busiest minute is printed at
// the end, against a signed-in session's limit (the dev door's is higher).
const liveAsks = [];
// (In a batch of runs, a batch's items each kept on their own: the pages of
// the batch group their reads differently, so a whole batch's address rarely
// comes twice. The items still missing go as one smaller batch.)
const keptSports = async route => {
  const u = new URL(route.request().url());
  u.searchParams.delete('qt');
  if (!u.searchParams.has('batch')) return keptAnswer(route, u.toString());
  liveKeep.tally('p');
  const items = u.searchParams.getAll('u');
  const rest = new URLSearchParams([...u.searchParams].filter(([k]) => k !== 'u' && k !== 'lines'));
  const keyOf = item => `sports ${rest} ${item}`;
  const out = items.map(item => liveKeep.kept(keyOf(item)));
  const missing = () => out.flatMap((x, i) => (x ? [] : [i]));
  // (The missing items asked as one batch, each kept on its own.)
  const ask = async todo => {
    const q = new URL(`${u.origin}${u.pathname}`);
    for (const [k, v] of rest) q.searchParams.append(k, v);
    for (const i of todo) q.searchParams.append('u', items[i]);
    const r = await liveKeep.liveFetch(q.toString(), { headers: { Origin: route.request().headers?.().origin || `http://localhost:${port}` }, keep: false }).catch(() => null);
    let got = [];
    try {
      got = JSON.parse(r.body.toString()).r || [];
    } catch {}
    todo.forEach((i, j) => {
      out[i] = got[j] || { s: 502 };
      if (out[i].s === 200) liveKeep.keep(keyOf(items[i]), out[i]);
    });
  };
  if (!missing().length) liveKeep.tally('k');
  else {
    // (Another browser of the batch asking an item now: its answer, rather than asking again.)
    const mine = missing().filter(i => liveKeep.claim(keyOf(items[i])));
    try {
      if (mine.length) await ask(mine);
    } finally {
      for (const i of mine) liveKeep.release(keyOf(items[i]));
    }
    for (const i of missing()) await liveKeep.settled(keyOf(items[i])), (out[i] = liveKeep.kept(keyOf(items[i])));
    if (missing().length) await ask(missing());
  }
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ r: out }) });
};
if (live) {
  await context.route(SPORTS, route => {
    if (liveKeep.on) return keptSports(route);
    const u = new URL(route.request().url());
    u.searchParams.delete('qt');
    return route.continue({ url: u.toString() });
  });
  context.on?.('response', async res => {
    if (!SPORTS.test(res.url())) return;
    const u = new URL(res.url());
    const asked = u.searchParams.has('batch') ? u.searchParams.getAll('u') : [u.searchParams.get('url')];
    liveAsks.push(...asked.map(() => Date.now()));
    const short = x => String(x).replace(/^https:\/\/site\.api\.espn\.com\/apis\/(site\/v2|v2|common\/v3)\/sports\//, 'espn:').slice(0, 110);
    if (!res.ok()) return console.log(`live: ${res.status()} ${asked.length} asked (${short(asked[0])}…)`);
    if (!u.searchParams.has('batch')) return;
    // (Whole, { r }, or a line an item in the order they came: { i, … }.)
    const text = await res.text().catch(() => '');
    let r = [];
    try {
      r = text.startsWith('{"r":') ? JSON.parse(text).r.map((x, i) => ({ i, ...x })) : text.split('\n').filter(Boolean).map(line => JSON.parse(line));
    } catch {}
    r.forEach(x => (x.s !== 200 || x.ms > 2500) && console.log(`live: ${x.s} ${x.ms ?? '?'} ms ${x.c || ''} ${x.e || ''} ${short(asked[x.i])}`));
  });
}
if (!live) await context.route(SPORTS, async route => {
  const u = new URL(route.request().url());
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (u.searchParams.has('batch')) {
    const items = u.searchParams.getAll('u').map(x => {
      const bang = x.indexOf('!');
      return bang > 0 && !x.slice(0, bang).includes(':') ? x.slice(bang + 1) : x;
    });
    // Like the Worker: an item not answered within 3 s answers 504 (asked again on its own; its fetch goes on).
    const results = await Promise.all(items.map(url => Promise.race([upstream(url), new Promise(r => setTimeout(() => r({ status: 504, body: '' }), 3_000))])));
    const r = results.map(x => (x.status === 200 && /^[[{]/.test(x.body.trim()) ? `{"s":200,"b":${x.body}}` : `{"s":${x.status === 200 ? 415 : x.status}}`));
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: `{"r":[${r.join(',')}]}` });
  }
  const x = await upstream(u.searchParams.get('url'));
  await route.fulfill({ status: x.status, contentType: 'application/json', headers: cors, body: x.body });
});

// Orbit Class's 專注飛行 (/flight): with --live the real Worker's dev door
// (real planes in the air now), else none to pick.
await context.route(/^https:\/\/api\.jaypengx\.com\/flight/, async route => {
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (!live) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{"flights":[]}' });
  if (liveKeep.on) return keptAnswer(route);
  const url = route.request().url().replace(/[?&]qt=[^&]*/, '');
  const body = await new Promise(resolve => execFile('curl', ['-s', '-m', '30', '-H', `Origin: http://localhost:${port}`, url], (err, out) => resolve(err ? '' : out)));
  await route.fulfill({ status: body ? 200 : 502, contentType: 'application/json', headers: cors, body: body || '{}' });
});

// Everything else from outside (logos, fonts): fetched by curl too, so the
// container's HTTPS proxy is used (the browser itself goes nowhere).
const curlBin = url =>
  new Promise(resolve => {
    execFile('curl', ['-s', '-L', '-f', '-m', '20', url], { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : stdout));
  });
// A library from cdnjs (Leaflet) where cdnjs is out of reach (a container's
// network rules): the same version's files from npm's package instead.
const npmDirs = new Map();
const fromNpm = url => {
  const m = /^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/([^/]+)\/([^/]+)\/(.+)$/.exec(url);
  if (!m) return null;
  const [, name, version, file] = m;
  const key = `${name}@${version}`;
  if (!npmDirs.has(key))
    npmDirs.set(
      key,
      (async () => {
        const dir = await mkdtemp(join(tmpdir(), 'npm-'));
        const tgz = execFileSync('npm', ['pack', key, '--silent'], { cwd: dir, encoding: 'utf8' }).trim();
        execFileSync('tar', ['xzf', tgz], { cwd: dir });
        return join(dir, 'package');
      })().catch(() => null)
    );
  return npmDirs.get(key).then(async dir => {
    if (!dir) return null;
    for (const f of [join('dist', file), join('dist', file.replace('.min.', '.')), file]) {
      const body = await readFile(join(dir, f)).catch(() => null);
      if (body) return body;
    }
    return null;
  });
};
// (Each address fetched once, as a phone's cache keeps a logo drawn again: here
// every request is routed, so the browser's own cache never sees it.)
const outside = new Map();
// (ESPN's and MLB's own data, read by the page itself (kit DEVICE_FIRST): a
// live game's read again every few seconds, as their CDNs keep it 1-9 s.)
const LIVE_OUTSIDE = /^https:\/\/(site\.api\.espn\.com|site\.web\.api\.espn\.com|statsapi\.mlb\.com)\//;
const outsideAt = new Map();
// (Not the proxy's own address, api.<domain>: its routes above answer it, the admin's /eco too.)
await context.route(/^https:\/\/(?!orbit-workers-proxy|sports-proxy|api\.jaypengx\.com\/|localhost[:/])/, async route => {
  const url = route.request().url();
  if (LIVE_OUTSIDE.test(url) && Date.now() - (outsideAt.get(url) || 0) > 2_000) outside.delete(url);
  if (!outside.has(url)) outsideAt.set(url, Date.now()), outside.set(url, Promise.resolve(curlBin(url)).then(async b => b || (await fromNpm(url))));
  const body = await outside.get(url);
  if (!body) {
    if (DEBUG) console.log('failed', url.slice(0, 140));
    return route.abort();
  }
  // By the bytes first (Commons serves an .svg's PNG rendering), else by the name.
  const magic = body.subarray(0, 4).toString('hex');
  const type = magic === '89504e47' ? 'image/png' : magic.startsWith('ffd8') ? 'image/jpeg' : /\.svg/.test(url) ? 'image/svg+xml' : /\.png/.test(url) ? 'image/png' : /\.jpe?g/.test(url) ? 'image/jpeg' : /\.css|fonts\.googleapis/.test(url) ? 'text/css' : /\.m?js/.test(url) ? 'text/javascript' : 'application/octet-stream';
  // (Open to any page, as these hosts are: an OSRM ride's shape is read by fetch, not an <img>.
  // A picture kept as a phone keeps it (ESPN's are cached for hours): drawn again, it's there.)
  const json = /^\s*[[{]/.test(body.subarray(0, 8).toString());
  await route.fulfill({ status: 200, contentType: json ? 'application/json' : type, headers: { 'Access-Control-Allow-Origin': '*', ...(/^image\//.test(type) && !json ? { 'Cache-Control': 'max-age=3600' } : {}) }, body });
});
// --live --google-map (Orbit Transit): Google's map, as the site gets it. The
// dev door gives the browser key when asked (?map=google), and Google is asked
// as from the site (the key only works there): its Referer, and the page's
// address in what Maps sends, are the site's.
if (key === 'admin') {
  // (GitHub's last run of each repo, one failed: made up.)
  await context.route(/^https:\/\/api\.github\.com\/repos\//, route => {
    const repo = new URL(route.request().url()).pathname.split('/')[3];
    const run = (id, name, conclusion, h) => ({ id, name, workflow_id: id, status: 'completed', conclusion, created_at: new Date(Date.now() - h * 3_600_000).toISOString(), updated_at: new Date(Date.now() - h * 3_600_000 + 240_000).toISOString(), html_url: `https://github.com/example/${repo}/actions/runs/${id}` });
    const runs = repo === 'Orbit-Core' ? [run(11, 'Kit to Cloudflare', 'success', 2), run(12, 'Deploy Cloudflare Worker', 'success', 2), run(13, 'News desk', 'success', 1)] : [run(21, 'Deploy to Cloudflare', repo === 'Orbit-Law' ? 'failure' : 'success', 5)];
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ workflow_runs: runs }) });
  });
}
if (googleMap) {
  const site = 'https://orbit.jaypengx.com/transit/';
  const asSite = url => url.split(encodeURIComponent(base)).join(encodeURIComponent(site)).split(base).join(site).split(encodeURIComponent(new URL(base).origin)).join(encodeURIComponent(new URL(site).origin));
  const googleBin = url => new Promise(resolve => execFile('curl', ['-s', '-L', '-f', '-m', '20', '-H', `Referer: ${site}`, '-H', `Origin: ${new URL(site).origin}`, url], { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 }, (err, out) => resolve(err ? null : out)));
  await context.route(/^https:\/\/maps\.(googleapis|gstatic)\.com\//, async route => {
    const req = route.request();
    const url = req.url();
    // (Maps' own calls go from the site, the page's address in a POST's body the site's too.)
    if (req.method() !== 'GET') {
      const r = await fetch(asSite(url), { method: req.method(), headers: { ...req.headers(), referer: site, origin: new URL(site).origin }, body: req.postDataBuffer() && asSite(req.postDataBuffer().toString()) }).catch(() => null);
      if (!r) return route.abort();
      return route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: Buffer.from(await r.arrayBuffer()) });
    }
    if (!outside.has(url)) outside.set(url, googleBin(asSite(url)));
    const body = await outside.get(url);
    if (!body) return route.abort();
    const magic = body.subarray(0, 4).toString('hex');
    const type = magic === '89504e47' ? 'image/png' : magic.startsWith('ffd8') ? 'image/jpeg' : magic === '52494646' ? 'image/webp' : /\.svg/.test(url) ? 'image/svg+xml' : /\/(vt|kh)\?|\/vt\//.test(url) ? 'application/octet-stream' : 'text/javascript';
    await route.fulfill({ status: 200, contentType: type, headers: { 'Access-Control-Allow-Origin': '*' }, body });
  });
  await context.route(/^https:\/\/api\.jaypengx\.com\/transit\/config/, async route => {
    const u = new URL(route.request().url());
    u.searchParams.set('map', 'google');
    const r = await fetch(u, { headers: { Origin: new URL(base).origin } });
    await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await r.text() });
  });
}
// The family's data (the proxy's /data/, R2): the real files, as a phone reads them.
// ORBIT_DATA=<folder>: a file there (at its /data/ path) answers instead, for a
// pack its builder hasn't written yet (node builders/run.js's output, say).
const dataDir = process.env.ORBIT_DATA || '';
await context.route(/^https:\/\/api\.jaypengx\.com\/data\//, async route => {
  const own = dataDir && join(dataDir, decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/data\//, '')));
  if (own && existsSync(own)) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(own) });
  if (liveKeep.on) return keptAnswer(route);
  const body = await curlBin(route.request().url());
  if (!body) return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
  await route.fulfill({ status: 200, contentType: /\.gz$/.test(route.request().url()) ? 'application/gzip' : 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body });
});
// --net: registered last, so it runs first: the connection that's off or slow.
if (net && !serve)
  await context.route('**/*', async route => {
    if (netNow.offline) return route.abort('internetdisconnected');
    if (netNow.slow) await new Promise(r => setTimeout(r, netNow.slow));
    return route.fallback();
  });
// --fail: registered last, so it runs first (a data-proxy batch's items fail one by one in upstream()).
if (fails.length && !serve)
  await context.route('**/*', async route => {
    const url = route.request().url();
    const how = url.startsWith(base) || (!live && SPORTS.test(url)) ? '' : failOf(url);
    if (!how) return route.fallback();
    const x = await failAnswer(how);
    if (how === 'timeout') return route.abort('timedout').catch(() => {});
    return route.fulfill({ status: x.status, contentType: how === 'html' ? 'text/html' : 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: x.body }).catch(() => {});
  });

if (serve) {
  console.log(`serving ${repo}, signed in with a made-up account: ${base}  (Ctrl-C to stop)`);
  await new Promise(() => {});
}
await mkdir(out, { recursive: true });
const errors = [];
let opening = 0;
// (--net: opened twice online first, as a phone that has used the app: the second has the kit's version noted and kept.)
const per = net ? 3 : reopen ? 2 : 1;
// --deploy-at: one page, open while the update arrives (see the option).
if (deployAt && oldRoot) {
  Object.assign(served, { root: oldRoot, dir: join(oldRoot, repo, key === 'orbit' ? 'dist' : 'public') });
  const page = await context.newPage();
  const t0 = Date.now();
  const at = () => `${String(((Date.now() - t0) / 1000).toFixed(1)).padStart(6)} s`;
  page.on('pageerror', e => console.log(`${at()}  page error: ${String(e.message).slice(0, 200)}`));
  page.on('console', m => m.type() === 'error' && console.log(`${at()}  console: ${m.text().slice(0, 200)}`));
  page.on('response', r => r.status() >= 400 && r.url().startsWith(base.replace(/[^/]+\/$/, '')) && console.log(`${at()}  ${r.status()} ${r.url().slice(0, 140)}`));
  page.on('framenavigated', f => f === page.mainFrame() && console.log(`${at()}  load ${f.url().replace(base, '/')}`));
  const state = () =>
    page
      .evaluate(() => {
        const box = document.getElementById('loading');
        const said = box && (!box.hidden || box.classList.contains('q-boot-hold')) ? [...box.querySelectorAll('p')].filter(p => !p.closest('[hidden]') && !p.hidden).map(p => p.innerText.trim()).filter(Boolean).slice(2).join(' / ') : '';
        return `${globalThis.__fxStarted ? "running" : "not started"}${box && (!box.hidden || box.classList.contains("q-boot-hold")) ? `, loading screen: ${said}` : ''}; app ${document.querySelector('meta[name=build-version]')?.content}, kit ${globalThis.ORBIT_KIT?.version}`;
      })
      .catch(e => `(${e.message.split('\n')[0].slice(0, 80)})`);
  let last = '';
  const watchState = setInterval(async () => {
    const now = await state();
    if (now !== last) console.log(`${at()}  ${(last = now)}`);
  }, 250);
  // (Opened once before, as an installed app has been: its kit noted, its files kept.)
  await page.goto(base).catch(e => console.log(`goto: ${e.message.split('\n')[0]}`));
  await page.waitForTimeout(3000);
  console.log(`${at()}  opened again`);
  await page.goto(base).catch(e => console.log(`goto: ${e.message.split('\n')[0]}`));
  await page.waitForTimeout(Math.max(0, deployAt - (Date.now() - t0)));
  const setHidden = hidden =>
    page.evaluate(h => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
      if (!h) window.dispatchEvent(new Event('focus'));
    }, hidden).catch(() => {});
  if (hiddenFor) {
    await setHidden(true);
    console.log(`${at()}  out of sight`);
  }
  Object.assign(served, { root: newRoot, dir: join(newRoot, repo, key === 'orbit' ? 'dist' : 'public') });
  lagUntil = Date.now() + cdnLag;
  console.log(`${at()}  deployed${cdnLag ? ` (the CDN on the old files for ${cdnLag / 1000} s)` : ''}`);
  // --relaunch-after ms: the app closed and opened again that long after the deploy.
  if (relaunchAfter) {
    await page.waitForTimeout(relaunchAfter);
    console.log(`${at()}  closed and opened again`);
    await page.goto(base).catch(e => console.log(`goto: ${e.message.split('\n')[0]}`));
  }
  if (hiddenFor) {
    await page.waitForTimeout(hiddenFor);
    await setHidden(false);
    console.log(`${at()}  back on screen`);
  }
  await page.waitForTimeout(Math.max(0, deployAt + hiddenFor + watchFor - (Date.now() - t0)));
  if (tapAtEnd) {
    await page.click(tapAtEnd, { timeout: 5000 }).then(() => console.log(`${at()}  tapped ${tapAtEnd}`), e => console.log(`${at()}  tap ${tapAtEnd}: ${e.message.split('\n')[0]}`));
    await page.waitForTimeout(4000);
    console.log(`${at()}  sheet: ${await page.evaluate(() => document.querySelector('dialog[open]')?.innerText.slice(0, 80).replace(/\s+/g, ' ') || 'none open').catch(() => '?')}`);
  }
  clearInterval(watchState);
  console.log(`${at()}  end: ${await state()}`);
  await page.screenshot({ path: join(out, `${key}-deploy.png`) }).catch(() => {});
  await browser?.close();
  process.exit(0);
}
for (const hash of (hashes.length ? hashes : ['']).flatMap(h => Array(per).fill(h))) {
  const first = opening++ % per !== per - 1 || per === 1;
  const at = first && oldRoot ? oldRoot : newRoot;
  Object.assign(served, at ? { root: at, dir: join(at, repo, key === 'orbit' ? 'dist' : 'public') } : { root: ROOT, dir });
  flakyNow.on = Boolean(flaky) && (first || !reopen);
  failNow.on = !reopen || !first;
  Object.assign(netNow, { offline: !first && net === 'offline', slow: first ? 0 : netSlow });
  if (net && !serve) await context.setOffline(netNow.offline);
  if (reopen) console.log(first ? `first opening${oldRoot ? ` (the app as of ${upgrade})` : ''}${flaky ? `, ${Math.round(flaky * 100)}% of answers failing` : ''}` : `second opening (storage kept)${netNow.offline ? ', offline' : netNow.slow ? `, every request ${netNow.slow} ms late` : ''}`);
  // A page of its own for each (a hash change alone doesn't reload).
  const page = await context.newPage();
  if (clockAt) await page.clock.install({ time: clockTime(clockAt) });
  if (cpu > 1 && engine !== 'webkit') await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await notch(page);
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(String(e.stack || e)));
  page.on('requestfailed', r => DEBUG && console.log('request failed', r.failure()?.errorText, r.url().slice(0, 140)));
  page.on('framenavigated', f => DEBUG && f === page.mainFrame() && console.log('navigated', Date.now() - started, f.url().slice(0, 140)));
  // (A failed resource by its address: the console only says "404".)
  page.on('response', r => r.status() >= 400 && errors.push(`${r.status()} ${r.url().replace(/([?&](qt|u)=)[^&]+/g, '$1…').slice(0, 160)}`));
  const started = Date.now();
  // --settle: waits up to `ms`, but only till the page has stopped changing for `calm` ms: no
  // loading screen, no placeholder (`skel`) on screen, the same elements and height, every picture
  // in. (Not the network: an app prefetching the next days keeps that busy long after it's drawn.)
  const pause = async (ms, calm = 800) => {
    if (!settle) return page.waitForTimeout(ms);
    const until = Date.now() + ms;
    let last = '', since = Date.now();
    await page.waitForTimeout(Math.min(ms, 500));
    while (Date.now() < until) {
      const now = await page
        .evaluate(() => {
          const b = document.getElementById('loading');
          if (b && (!b.hidden || b.classList.contains('q-boot-hold'))) return 'loading';
          if ([...document.querySelectorAll('[class*="skel"]')].some(e => e.getClientRects().length && e.getBoundingClientRect().top < innerHeight)) return 'placeholder';
          const pics = [...document.images].filter(i => !i.complete && i.getClientRects().length && i.getBoundingClientRect().top < innerHeight).length;
          return `${document.getElementsByTagName('*').length}|${document.documentElement.scrollHeight}|${document.body?.innerText.length}|${pics}`;
        })
        .catch(() => 'loading');
      if (now !== last) (last = now), (since = Date.now());
      else if (!/^(loading|placeholder)$/.test(now) && /\|0$/.test(now) && Date.now() - since >= calm) return void console.log(`settled in ${ms - (until - Date.now())} ms`);
      await page.waitForTimeout(150);
    }
  };
  const own = [];
  page.on('request', r => r.url().startsWith(base) && own.push({ url: r.url().slice(base.length) || '/', at: Date.now() - started }));
  // Each call: when it was asked, how long its answer took (or that it failed).
  const calls = [];
  if (requests) {
    const at = new Map();
    page.on('request', r => {
      if (r.url().startsWith(base) || r.url().startsWith('data:')) return;
      let op = '';
      try {
        op = JSON.parse(r.postData() || '{}').op || '';
      } catch {}
      const call = { t: Date.now() - started, text: `${r.method().padEnd(4)} ${r.url().replace(/([?&](qt|token)=)[^&]+/g, '$1…').slice(0, 4000)}${op ? `  op=${op}` : ''}`, took: '…' };
      at.set(r, call);
      calls.push(call);
    });
    page.on('requestfinished', async r => {
      if (!at.has(r)) return;
      const call = at.get(r);
      call.took = `${Date.now() - started - call.t} ms`;
      // (The proxy's own word on it: its copy or a fresh upstream read, and how old.)
      const h = (await r.response().catch(() => null))?.headers() || {};
      const said = [h['x-transit-cache'] || h['x-sports-proxy-cache'], h['x-transit-age'] != null ? `age ${h['x-transit-age']}` : ''].filter(Boolean).join(' ');
      if (said) call.text += `  [${said}]`;
    });
    page.on('requestfailed', r => at.has(r) && (at.get(r).took = 'failed'));
  }
  const cdp = profile && engine !== 'webkit' ? await context.newCDPSession(page) : null;
  if (cdp) await cdp.send('Profiler.enable').then(() => cdp.send('Profiler.setSamplingInterval', { interval: 500 })).then(() => cdp.send('Profiler.start'));
  // (With --net, from the page's first bytes: a slow connection's whole load is what's measured below.)
  const went = await page.goto(owner ? `${base}${key}/${hash ? `#${hash}` : ''}` : door ? base.replace(/[^/]+\/$/, 'app/') : `${base}${hash ? `#${hash}` : ''}`, net ? { waitUntil: 'commit' } : {}).then(() => '', e => e.message.split('\n')[0]);
  if (went) console.log(`net: the page didn't open (${went})`);
  if (net && !first && !went) {
    // When the loading screen went (a person stuck behind it is the bug), and what the page says.
    const shown = await page
      .waitForFunction(() => { const b = document.getElementById('loading'); return b ? b.hidden : document.readyState !== 'loading' && Boolean(document.body) && !document.body.classList.contains('orbit-booting'); }, null, { timeout: 30_000, polling: 50 })
      .then(() => `${Date.now() - started} ms`)
      .catch(() => 'over 30 s');
    const said = await page.evaluate(() => [...document.querySelectorAll('#loading:not([hidden]) p, .q-net, .q-toast, [role=status], [role=alert]')].map(e => e.innerText?.trim()).filter(Boolean).join(' | ').slice(0, 300)).catch(() => '');
    console.log(`net ${net}: loading screen gone after ${shown}${said ? `; says: ${said}` : ''}`);
    if (netBack && netNow.offline)
      setTimeout(async () => {
        netNow.offline = false;
        await context.setOffline(false);
        console.log(`net: back online at ${Date.now() - started} ms`);
      }, Math.max(0, netBack - (Date.now() - started)));
  }
  if (timing) {
    // When it went, as the page saw it (from the navigation's start): the
    // tool's own polling can answer seconds late while slow image routes
    // hold its connection to the browser.
    const shown = await page
      .waitForFunction(() => document.getElementById('loading')?.hidden, null, { timeout: 60_000, polling: 50 })
      .then(() => page.evaluate(() => globalThis.__loadingGone ?? null))
      .then(at => (at == null ? Date.now() - started : Math.round(at)))
      .catch(() => null);
    const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null);
    // How many round trips the app's own files took: each request's start,
    // in steps of the latency (or of 30 ms without one).
    const step = latency || 30;
    const waves = new Set(own.map(r => Math.round(r.at / step))).size;
    console.log(`timing ${key}${hash ? `#${hash}` : ''}: loading screen gone after ${shown == null ? 'over 60 s' : `${shown} ms`}, first paint ${paint == null ? '?' : `${Math.round(paint)} ms`}, ${own.length} own files in ~${waves} waves (last asked at ${own.at(-1)?.at ?? 0} ms)`);
    if (DEBUG) for (const r of own) console.log(`  ${String(r.at).padStart(6)} ms  ${r.url.slice(0, 100)}`);
  }
  const stopProfile = async () => {
    if (!timing) await page.waitForFunction(() => document.getElementById('loading')?.hidden ?? true, null, { timeout: 60_000, polling: 50 }).catch(() => {});
    // (--profile-for ms: on that long after the start, for a freeze that comes later.)
    if (profileFor) await page.waitForTimeout(Math.max(0, profileFor - (Date.now() - started)));
    const { profile: prof } = await cdp.send('Profiler.stop');
    // (PROFILE_OUT=file: the whole profile saved, for DevTools or a closer look.)
    if (process.env.PROFILE_OUT) await import('node:fs/promises').then(fs => fs.writeFile(process.env.PROFILE_OUT, JSON.stringify(prof)));
    const by = new Map();
    const node = new Map(prof.nodes.map(n => [n.id, n]));
    const gaps = prof.timeDeltas;
    prof.samples.forEach((id, i) => {
      const f = node.get(id).callFrame;
      const k = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().replace(/\?.*/, '')}${f.url ? `:${f.lineNumber + 1}` : ''}`;
      by.set(k, (by.get(k) || 0) + (gaps[i + 1] ?? 0) / 1000);
    });
    // (A browser call that tops the list, such as a layout read, named with who called it.)
    const parent = new Map();
    for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n);
    const callers = new Map();
    prof.samples.forEach((id, i) => {
      const n = node.get(id);
      if (n.callFrame.url || /^\(/.test(n.callFrame.functionName)) return;
      const p = parent.get(id)?.callFrame;
      if (!p) return;
      const k = `${n.callFrame.functionName} ← ${p.functionName || '(anonymous)'} ${p.url.split('/').pop().replace(/\?.*/, '')}:${p.lineNumber + 1}`;
      callers.set(k, (callers.get(k) || 0) + (gaps[i + 1] ?? 0) / 1000);
    });
    const busy = [...by].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).reduce((a, [, v]) => a + v, 0);
    console.log(`profile ${key}: ${Math.round(busy)} ms of script ${clicks.length ? "from the first click" : "until the loading screen went"}; the most:\n${[...by].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `  ${String(Math.round(v)).padStart(5)} ms  ${k}`).join('\n')}`);
    const top = [...callers].sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 20).slice(0, 8);
    if (top.length) console.log(`browser calls by caller:\n${top.map(([k, v]) => `  ${String(Math.round(v)).padStart(5)} ms  ${k}`).join('\n')}`);
  };
  // (With --click, until the clicks are done: what a tap costs.)
  if (cdp && !clicks.length) await stopProfile();
  if (geoPath.length) {
    // (The clock moved on with it: each step is geoEvery of real time, so the page's pace is real.)
    const until = Date.now() + wait;
    for (const [lat, lon] of geoPath) {
      if (Date.now() >= until) break;
      await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: 15 });
      await page.waitForTimeout(Math.min(geoEvery, Math.max(0, until - Date.now())));
    }
    if (Date.now() < until) await page.waitForTimeout(until - Date.now());
  } else await pause(wait, 1000);
  if (gate) {
    const base = join(out, `${key}${lang !== 'zh' ? `-${lang}` : ''}-${width}${dark ? '-dark' : ''}`);
    const result = { app: key, width, dark, lang, lift: await page.evaluate(() => globalThis.__gate?.lift ?? null), end: await page.evaluate(() => globalThis.__gate?.screenNow()), tabs: [] };
    const tabs = await page.$$eval('.q-tab[data-tab]', bs => bs.filter(b => !b.hidden && b.offsetWidth).map(b => ({ id: b.dataset.tab, on: b.getAttribute('aria-selected') === 'true' })));
    const order = [...tabs.filter(t => t.on), ...tabs.filter(t => !t.on)];
    for (const [i, t] of (order.length ? order : [{ id: 'start' }]).entries()) {
      if (i) {
        (result.tapAt ||= []).push([`tab #${t.id}`, await page.evaluate(() => Math.round(performance.now())).catch(() => 0)]);
        await page.click(`.q-tab[data-tab="${t.id}"]`).catch(() => {});
        await page.waitForTimeout(3000);
      }
      const shot = `${base}-${t.id}.png`;
      await page.screenshot({ path: shot });
      const found = { id: t.id, shot, ...(await page.evaluate(() => globalThis.__gate.check()).catch(e => ({ error: e.message.split('\n')[0] }))) };
      result.tabs.push(found);
      // Each button tapped once: one that changes nothing is dead on the first
      // tap; a "next" that keeps the same track restarted it instead.
      if (gateTaps) {
        // (Each field checked once, on the tab or in the sheet a tap opened.)
        found.typing = await page.evaluate(d => globalThis.__gate.typing(d), (result.typed ||= [])).catch(e => [`keyboard check: ${e.message.split('\n')[0]}`]);
        result.typed = await page.evaluate(() => globalThis.__gate.typedSoFar).catch(() => result.typed);
        if (i === 0) {
          found.typing.push(...(await page.evaluate(d => globalThis.__gate.sheetTyping(d), result.typed).catch(e => [`sheet keyboard check: ${e.message.split('\n')[0]}`])));
          result.typed = await page.evaluate(() => globalThis.__gate.typedSoFar).catch(() => result.typed);
          await page.evaluate(() => globalThis.__gate.calm()).catch(() => {});
        }
        found.dead = [];
        found.tapped = 0;
        const labels = await page.evaluate(() => globalThis.__gate.buttons()).catch(() => []);
        const home = await page.evaluate(() => location.href);
        for (const want of labels) {
          const at = await page.evaluate(w => globalThis.__gate.buttons(60).indexOf(w), want);
          if (at < 0) continue;
          const before = await page.evaluate(() => globalThis.__gate.print());
          // (When each tap came, so a freeze can be pinned on the tap before it.)
          (result.tapAt ||= []).push([`#${t.id} "${want}"`, await page.evaluate(() => Math.round(performance.now())).catch(() => 0)]);
          const tapped = await page.locator(`[data-gate="${at}"]`).first().tap({ timeout: 2000 }).then(() => true, () => page.locator(`[data-gate="${at}"]`).first().click({ timeout: 2000 }).then(() => true, () => false));
          if (!tapped) continue;
          found.tapped++;
          await page.waitForTimeout(900);
          const after = await page.evaluate(() => globalThis.__gate.print());
          if (['dom', 'dialogs', 'where', 'media'].every(k => before[k] === after[k])) found.dead.push(`"${want}" did nothing`);
          // What the tap opened (a sheet, a game or player page, 紀錄), looked at as closely as the tab.
          if (['dom', 'dialogs', 'where'].some(k => before[k] !== after[k])) {
            const deep = await page.evaluate(() => globalThis.__gate.check()).catch(() => ({}));
            for (const [kind, lines] of Object.entries(deep)) if (!['loading', 'blank'].includes(kind)) for (const l of lines || []) if (!(found[kind] ||= []).some(x => x === l || x.endsWith(`: ${l}`))) found[kind].push(`after "${want}": ${l}`);
          }
          if (after.fields > before.fields) found.typing.push(...(await page.evaluate(d => globalThis.__gate.typing(d), result.typed).catch(e => [`keyboard check: ${e.message.split('\n')[0]}`])).map(l => `after "${want}": ${l}`));
          if (after.fields > before.fields) result.typed = await page.evaluate(() => globalThis.__gate.typedSoFar).catch(() => result.typed);
          else if (/下一首|下一個|下一曲|next/i.test(want) && before.track && before.track === after.track && before.media.split('|')[0] === after.media.split('|')[0]) found.dead.push(`"${want}" kept the same track`);
          // Back to where the tab was: sheets and menus closed, the address and the tab put back.
          await page.keyboard.press('Escape').catch(() => {});
          await page.evaluate(() => globalThis.__gate.calm()).catch(() => {});
          // (Never back past the app: a hash put back in place, another page reopened.)
          const now = await page.evaluate(() => location.href).catch(() => '');
          if (now !== home) {
            if (now.split('#')[0] === home.split('#')[0]) await page.evaluate(h => (location.hash = new URL(h).hash || '#'), home).catch(() => {});
            else await page.goto(home).then(() => page.waitForTimeout(5000), () => {});
          }
          if (t.id !== 'start' && (await page.evaluate(() => document.querySelector('.q-tab[aria-selected=true]')?.dataset.tab).catch(() => t.id)) !== t.id) await page.click(`.q-tab[data-tab="${t.id}"]`).catch(() => {});
          await page.waitForTimeout(300);
        }
      }
    }
    Object.assign(result, await page.evaluate(() => ({ longs: globalThis.__gate.longs, pageErrors: globalThis.__gate.errors })));
    console.log(`gate: ${JSON.stringify(result)}`);
  }
  // (With --click, the profile is of the clicks alone.)
  if (cdp && clicks.length) await cdp.send('Profiler.stop').then(() => cdp.send('Profiler.start'));
  for (const sel of clicks) {
    // ('js:<code>': run on the page instead, e.g. a click on something the tab bar covers.)
    if (sel.startsWith('js:')) await page.evaluate(sel.slice(3)).catch(e => errors.push(`click ${sel}: ${e.message.split('\n')[0]}`));
    // ('xy:<x>,<y>': a finger's tap at that point of the page, e.g. on a map.)
    else if (sel.startsWith('xy:')) {
      const [x, y] = sel.slice(3).split(',').map(Number);
      await page.touchscreen.tap(x, y).catch(() => page.mouse.click(x, y)).catch(e => errors.push(`click ${sel}: ${e.message.split('\n')[0]}`));
    } else await page.click(sel).catch(e => errors.push(`click ${sel}: ${e.message.split('\n')[0]}`));
    await pause(2500, 600);
  }
  if (cdp && clicks.length) await stopProfile();
  for (const [sel, text] of typings) {
    await page.fill(sel, text).catch(e => errors.push(`type ${sel}: ${e.message.split('\n')[0]}`));
    await page.waitForTimeout(4000);
  }
  if (requests) console.log(`requests ${key}${hash ? `#${hash}` : ''} (${calls.length}):\n${calls.map(c => `${String(c.t).padStart(6)} ms  +${c.took.padEnd(8)} ${c.text}`).join('\n')}`);
  if (shuffle) {
    const { open, now } = await page.evaluate(() => ({ open: globalThis.__atOpen, now: globalThis.__cards() }));
    if (!open) console.log('shuffle: the loading screen never went');
    else {
      const moved = open.cards.length !== now.length || open.cards.some((c, i) => c !== now[i]);
      console.log(moved ? `shuffle: changed after the loading screen went (at ${open.t} ms):\n  then: ${open.cards.slice(0, 8).join('\n        ')}\n  now:  ${now.slice(0, 8).join('\n        ')}` : `shuffle: none (opened at ${open.t} ms)`);
    }
  }
  if (freezes) console.log(`freezes ${key}${hash ? `#${hash}` : ''}: ${JSON.stringify(await page.evaluate(() => globalThis.__freezes || []))}`);
  for (const js of evals) console.log('eval:', JSON.stringify(await page.evaluate(js).catch(e => `error ${e.message}`)));
  if (scriptFile) await (await import(pathToFileURL(resolve(scriptFile)).href)).default({ page, context, base, out, errors, hash }).catch(e => console.log(`script: ${e.stack || e}`));
  // The language and what was clicked in the name: runs that differ only in those don't overwrite each other.
  const slug = c => c.replace(/^js:/, '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  const file = join(out, `${key}-${(hash || 'start').replaceAll('/', '-')}${reopen ? (first ? '-1' : '-2') : ''}${lang !== 'zh' ? `-${lang}` : ''}${clicks.length ? `-${clicks.map(slug).join('+').slice(0, 160)}` : ''}${dark ? '-dark' : ''}${engine === 'webkit' ? '-webkit' : ''}.png`);
  await page.screenshot({ path: file, fullPage: full });
  if (shotSel) {
    // The element at its whole height: its scrollers opened up, laid over the page's top.
    await page.evaluate(sel => {
      const d = document.querySelector(sel);
      if (!d) return;
      for (const x of [d, ...d.querySelectorAll('*')]) if (/auto|scroll/.test(getComputedStyle(x).overflowY)) Object.assign(x.style, { maxHeight: 'none', height: 'auto', overflow: 'visible' });
      d.style.cssText += ';position:absolute!important;inset:0 0 auto 0!important;max-height:none!important;height:auto!important;transform:none!important;margin:0 auto!important';
    }, shotSel);
    await page.setViewportSize({ width: page.viewportSize().width, height: Math.max(page.viewportSize().height, Math.min(16000, await page.evaluate(sel => document.querySelector(sel)?.scrollHeight || 800, shotSel))) });
    await page.locator(shotSel).first().screenshot({ path: file.replace(/\.png$/, '-shot.png') }).catch(e => errors.push(`shot: ${e.message.split('\n')[0]}`));
  }
  // Anything wider than the screen (a sideways scroll on a phone).
  const wide = await page.evaluate(() => {
    const clipped = el => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
      return false;
    };
    return [...document.querySelectorAll('body *')]
      .filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && (r.right > innerWidth + 1 || r.left < -1) && !clipped(el);
      })
      .slice(0, 6)
      .map(el => {
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} [${Math.round(r.left)}–${Math.round(r.right)}]`;
      });
  });
  // A scroller that also moves sideways: a sheet or a page a finger can push
  // left and right (a bar 2 px wider than its sheet). Rows made to scroll
  // sideways (chips) scroll only that way and aren't these.
  const slides = await page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter(el => {
        const cs = getComputedStyle(el);
        // (A row of cards made to slide: a flex row, a grid flowing by
        // column, or one snapping sideways, as Securities'
        // 全球行情 is.)
        const row = (cs.display.includes('flex') && cs.flexDirection === 'row' && cs.flexWrap === 'nowrap') || (cs.display.includes('grid') && cs.gridAutoFlow.startsWith('column')) || /^x\b/.test(cs.scrollSnapType);
        // (And a table made to slide under a pinned first column, as Sports' box scores.)
        const cell = el.querySelector(':scope > table tr > :first-child');
        const pinned = cell && getComputedStyle(cell).position === 'sticky';
        return !row && !pinned && /auto|scroll/.test(cs.overflowX) && /auto|scroll/.test(cs.overflowY) && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !el.closest('[hidden]');
      })
      .slice(0, 6)
      .map(el => `${el.tagName.toLowerCase()}${[...el.classList].map(c => `.${c}`).join('')} (${el.scrollWidth}>${el.clientWidth})`)
  );
  if (slides.length) console.log(`scrolls sideways:\n  ${slides.join('\n  ')}`);
  // Text that broke onto a second row: a short label whose words
  // split over lines, or a row of chips that wrapped. Some rows are made to
  // wrap (a list of tags): read each one against the screenshot.
  const wraps = await page.evaluate(() => {
    const seen = el => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && r.bottom > 0 && r.top < innerHeight * 6 && getComputedStyle(el).visibility !== 'hidden';
    };
    const name = el => `${el.tagName.toLowerCase()}${[...el.classList].map(c => `.${c}`).join('')}`;
    const lines = el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 4))).size;
    };
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!seen(el) || el.closest('[hidden], svg')) continue;
      const kids = [...el.children].filter(k => getComputedStyle(k).position !== 'absolute' && k.getBoundingClientRect().width);
      const text = el.textContent.trim();
      // A short label in lines of its own.
      if (!el.children.length && text && text.length <= 24 && lines(el) > 1) out.push(`${name(el)} "${text}"`);
      // A row of things that wrapped.
      const cs = getComputedStyle(el);
      if (cs.display.includes('flex') && cs.flexDirection === 'row' && cs.flexWrap === 'wrap' && kids.length > 1 && kids.length <= 12) {
        // A new row starts where a thing begins below the last row's middle (a few pixels apart is one row).
        const boxes = kids.map(k => k.getBoundingClientRect()).sort((x, y) => x.top - y.top);
        let rowsSeen = 1;
        let bottom = boxes[0].top + boxes[0].height / 2;
        for (const r of boxes.slice(1)) if (r.top > bottom) (rowsSeen++, (bottom = r.top + r.height / 2));
        if (rowsSeen > 1) out.push(`${name(el)} (${rowsSeen} rows: "${text.slice(0, 40)}")`);
      }
    }
    return [...new Set(out)].slice(0, 25);
  });
  if (wraps.length) console.log(`wraps:\n  ${wraps.join('\n  ')}`);
  // Text cut short (an ellipsis or a clipped edge counts as a
  // wrap): an element whose own text runs past its box, ellipsis or clipped.
  const cuts = await page.evaluate(() => {
    const out = [];
    // What runs past the box is only aria-hidden decoration (a drawing that
    // bleeds off the edge): no text a person reads is past it.
    const onlyDecoration = (el, r) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n; (n = walk.nextNode()); ) {
        if (!n.textContent.trim() || n.parentElement.closest('[aria-hidden="true"], [hidden], svg')) continue;
        range.selectNodeContents(n);
        if ([...range.getClientRects()].some(x => x.width && (x.right > r.right + 1 || x.left < r.left - 1))) return false;
      }
      return true;
    };
    for (const el of document.querySelectorAll('body *')) {
      // (Decoration hidden from readers, aria-hidden, isn't text a person reads: Weather's failure screen's art.)
      if (el.closest('[hidden], [aria-hidden="true"], svg, .leaflet-container, .maplibregl-map, .gm-style') || el.querySelector('.gm-style, .maplibregl-map, .leaflet-container') || !el.textContent.trim()) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight * 6) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || !/hidden|clip/.test(cs.overflowX) || cs.display === 'none') continue;
      // Only text this element holds itself (a scroller's children aren't cut).
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && el.children.length > 2) continue;
      if (el.scrollWidth > el.clientWidth + 1 && !(el.querySelector('[aria-hidden="true"]') && onlyDecoration(el, r))) out.push(`${el.tagName.toLowerCase()}${[...el.classList].map(c => `.${c}`).join('')} "${el.textContent.trim().slice(0, 40)}" (${el.scrollWidth}>${el.clientWidth})`);
    }
    // A picker (a select) whose chosen option is wider than its face: the
    // system cuts it with no overflow to see (FX's "TWD · Taiw…").
    const ctx = document.createElement('canvas').getContext('2d');
    for (const el of document.querySelectorAll('select')) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || el.closest('[hidden], [aria-hidden="true"]')) continue;
      const text = el.selectedOptions[0]?.textContent.trim();
      if (!text) continue;
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - (cs.appearance === 'none' ? 0 : 18);
      const need = Math.ceil(ctx.measureText(text).width);
      if (need > room + 1) out.push(`select${el.id ? `#${el.id}` : ''}${[...el.classList].map(c => `.${c}`).join('')} "${text.slice(0, 40)}" (${need}>${Math.round(room)})`);
    }
    return [...new Set(out)].slice(0, 25);
  });
  if (cuts.length) console.log(`cut:\n  ${cuts.join('\n  ')}`);
  // Whether the page itself moves sideways (what a finger feels).
  const sideways = await page.evaluate(() => {
    const before = scrollX;
    scrollTo(500, scrollY);
    const moved = scrollX;
    scrollTo(before, scrollY);
    return moved ? `${document.documentElement.scrollWidth}px wide, scrolls ${moved}px sideways` : '';
  });
  // A wide screen's layout (an iPad, a computer: 900 px or more beside the
  // tabs): the page in a narrow band down the middle, or one half of it
  // empty while the other is full (Jay 2026-11-06, his laptop: "the first
  // time I open on my laptop is like this"). An open wide sheet is read the
  // same way inside itself. (tools/layout-check.mjs blocks a push on these.)
  const layout = await page.evaluate(layoutFaults);
  if (layout.length) console.log(`layout:\n  ${layout.join('\n  ')}`);
  // Still loading when the shot is taken (the family's most-repeated fault,
  // 10-21 → 11-15: an update that held the opening, a game page on its
  // skeleton, a sheet gone blank, never past the key's read): the loading
  // screen up, or a placeholder in sight.
  const stuck = await page.evaluate(() => {
    // (A tab not chosen keeps its drawing but out of sight: content-visibility, the kit's tabBar.)
    const seen = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false; for (let p = el; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || cs.contentVisibility === 'hidden') return false; } return true; };
    const out = [];
    const boot = document.getElementById('loading');
    if (boot && seen(boot)) out.push('the loading screen');
    // (An open sheet: only what's in it; the page under it may wait to be seen.)
    const sheet = [...document.querySelectorAll('dialog[open]')].filter(d => d.getBoundingClientRect().width > 0).at(-1);
    const skel = [...(sheet || document).querySelectorAll('.q-skel, .q-skel-line')].filter(seen);
    if (skel.length) out.push(`${skel.length} placeholder${skel.length > 1 ? 's' : ''} (${[...new Set(skel.map(s => s.parentElement?.className || s.className))].slice(0, 3).join(' · ').slice(0, 120)})`);
    return out;
  });
  if (stuck.length) console.log(`stuck:\n  ${stuck.join('\n  ')}`);
  // English, yet Chinese on screen (One language, Jay 11-13): text a person
  // reads that has Han characters and no English beside it in its element.
  if (lang === 'en') {
    const han = await page.evaluate(() => {
      const out = new Set();
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode()); ) {
        const t = n.textContent.trim();
        if (!/\p{Script=Han}/u.test(t) || /[A-Za-z]{3}/.test(t)) continue;
        const el = n.parentElement;
        if (!el || el.closest('[hidden], [aria-hidden="true"], svg, script, style, [lang^="zh"], .leaflet-container, .maplibregl-map')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        out.add(`${el.tagName.toLowerCase()}${[...el.classList].slice(0, 2).map(c => `.${c}`).join('')} "${t.slice(0, 30)}"`);
      }
      return [...out].slice(0, 15);
    });
    if (han.length) console.log(`chinese:\n  ${han.join('\n  ')}`);
  }
  if (flakyNow.on) console.log(`  ${flakyNow.failed} answers failed on purpose`);
  flakyNow.failed = 0;
  console.log(file, wide.length ? `| wider than the screen: ${wide.join(', ')}` : '', sideways ? `| PAGE ${sideways}` : '');
  await page.close();
}
if (errors.length) console.log('console errors:\n ', [...new Set(errors)].slice(0, 20).join('\n  '));
if (live && liveAsks.length) {
  const peak = Math.max(...liveAsks.map(t => liveAsks.filter(x => x >= t && x < t + 60_000).length));
  console.log(`live: ${liveAsks.length} items asked, ${peak} in the busiest minute${peak > 600 ? ' (over a session’s 600)' : ''}`);
}
await (browser || context).close();
server.close();
