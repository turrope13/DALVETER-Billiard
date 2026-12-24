#!/bin/sh
set -eu
[ "$#" -eq 2 ] || { echo 'Usage: prepare_web_source.sh exact-C16-git new-web-dir' >&2; exit 1; }
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
repo=$(CDPATH= cd -- "$1" && pwd)
base=39bb95c33d394ddff0a65fd8ccd5d40f6e3d6a71
[ "$(GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git -c core.fsmonitor=false -C "$repo" rev-parse --verify HEAD)" = "$base" ] || { echo 'Wrong C16 commit' >&2; exit 1; }
# Only committed tree bytes are consumed; avoid git status invoking local fsmonitor/filter hooks.
mkdir -- "$2"
out=$(CDPATH= cd -- "$2" && pwd)
# Git archive contains only approved named paths of the exact reviewed commit.
GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git -c core.fsmonitor=false -C "$repo" archive "$base" src public scripts/build-sw.mjs scripts/qa-browser/smoke_browser.py scripts/qa-browser/recover_browser.py .nvmrc index.html package.json package-lock.json tsconfig.json vite.config.ts | tar -xf - -C "$out"
(cd "$out"; patch --fuzz=0 -p1 < "$here/native-web-mode.patch"; sha256sum -c "$here/web-source.sha256")
