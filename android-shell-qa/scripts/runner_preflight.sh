#!/bin/sh
# Read-only probe. No installs/acceptance of license/download/CI dispatch.
set -eu
[ "${GITHUB_ACTIONS:-}" = true ] && [ "${DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED:-}" = 1 ] || { echo 'Stop: actual authorized public standard runner must be confirmed'; exit 1; }
[ "${RUNNER_OS:-}" = Linux ] && [ "${RUNNER_ARCH:-}" = X64 ] && [ "${ImageOS:-}" = ubuntu24 ] || { echo 'Stop: unexpected runner image/architecture'; exit 1; }
python3 -B - <<'PY'
import json,os
from pathlib import Path
p=os.environ.get('GITHUB_EVENT_PATH')
if not p or json.loads(Path(p).read_text()).get('repository',{}).get('private') is not False:
    raise SystemExit('Stop: event does not establish public repository visibility')
print('public_repository=true; standard runner confirmed externally (workflow review required)')
PY
printf 'Runner image OS=%s version=%s\n' "$ImageOS" "${ImageVersion:-unreported}"
[ "$(node -v)" = 'v24.24.0' ] && [ "$(npm -v)" = '11.21.3' ] || { echo 'Stop: wrong Node/npm pins'; exit 1; }
# Select externally verified JDK17 (runner default if valid). Do not use JRE.
java -version 2>&1 | head -3
javac -version 2>&1 | grep -E '^javac 17([.]|$)'
java -version 2>&1 | head -1 | grep -E 'version "17([.]|\")'
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
[ -n "$sdk" ] && [ -d "$sdk" ] && [ -f "$sdk/licenses/android-sdk-license" ] && [ -s "$sdk/licenses/android-sdk-license" ] || { echo 'Stop: SDK/license evidence missing'; exit 1; }
platform="$sdk/platforms/android-36"
build="$sdk/build-tools/35.0.0"
[ -f "$platform/android.jar" ] && [ -f "$platform/source.properties" ] && [ -f "$build/source.properties" ] || { echo 'Stop: exact SDK packages absent'; exit 1; }
grep -E '^Pkg.Revision[[:space:]]*=[[:space:]]*2$' "$platform/source.properties"
grep -E '^Pkg.Revision[[:space:]]*=[[:space:]]*35\.0\.0$' "$build/source.properties"
for f in android.jar source.properties; do printf 'platform/%s ' "$f"; sha256sum "$platform/$f" | cut -d' ' -f1; done
for f in aapt2 apksigner zipalign source.properties lib/apksigner.jar; do [ -f "$build/$f" ] || exit 1; printf 'build-tools/%s ' "$f";sha256sum "$build/$f" | cut -d' ' -f1;done
"$build/aapt2" version
"$build/apksigner" version
printf 'KVM available='; if [ -e /dev/kvm ]; then echo yes;else echo no;fi
printf 'PREFLIGHT_OK (no Android compile/device acceptance)\n'
