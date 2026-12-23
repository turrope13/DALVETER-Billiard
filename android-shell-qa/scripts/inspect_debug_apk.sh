#!/bin/sh
# Actual APK only, after assembleDebug. No uploading/installing/signing.
set -eu
[ "$#" -eq 1 ] || { echo 'Usage: inspect_debug_apk.sh actual-debug.apk'; exit 1; }
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
apk=$1
[ -f "$apk" ] && [ ! -L "$apk" ] || exit 1
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
build="$sdk/build-tools/35.0.0"
printf 'APK bytes='; wc -c < "$apk"
printf 'APK SHA256='; sha256sum "$apk" | cut -d' ' -f1
"$build/apksigner" verify --verbose --print-certs "$apk"
"$build/zipalign" -c 4 "$apk"
"$build/aapt2" dump badging "$apk"
# apkanalyzer installed by the verified runner (do not download a substitute).
analyzer=$(command -v apkanalyzer || true)
if [ -z "$analyzer" ]; then
    for p in "$sdk"/cmdline-tools/latest/bin/apkanalyzer "$sdk"/cmdline-tools/12.0/bin/apkanalyzer; do
      if [ -x "$p" ]; then analyzer=$p;break;fi
    done
fi
[ -n "$analyzer" ] && [ -x "$analyzer" ] || { echo 'Stop: apkanalyzer missing'; exit 1; }
manifest=$(mktemp)
trap 'rm -f -- "$manifest"' EXIT HUP INT TERM
"$analyzer" manifest print "$apk" > "$manifest"
python3 -B "$here/scripts/verify_merged_manifest.py" "$manifest"
python3 -B - "$apk" <<'PYCODE'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    libs=[n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so')]
    print('native libraries:',libs)
    if libs: raise ValueError('Unexpected packaged native libraries')
print('MANIFEST_AND_NATIVE_LIB_GATE_PASS')
PYCODE
python3 -B "$here/scripts/verify_apk_assets.py" --apk "$apk" --receipt "$here/.verified-native-web/receipt.json"
printf 'DEBUG_APK_ASSET_INSPECTION_ONLY; Android install and runtime acceptance NOT_RUN\n'
