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
python3 -B - "$manifest" "$apk" <<'PY'
import sys,xml.etree.ElementTree as ET,zipfile
A='{http://schemas.android.com/apk/res/android}'
r=ET.parse(sys.argv[1]).getroot()
perms=[p.get(A+'name') for p in r if p.tag.startswith('uses-permission')]
a=r.find('application'); exported=[(p.tag,p.get(A+'name')) for p in a if p.tag in ('activity','activity-alias','service','receiver','provider') and p.get(A+'exported')=='true']
components=[(p.tag,p.get(A+'name'),p.get(A+'exported')) for p in a if p.tag in ('activity','activity-alias','service','receiver','provider')]
print('manifest package:',r.get('package'),'debuggable:',a.get(A+'debuggable'),'permissions:',perms,'exported:',exported,'components:',components)
print('manifest permission declarations:',[(p.tag,p.get(A+'name'),p.get(A+'protectionLevel')) for p in r if p.tag in ('permission','permission-group','permission-tree')])
print('manifest uses-permission attributes:',[(p.tag,{key.removeprefix(A):value for key,value in p.attrib.items()}) for p in r if p.tag.startswith('uses-permission')])
print('manifest application fields:',{key.removeprefix(A):a.get(key) for key in (A+'debuggable',A+'allowBackup',A+'usesCleartextTraffic',A+'enableOnBackInvokedCallback',A+'fullBackupContent')})
print('manifest component fields:',[(p.tag,{key.removeprefix(A):p.get(key) for key in (A+'name',A+'exported',A+'permission',A+'readPermission',A+'writePermission',A+'authorities') if p.get(key) is not None}) for p in a if p.tag in ('activity','activity-alias','service','receiver','provider')])
assert r.get('package')=='ru.dalveter.billiard.qa' and a.get(A+'debuggable')=='true'
assert not perms and a.get(A+'allowBackup')=='false' and a.get(A+'usesCleartextTraffic')=='false'
assert exported==[('activity','ru.dalveter.billiard.qa.MainActivity')]
# Any new native component is a review gate, never silently accepted.
assert len(components)==1
with zipfile.ZipFile(sys.argv[2]) as z:
    libs=[n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so')]
    print('native libraries:',libs)
    assert not libs
print('MANIFEST_AND_NATIVE_LIB_GATE_PASS')
PY
python3 -B "$here/scripts/verify_apk_assets.py" --apk "$apk" --receipt "$here/.verified-native-web/receipt.json"
printf 'DEBUG_APK_ASSET_INSPECTION_ONLY; Android install and runtime acceptance NOT_RUN\n'
