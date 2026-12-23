#!/bin/sh
set -eu
[ "$#" -eq 1 ] || { echo 'Usage: build_native_web.sh prepared-web-dir (dependencies preinstalled from verified npm lock)' >&2; exit 1; }
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
web=$(CDPATH= cd -- "$1" && pwd)
[ "$(node -v)" = 'v24.24.0' ] && [ "$(npm -v)" = '11.21.3' ] || { echo 'Wrong pinned Node/npm' >&2; exit 1; }
[ ! -e "$web/dist-android" ] && [ ! -L "$web/dist-android" ] || { echo 'Use a fresh output directory to avoid stale assets' >&2; exit 1; }
PYTHONDONTWRITEBYTECODE=1 python3 -B - "$here" "$web" <<'PY'
import sys
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[1])/'scripts'))
from stage_native_assets import verify_web_sources
verify_web_sources(Path(sys.argv[2]))
PY
cd "$web"
# Do not install packages or accept an injected VITE_* environment or remote URL.
env -i PATH="$PATH" HOME="$HOME" CI=true TZ=UTC LC_ALL=C node node_modules/vite/bin/vite.js build --mode android --outDir dist-android
node scripts/build-sw.mjs dist-android
