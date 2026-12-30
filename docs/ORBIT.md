# Orbit: how it behaves

Orbit (`orbit.jaypengx.com/app/`, `kit/suite.mjs`, `site/app/index.html`)
holds the apps in one home-screen app: every app, or the ones a person picked
(a home screen can hold several Orbits). This page is the rule for what the
person sees in each case. A change to Orbit's behaviour starts here, and a
case that behaves otherwise is a bug. (Jay 2026-11-14: "small behavior quirks
you need to think more about": each was fixed one at a time until this table.)

Words used below:

- **Home**: Orbit's own screen. It shows the app to go on with as one card,
  then this Orbit's apps as a home screen's icons in even rows (ten: five by
  two), then a button to choose which apps the Orbit holds. On a phone on its side:
  what's under way and the app to go on with on the left, every app on the
  right, on the first screen. On an iPad on its side and a computer: what's under way and the apps used last (three cards
  at most) on the left, the apps on the right; a computer also has the side
  bar it has inside every app (Jay 12-29).
- **Tab**: an app open in Orbit. Tabs sit beside the ⌄ switcher at the top
  line's left, or in the rail on a wide screen (under its tabs on a tablet).
  A computer's side bar lists this Orbit's apps, each once, and the ⌄; no
  separate tabs (Jay 12-29).
- **Live**: something under way that the person expects to keep running:
  a Transit trip, a YouBike rental, a bus alert counting down, Class's
  專注飛行, or Beats playing.
- **進行中**: how a live app's tab, card and switcher row say it is live (on a computer, a green dot and the minutes on its row in the side bar). Live rows come first, ordered by the nearest known finish. A fresh ride estimate or focus timer can show minutes. Only a running Transit frame supplies the alighting stop. If the fix expires, fall back to 進行中.
- **Closed**: Orbit swiped away in the app switcher, or the phone restarted.

## The table

| # | When | What the person sees |
| --- | --- | --- |
| 1 | Orbit opened, not signed in | The sign-in itself, before anything else (the pass or a passkey; Orbit's mark with its apps circling it, beside the form on a wide screen), never the Pass's settings. Once signed in: rule 2 or 3. |
| 2 | Orbit opened after it was closed, nothing live | Home. Every app starts fresh at its own start. |
| 3 | Orbit opened after it was closed, something live | The app looked at last, where it was left. The live app is a 進行中 tab beside it. If the live app was the one looked at last (or there's none), that app at its start, which shows what's under way. |
| 4 | Back to Orbit without closing it, within an hour | Exactly as left: the same app, screen and scroll, and every tab as it was. |
| 5 | Back after an hour or more, nothing live | Home, over the tabs, which are still open as they were. |
| 6 | Back after an hour or more, something live | As rule 4: as left. |
| 7 | A tab tapped | That app exactly as left, with no reload and an animated switch. |
| 8 | The 進行中 tab tapped (or the 進行中 card on home, or its row in the switcher) | What's under way, in full: a Transit trip's navigation, never its small bar. Other live apps show as left. |
| 9 | Switching to another app while a trip is in full navigation | Allowed straight away: the switcher is a button on the trip's own bar (beside ⋯ and 結束), never floating over the step's card. The trip goes on, and Transit's tab says 進行中. |
| 10 | A trip minimized in Transit | Transit stays on its own screen with the trip's bar. In every other app, Transit's tab says 進行中. |
| 11 | A trip or timer ends | Its 進行中 goes within 15 seconds. The tab stays as a plain tab. |
| 12 | A tab closed with ✕ in the ⌄ switcher | It's gone. If it was showing: the latest other tab, or home if none. A live app has no ✕: it's ended in its own app. |
| 13 | More than 3 quiet tabs | The one used longest ago closes quietly. Tapped later, it opens again where it was left (a short load). Live and playing apps are never closed. |
| 14 | A notice or a link to another app | That app opens as a tab, on that screen. The app it came from stays a tab. |
| 15 | The page of an app scrolled to its top or foot | It bounces natively (on a phone the app's page scrolls in its body, so the bounce moves the page only), and the app's tab bar never moves, nor does Orbit's window (not even by the scroll bar's handle). Pull-to-refresh at the top still works. |
| 16 | An app's own address or home-screen icon (orbit.jaypengx.com/sports/, an old separate app) | Opens Orbit at that app (Jay 11-15: no separate apps); on a phone's browser, Orbit's add page; in a computer's browser it stays at that address, its side bar Orbit's: under the app's tabs, this Orbit's apps (all, or the ones picked), a click away, as in Orbit's window (Jay 12-26). |
| 17 | Loading (Orbit or an app) | Orbit's own loading screen: its mark and colour, with the app's name (Orbit at launch). An app switched to comes up over the one left only once it has painted, so never a white flash, in dark mode too. |
| 18 | Orbit's add page, in the browser | Add it right away as it is: every app, named Orbit, the family icon. One quiet row above the steps, 自訂名稱、App 和圖示, opens the setup: a name, which apps (one is fine) and an icon out of 34 (twelve colours with the apps' coloured moons, the same with white moons, or an app's own icon). 完成 comes back to the add page, now with that name and icon. Setup is never required. |
| 19 | Several Orbits on one home screen | Each icon is its own Orbit: its own name, icon and apps, and its own manifest (`/api/orbit-manifest?o=…`). What tells them apart is a tag in the address the icon opens (`/app/?o=…`), which is the setup itself plus the Orbit's own id, minted when the add page opens, so nothing is stored anywhere and two Orbits never share the apps changed in one (Jay 11-14: a new Orbit opened with another's apps). On Android each Orbit also lives at a path of its own, `/app/o/<id>/` (its manifest's scope, `/app/`'s files rewritten), and its address stays there: Chrome takes a page inside an installed app's scope for that app, so with one scope for all a second Orbit said 已安裝 (Jay 11-24). |
| 20 | Inside an Orbit of some apps | Only its apps: on home, in the switcher and among the tabs. 選擇這個 Orbit 裡的 App, on home and at the foot of the ⌄ sheet, changes them on this device only: an iPad's Orbit and a phone's each keep their own (Jay 12-03). Its name and icon stay as added (a phone can't change a home-screen icon). |
| 21 | A one-app Orbit | Opens straight into its app, with its ⌄ alone at the top. Its sheet shows that app alone and 在 Safari 設定新的 Orbit (Safari, the add page's setup): no other app is put in it (Jay 11-14, reversing "select more"). Its Pass sheet lists every app but opens only its own, with 在 Safari 設定新的 Orbit under them (Jay 11-24: "still show all of it so they know"); an Orbit of several's Pass sheet offers 加入 on each app it doesn't hold, put in as its 選擇這個 Orbit 裡的 App does, then opened (11-26: "only lock it for single app orbit"). Made on the add page with one tap on an app, or in setup with one app picked: its name and icon are that app's, locked. An Orbit of several keeps two apps at least. |
| 22 | An app's page in a phone's browser | Goes to Orbit's add page, opening at that app once added (rule 16). |
| 23 | The address bar | The app showing (`/sports/`, `/transit/` …) or `/` on home, never the setup (the add page alone keeps its tag). A reload comes back into the same Orbit, and so does a sign-out: the window keeps which Orbit it is (kit `wipeDevice`), only the account's own data goes. |
| 24 | Notices inside an Orbit | One Orbit is one home-screen app with one phone endpoint, shared by its apps; the Worker still keeps each app's notices apart. **Subscribed, stored and switched per app**: a record per pass and app (`push:<pass>:<app>`), each with its own list; 通知 in the account sheet has a switch per app (`<app>:all`) besides each kind, so Sports off never stops Weather. **Named and tagged**: in an Orbit of several apps every push starts with the app's name (「Sports・…」; a one-app Orbit's doesn't: the phone already says "from Weather" under the title, Jay 12-20) and carries a tag of that app (`<app>:…`), so one app's notice never replaces another's. **Tap**: opens that app as a tab in the Orbit that received it (`/app/?o=<its tag>&open=<path>`; an open Orbit takes it in place). **Once, and only its apps**: a separate app of the same app on the same pass never takes it from a live Orbit (the Orbit's subscription is kept, the notice comes once); an app not in this Orbit's list never subscribes, and one the Orbit drops is removed at the next subscribe from it. 管理頁's 測試通知 answers for each app. |

## Where each rule lives

- 2, 3, 5, 6: `launchTarget` and the fresh-launch reset in `site/app/index.html`.
- 4, 7, 12, 13: the frame host (`host`: `show`, `close`, `toClose`, `KEEP`).
- 8: the host's `full(id)` and `takeFull(id)`, which Transit reads at its start and
  on the window's `orbit-full` event.
- 9: `openSwitcher`, from the `apps` button on Transit's trip bar (`nav.mjs`).
- 10, 11: `setLive` (from the kit session's `putNow`) and the host's 15-second redraw.
- 15: `ownScroll` (suite.mjs) and `html.q-own-scroll` in `orbit.css`, phones only (overscroll-behavior on a framed root stopped Safari's wheel on a Mac); the host's `still`.
- 17: `kit/boot.js` (`framed`), the host's `raise` and `.q-suite-under`.
- 16, 22: kit `suite.mjs` `start()`: an app's page that is a home-screen window of its own (`alone`, standalone) goes to `/app/?open=`; a browser's tab (a computer's) stays on the app's address, its Orbit beside it (`deskOrbit`, the same list there and in Orbit's window). `?open=` and a notice's address open only this site's own pages (`sitePage`, `ownPage`; 11-17: any address was taken, another site's page or a script).
- 18–21: `setupPanel` and `editApps` in `site/app/index.html`; the tag, the
  manifest and the apps kept per Orbit on the device in `kit/orbit-mine.mjs`;
  the manifest served by `orbit-manifest.js`.
- 23: `addressOf` in `site/app/index.html`; a reload: `alone` in
  `suite.mjs`, and the home page sends an installed window back to `/app/`.
- 24: `enablePush`, `kindOn`, `setAppNotices` (`kit/orbit.mjs`); `handlePush`
  (`/push/subscribe` with `via: 'orbit'`, `o`, `apps`), `decorate`, `wanted`
  (`push.js`); the `push` and `notificationclick` handlers (`kit/sw.js`);
  `push-test` (`eco-admin.js`). Test: `tests/orbit-notices.test.mjs`.
## Stable and Development

Orbit Pass → General → 搶先試用 (Try early) offers 穩定版 (Stable) and what's on the shared 開發版 by
the name it was deployed with, in both languages (none given: 開發版 / Development, `kit/brand.mjs`
TRIAL): one switch for every app and Orbit's home, on every device signed in to the Pass (Jay 12-18:
"使用開發版就是套用到所有app所有裝置"). With nothing on it, the row says 目前沒有開發版 (There is currently
no dev version) and offers nothing (`sharedDev`). There is one shared 開發版 (Jay 12-26: "留一台共用"):
an experiment's branch, named for what's in it (Jay 12-21), goes on it by hand and replaces the one before. The choice is the Pass setting `devBuild` (newest wins), copied
into each device's storage (`orbit.release.apps`, every app's key while on), kept for the
account signed in there. The copy decides at once: Orbit's page reads it in its first lines
and opens the chosen build before anything else loads, so a launch loads once (12-16 it opened
on Stable, waited up to 4.5 s for the Pass, then went to 開發版 and loaded everything again).
An Orbit installed on its own keeps storage of its own, so its copy can be behind (Jay 12-18:
on in Sports, Weather alone stayed on Stable): the same first lines ask the Worker for the
switch (`/eco` op `build`, with the device's refresh token, which it leaves as it is), and
`watchRelease` waits for the answer up to 1.5 s from then. With the copy on Stable, the app is
asked for at once and its frames stay hidden until the answer is in (12-22: every launch waited
the round trip first); with the copy on 開發版, the window waits for the answer before any app is
asked for. A newer choice becomes the copy and the window goes to that build then, nothing of
the old one shown.
No answer in time: the copy decides. `devBuild` is the one setting never locked (vault.mjs and
eco.js `OPEN_SETTINGS`), so the Worker can read it; one an older kit locked is saved open once.
Each app's frame opens from the same build. The Pass is read in the background, never holding
an app; a newer choice made on another device becomes the copy and moves the window only when
it changed what it's on (another device follows on its next Pass read, at the latest its next
launch). Stable is the default. `/app/?stable=1` turns this device back to Stable until the
choice changes again. Preview changes must keep data readable by Stable. The branches share app data.

開發版 comes in numbered rounds (Jay 12-18: "name out development or serialize it"): a round is one
batch of experiments, from its first commit ahead of main until it is merged, and keeps its number
while that commit is the oldest one ahead (`deploy/round.mjs`, kept in the build's `release.json`).
Turning it on keeps the round it was turned on for (`devBuild` = `development#7`, an inner id; the
Pass row shows the name alone, Jay 12-21: the name says which). Once that round is merged, or a newer one is published, the choice does nothing:
each device goes back to Stable at its next check, and the first one to see it turns the Pass's switch
off (`endRound`), so a device signed in later never goes there and back. The next round is turned on
afresh, by choice: an experiment never reaches someone who didn't ask for it.

A branch goes on the shared 開發版 with `sh tools/push.sh --trial <branch>` (from any repo), or
Actions › **Orbit Development only** › Run workflow (the branch, and its name as `中文 / English`);
Orbit-Core's branch of that name, else main, gives 開發版's two servers too. Changes on main to
`kit/orbit-mine.mjs` or preview packaging rebuild the one on it while it's open.
The **Orbit Development only** workflow assembles disposable checkouts including fixes from
main: a repo with nothing on the branch is main as it is, and with nothing on it anywhere
nothing is published. It publishes only under `/__dev/b/development/`. The manifest Worker
keeps the build while any repo's branch (`release.json` `git`) is still ahead of main. GitHub results may be cached
for 30 minutes. A missing, merged or incomplete build sends the window to Stable when safe.
A temporary check failure leaves an offline session alone. A withdrawn or merged build clears
this device's copy: the Pass reads plain 穩定版 (no 「已回復」 note).
The release switch checks both the selected kit and the apps before navigating. The outer
window recreates its open frames. Playback stops. Editors can cancel the
`orbit-before-release` event on their window while an edit or a save is pending.

The account's settings (notices, the switch, the look) go up from any app, live or not: the
kit's write sends settings alone by `/eco` op `settings` when the app isn't the live one (newest
wins, setting by setting). Only the live session could save them before, so a switch moved in a
quiet app waited for a live one's next read, up to 2 minutes (Jay 12-18).

An app opening or coming back shows at once; its Pass read runs behind it. Notification
changes write locally first and the outgoing frame gives queued Pass and push
writes up to 1.2 seconds before handing off. Retained notification controls also
respond to storage events. Offline saves reconcile on the next connected sync.
