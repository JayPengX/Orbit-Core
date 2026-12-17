# Orbit: the family's map

Read §3 for UI, §4–5 for routes and data. Keep architecture changes here in the same commit
(`tests/claude-map.test.mjs`). Each app has its own `MAP.md`. See `docs/RULEBOOK.md` for rules.

## 1. The system

```
phone: a home-screen app at orbit.jaypengx.com/<slug>/
 ├─ the app's own files      ← Worker orbit-<slug> (static assets, published by the app's repo)
 ├─ the kit (#kit/…)         ← Worker orbit-core at /Orbit-Core/kit/ (this repo's pages.yml)
 │    on the device: memory → Cache Storage → localStorage (versioned keys) → the service worker's caches
 └─ /api/… on the same origin (a route to the proxy; api.jaypengx.com answers too)
        ▼
orbit-workers-proxy (worker.js, near each caller): every route in §4
 │  edge cache (Cache API, by tier) · D1 STORE · R2 DATA · KV RATE_LIMIT_KV · DO F1_LOG, DOOR, RUNNER
 │  heavy routes and crons' work in the DO Runner (runner.js: 30 s CPU, the Free plan's 10 ms)
 ├─ upstreams: ESPN, MLB, Jolpica, F1, OpenF1, Polymarket, Yahoo, TDX,
 │   Google, CWA, MOENV, 立法院, 司法院, NCDR, TAIFEX…
 ├─ orbit-relay (Gemini, Claude, GPT from Taiwan: gcp:asia-east1), RELAY
 ├─ orbit-law (Orbit Law's site), service LAW_SITE: its data read by the proxy (packed)
 └─ orbit-guard, service GUARD: reads the bill every 5 minutes (a DO alarm),
     paces (Free plan: a day's amounts, no stop)
orbit-site (site.js): the domain's hosts as custom domains
```

## 2. The apps

| App | Kit id | Address `orbit.jaypengx.com/…` | Repo | D1 collection |
| --- | --- | --- | --- | --- |
| Orbit Sports | `match` | `/sports/` | Orbit-Sports | `match-find-settings` |
| Orbit Transit | `transit` | `/transit/` | Orbit-Transit | `orbit-transit` |
| Orbit Weather | `weather` | `/weather/` | Orbit-Weather | `orbit-weather` |
| Orbit Class | `orbit` | `/class/` | Orbit-Class | `orbit-class` |
| Orbit Money | `money` | `/money/` | Orbit-Money | `orbit-money` |
| Orbit News | `news` | `/news/` | Orbit-News | `orbit-news` |
| Orbit Words | `vocab` | `/words/` | Orbit-Words | `vocab-progress-sync` |
| Orbit Beats | `beats` | `/beats/` | Orbit-Beats | `orbit-beats` |
| Orbit Law | `law` | `/law/` | Orbit-Law | `orbit-law` |
| Orbit Securities | `stock` | `/securities/` | Orbit-Securities | `stock-study-accounts` |

Order: `APP_ORDER`. Orbit-Showcase: Jay's homepage, `/showcase/`. This repo's site: the family page
(`/`) and the admin page (`site/admin/`, at `/admin/` alone). A new app: a `slug` in
`kit/brand.mjs` and a collection in `eco.js` `ECO_APPS`.

**An app's shape.** `public/index.html` is `<html data-look="native">` (DESIGN
§11) with the kit's snippets (`kit/loader.html`: an import map for `#kit/…`,
`orbit.css`, `boot.js`, the `#loading` cover); one entry module draws the tabs; `lib/` holds the logic
(tested with `node --test`); views, cards and sheets draw it with the kit's
builders; the app's own CSS is only for what is truly the app's (§3.3); `sw.js` is the app's settings and then `kit/sw.js`. Its
deploy tests against main's kit, stamps each file's hash
(`stamp-app.mjs`), publishes (`deploy/cf-site.mjs`). `npm test`'s `pretest` links `.kit` to
`../Orbit-Core/kit`. Orbit Class: the one Vite app (`src/`).

## 3. The kit (`kit/`)

### 3.1 How it's served

Served from this repo's site, never copied; `kit/preload.mjs` lists the
first screen's modules for modulepreload.

- **Addresses by content.** The kit's deploy (`kit/stamp.mjs`) and every
  app's (`kit/stamp-app.mjs`) minify each file and address it by its hash
  (`?v=<hash>`, `kit/hash.mjs`): a phone downloads only what changed;
  `version.json` lists every hash (`orbit.kitFiles`); `stamp.mjs` bakes them,
  with preloads, into `site/app/`.
- **Orbit's window** asks for the app's frame on `suite`, `brand`,
  `orbit-mine` and `domain.mjs` alone; `orbit.mjs` and `ui.mjs` come behind
  (`kit()`).
- **Updates.** On a quick link `sw.js pageFirst` opens the server's page
  (the new version, started once); else boot.js reloads behind the cover.
  An open page swaps only after 5 minutes away (`AWAY_MS`).
- **Kit CSS loads after the app's**: an override needs higher specificity.

### 3.2 Modules

| Module | What |
| --- | --- |
| `orbit.mjs` | The core: the session, data reads, device storage (§5), the economy's tables, looks, milestones, notices, the frame (`tabBar`, `topActions`, `accountButton`, `ask`/`tell`), screens, fitting, live beats, break countdowns, picks (`rank`, `affinity`), 除錯紀錄 (`rec`), its errors sent (`errSeen`); on import: no pinch zoom, sheets over the keys (`watchKeyboard`, `landField`), presses only when pressed; `switchGlide` |
| `orbit.css` | The design system: iOS 27's tokens (colour, type, space, radius, Liquid Glass, springs) and every `q-` component; the apps' accents (`tools/accent-css.mjs`); at its end Orbit's own look (`data-look="native"`, DESIGN §11) |
| `ui.mjs` | The builders (§3.3) and their HTML-string twins (`…Html`), `picViewer` (pictures full screen); loads `hold-place.mjs` |
| `hold-place.mjs` | A redraw never moves page, sheet or panel; a tap holds the control under the finger; not a drawing (`loose`); a sized sheet keeps its height (`--q-sheet-floor`); `scrollBusy()` holds `everyDev`; `freshScreen()`: a new screen at the top; `letGo()`: a drag carries its grip away |
| `steady-pics.mjs` | A picture drawn again is eager and decoded at once |
| `usage.mjs` | Usage as counts, no id (`usageStep`), to `/usage`; Pass › 使用統計; `site/privacy/` |
| `sources.mjs`, `source-watch.mjs` | Outside sources (`SOURCES`, `sourceOf`, `stateOf`: admin 外部來源); a phone's own outside reads, beaconed to `/sources` |
| `boot.js` | The loading screen (`#loading`) and the first update check (a classic script, first) |
| `loader.html` | The apps' snippets (`kit:head`, `kit:boot`) |
| `brand.mjs` | Families, names, colours, marks, repos, slugs, `APP_ORDER`, `DEV` (speeds, §9) |
| `pass.mjs`, `help.mjs`, `coach.mjs` | The Pass sheet (account, looks, apps, help; no money); each app's help (`#help=<app>[:topic]`), 帶我走一遍 (`GUIDES`); `contact.mjs` 聯絡 Orbit |
| `passkey.mjs`, `pass-mail.mjs` | Passkeys in the browser (`passkeyHere()`); the recovery email's screens |
| `news-outlets.mjs` | News' outlets: owner, place (藍綠, 統獨, left–right), sources (`BASIS`); `TOPICS`; `sideOf`, `partiesIn`, `topicsOf`, `namesRe` |
| `ai.mjs`, `family.mjs`, `act.mjs` | AI (mark `icons.ai`, `--q-ai`; `.q-ai-ref` a name chip): `aiCall`, `aiFlow` (asks back), `pickList`/`picker`, `aiBar`, `aiPicture`, `aiAnswer`, `aiAnswerWait` (drawn), `aiThread` (a chat's turns); the family notebook (`tell`/`heard`); `act.mjs` `readAct`: a command in an ask box (a focus, a countdown, a team to follow) read by code |
| `testtools.mjs` | 測試工具 (7 quick taps on Pass › 一般): clock, place, a trip replayed (`playTrip`), network off/slow (`orbit.tester`), test notices (`pushTest`), app switches (`ORBIT_TEST_TOOLS`); a pill while on |
| `suite.mjs` | Orbit (`site/app/`; `inSuite()`): each app a frame of `host`, kept running (`toClose`), tabs, the ⌄ switcher; behaviour: `docs/ORBIT.md` |
| `notice-kinds.mjs`, `class-news.mjs` | Notice kinds; a school's posts that are a student's (`forMe`: Class, the 學校公告 notice) |
| `orbit-mine.mjs` | An Orbit's setup (name, apps, look) as its icon's tag (`/app/?o=`), manifest, apps changed (Pass `orbits`) |
| `vault.mjs` | Data sealed (§5.3) |
| `pass-sync.mjs`, `device-copy.mjs`, `gzip.mjs` | An app's payload kept in step with the Pass's copy (`passSync`: read and merged before any write); Weather, Words, Money, Law, Beats; a device copy; gzip |
| `share.mjs`, `qrcode.mjs` | The share sheet (`shareSheet`): the link and its QR code, saved as PNG or SVG; qrcode-generator 2.0.4 (MIT), vendored |
| `lang.mjs`, `format.mjs` | `lang`, `en`, `W(zh, en)`, `makeT`, `place()` (English place names); `money`, `price`, `pct`, `num`, `compact`, `DASH`, `twDay`/`twMonth` (Taiwan's), `localDay` (the phone's), `addDays`, `placeEn` (the Worker's too) |
| `feedback.mjs` | Every app's picks, one engine: `shown`, `picked`, `passed`, `did` → weights per key (30-day half-life); `scorer`, `lifter`, `chance`, `whyOf` (常看), `hitRate`; on the Pass: `fb:<app>` |
| `holidays.mjs`, `dayoff.mjs`, `rain-now.mjs` | Taiwan's days off (published years, then the law's rules to 2036); typhoon days off (停班停課); `radar` as rain (`rainNow`) |
| `catalog.mjs`, `logos.mjs`, `names.mjs`, `photos.mjs`, `photo-urls.mjs` | Sports' leagues; logos (ESPN, TheSportsDB, flags, F1); teams in Chinese; headshots; photos' addresses |
| `f1live.mjs`, `postseason.mjs`, `sports-espn.mjs`, `sports-broadcast.mjs`, `sports-highlights.mjs`, `sports-winprob.mjs` | F1's timing read one way; MLB's postseason; ESPN's scoreboards as events (proxy, phone); where to watch in Taiwan (else `eltaGuess`, 預估); highlights; win chances |
| `stock-account.mjs`, `stock-access.mjs`, `stock-credit.mjs`, `stock-markets.mjs`, `stock-quotes.mjs`, `stock-bonds.mjs`, `stock-savings.mjs`, `stock-ipo.mjs`, `stock-holidays.mjs`, `stock-hk-lots.mjs`, `stock-jp-lists.mjs`, `stock-codec.mjs` | Securities' rules and records, as named; shared with the Worker |
| `pay.mjs`, `gov.mjs` | The weekly pay and relief (rules only; the Worker alone writes them); what the government took and gave one account |
| `flight.mjs`, `ebus.mjs`, `ebus-read.mjs` | A real plane on a sphere (`/flight`, 專注飛行); bus sites' ETAs as TDX's (臺中, 桃園, 臺南, 高雄) |
| `domain.mjs`, `devconfig.mjs`, `mirror.mjs`, `data-pack.mjs`, `img/` | The domain (one place); `DEV` for the Workers; the nightly mirror's addresses; small files in packs (`packReader`: the 20,000-file cap); pictures |
| `sw.js`, `sw-images.js` | The one service worker (page first, refreshed behind; `?v=` files cached by hash); other sites' pictures in one cache |
| `apps.mjs`, `features-check.mjs`, `link.mjs`, `preload.mjs`, `stamp.mjs`, `stamp-app.mjs`, `hash.mjs`, `frame-guard.mjs`, `no-net.mjs` | Build tools, never served: snippets, `.kit` links, preloads, hashed builds, FEATURES.md, `frameFaults`, tests offline |

### 3.3 Component patterns: what to use for what

Every app builds its screens from these; draw your own only for what is truly
the app's (a pitch, a map, a chart). How each should look: `docs/DESIGN.md`.

| Need | Use |
| --- | --- |
| Tabs | `tabBar({ tabs, onSelect, onShow })` (orbit.mjs): a phone's floating capsule, a rail on its side and a tablet (one width, `--q-tabrail-cw`), a computer's side bar (`q-desk`); apps set only its colours; an in-progress bar is a `.q-accessory` pill above it |
| The top line | `topActions`, `accountButton` (the account pill and at most one action) |
| A tab's title | `navTitle` / `navTitleHtml` + `wireNavTitles` (the 34 pt large title), `pageHead` |
| Switching a view | `view()` (cross-faded with View Transitions); `segmented` / `segHtml` + `settleSegs` for a whole tab's view (at most 4); a single-choice filter row is `.q-chips.q-texttabs` (text tabs) |
| A day | `dayBar` + `dayStrip` + `daySwipe` (`dayStep`, `dayList`, `dayTop`, `dayNum`, `dayToday`): the one date selector (≤ a week when wide); a swipe or trackpad outside a sheet moves all but the head, `.q-seg`, `.q-chips` |
| Going back | `edgeBack({ target, back })`: a swipe from the left edge |
| A page on top | `sheet({ detent, foot, lead, trailing })`, `bindSheet`, `setSheetDetent`; `closeSheet` (orbit.mjs) slides it out; `sheetHero`, `sheetFoot` / `.q-sheet-foot`; a whole page (a game, a team, a law) in `.q-sheet-wide` with `.q-sheet-cols` / `.q-sheet-pair` |
| Typing | Nothing to call (`watchKeyboard`, `landField`); a sheet to type in focuses its field in the opening tap, never later (iOS raises its keys only then). In Orbit a phone's frames keep the whole screen (suite `fit`); `--q-inset-bottom` is 0 with keys up |
| A question | `ask()` / `tell()` (orbit.mjs), `confirm()` (ui.mjs): never the browser's popups; a one-tap delete gets a `toast` with 復原 |
| Rows | `list` / `cell` (grouped), `rowCard`, `section` / `sectionHead` / `sectionHtml`, `.q-list-head` |
| The focal number | `.q-focus`, graphite; `heroCardHtml` only when the focus is an action; `stats` / `statsHtml`, `.q-fig` |
| Colour on a card | `.q-band` (`--band`; `.q-band-mark`, `-text`, `-end`): a row inset on the colour of what it identifies (a team, a line, a category); never a card filled with the app's colour |
| Small pieces | `tile`/`tileHtml`, `tag`/`tagHtml` (one exception a row), `.q-chip` (taps only), `toggle` (`.q-switch`), `followButton` (`.q-follow`), `.q-add` (an add row), `search`, `menu`, `.q-badge`, `progressRing`, `monthCalendar`, `rail`, `actionGrid`, `panelGrid`, `leagueTile`, `matchCard`, `liveStrip`, `stockRow`, `movePill`, `placeTile`, `ballRow` |
| Putting in order | `reorder(box, { onChange })`, a `grip()` / `gripHtml()` per row; `.q-row-open` for a row that also opens |
| A list's more | `moreToggle`/`moreHtml` (`.q-more`): 再看 7 則 / 收起, one quiet bar (`less: null` pages); a way on `goBar`/`goHtml`; `summaryHtml`. Never accent links |
| Nothing here | `empty({ icon, title, body, action })` / `emptyHtml` |
| Loading | `#loading` (boot.js) lifted once by `ready(firstScreen)` onto a finished screen (pictures included); `.q-skel` shimmers the size of what comes; a part read later holds its place, `waiting(shape)` |
| Pictures | `logoTile` / `logoTileHtml` + `wireLogos`, `darkLogos`; `logos.mjs`, `photos.mjs`; never letter tiles |
| Icons | `ICONS` (orbit.mjs) / `icons` (ui.mjs): one drawing per idea; new ones read as `kitUI.icons?.x` |
| Live data | `everyDev(key, fn)` beats at the owner's speeds (not while a finger is down); `data-q-live` + `liveChanged` pop a changed number; patch in place, never rebuild; `hold-place.mjs` keeps the reader's place; `steady-pics.mjs` the pictures |
| Fitting | `fitNames` (`.q-fit`, `.q-fit-wrap`, `.q-fit-same`), `fitNumbers`/`watchFit`, `balanceRows` (`.q-balance`), `fullRows` (`.q-rows-full`/`-keep`/`-snug`), `.q-even`/`.q-even3` |
| Every screen | `screenFit()` / `onScreen(fn)` mark `html.q-tabrail`, `q-float`, `q-desk`, `q-wide`, `q-w3`; `--q-page-max`, `--q-vw`. By their own width, anywhere: `.q-cols`, `.q-flow` + `flowColumns(root)` (even; `-refit`), `.q-grid` (cards), `.q-split` (list beside detail) (DESIGN §10) |
| Pull to refresh, taps, links | `pullToRefresh`; `haptic()` / `tick()`; `PRESS_DELAY` / `pressSelector`; links out: `openLink` (Pass 連結) |
| Offline | `onlineOnly` (live apps: Securities, Transit, Sports), `keepOffline` (the rest open on what they kept), `netState` / `netVerdict` |
| Picks for you | `rank` + `feedback.mjs` (`lifter`, `shown`, `picked`, `did`, `keep`); measured: `tools/picks-backtest.mjs` |
| Language | `W`, `makeT`, `place` (lang.mjs): every page in one language |
| Notices | `schedulePush([{ at, title, body, tag, hash, kind, check }])` (tap: `hash`), `NOTICE_KINDS`, `notifyOn`, `enablePush` |
| A bug report | `rec(kind, data)` into the Pass sheet's 除錯紀錄 |

### 3.4 Tokens (`orbit.css`)

Type `--q-t-large`, `--q-t-title1..3`, `--q-t-headline`, `--q-t-body`,
`--q-t-subhead`, `--q-t-footnote`, `--q-t-caption`, `--q-t-focal`,
`--q-t-figure`; colour (the iOS palette, `--q-label*`, `--q-fill-1..4`,
`--q-bg`, `--q-grouped*`, `--q-up`/`--q-down` with Taiwan's red up, `--q-good`,
`--q-live`, the app's accent; one name for light and dark); space
`--q-s-1..7` (4…48); radius `--q-r-card` 22, `--q-r-cell` 12, `--q-r-sheet`
38; glass `--q-glass*`; motion `--q-spring-snappy|smooth|bouncy`,
`--q-dur-*`; Native's own (`html[data-look='native']`): `--nv-display` (big
numbers), `--nv-card` (`-up` on a sheet), `--nv-edge`, `--nv-lift`.
`node tools/kit-find.mjs --css <word>` lists them. Apps build on these and
the `q-` components; they don't restyle them.

## 4. The APIs: the proxy (`orbit-workers-proxy`)

`worker.js` routes (`route()`, heavy ones in the Runner); each route's work in its own file;
`http.js` is what every route answers with (who may call, CORS, JSON;
`lineAnswer`: lines gzipped, each flushed). Every answer carries `Server-Timing:
w;dur=`, noted by the 除錯紀錄 when slow, and `LOCKED` (never runs as a page).

| Route | File | What |
| --- | --- | --- |
| `/eco` | `eco.js`, `eco-admin.js`, `money.js`, `passkey.js`, `pass-mail.js`, `privacy-mail.js`, `webauthn.js`, `orbit-token.js`, `rec-report.js`, `inbox.js`, `mime.js`, `app-errors.js` | The Pass (§6); `admin`: the owner's panel; `privacy`: privacy@ mail's links; `contact`: 聯絡 Orbit and the Pass sheet's 傳給 Orbit (除錯紀錄 scrubbed by `rec-report.js`), into the mailbox (`site/mail/` at `mail.`); `errors`: the apps' own errors |
| `/stock` | `stock-fill.js`, `stock-check.js` | Securities' fills at the proxy's own quote; the account replayed on each save |
| `/push/…` | `push.js` | Subscriptions, scheduled notices, checks (an ESPN final, a Yahoo price, weather, a bus, a school's new posts hourly 07–22) |
| `/weather…` | `weather.js`, `weather-skill.js`, `weather-stations.js`, `weather-towns.js`, `weather-radar.js`, `typhoon.js` | A ~1 km cell's blend (Google, CWA, MOENV, stations), bias-corrected, scored (`/weather/skill`); `radar`: 2 hours' rain; in a typhoon, `dayOff`: each county's 停班停課 or a fitted chance |
| `/transit/…` | `transit.js`, `transit-free.js` | TDX (allowlist `TDX_RULES`; `tdxTrim`; YouBike, buses (but 金門, 馬祖; 高雄's: phones), 台鐵's day, fares, notices, boards, metros live: own sites; 高鐵's day, metros: `rail/`; slow lists: `tdx/`; `tdxf:*`), bus places (`gps`), map config, search, place, route (TDX's if `TDX_MAAS`), walk, book (高鐵, 臺鐵; `check=1`: ok?), `gtfs` (bus build), `status` |
| `/sports-proxy` | `sports.js`, `asia-baseball.js`, `f1-live.js`, `f1-people.js`, `fund-nav.js`, `taifex.js` | The data proxy (§4.1): sports, quotes, F1, Asian baseball, SITCA's fund NAVs, TAIFEX |
| `/sports-today` | `sports-today.js`, `kit/sports-espn.mjs` | Orbit Sports' day of scoreboards in one answer, built on demand (§4.1) |
| `/gemini`, `/nl-edit` | `worker.js` | Orbit Class's photo import and plain-language edits (fixed prompts) |
| `/ai` | `ai.js`, `ai-features.js`, `law-ai.js`, `apply-ai.js`, `mail-ai.js`, `ai-util.js`, `ai-fixtures.js`, `showcase-know.js` | Every app's AI by name: fixed prompt, models in turn, lean input (`maxIn`), caps, asks back (`clarify`, `pick`), earlier turns (`chat`, `readHistory`), a prefix kept an hour (`cache`); builders' `aiOnce`; `ai-try` (`site/ai-try/`). A retired model: its line's newest (`ai-models.js`, daily) |
| `/ai/build` | `ai.js` | A build's `build:` features (Law's key: 法案週報) |
| `/law-ask` | `law.js`, `law-ruling.js`, `law-town.js`, `law-ground.js` | Law's questions on 1–8 articles, each point cited, checked, kept in KV (or `data/ai/`); modes `bill`, `diff`, `ruling`, `town`, `paper`; 40 Gemini calls a day a Pass, 300 in all with `/law-chat`'s (D1 `law_day`) |
| `/law-chat` | `law-chat.js`, `ai-other.js`, `law-names.mjs` | 問法律: a plan (Flash-Lite), up to 14 articles (and delegated ones) from Law's index, answered by Sonnet (failing: Sol), cites checked; grounded by `law-ground.js`, `law-more.js`, `law-local.js` (councils); 16 turns back; 30 a day a Pass |
| `/law-page` | `law-page.js`, `law-hosts.js` | A gov.tw/edu.tw page in Law, cleaned, edge-cached, via Taiwan (build key: any gov.tw, `file=1` raw, `/law-judicial` 司法院's API); 500 a day a Pass; `/law-audio` (`law-audio.js`): a 代表會's Drive recording, its true type, a Pass's |
| `/law-live` | `law-live.js` | 立法院's IVOD streams now, 60 s at the edge (last good read 30 min); ours only |
| `/news-tr`, `/tr` | `builders/news-tr.js`, `translate.js` | One language, Google (`TR_PAID`), on-screen titles only: `news/tr/<id>.json`, `tr/<id>.json`; kit `translateMarked`. New ones only for a 完整 pass; D1 `tr_day` caps a day |
| `/class-news` | `class-news.js` | Class's 學校公告: a school's boards read via the relay, kept 45 days, new titles worded once; R2 |
| `/money-read` | `money-read.js` | Money's 拍照記帳: a picture → `{ buys, left }`, read by Gemini, checked; on a tap; 30 a day a Pass, 300 in all |
| `/flight` | `flight.js`, `kit/flight.mjs` | Class's 專注飛行: real planes landing in about N minutes; pool: R2 `flight/` (§5.5) |
| `/orbit-manifest` | `orbit-manifest.js` | An Orbit's manifest, from its tag |
| `/showcase/pass` | `showcase.js` | The showcase's pass: demos' reads (no cap on visitors, Jay 12-14; an account's asks a minute), quick AI, 問法律, 問 Orbit within the AI's day (`showAi`) |
| `/data/…` | `data.js` | R2, public reads (§5.5); `/data/build` (POST, Bearer `DATA_PUSH_SECRET`, `build.yml`) runs a builder now |
| `/usage` | `usage.js` | Usage beacons, a day's counts; admin 使用 |
| `/sources` | `sources.js` | Phones' beacons of their outside reads |
| `/config` | `worker.js`, `kit/devconfig.mjs` | The live speeds (`DEV`), a minute in Cloudflare's cache |
| `/guard` | `worker.js` | The guard as it last read the bill (no key) |
| `/store/check` | `worker.js`, `doc-store.js` | Each collection's count, localhost only |
| `/ops` | `ops.js`, `worker.js`, `ai-other.js` | Checks (Bearer `DATA_PUSH_SECRET`): `?check=` `gemini*`, `law-chat`, `ai-*`, `as-phone`, `system`, `capacity`, `cpu`, `sources`, `sources-state` |

- **The gate:** every route needs a Pass session (`qt=`), counted per
  session and app in memory (600 a minute on the data proxy). Public routes
  (`/sports-today`, `/law-live`) answer our pages' origins only.
- **The door** (`door.js`, DO `Door`): asked only as `/eco` hands out a
  session. Past the most at once (admin 入場) or `pace.newcomers === false`:
  503 `ORBIT_FULL`, a place in line (kit `waitInLine`); busy/full slow
  `/config` 2×/3×. Priority passes (`sec.priority`, token `p: 1`) skip
  every per-session limit (`limitOf`).
- **Same origin:** a page calls `orbit.jaypengx.com/api/…` (`kit/domain.mjs`
  `API`; worker.js `viaSite` takes `/api` off). `api.`, workers.dev answer too.
- **Dev doors:** a request with `Origin: http://localhost:<port>` and no
  pass gets a dev session on `/sports-proxy`, `/transit`, `/weather` and
  `/flight` (per address; Google's as `dev:<sku>`, half a free month at most;
  TDX's copies 10 minutes old, `devTdxDay`): `tools/preview.mjs --live`,
  or curl with that Origin.

- **Crons:** even minutes (notices, builders, weather scoring and radar,
  capacity, the meter's copy), F1's laps on odd ones too while a session
  runs (`f1:live`), run by Runner alarms ('main' in the routes' object).
  Never new Cron Triggers (since 10-2026 they never ran).
- **The proxy is the only one adding money:** `eco.js appEntries` takes only
  spending from apps, dated by the Worker; Securities' cash and cost are the
  Worker's (`stock-check.js`).

### 4.1 The data proxy (`/sports-proxy`)

`?url=<encoded>&app=<kit id>&qt=` passes an upstream through if its host is
on `SPORTS_PROXY_ALLOWED_HOSTS`. Two hosts are not real: `asia-baseball.orbit`
(CPBL, TPBL) and `f1-live.orbit` (F1 live timing: `now.json`,
`session.json`, `laps.json`, `circuit.json`; `about.json`, `face.json`
(`f1-people.js`); `drops.json`, the FIA's grid drops (`f1-fia.js`); the DO
`F1Log` logs laps). A finished session is F1's archive's (shut since 10-25: a 401 rests it 12 h), else rebuilt from
OpenF1's tables (`openF1Raw`), kept in R2.

- **Trims** (`&trim=`) return only what an app reads (ESPN, Polymarket, Jolpica, ELTA, YouTube, F1).
- **Batches** (`?batch=1&u=…&lines=1`): up to 24 reads, each written when
  ready; a slow one answers 504 and is asked alone.
- **Edge cache tiers** (`sports.js` `CACHE_*`, their times there): past
  `fresh` (as long again) served while read again behind
  (SWR); inside `stale`, read now, the old copy answering
  past 2 s or failing; live, odds, quotes, F1 live never stale.
  `X-Sports-Proxy-Cache`: `HIT`, `STALE`, `MISS`, `KEPT`.
- **Kept on demand:** what's over for good (an ESPN game, day or month all
  over; an Asian month; an F1 session, laps, a track's map; past results) is
  kept in R2 the first time it's read (`settleable`, `readKept`) and wiped
  with its season (`builders/kept.js`).
- **A day in one answer** (`GET /sports-today?day=YYYY-MM-DD`,
  `sports-today.js`): Sports' first screen, built on demand from ESPN's
  pages (`readThrough`, the kit's `sports-espn.mjs`), 60 s at the edge
  (10 s with a league missed); from pace 2, 503 `{error: 'paced'}`.

### 4.2 The other Workers

| Worker | File, toml | What |
| --- | --- | --- |
| `orbit-guard` | `guard-worker.js`, `guard.js`, `wrangler.guard.toml` | The bill's guard (§9); DO `GuardClock` (5-minute alarm), KV state; for the panel `/errors`, `/hours` (7 days), `/cpu` |
| `orbit-relay` | `relay.js`, `wrangler.relay.toml` | AI calls and Taiwan-only pages from Taiwan (`gcp:asia-east1`) |
| `orbit-site` | `site.js`, `wrangler.site.toml` | The custom domains |
| `orbit-<slug>`, `orbit-core`, `orbit-home` | `deploy/cf-site.mjs` | Each repo's static site, an assets-only Worker on routes of its paths (§10) |

## 5. Data and sync

### 5.1 A read, layer by layer

A read (`kit proxyJson`) goes down these until one answers:

1. memory (500 keys; an address within its `ttl`, or on its way);
2. the device's Cache Storage (`orbit-data-v1`, kept 4 days), within its `ttl`;
3. the failure hold (a source that just failed: 15 s, after a 429 or 401
   a minute, for the whole page);
4. the family's data in R2 (`/data/`, `packJson`): seasons, game days,
   watch links, win probability, photos, bus packs, shapes;
5. the proxy's edge cache, by tier (§4.1);
6. reads kept on demand in R2 (what's over for good, from its first read);
7. the upstream.

- A copy past its `ttl` is read again, the old one answering only if that
  fails; to paint at once, an app asks `peekJson(url)` (the last copy of
  any age) and draws the fresh one when it lands.
- Reads within a few ms go to the proxy as one batch.
- Signed out on the site, no read is sent: the phone answers 401.
- A failed read is a failure, never "nothing there": the device's copy of
  any age answers, asked again soon; a failed batch item fails alone. So is
  an answer without the source's shape (`valid`), never saved over the good one.
- The phone reads some sources itself, no Worker request: ESPN's core
  API always (it refuses the proxy); ESPN's site API, MLB, Polymarket's
  lines, OpenF1, Open-Meteo, ELTA's list untrimmed (`DEVICE_FIRST`;
  failing, the proxy, 10 minutes); Jolpica when the proxy can't (`SELF_TOO`).
- Apps put live knowledge over slower copies (Sports' `liveTable`, F1's
  timing, MLB's postseason).

### 5.2 Where data lives

| Store | Binding | What's in it |
| --- | --- | --- |
| D1 `orbit-store` | `STORE` | `docs`: wallets, each app's data, what's under way (§5.3), the inbox, mail (`orbit-mail`), app errors, passkeys, the config (`doc-store.js`); `history`: versions replaced; `gemini_call`: AI calls, makers' day caps (`gemini-use.js`); `law_day`: day counts (AI caps, the showcase's); `ai_use`: Orbit AI by account (`ai-allow.js`); `beats`: jobs' last runs, failures (`ops.js`); `meter`: Google's, TDX's monthly counts (`transit.js`); `push_kv`: notices' devices, lists (`push.js`); `kept` (`kept-store.js`); `data_file`: R2's files while it refuses (`data-fallback.js`); `sources`: outside calls hourly (`sources.js`); `usage`: counts by day (`usage.js`) |
| R2 `orbit-data` | `DATA` | Public: builders' packs (`sports/`, `winprob/`, `bus/`, `shape/`, `station/`, `rail/`, `tdx/`, `where.json`), kept reads (`mirror/`), `weather/`, `class-news/`, `flight/`. Never served: `private/` (backups, mail's files, Firestore's last copy) |
| KV | `RATE_LIMIT_KV` | Few writes (Free: 1,000 a day): the guard's state, pace, alerts (`guard:*`); old copies from before D1's `kept`; the door's state (`door:state`); `ops:data-folders` |
| Durable Objects | `F1_LOG`, `DOOR`, `RUNNER`, `CLOCK` | `F1Log`: F1's laps; `Door`: seats and the line; `Runner` (`runner.js`): heavy routes, crons by alarm, relays past 40 outside calls or when refused; `GuardClock`: the guard's alarm |
| Edge cache | (Cache API) | The data proxy's answers by tier (§4.1), `/sports-today`, TDX's reads and routes (`transit.js`), the weather blend's cells (`weather.js`), `/law-live`, `/law-page`, `/config` |
| Services | `RELAY`, `LAW_SITE`, `GUARD` | The relay; Orbit Law's site (its data, read by the proxy); the guard's `/errors` |

D1 and R2 are bound at deploy (`deploy.yml` adds them to `wrangler.toml`).
A new Cloudflare product goes into `guard.js` `PLAN` with it.

### 5.3 The Pass and each app's data (sync)

- **Session:** `orbitSession(app)` signs in, makes this app live, and
  gives `q.read({ data, inbox })`,
  `q.write({ payload, wallet })` (only while live), `q.claim()`, events
  (`wallet`, `active`, `claim`, `signedout`), and a heartbeat every 2 minutes.
  One app live in one place: another device's (Worker) or tab's (`orbit-live`)
  copy is `quiet()` (only `/eco`, no `everyDev`, 在這裡繼續).
- **The wallet** (`eco-wallets`) is merged by the Worker (`mergeWallet`):
  `entries` (fixed ids: sent twice counts once), `snap` (each app's
  figures, newest wins), `settings` (newest wins per key), `apps`, `inbox`,
  `live`, `sec`.
- **Each app's data** is one document in its own collection (§2), under the
  account's id, written only if it's still the version read (`updated`, a
  precondition; a lost race throws). `passSync` (§3.2) merges the Pass's
  copy before any write, never over a copy it couldn't read; the rest write
  through the session, reading it first when taken back.
- **Under way** (`eco-now`, RULEBOOK 11-13): a shelf per account and app
  (`q.putNow`, the live session's; `now` in replies) and the notebook's
  (`mergeHeard`), newer per key (`mergeShelf`).
- **Nothing lost:** refused, a save turning JSON into anything else, over an
  older copy (`base`) or open over sealed. Replaced versions: D1 `history`
  (2 days whole, 30 daily), R2 nightly (`store-backup.js`), D1 Time Travel 30
  days; admin's 備份與復原 puts any back.
- **Sealed:** docs/PRIVACY.md.

### 5.4 On the device

- `localStorage` only through `readStore` / `writeStore` / `readJson` /
  `writeJson` (never throwing); keys are the app's with a version
  (`orbit-transit.v1`), the kit's own `orbit.*`. `cachedPayload` /
  `cachedWallet` are the last Pass copies, to open on at once.
- Outside data in Cache Storage `orbit-data-v1`, written when the page is
  idle; the app's files in the service worker's cache; other sites' pictures
  in one shared cache (`sw-images.js`). Signing out wipes it all (`wipeDevice`).

### 5.5 The family's data (`data.js`, `builders/`)

R2 bucket `orbit-data`, served at `/data/<path>`. Builders run from
`builders/run.js` on the even-minute cron, as often as their data changes,
writing a file only when it changed (`builders/store.js`):

| Builder | Writes | When (UTC) |
| --- | --- | --- |
| `sports.js`, `season.js`, `within.js` | `sports/<league>/<year>.json`, `days.json`, `bounds.json` | daily 16:00 |
| `watch.js` | `sports/watch.json`, the season archive | hourly / daily 20:00 |
| `winprob.js` | `winprob/…` | daily 23:00 |
| `photos.js`, `official-photos.js` | photo lists, cutouts, official headshots | hourly / daily 18:00 |
| `gtfs.js`, `buses.js`, `ntpc.js` (GitHub `buses.yml`, `tools/gtfs-buses.mjs`) | `bus/…`, `shape/…`, `station/…`, `where.json`, `rail/…`, `tdx/…` | weekly (`kickBuses`) |
| `asia.js`, `cpbl.js` | CPBL's months and standings | daily 15:00 |
| `f1kept.js` | F1 results for 數據 (`sports/f1/results.json`); each session's 數據, laps kept early; OpenF1 refusing or empty: 4 days, then `none` | :06, :26, :46 |
| `kept.js` | wipes kept copies (`mirror/`) before a league's first askable day | daily 17:00 |
| `news.js`, `news-words.js` | `news/index.json` (3 days), `past.json`: stories by weight, topic, side, 快訊 (`live`: many outlets in 2 h); read here (6 feeds at once, never the stories), the desk laid by `news-desk.yml` | every 10 min |
| `tools/flight-pool.mjs` (`flight.yml`, started by the cron: `flight.js keepPool`) | `flight/` | 10 min |
| `football.js` (`football.yml`) | `sports/<league>/stats.json`: footballers', clubs' seasons | 2× a day |
| `tools/news-clips.mjs` (`news-clips.yml`) | `news/clips.json`: the clips in Taiwan's articles (those outlets refuse Cloudflare) for `news.js`; TPEx's 重大訊息 list too (`TPEX_COPY`) | started by `newsClips` (15 min) |
| `filings.js`, `news-edit.js` | 重大訊息 as rows: `stock/filings/`; News's editor (title, points, junk) of new and grown stories, ≤ 3 calls of 15 (`private/news/edit.json`, the desk's `ai`). Words' cards (`words/cards/`) are kept as made | :04 :34 |

A season is kept until the next one's first game.

## 6. The Orbit Pass (`/eco`)

- **A pass** is made at sign-in by its owner, its email proved and its name
  given (`create-start`, `create`; `passNewDay`; `passName`, `name`: `sec.name`,
  shown in every app's Pass sheet and the admin panel); none handed out since
  12-09 (one still unused is replaced at first sign-in: `freshPass`). One kind of account;
  **Orbit AI allowances** (`ai-allow.js` `ruleOf`): an account's own (自訂 AI) or
  every account's, a day, a month or in all, until a date; without its own, a
  verified email first. Built in: accounts and the showcase share points a day by the AI money left
  (`publicDay`: a 14th a day, to zero; low, Jay is mailed: `LOW_USD`; ask costs `AI_COST`). Taken in
  D1 `ai_use` as a model is asked (`aiSpend`); a kept answer is free. Its id:
  PBKDF2 of the pass, peppered by `ECO_TOKEN_SECRET` (`passKey`), which
  **must never change**. Sign-ins: 30 an hour an address.
- **Passkeys** (`passkey.js`, `webauthn.js`; `kit/passkey.mjs`): any number
  per Pass, RP ID `jaypengx.com`. Sign-in, a new pass and the admin key are
  forms password managers fill. **Recovery email**: `pass-mail.js`.
- **Devices never keep the pass** (a 60-day refresh, a short session token:
  `orbit-token.js`) **nor the admin key** (a 14-day `adm` token, its tab).
- **Ops:** login, refresh, read/patch/delete, device codes (`eco-pairs`),
  `#qh=`, sign out everywhere, rotate (`moveRecords`, `moveKept`), merge (`eco-inbox`), share keys (`eco-shares`), `vault`, admin.

## 7. The economy

The numbers live in `eco.js` and the kit's `orbit.mjs` (the same tables;
amounts in RULEBOOK §4): the pay, 急難紓困
(`kit/pay.mjs`), 財富等級 rewards, 1% a month overdraft, no personal loan.
Money is shown and written only in Securities (資金), never on the Pass sheet; `eco:` ids are the Worker's alone.
Broker rules (`stock-access.mjs`, `-credit`): Securities' MAP.md.

## 8. Notices (`/push`)

Apps hand the Worker coming notices (`schedulePush`), sent by
Web Push, some checked first (`runCheck`). Each device once (its Orbit, else the app: `subsOf`), signed in (`keepDevices`); each kind in `NOTICE_KINDS` can be off.

## 9. Speeds, capacity and the bill

- **Live speeds** are the owner's (`kit/brand.mjs DEV`, set in admin, served
  by `/config`): `sportsList`, `sportsGame`, `f1*`, `playLive`, `tdx*`,
  `transit*`; `autoScale` slows them as the family grows (`capacity.js`).
- **AI**: caps a day (`DEV ai*`, D1 `law_day`, 0 pauses); a row a call in `gemini_call` (tokens, ms); admin AI 錢包: balances typed less calls since (`moneyLeft`)
- **Outside sources** (admin 外部來源): real calls, a D1 upsert an isolate per 5 min; beats, R2 ages, Law's `data/status.json`.
- **Errors**: each route's 5xx (`err:<route>:<day>`), the guard's `/errors`;
  部署 runs workflows (`GH_ACTIONS_TOKEN`).
- **Mail** (`mail.js`, `MAIL`): admin's red, `mail-alerts.js`; 寫信, `site/admin/mail-look.mjs`.
- **容量** (`capacity.js` `quotas`): people each quota holds (this week's × room ÷ people's use; under `FEW`: `TYPICAL_DAY`); people's share: what pages called (`pageShare`).
- **`orbit-guard`** (`guard.js`, every 5 minutes) reads the use against
  `PLAN`, paces on real use only (`paceFor`: past 60/75/85% at a rate
  reaching the stop; 85% `newcomers: false`; `pace.js`), a forecast only
  warns (`forecastOf`), a push notice to the owner at 50/75/90% (`ops.js` `tellOwner`); 90%: the proxy off. Google: Maps stops at 90% of each SKU's free
  month, Weather under 8,500 a month (`googleDayCap`).
- **TDX** (`transit.js`): `tdxPlan` (free from 12-01: 3 points a month);
  `tdxGuard`: people's share a day, kept longer as it's spent, copies only
  past 95%; the bus build's: `buildTdxRoom`.

## 10. Deploying, secrets and the domain

- `development.yml` assembles Adaptive for the ten apps and kit under `/__dev/b/adaptive/`
  (`deploy/collect-development.sh`, `deploy/development.mjs`). `deploy/release-worker.mjs`
  checks branch status. Pass syncs the selected build in `orbit-mine.mjs`. See `docs/ORBIT.md`.
- `main` deploys:
  - `deploy.yml`: the proxy and `orbit-relay` (and `orbit-site`);
  - `deploy-guard.yml`: the guard, when its files change;
  - `pages.yml`: the kit and `site/`, to Cloudflare (tests first);
  - `news-site.yml`: News's site (this repo's token), started by `newsSite`;
  - `news-clips.yml`: the clips in Taiwan's articles, started by `newsClips`;
  - every app's `deploy.yml`: calls `app-deploy.yml` (tests, build, its site to Cloudflare); Law and Showcase have their own.
- Every 3 hours: `free-watch.yml` (`startFreeWatch`): pages, routes, free amounts; never fails, findings to the alert mail.
- GitHub stops a public repo's schedules after 60 days without a commit:
  `github-keep.js` (hourly) restarts them (`GH_ACTIONS_TOKEN`); Jay is mailed 21 days before.
- By hand: `build.yml` (a builder, a check), `tail.yml` (logs),
  `audit.yml` (secrets, store counts), `zone-speed.yml`, `credit.yml` (`tools/credit/`), `agent.yml` (a task).
- Never a cancelling `concurrency:` (a cancel mails Jay): a `queue` job that
  `uses:` `queue.yml`; builds check out main's tip. Actions by commit, one exact wrangler
  (`WRANGLER`), `permissions:` in each (`tests/ci-pins.test.mjs`).
- **Only what must stay secret is a secret** (the rest: code, tomls). Every
  secret by where it lives (GitHub, copied into the Workers by `deploy.yml`
  and `deploy-guard.yml`, or typed on the proxy by hand): `HANDOFF.md` §3.2.
- **The domain:** `kit/domain.mjs` `DOMAIN` (jaypengx.com), the one place
  it is set. Each repo publishes its built site with `deploy/cf-site.mjs`
  (§4.2; `SITE_HEADERS`: no other site's frame): `orbit.<DOMAIN>/<slug>/` every app (`slug`,
  `SHORT` in `kit/brand.mjs`; one origin, one sign-in), `orbit-core`
  for `/`, `/app/` (Orbit) and `/Orbit-Core/` (kit, pictures), `orbit-admin` the panel (`admin.`),
  each at one address, nothing forwarded,
  `orbit-home` for `<DOMAIN>/`, `/showcase/` (Orbit-Showcase).
  `orbit-mail` the mailbox (`mail.`). Mail in: Email Routing's catch-all to the proxy (`deploy.yml`): privacy@ and Jay's addresses (`mail.js` `boxes`) kept (privacy@'s links in one tap: `box-privacy`), others refused. `deploy.yml`
  attaches the hostnames (its token needs the zone and D1 Edit); the guard
  takes them off with the proxy.
- **Moving Orbit** (another account, host or agent): `HANDOFF.md`.

## 11. Tools and tests

Every tool: `tools/README.md`; everyday commands: `CLAUDE.md`.

## 12. If you change…

| This | Also check |
| --- | --- |
| A league (`kit/catalog.mjs`) | Sports' `leagues.mjs`/`broadcast.mjs`, `builders/`, `tools/leagues-audit.mjs` |
| `proxyJson`, `packJson` | Every app's first paint; `sports.js`, `data.js` |
| A trim | Every parser that reads it, and the builders |
| A Cloudflare product or cron | `guard.js` `PLAN` |
| `f1-live.js`, `f1-people.js`, `f1-fia.js` | Sports' F1 board, unknown drivers, grid drops |
| `fund-nav.js`, `taifex.js` | Securities' 境內基金 NAVs; 期貨 and 選擇權 |
| `money-read.js` | Orbit Money's 拍照記帳 (`views/photo.mjs`) |
| `eco.js` money rules | The kit's tables, Securities' `lib/truth.mjs` and 資金 tab, `help.mjs` |
| `push.js` checks | The apps that schedule them, `NOTICE_KINDS` |
| `orbit.css`, `ui.mjs` or the frame | Every app (`tools/shots.mjs` on each, `tools/live-scroll.mjs`), light and dark |
| A new kit export | Its users read it with a fallback (§3.1) |
| `brand.mjs` | `node brand/generate.mjs` |

## Adaptive preview

Keep the nearest live activity beside the phone launcher. All installed apps stay in the switcher, with a separate ETA and stop instruction. Wide layouts retain the navigation rail. The app boot screen covers initial Pass checks.

In Adaptive, the app switcher puts active trips and timers in their own section above the launcher grid. Other open apps sit below the grid.

Adaptive uses opaque surfaces and dividers. Primary action buttons have a short raised edge that compresses when pressed. Secondary buttons, navigation and filters use flat emphasis.
