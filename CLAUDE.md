# Orbit

Jay's family of home-screen web apps for Taiwan, one Orbit Pass across all of them:
Sports, Transit, Weather, Class, Money, News, Words, Beats, Law and Securities
(play money), each at `orbit.jaypengx.com/<slug>/`, plus Jay's homepage and
Showcase. This repo, Orbit-Core, holds the shared kit (`kit/`), the Cloudflare
Workers (the proxy, the Pass, notices, the bill's guard), the data builders,
the tools and the family's docs. Every repo is checked out side by side
(`../Orbit-Sports`, …); each app loads the kit from this repo's site.

## Read this, then only what the task needs

| When | Read |
| --- | --- |
| Every task | this file, `docs/RULEBOOK.md` (every family rule) and `docs/WORKFLOW.md` (the steps, ask to screenshots) |
| Working in an app | that repo's `MAP.md` (its rules, its code, run and test) |
| A visible change | `docs/DESIGN.md`, and `MAP.md` §3.3 (the kit's components) |
| The kit, a Worker, a route, data or sync | `MAP.md` (this repo's: §3 kit, §4 routes, §5 data, §10 deploy) |
| A refactor or removal | the repo's `FEATURES.md` (every feature; its test fails when one goes) |
| Orbit, the all-in-one app (`/app/`) | `docs/ORBIT.md` (what the person sees in every case) |
| A person's data: sync, the Pass, what Orbit can read | `docs/PRIVACY.md` |
| A tool (screenshots, preview, speed) | `tools/README.md` |
| A new workspace or agent, or what lives outside git | `HANDOFF.md` |

Each fact has one home: family rules in `docs/RULEBOOK.md`, the steps of a
task in `docs/WORKFLOW.md`, an app's rules in its `MAP.md`, the architecture
in this repo's `MAP.md`, the look in `docs/DESIGN.md`. Elsewhere, link; never copy. A repo's `README.md` is its
public front page. Notes, reports and screenshots for Jay live in the
project's shared folder, never in a repo; nothing there is needed to build
or run Orbit.

## Every session

- **Look before you write:** `node tools/kit-find.mjs <word…>` (the kit's
  exports and CSS classes; `--apps` finds copies). Anything two apps use goes
  into `kit/`, never a second copy. A new kit export is read with a fallback
  (`kitUI.newThing?.(…)`) for its first week only: phones may run an older kit.
  No legacy forwards or back-compat (RULEBOOK §1).
- **Push** with `sh ../Orbit-Core/tools/push.sh` (here `sh tools/push.sh`):
  `main` only, never a branch or a PR (experiments: a branch named for what's in it, `sh tools/push.sh --trial <branch>` puts it on the shared 開發版, RULEBOOK §1). It rebases, runs what the deploy runs
  and pushes only if they pass (a couple of minutes: fast, Jay 11-15).
  A kit change is one push here (`pages.yml`); Workers deploy from `main`
  (`deploy.yml`).
- **Same push:** the `MAP.md` your change made wrong (an architecture change:
  this repo's `MAP.md`, or `npm test` fails), a `FEATURES.md` line for a new
  feature, a rule Jay set or changed in `docs/RULEBOOK.md` or the app's `MAP.md`.
- **See it:** `node tools/preview.mjs <app> --live --width 375` (real data
  through the dev door); for a visible change
  `node tools/shots.mjs <app> --before main` (320/390, light/dark, a phone on
  its side, tablet, computer, a diff against what's live).
- Brand, icons, share cards: `kit/brand.mjs`, then `node brand/generate.mjs`.

## Privacy: never put the owner's real personal information in this repo

This repository is public. Never write the owner's real personal information into code, tests, fixtures, recordings, comments, docs, commit messages or branch names. That covers real names tied to private details, email addresses (personal, school or iCloud), phone numbers, student IDs, the owner's school, home or any address, home or school coordinates, commute routes and times, daily schedules, account handles and usernames, and photos.

- Use obviously fake example data instead: places such as 示範國中, 示範公園 or 示範高中, made-up coordinates, `example.com` / `example-school.edu.tw` addresses, and invented times.
- Never turn a real trip, a real screenshot, a real log or a real bug report from the owner into a fixture without replacing every personal detail first.
- Commit only as `JayPengX <JayPengX@users.noreply.github.com>` (or the public address the owner sets on GitHub). Never commit with a personal, school or iCloud email address.
- Call the proxy at `api.jaypengx.com` (or the on-domain `/api` path), never a `*.workers.dev` address.
- Before committing, search your diff for anything that could identify the owner, and remove it.
