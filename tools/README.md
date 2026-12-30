# Tools

On the owner's Mac: Node 22 in `~/.local/opt/node`, Playwright (WebKit and
Chromium) in `~/.local/opt/playwright`; `preview.mjs` finds them itself.
On Linux (the cloud, Actions) every tool that starts a browser imports `fonts.mjs` first: Chinese is
drawn in Noto Sans CJK TC (`apt-get install fonts-noto-cjk`), never the JP fallback's shapes.

## `node tools/shots.mjs <app> [page…]`: every screenshot a change needs

The one way to take screenshots. Each page on every screen (320 and 390
upright, `land` a phone on its side 852×393 with its notch and home bar, `land-s` an iPhone SE's 667×375 with neither, `tablet` 820×1180, `desktop`
1440×900), light and dark, in Chromium and WebKit (when installed: a Mac; the cloud has only
Chromium), with real live data, signed in. One contact sheet, the faults of
every shot, and what changed.

```bash
node tools/shots.mjs transit                     # the app's default pages (its tabs, and more)
node tools/shots.mjs transit trip board --before main   # your change against what's live
node tools/shots.mjs money --account demo        # signed in to a demo account
```

It prints the faults and three files to look at: `index.html` (tap a shot;
Before / After / Diff when comparing), `sheet.png` (every shot as one
picture: read it, or attach it for Jay) and `changes.png` (each changed shot
as before | after | diff, the change in pink). Exit code 1 on a fault.

| | What |
| --- | --- |
| `page` | A name from `tools/shots/pages.mjs`, a tab's id (`week`), `tabs` (every tab, read off the app), `start`, or `#hash` |
| `--before <ref>` | Shoot that git ref too, side by side, and compare. `main` = origin/main = what's live |
| `--at <ref>` | Shoot a ref instead of the working tree (`main` for the live build, a branch for a preview) |
| `--against <dir>` | Compare with an earlier run's folder |
| `--account <name\|file>` | Start with that account: `tools/shots/accounts/<app>-<name>.txt`, or Money's `demo` (its sample books) |
| `--screens` (or `--widths`), `--themes`, `--engines`, `--lang en` | The matrix (default 320,390,land,tablet,desktop · light,dark · chromium,webkit · zh; any `WxH` too). Computers, with a mouse: `laptop` 1280×800, `desktop` 1440×900, `hd` 1920×1080, `big` 2560×1440, `short` 1120×560 (a window half a laptop's height); `ipad` 1180×820 (Jay's, on its side) |
| `--fixtures` | Saved answers instead of live data: offline checks only, never a shot anyone sees |
| `--out`, `--jobs` | Where (default a new folder in the temp dir) and how many at once (4) |
| `-- …` | Anything after it goes to each `preview.mjs` run (`--clock`, `--geo`, `--wait`…) |

**Pages.** `tools/shots/pages.mjs` says how to reach each moment worth a
look (a trip planned to 臺北車站, 查時刻's board, the rhythm game mid-play),
with taps written for both languages. When you work out how to reach a
page, add it there: the next thread gets it by name.

**Authentic.** Jay: screenshots and demos show the real app. The world's
data (games, trains, weather, prices, laws) is always live. Only what a
person keeps in their own account comes from a demo account, and that is
made by using the app: `node tools/preview.mjs <app> --keep-account
tools/shots/accounts/<app>-<name>.txt --click …` saves what the app wrote
(follows, a watchlist, a timetable). A new account with nothing in it is a
real state too (its welcome sheet): shoot that when it's what you changed.
In a cloud sandbox whose network goes through a proxy (`HTTPS_PROXY` set),
run the tools with `NODE_USE_ENV_PROXY=1`: Node's own fetch ignores the
proxy without it, and every live read comes back 502. The Worker's host
must be allowed there too (Jay 12-13: a check run on saved answers instead).

**One read for all its browsers.** A run opens the app in dozens of
browsers, and each used to ask our Workers for everything again: our own
screenshots were most of the Workers' CPU (2026-11-06). Now the run's
browsers share what the Workers answered (`tools/live-keep.mjs`). Since
2026-11-10 every tool run (`preview.mjs` alone too) shares one folder,
`/tmp/orbit-live-keep` (`ORBIT_LIVE_KEEP` names another, `off` none): each
address, or a data-proxy batch's item, is asked once in 5 minutes
(`ORBIT_LIVE_KEEP_S`), so a before and its after also see the same data.
On 11-10 our own tools sent about nine in ten of the Workers' requests, and
the Free plan has 100,000 a day for everyone. The run ends with `our
Workers: N reads by the pages, M sent`. Only a 200 is kept. To watch a
source change minute by minute, run with `ORBIT_LIVE_KEEP=off`.

**TDX's month is people's.** Every tool's live read reaches TDX through the
dev door, and on 2026-11-06 our tools made six of every seven TDX calls. So
the proxy answers the dev door with any copy of TDX's up to 10 minutes old
(a bus time 10 minutes old: say so if a shot shows one), never keeps YouBike
warm for it, and past half a point a Taiwan day (`transit.js DEV_TDX_DAY`)
gives it copies only (`DEV_TDX_CAP` where there's none). Google's Weather
month too: the dev door gets a place's forecast up to an hour old as it is
(`weather.js DEV_FRESH_MS`; on 2026-11-17 nine of ten /weather asks were
ours). `npm test` reaches nothing off the machine (`kit/no-net.mjs`).

## `node tools/family-check.mjs [app…] [--langs zh,en] [--screens 390,ipad,laptop] [--themes light,dark] [--engines chromium,webkit] [--read]`: does it work

What went wrong most across the family (git history, 10-15 → 11-17, and the 419 fixes of
11-13), on every app at once: each tab and its `check` pages, live data, Chinese and
English (390, light, Chromium by default). Faults: `console errors` (an uncaught error,
a failed module or a 4xx/5xx read: a kit part removed and still called, a TDZ), `stuck`
(the loading screen or a placeholder still up once the page settled, inside an open sheet
only), `chinese` (English, yet Chinese the app wrote; what the demo account's person
wrote is left), `cut`. Not counted: the cloud browser reaching no other site directly
(YouBike's from the phone), a file the deploy makes (a 404 here, 200 live). `--read`
reads the last run again. Run it after a change that touches many screens, and before a
long time away.

## `node tools/layout-check.mjs <app…> [--screens 320,ipad,laptop]`: the layout a push must pass

Every tab and the app's `check` pages (`tools/shots/pages.mjs`) at 320, an
iPad on its side (touch) and a laptop (a mouse), dark, live data. Fails on a
wide screen's page in a narrow band down the middle, one half empty beside a
full one (`tools/layout-faults.mjs`, also in an open wide sheet), columns
narrower than a phone's or ending far apart, a row of cards cut inside a
column, text over an icon, a page-wide card mostly empty, a title against
the top, and
anything wider than the screen or sliding sideways. A shot that can't be
taken (no network) is skipped, never a failure. Run by hand (push.sh no longer
runs it: 11-15, pushes fast). Each shot is taken once its page stops changing (`preview.mjs
--settle`: no loading screen or placeholder, the same elements and height,
every picture in; 12 s at most) and drawn at 1×, four at a time: the same
shots in about two thirds of the time. Every run shares one keep of the Workers' answers, 15 minutes
(`/tmp/orbit-live-keep`). `shots.mjs` prints the same `layout` faults.

## `node tools/live-scroll.mjs [app…] [--sheet "<js>"] [--account <name>] [--fast] [--no-days] [--webkit] [--live-only]`: nothing jumps

All nine apps by default; Orbit Class (`class` or `orbit`) is built first from the checkout beside this one.

**Run it with `--webkit` too.** Safari moves a scroller by itself when what's in it is
drawn anew, and Chromium never does: a live game's page went to the top on every refresh
on Jay's iPhone (2026-11-05, the third time) while this passed in Chromium. In the cloud,
once: the apt-get line under `--webkit` below, then
`PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-webkit node $(dirname $(readlink -f $(which playwright)))/cli.js install webkit`,
and run with the same `PLAYWRIGHT_BROWSERS_PATH`. Sports first opens a game on now (賽事,
league by league), scrolls it to the middle of 概況 and the end of 數據, and leaves it
through four live refreshes: the card that was under the view's upper third must stay where
it was on screen ("概況 put at 1523px moved 1523px": today's kit before the fix). No game
on anywhere: said and skipped. `--live-only`: just that.

Each app on real data (signed in to its demo account in `tools/shots/accounts/`
where it has one). First, as it loads, untouched (`late`): from the moment its
loading screen lifts (a sheet: from the moment it's asked for), every
card-sized block on screen is noted each 100 ms by what it says, at its place
in the layout, and one that moves on its own is a fault, named with how far
and when ("勝率預測 +530px at 1.3s": a part read later popped in above it
instead of holding its place, the kit's `waiting()`). Sports' game pages are
checked by themselves: an NBA game to come, one just over, a football game to
come; Sports' 首頁 also two and three days on, picked on its strip, and a game
row that comes into the first screen after some were drawn is a fault too ("a
game came in (艾佛頓 v 科芬特里城) at 8.6s": the loading screen lifted on today's
ended games and the next day's came in over them). Sports is opened as on a
phone's link (each proxy read a round trip and more for its size later; `--fast`
for the cloud's speed) with one league (the Scottish) unanswered for 3 s from
each first ask. `--account fill` signs in with 填滿空檔 on (`sports-fill.txt`). Then it's scrolled the way iPhone's Safari scrolls (no scroll
anchoring), and: something above the view grows (a refresh); the tab is drawn
anew a moment short before it's full again; a drawing under the view moves (a
car on a track map, a box laid over the page) and the page must not follow; a
button is tapped and its tap folds what's under it (the page left short, as a
segment with less in it) or what's above it, and the button must stay under
the finger; in a sheet sized to its content, less is shown and the sheet must
keep its height. `--sheet` opens a sheet and checks it too, in place of the
app's own (`"import('./sheets.js').then(m=>m.openTeam('nba','13'))"` in Sports; `""` for none);
`--without` leaves the kit's keeper (`kit/hold-place.mjs`) out to show what it
catches. Exit code 1 on a fault. Run it after any change to how a page redraws
or to `hold-place.mjs`.

## `node tools/store-shots.mjs <app> [n…] [--apply]`: the Showcase's and README's screenshots

One set per app, in both languages, for the Showcase's App tab and the app's README
(what each shot is: `tools/shots/store.mjs`). Without `--apply` it shoots and writes
`sheet.png` to look at; `--apply` writes the Showcase's copies and captions and the
README's framed copies and picture rows (English, then 中文畫面 in a fold).
A poster (Jay 11-15): the app's name and the headline left-aligned at one place
on every poster (Chinese broken after its first ，, two lines at most), the device
at one height under it; a phone 375 wide, an iPad, a computer as a browser window
1000 × 1240 (the computer's layout at its own size, bleeding off the right edge).
Every screen gets `--css` touch-ups: no account button, notice, toast or scroll bar.

## `node tools/help-shots.mjs [app…] [--stops a,b] [--keep dir [--reuse]]`: the guides' screenshots

Every stop of each app's tour in 說明 (`TOURS` in `kit/help.mjs`: its tabs and
the few screens worth knowing), at 390 wide, light and dark, Chinese and English,
on live data (the demo account where the app has one), the whole screen
(360 × 779; a stop's top alone read as cut off) saved as WebP in `kit/img/help/<app>/`,
each stop's hash in the block at the end of `kit/help.mjs`. How each stop is reached is in the tool.
Retake an app's after its screens change (a tab redrawn, a tab added); Orbit Class
needs `npm run build` first.

## `node tools/speed.mjs <app…|all>`: every load, before and after, on a 3G link

What a person waits for and what the phone spends, measured the same way
for the code as it is (`--before`, a git ref, `main` by default) and your
working tree (`--after work`). Each app runs in Chromium on a link like a
weak 3G (400 kbps, 400 ms; `--net 4g|wifi`) with its CPU slowed 4×, signed
in with a test Pass, through steps: `open` (the first opening, nothing on
the phone), `idle` (30 s left open), each tab, `scroll`, `away` (to the
background and back) and `reopen` (closed, opened again 15 minutes later
on the page's clock); by `--steps`, also `update` (a deploy while it's
open) and `relaunch` (a deploy while it was closed, then opened from the
home screen: the time until a screen is up for good, which version, how many
page loads). For each: the time to the first screen (`#loading`
gone, not held) and until the page settles, KB and requests (the app's own files,
the proxy's, other sites'), CPU, long tasks, layouts, nodes redrawn, memory,
how far the screen jumped (CLS, and in brackets the part seen, once the loading
cover was gone: a page settling under its cover counts in Chrome's CLS but nobody
sees it; in `results.json` each jump's `shifts`: when, its score, the element that
moved most and by how many pixels, and every element named with its box before and
after, with `pageReady`, when the cover went), a tap's
wait to its next paint (`tap ms`, the longest of the step's; under 16 ms reads 0),
dropped frames while scrolling, and the proxy's requests with their estimated
Worker CPU. One run at a time: every run builds into the same folder and serves
on port 443, so a second one stops before it builds.

Every answer from outside is fetched live once and recorded (`record.jsonl`
beside the results), then replayed to both sides, at one fixed moment
(`clock.json`; `--at <ISO>` sets it), so the two ask the same world.
Our own proxy is asked gently while recording (3 at a time, a refusal (429)
waited out and asked again), and an answer still refused or failing is the
same for the rest of the run, never kept, so it's asked again next run.
`--refresh-after <regex>`: those addresses are read fresh for the after
side (a change on the server: a slimmer pack). `--warm` records each app
once first, so no live read is timed; a step that did wait on a live read
is named at the top of `results.md`.

`--orbit`: the app as a person opens it since 11-15, inside Orbit's window
(`/app/?open=/<slug>/`: the window, then the app in its frame); its steps
are `open` and `reopen` unless `--steps` says, the time is to the app's
first screen from the tap, and the row also says when Orbit asked for the
app's page (`shellMs`). Without it an app is measured alone, as a tool's
browser sees it. With it, `--steps home,rehome` times Orbit's own list of
apps, first and again, and `--steps open,keep --keep weather,news,transit --idle 600`
opens those apps in the window too, shows the app again, and counts for `--idle`
seconds what each app asks while it isn't shown (a line under its table),
and what still animates at the end, in Orbit's window and each frame;
`--deploy` lands a deploy halfway (the kit and every app, as `update`'s) and
counts what each app asks after it apart.
`--screen phone|ipad|desktop` (390×844 CPU ×4,
1180×820 ×2, 1440×900 ×1; `--cpu` overrides), `--net slow4g` (1.6 Mbps,
150 ms: Chrome's Slow 4G). `--trace <steps>` records those steps' main
thread and says where its time went (by kind of work, by file, by
function, and which functions made the page lay itself out before its
frame; `<app>-<side>-<step>.trace.json` and `.cpuprofile` beside the
results); a traced step runs slower, so never compare its time.

```bash
git -C ../Orbit-Weather tag speed-before   # (each repo, as long work begins)
node tools/speed.mjs weather --before speed-before --warm --verbose
node tools/speed.mjs all --only before --out /tmp/base   # today's numbers alone
node tools/speed.mjs all --orbit --net slow4g --before speed-before   # as people open them
node tools/speed.mjs sports --orbit --net slow4g --only after --trace reopen
```

It writes `results.md` (a table a step a row) and `results.json` (every
request of every step: when, how big, how long). Needs port 443 free, and
the app repos beside this one.

## `node tools/f1-replay.mjs --start <UTC> --at <UTC> [--out dir]`: an F1 session live, any moment of a real one

Rebuilds what F1's live feed said at a moment of a recorded session from
OpenF1's tables (cached in the temp folder): the proxy's `now.json` and
`laps.json` and ESPN's scoreboard with the session on. Nothing made up: a red
flag, a safety car, a pit window as they were. It prints the preview's
arguments and writes them to `<out>/args.txt`:

```bash
node tools/f1-replay.mjs --start 2026-11-01T20:00:00Z --at 2026-11-01T21:40:00Z --out /tmp/red   # Mexico 2026, red flag
node tools/shots.mjs sports f1-live f1-live-chart f1-live-tyres -- $(cat /tmp/red/args.txt)
```

`--start` is the session's start (OpenF1's `date_start`); the pages
`f1-live`, `f1-live-track|tyres|laps|points`, `f1-live-chart` and
`f1-live-title` are the live board, its 數據 tabs and the weekend's cards.
(The standings are today's: a past race's points can show twice in 冠軍之爭.)

## `node tools/preview.mjs <app> [view…]`

An app on an iPhone-sized page, signed in with a made-up wallet. Apps:
`sports`, `securities`, `words`, `orbit` (Class), `weather`,
`transit`, `beats`, `law`, `admin`.

It prints console errors and three kinds of layout fault:

- `wraps:` text that broke onto a second row;
- `cut:` an ellipsis, a clipped box, or a picker too narrow;
- `scrolls sideways:` a page or sheet wider than the screen.

The usual run:

```bash
node tools/preview.mjs sports --live --width 375
```

| Flag | What |
| --- | --- |
| `--live` | Real data through the Workers' dev doors; prints the busiest minute. Live data refreshes a third as often on localhost (kit `dev`; add `?beat=real` to the page for the phones' pace) |
| `--width`, `--height`, `--full`, `--dark`, `--lang en` | The screen |
| `--click "<selector>"` or `--click "js:…"` | Act before the shot (repeatable) |
| `--eval "<js>"`, `--wait ms` | Read something out; wait first |
| `--settle`, `--scale 1`, `--css '<rules>'` | End `--wait` and each click's wait once the page stops changing; draw at 1× (checks that read the page); a stylesheet over the page (posters) |
| `--script file.mjs` | Run a scenario after the clicks: its default export gets `{ page, context, base, out, errors, hash }` (Playwright), taps on and prints what it found |
| `--store key=value`, `--payload file.json` | Start with this localStorage or Pass payload |
| `--keep-account file` | Save what the app writes to its account during the run (a demo account for `shots.mjs --account`) |
| `--out dir` | Where shots go (default `/tmp/orbit-preview`) |
| `--suite --door [--safari]` | Orbit's own page (`/app/`) with every app beside it; a `--script` gets the hash as its scene (`tools/shots/orbit-scenes.mjs`: Orbit's README shots, `store-shots.mjs core`) |
| `--webkit` | Safari's engine instead of Chromium (cloud: once, `apt-get install -y libavif16 libenchant-2-2 libsecret-1-0 libwayland-server0 libmanette-0.2-0 libgles2 libgtk-4-1 libgraphene-1.0-0 libwoff1 libevent-2.1-7t64 libgstreamer-gl1.0-0 libgstreamer-plugins-bad1.0-0 gstreamer1.0-plugins-base`) |
| `--reopen` | Open twice with storage kept (a returning phone) |
| `--upgrade <date\|ref>` | The old version, then today's, in one storage |
| `--upgrade <date> --deploy-at ms [--cdn-lag ms] [--hidden-for ms] [--relaunch-after ms] [--kit-only] [--old-kit-local] [--tap sel]` | A deploy landing while the old app is open: each load, what the loading screen said, whether it ended up running. `--cdn-lag`: the CDN still answers the old files that long; `--old-kit-local`: the old kit is this one with a line changed (to try a change to the update path itself) |
| `--flaky <share>`, `--net offline\|slow[:ms]` | Failing or missing network |
| `--fail 'text[=503\|timeout\|empty\|list\|blank\|html]'` | One source down, hanging or answering garbage (repeatable; a batch's item alone) |
| `--shuffle` | What moved after the loading screen lifted |
| `--timing`, `--requests`, `--profile`, `--latency ms`, `--version-latency ms`, `--h2`, `--root dir` | Speed: when it opened, every call, the CPU profile, a phone's latency, a deploy's build |
| `--clock ISO`, `--fixture host/path=file` | A made-up time (Taipei unless it ends in Z or ±hh:mm) or answer |
| `--serve [--port 8123]` | Serve it for the iOS Simulator (`xcrun simctl openurl booted http://localhost:8123/<Repo>/`) |
| `--type "<selector>=text"` | Fill a field after the clicks (repeatable) |
| `--geo lat,lon`, `--geo-path "lat,lon;…" --geo-every ms`, `--no-geo` | Where the phone is (Transit's default is 新竹車站), moving during `--wait`, or refusing the position |
| `--safari` | Opened in Safari, not from the home screen: the install screen |
| `--signed-out` | The sign-in screen, as a new device sees it |
| `--entry '{json}'`, `--snap '{json}'` | Add a wallet entry (an economy scenario); start with this wallet snap |
| `--setting 'key={json}'`, `--apps a,b` | Start with this wallet setting (milestones `ms.<id>`, `avatar`, `frame`; repeatable); apps already opened |
| `--fake-yahoo` | Made-up Yahoo prices, for when Yahoo answers 429 |
| `--freezes` | Report main-thread stalls while it runs |

Without `--live`, Transit uses made-up TDX around 新竹車站 and Weather its
saved fixtures. `admin [page…]` (`today`, `account/<code>`, `system`…) opens the admin panel on twelve made-up
accounts, never the owner's key. `DEBUG=1` lists every upstream fetch.

## Service worker

`kit/sw.js` is the one service worker for every app (the page kept first and
refreshed behind it, `?v=` files from the cache, the rest network first,
skipWaiting and clients.claim; every file under its own hash checked against
it, since a CDN may answer a new `?v=` with an old copy for a while). An app's `sw.js` is its settings, then
the kit's (the options are at the top of `kit/sw.js`):

```js
self.ORBIT_SW = { cache: 'orbit-law-v1', title: 'Orbit Law' };
importScripts('../Orbit-Core/kit/sw-images.js');   // pictures from other sites, when it shows them
importScripts('../Orbit-Core/kit/sw.js');
```

## Others

| Tool | What |
| --- | --- |
| `node tools/kit-find.mjs [--css] [--apps] <word…>` | What the kit already has: its exports and `orbit.css` classes and tokens whose name or comment has every word; `--apps` adds the apps' own definitions of that name (a copy to move into the kit). Run it before writing a helper, a component or a style |
| `sh tools/push.sh` (from an app: `sh ../Orbit-Core/tools/push.sh`) | The one way to push: rebases onto origin/main, runs what the deploy runs (`npm test` against main's kit, Class's build), checks no name is used that nothing defines (`tools/undef.mjs <repo>`, 12-29: two apps went live with one), walks the app's showcase tour and in-app guide on its demo's recorded answers (Orbit-Showcase `scripts/demo/check.mjs`) and pushes main only if they pass, so no deploy goes red and mails Jay; fast on purpose (Jay 11-15). `--trial <branch>`: the same onto that branch (new: from main) instead of main, then puts it on the shared 開發版 (`development.yml`, replacing what was there) |
| `node tools/test-apps.mjs [app…]` | Every app's tests (checkouts beside this one) against this kit; run before pushing a kit change, since each app's deploy tests against main's kit and a break mails Jay |
| `node tools/picks-backtest.mjs [sports stock law beats] [--root <dir>] [--seeds 5] [--why]` | Every app's picks replayed day by day on real data (Sports' season packs, Securities' catalog, Law's index and rulings, Beats' grooves) with made-up people, the app's own ranking code and the kit's engine as the app wires them: opened, best (against the best they could have shown), first, wrong 常看. Before and after: a checkout of main in `--root <dir>` (with `Orbit-Core`, `Orbit-<App>` in it), then here. Sports' seasons are read once into `/tmp/orbit-seasons` (`--data`) |
| `node tools/accent-css.mjs` | Write each app's accent colours (`kit/brand.mjs`) into `kit/orbit.css`; run after changing a brand colour |
| `node tools/leagues-audit.mjs [--sport soccer] [--json]` | Every catalogue league against its sources today |
| `node tools/hk-lots.mjs [file.xlsx]` | Every HKEX security's board lot into `kit/stock-hk-lots.mjs` (HKEX's List of Securities); run it now and then for new listings |
| `node tools/tw-boards.mjs` | Every 興櫃 stock (`TW_EMERGING`), listed 可轉債 with its maturity (`TW_CB`), 全額交割股 (`TW_FULL`), 創新板 stock (`TW_INNOVATION`) and 槓反期貨 ETF (`TW_LI_FUTURES`) into `kit/stock-markets.mjs`, from TWSE's and TPEx's open data; run it now and then |
| `node tools/tw-futures.mjs` | Every TAIFEX 股票期貨 and ETF期貨 (`TW_SSF`: code, stock, ETF/上櫃/小型) into `kit/stock-markets.mjs`, from TAIFEX open data; run it now and then for new contracts |
| `node tools/jp-lists.mjs` | TOPIX500 (Tokyo's finer ticks) and every Tokyo ETF's trading unit into `kit/stock-jp-lists.mjs` (JPX's files; needs `pdftotext`); run it after TOPIX's October review |
| `node tools/espn.mjs <path> [query]` | The shape of an ESPN answer |
| `node tools/weather-stations.mjs` | Rebuild `weather-stations.js` |
| `node tools/weather-towns.mjs` | Rebuild `weather-towns.js` (each township's point for 搜尋地點: CWA's, checked inside it against NLSC) |
| `node tools/gtfs-buses.mjs [--gtfs dir] [--out dir] [--only Hsinchu] [--no-tdx] [--push]` | The weekly bus packs from TDX's GTFS, 高鐵's days from it, the metros' copies from TDX when GTFS says they changed, and the slow lists' copies (`tdx/`: bus routes, rail stations) a month on (`--only Rail`: the rail ones alone; GitHub's `buses.yml` runs it with `--push`); `--out` alone writes them to compare with what's live. Needs `DATA_PUSH_SECRET` for the zip and TDX's asks |
| `python3 tools/word-audio.py` | Orbit Words' missing recordings |

ESPN answers 403 to unusual User-Agents: use curl's default. Its scoreboard
takes one date or a whole year, not a range.
