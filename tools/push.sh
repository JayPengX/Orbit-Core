#!/bin/sh
# The one way to push, from any Orbit repo: sh ../Orbit-Core/tools/push.sh
# (in Orbit-Core: sh tools/push.sh). A deploy that goes red mails Jay ("I
# don't like receiving those"), so main gets nothing that would fail what
# its deploy runs:
#   - the repo's tests, against the kit as the deploy sees it (Orbit-Core's
#     main: a clean Orbit-Core checkout beside it is fast-forwarded first);
#   - a name used that nothing defines (tools/undef.mjs, 2 s: it went live twice, 12-29);
#   - Orbit Class: its Vite build too;
#   - the app's showcase tour and in-app guide, walked (below).
# Nothing more (Jay 2026-11-15: "I want fast pushing that things go live as
# fast as it could": every app's tests on a kit change and the layout check
# made a push 15 minutes and caught nothing; run them by hand when wanted,
# tools/test-apps.mjs, tools/layout-check.mjs).
# The tree is rebased onto origin/main first; then `git push origin HEAD:main`.
#
# `--trial <branch>`: the same, onto that branch (named for what's in it, RULEBOOK §1; made from
# main if new) in place of main: rebased onto it, tested, `git push origin HEAD:<branch>`, the
# checkout left on that branch, and the branch put on the shared 開發版 (development.yml, which
# merges main in and replaces whatever was there; with `gh`, else said how). Nothing reaches main.
repo=$(git rev-parse --show-toplevel) || exit 1
name=$(basename "$repo")
core=$(cd "$(dirname "$0")/.." && pwd)
log=$(mktemp)
no() { [ -s "$log" ] && grep -E '^not ok|FAIL|Error|error' "$log" | grep -vE '^(ok|# Subtest)' | head -12 >&2; echo "push: $1, nothing pushed." >&2; rm -f "$log"; exit 1; }
base=main
if [ "${1:-}" = --trial ]; then
  base=${2:-}
  case "$base" in ''|main|*[!a-z0-9./-]*|*..*|/*|*/|*/*/*) no "'$base' isn't a branch name Orbit takes (a-z 0-9 . - and one /)" ;; esac
fi
# (A new trial branch starts from main.)
fetchbase() {
  if [ "$base" != main ] && ! git -C "$1" ls-remote --exit-code --heads origin "$base" >/dev/null 2>&1; then
    git -C "$1" fetch -q origin "+refs/heads/main:refs/remotes/origin/$base"
  else
    git -C "$1" fetch -q origin "+refs/heads/$base:refs/remotes/origin/$base"
  fi
}

fetchbase "$repo" || no "fetch failed"
git -C "$repo" merge-base --is-ancestor "origin/$base" HEAD || git -C "$repo" rebase -q "origin/$base" || no "rebase onto origin/$base stopped (resolve it, then run this again)"

# (The kit beside an app as its deploy sees it: main's for main. For the trial, the trial's, if
# that's where Orbit-Core's checkout stands.)
if [ "$name" != Orbit-Core ] && [ -z "$(git -C "$core" status --porcelain)" ] && { [ "$base" = main ] || [ "$(git -C "$core" branch --show-current)" = "$base" ]; }; then
  fetchbase "$core" 2>/dev/null && git -C "$core" merge -q --ff-only "origin/$base" >/dev/null 2>&1
fi

cd "$repo" || exit 1
npm test >"$log" 2>&1 || no "npm test failed"
node "$core/tools/undef.mjs" "$repo" >"$log" 2>&1 || no "a name nothing defines"
if [ "$name" = Orbit-Class ]; then npm run build >"$log" 2>&1 || no "the build failed"; fi

# The app's showcase tour and its own guide (kit coach.mjs, 帶我走一遍) walked on the
# app as it is now, on the demo's recorded answers, nothing from the network
# (Orbit-Showcase scripts/demo/check.mjs, about 30 s; Jay 12-14: the demo broke by an
# app change and the guide was never checked). A kit push that changes a guide, or a
# showcase push that changes a tour: every app's (Class on its own push: its build).
show="$repo/../Orbit-Showcase/scripts/demo/check.mjs"
walked() { node "$show" "$1" >"$log" 2>&1 || { cat "$log" >&2; no "$1: a step of its showcase tour or its guide is gone"; }; }
if [ -f "$show" ]; then
  every="Orbit-Sports Orbit-Transit Orbit-Weather Orbit-Money Orbit-News Orbit-Words Orbit-Beats Orbit-Securities Orbit-Law"
  case "$name" in
    Orbit-Core) git diff --quiet "origin/$base" HEAD -- kit/coach.mjs || for a in $every; do walked "$a"; done ;;
    Orbit-Showcase) git diff --quiet "origin/$base" HEAD -- public/lib/demos.mjs scripts/demo public/demo/_demo/shim.js || for a in $every; do walked "$a"; done ;;
    *) walked "$name" ;;
  esac
fi

# (Another push may land meanwhile: then the tree is rebased onto it and
# its tests run again.)
# Pushed: the checkout left on main, at what was pushed, tracking origin/main.
# A cloud session starts on a branch of its own (claude/…) that nothing ever
# pushes to (main only), and its stop hook counted every shipped commit as
# "unpushed" against that branch's copy on GitHub (Jay 2026-11-20: "how could
# we ever remove those hooks"). On main it compares with origin/main: equal.
# The same commit, so the files and anything not yet committed stay as they are.
# (--trial: left on the trial branch, tracking it, the same way.)
onmain() {
  [ "$(git -C "$repo" branch --show-current)" = "$base" ] && return
  git -C "$repo" checkout -q -B "$base" HEAD && git -C "$repo" branch -q --set-upstream-to="origin/$base" "$base" 2>/dev/null
  echo "push: now on $base (it was $(git -C "$repo" rev-parse --abbrev-ref '@{-1}' 2>/dev/null))." >&2
}
# The shared 開發版 (development.yml: every repo's branch of this name over main, under /__dev/)
# is built when asked; asked here after a trial push.
built() {
  [ "$base" = main ] && return
  if command -v gh >/dev/null 2>&1 && gh api -X POST repos/JayPengX/Orbit-Core/actions/workflows/development.yml/dispatches -f ref=main -f "inputs[branch]=$base" >/dev/null 2>&1; then
    echo "push: $base is going up on the shared 開發版 (development.yml)." >&2
  else
    echo "push: put it on the shared 開發版: Actions › Orbit Development only › Run workflow, branch $base." >&2
  fi
}
# 大學選系 (Apply) has no deploy of its own: put live at once by Orbit-Core's apply-site.yml, started
# here (without `gh`, the proxy starts it within 10 minutes).
applied() {
  [ "$name" = Apply ] && [ "$base" = main ] || return
  if command -v gh >/dev/null 2>&1 && gh api -X POST repos/JayPengX/Orbit-Core/actions/workflows/apply-site.yml/dispatches -f ref=main >/dev/null 2>&1; then
    echo "push: going live at /apply/ now, about a minute (apply-site.yml)." >&2
  else
    echo "push: live at /apply/ within 10 minutes." >&2
  fi
}
for try in 1 2 3; do
  git push -q origin "HEAD:$base" 2>"$log" && { rm -f "$log"; onmain; echo "push: pushed to $base." >&2; built; applied; exit 0; }
  grep -qE 'rejected|fetch first|non-fast-forward' "$log" || { cat "$log" >&2; no "the push failed"; }
  echo "push: $base moved meanwhile; rebasing and testing again…" >&2
  fetchbase "$repo" || no "fetch failed"
  git -C "$repo" merge-base --is-ancestor "origin/$base" HEAD || git -C "$repo" rebase -q "origin/$base" || no "rebase onto origin/$base stopped (resolve it, then run this again)"
  npm test >"$log" 2>&1 || no "npm test failed after the rebase"
done
no "$base kept moving"
