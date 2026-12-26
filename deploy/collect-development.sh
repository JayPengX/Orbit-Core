#!/bin/sh
# Assemble only in disposable CI checkouts. Carry main's fixes into the
# round on trial without updating either ref (the branch deployed by hand). A repo whose
# branch is missing or holds nothing beyond main is main as it is; one that
# holds more is main with the branch merged in (a conflict stops publication).
# Writes $dest/.ahead when at least one repo has something to try: a line for each such repo, the time
# of its oldest commit not on main (deploy/round.mjs numbers the round by the oldest of them).
set -eu
branch=$1
dest=$2
case "$branch" in ''|main|*[!a-z0-9./-]*|*..*|/*|*/|*/*/*) exit 1 ;; esac
mkdir "$dest"
for app in Core Beats Class Law Money News Securities Sports Transit Weather Words; do
  repo="Orbit-$app"
  url="https://github.com/JayPengX/$repo.git"
  ref=main
  git ls-remote --exit-code --heads "$url" "$branch" >/dev/null 2>&1 && ref=$branch
  # (Whole clones: a partial one fetched blobs as it went and failed when a branch was rewritten
  # meanwhile, "not our ref", 12-22.)
  git clone -q --branch "$ref" "$url" "$dest/$repo"
  (
    cd "$dest/$repo"
    base=origin/main
    [ "$app" = Core ] && base=$GITHUB_SHA
    if [ "$ref" = main ] || git merge-base --is-ancestor HEAD "$base"; then
      git checkout -q --detach "$base"
      echo "$repo: main"
      exit 0
    fi
    git -c user.email=ci@localhost -c user.name=Orbit merge -q --no-commit --no-ff "$base"
    git diff --cached --check
    echo "$repo: $branch"
    git log --format=%ct "$base..HEAD" | sort -n | head -1 >> "../.ahead"
  )
done
