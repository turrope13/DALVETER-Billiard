#!/bin/sh
# Caller must obtain the tiny official 8.14.9 wrapper JAR separately from a
# reviewed source. No remote downloads, no local install, no credential use.
set -eu
[ "$#" -eq 1 ] || { echo 'Usage: install_verified_wrapper.sh reviewed-gradle-wrapper.jar' >&2; exit 1; }
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
[ -f "$1" ] && [ ! -L "$1" ] || exit 1
expected=ad16bca46cb71bb5887c546860d93992aeee35c1fdaf4a242b0a612375d937e0
printf '%s  %s\n' "$expected" "$1" | sha256sum -c -
dest="$here/android/gradle/wrapper/gradle-wrapper.jar"
[ ! -e "$dest" ] && [ ! -L "$dest" ] || { echo 'Existing wrapper JAR; no overwrite' >&2; exit 1; }
(umask 077; set -C; cat "$1" > "$dest")
printf '%s  %s\n' "$expected" "$dest" | sha256sum -c -
