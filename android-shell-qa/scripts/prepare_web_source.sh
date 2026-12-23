#!/bin/sh
set -eu
[ "$#" -eq 2 ] || { echo 'Usage: prepare_web_source.sh exact-C9-git new-web-dir' >&2; exit 1; }
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
repo=$(CDPATH= cd -- "$1" && pwd)
base=4dac3d7e499655ab66a963b2f2e8fc50af32a95a
[ "$(git -C "$repo" rev-parse HEAD)" = "$base" ] || { echo 'Wrong C9 commit' >&2; exit 1; }
[ -z "$(git -C "$repo" status --porcelain --untracked-files=no)" ] || { echo 'Tracked source is dirty' >&2; exit 1; }
mkdir -- "$2"
out=$(CDPATH= cd -- "$2" && pwd)
# Git archive contains only approved named paths of the exact reviewed commit.
git -C "$repo" archive "$base" src public scripts/build-sw.mjs scripts/qa-browser/smoke_browser.py scripts/qa-browser/recover_browser.py .nvmrc index.html package.json package-lock.json tsconfig.json vite.config.ts | tar -xf - -C "$out"
(cd "$out"; patch -p1 < "$here/native-web-mode.patch"; sha256sum -c "$here/web-source.sha256")
