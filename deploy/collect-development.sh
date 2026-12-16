#!/bin/sh
# Assemble only in disposable CI checkouts. Carry main fixes into a preview
# without updating either ref. Core owns the shared release controls. App conflicts stop publication.
set -eu
branch=$1
dest=$2
case "$branch" in design/orbit-ui|demo/orbit-adaptive) ;; *) exit 1 ;; esac
mkdir "$dest"
for app in Core Beats Class Law Money News Securities Sports Transit Weather Words; do
  repo="Orbit-$app"
  git clone -q --filter=blob:none --branch "$branch" "https://github.com/JayPengX/$repo.git" "$dest/$repo"
  (
    cd "$dest/$repo"
    base=origin/main
    set --
    if [ "$app" = Core ]; then
      base=$GITHUB_SHA
      # Both early prototypes added their own Pass switch. Keep main's
      # implementation for overlapping changes and retain the design edits.
      set -- -Xtheirs
    fi
    if git merge-base --is-ancestor HEAD "$base"; then echo "$repo: already merged"; exit 1; fi
    git -c user.email=ci@localhost -c user.name=Orbit merge -q --no-commit --no-ff "$@" "$base"
    git diff --cached --check
  )
done
