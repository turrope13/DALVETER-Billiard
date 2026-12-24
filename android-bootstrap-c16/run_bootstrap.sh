#!/bin/bash
# Called only from reviewed public standard-runner workflow.
# Private ephemeral logs; no raw output copied to the CI stream.
set -euo pipefail
# Drop a caller-supplied public descriptor before launching any child.
exec 3>&-
umask 077
[[ $# == 2 && ${GITHUB_ACTIONS:-} = true && ${DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED:-} = 1 ]] || { echo 'BOOTSTRAP_BLOCKED_UNAUTHORIZED'; exit 1; }
[[ ${GITHUB_REPOSITORY:-} = turrope13/DALVETER-Billiard && ${GITHUB_REF:-} = refs/heads/petro/android-current-c16-compile-only ]] || { echo 'BOOTSTRAP_BLOCKED_SCOPE'; exit 1; }
candidate=$(realpath -- "$1" 2>/dev/null) || { echo 'BOOTSTRAP_BLOCKED_MISSING_INPUT'; exit 1; }
c16=$(realpath -- "$2" 2>/dev/null) || { echo 'BOOTSTRAP_BLOCKED_MISSING_INPUT'; exit 1; }
shell="$candidate/android-shell-qa"
gate="$candidate/android-bootstrap-c16"
legacy="$candidate/android-bootstrap-c13"
[[ -d ${RUNNER_TEMP:-} && -d $shell && -d $gate && -d $legacy ]] || { echo 'BOOTSTRAP_BLOCKED_MISSING_INPUT'; exit 1; }
work=$(mktemp -d "$RUNNER_TEMP/billiard-current-c16-compile.XXXXXX" 2>/dev/null) || { echo 'BOOTSTRAP_BLOCKED_PRIVATE_WORKDIR'; exit 1; }
# Compile-only. Keep graph and raw diagnostics private even if projection inputs
# exist. Never give descendants a public stdout descriptor. Disable parent
# errexit only around the standalone child, which restores it internally.
set +e
(
set -euo pipefail
stage() { printf '%s\n' "$1" > "$work/stage"; }
stage CONTROL_SOURCE
(cd "$gate"; sha256sum -c CONTROL_SHA256SUMS)
# Reuse the unchanged independently reviewed C13 SDK and manifest policy.
# Neither graph helper nor old controller is invoked. All checks private.
printf '%s  %s\n' f5150ef55b1abdc093bd120bc894b305b77a509c03cb22768877cb17116bc5d5 "$legacy/CONTROL_SHA256SUMS" | sha256sum -c -
(cd "$legacy"; sha256sum -c CONTROL_SHA256SUMS)
printf '%s  %s\n' e63a8bcb8299b00bea4c889ddb33189f45e8aae31c7dccbb4f5468a0e41d0622 "$legacy/SDK_SELECTED_SHA256SUMS" | sha256sum -c -
printf '%s  %s\n' 0a017a0e146558bc5bdb2351f6be0152b54f9b3cce4e166950f42da2d7623fe5 "$legacy/verify_test_manifest.py" | sha256sum -c -
# Exact SHA and pinned source inventories; avoid git status invoking local
# fsmonitor/filter hooks. The workflow performs fresh pinned checkouts.
[[ ${GITHUB_SHA:-} =~ ^[0-9a-f]{40}$ && $(GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git -c core.fsmonitor=false -C "$candidate" rev-parse --verify HEAD) = "$GITHUB_SHA" ]]
stage SOURCE_INVENTORY
printf '%s  %s\n' cce5eadafe1098dd169b867d0afec89e46ecca1337dd048580fb0c7c6136d7bd "$shell/SOURCE_SHA256SUMS" | sha256sum -c -
printf '%s  %s\n' 79ee4bba6afac8bf42e4b9a5eafc27d5f48d5277d1cd47626092f4a1db1e7ed8 "$shell/BASE_SOURCE_SHA256SUMS" | sha256sum -c -
(cd "$shell"; sha256sum -c SOURCE_SHA256SUMS)
stage C16_IDENTITY
[[ $(GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git -c core.fsmonitor=false -C "$c16" rev-parse --verify HEAD) = 39bb95c33d394ddff0a65fd8ccd5d40f6e3d6a71 ]]
stage TOOLCHAIN_ENV
[[ -n ${JAVA_HOME_17_X64:-} && -n ${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}} ]]
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
# The exact official runner image installer stores pinned cmdline-tools12.0
# under "latest". This is an exact image-layout name, NOT version selection.
# No alternate path, symlink relocation, update, SDK download or fallback.
stage SDK_LAYOUT
analyzer="$sdk/cmdline-tools/latest/bin/apkanalyzer"
[[ -d $sdk/cmdline-tools/latest && ! -L $sdk/cmdline-tools/latest ]]
[[ -x $analyzer && -f $analyzer && ! -L $analyzer && -f $sdk/cmdline-tools/latest/source.properties && ! -L $sdk/cmdline-tools/latest/source.properties ]]
grep -E '^Pkg.Revision[[:space:]]*=[[:space:]]*12\.0$' "$sdk/cmdline-tools/latest/source.properties" >/dev/null
# Retain all 73 independently verified official file bytes; change only the
# 66 cmdline-tools location paths to match this exact image. No hash relaxation.
stage SDK_SELECTED_BYTES
(cd "$sdk"; sha256sum -c "$legacy/SDK_SELECTED_SHA256SUMS")
stage ANALYZER_PATH
nodebin=$(dirname "$(command -v node)")
mkdir "$work/home" "$work/gradle" "$work/android-home" "$work/npm"
# No token/credential, proxy or other arbitrary runner variables passed to
# source/build tasks. Keep only the minimal reviewed toolchain and local paths.
clean=(env -i "HOME=$work/home" "PATH=$sdk/cmdline-tools/latest/bin:$JAVA_HOME_17_X64/bin:$nodebin:/usr/bin:/bin:/usr/sbin:/sbin"
       "JAVA_HOME=$JAVA_HOME_17_X64" "ANDROID_HOME=$sdk" "ANDROID_SDK_ROOT=$sdk"
       "ANDROID_USER_HOME=$work/android-home" "GRADLE_USER_HOME=$work/gradle"
       "npm_config_cache=$work/npm" CI=true TZ=UTC LC_ALL=C PYTHONDONTWRITEBYTECODE=1)
[[ $("${clean[@]}" sh -c 'command -v apkanalyzer') = "$analyzer" ]]
stage RUNNER_PREFLIGHT
# Read actual event visibility privately; this is the only program given event path.
"${clean[@]}" "GITHUB_ACTIONS=true" "DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED=1" \
 "RUNNER_OS=$RUNNER_OS" "RUNNER_ARCH=$RUNNER_ARCH" "ImageOS=$ImageOS" \
 "ImageVersion=${ImageVersion:-unreported}" "GITHUB_EVENT_PATH=$GITHUB_EVENT_PATH" "$shell/scripts/runner_preflight.sh"

stage WEB_AND_HOST
cd "$shell"
"${clean[@]}" scripts/prepare_web_source.sh "$c16" web-work
(cd web-work; "${clean[@]}" npm ci --ignore-scripts --no-audit --no-fund)
"${clean[@]}" scripts/build_native_web.sh web-work
(cd web-work; "${clean[@]}" node node_modules/vite/bin/vite.js build --mode production --outDir dist-pwa; "${clean[@]}" node scripts/build-sw.mjs dist-pwa)
"${clean[@]}" python3 -B scripts/test_merged_manifest.py
"${clean[@]}" python3 -B scripts/test_shell_host.py
(cd "$gate"; "${clean[@]}" python3 -B -m unittest discover -s .)
(cd "$legacy"; "${clean[@]}" python3 -B -m unittest -q test_test_manifest)
"${clean[@]}" node scripts/check_c16_worker_fixture.mjs web-work/dist-android
"${clean[@]}" python3 -B scripts/stage_native_assets.py --web web-work --out .verified-native-web
classes="$work/route-classes"
mkdir "$classes"
"${clean[@]}" java scripts/SourceCompile.java -d "$classes" android/app/src/main/java/ru/dalveter/billiard/qa/LocalRoute.java \
 .verified-native-web/java/ru/dalveter/billiard/qa/VerifiedAssets.java scripts/RouteProbe.java
"${clean[@]}" java -cp "$classes" ru.dalveter.billiard.qa.RouteProbe

stage WRAPPER
jar="$work/gradle-8.14.9-wrapper.jar"
"${clean[@]}" curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-redirs 2 --max-time 60 --output "$jar" \
 https://raw.githubusercontent.com/gradle/gradle/v8.14.9/gradle/wrapper/gradle-wrapper.jar
printf '%s  %s\n' ad16bca46cb71bb5887c546860d93992aeee35c1fdaf4a242b0a612375d937e0 "$jar" | sha256sum -c -
"${clean[@]}" scripts/install_verified_wrapper.sh "$jar"

stage TOFU_COMPILE
# First resolution only. These locks/hashes are untrusted TOFU; no
# reviewed-deps.sha256 generation, offline run, connected test or installation.
"${clean[@]}" DALVETER_BOOTSTRAP_DEPENDENCIES=1 android/gradlew --no-daemon --console=plain -Pandroid.builder.sdkDownload=false \
 --write-locks --write-verification-metadata sha256 :app:checkDebugAarMetadata :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
meta=android/gradle/verification-metadata.xml
lock=android/app/gradle.lockfile
[[ -f $meta && ! -L $meta && -s $meta && -f $lock && ! -L $lock && -s $lock && ! -e android/reviewed-deps.sha256 ]]
meta_before=$(sha256sum "$meta" | cut -d' ' -f1)
lock_before=$(sha256sum "$lock" | cut -d' ' -f1)

stage DEPENDENCY_INSIGHT
for config in debugRuntimeClasspath debugAndroidTestRuntimeClasspath; do
  "${clean[@]}" DALVETER_BOOTSTRAP_DEPENDENCIES=1 android/gradlew --no-daemon --console=plain -Pandroid.builder.sdkDownload=false \
   :app:dependencyInsight --configuration "$config" --dependency androidx.profileinstaller:profileinstaller > "$work/insight-$config.log" 2>&1
  grep -E '^No dependencies matching given input were found in .*'"$config" "$work/insight-$config.log" >/dev/null
done
[[ $(sha256sum "$meta" | cut -d' ' -f1) = "$meta_before" && $(sha256sum "$lock" | cut -d' ' -f1) = "$lock_before" ]]

stage PACKAGED_APP_TEST
"${clean[@]}" python3 -B scripts/stage_native_assets.py --web web-work --out .verified-native-web --verify-only
(cd "$shell"; sha256sum -c SOURCE_SHA256SUMS)
app=android/app/build/outputs/apk/debug/app-debug.apk
testapk=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
[[ -f $app && ! -L $app && -f $testapk && ! -L $testapk ]]
"${clean[@]}" scripts/inspect_debug_apk.sh "$app"
signer="$sdk/build-tools/35.0.0/apksigner"
"${clean[@]}" "$signer" verify --verbose --print-certs "$app" > "$work/app-cert.txt"
"${clean[@]}" "$signer" verify --verbose --print-certs "$testapk" > "$work/test-cert.txt"
app_cert=$(grep -m1 'certificate SHA-256 digest:' "$work/app-cert.txt" | awk '{print $NF}')
test_cert=$(grep -m1 'certificate SHA-256 digest:' "$work/test-cert.txt" | awk '{print $NF}')
[[ $app_cert =~ ^[0-9a-f]{64}$ && $test_cert = "$app_cert" ]]
"${clean[@]}" "$sdk/build-tools/35.0.0/zipalign" -c 4 "$testapk"
stage TEST_MANIFEST
"${clean[@]}" "$analyzer" manifest print "$testapk" > "$work/test-manifest.xml"
"${clean[@]}" python3 -B "$legacy/verify_test_manifest.py" "$work/test-manifest.xml"
# Exact current C16 test-only worker probe must really be packaged. No APK
# content is emitted; duplicate entries and unexpected native libraries block.
"${clean[@]}" python3 -B - "$testapk" android/app/src/androidTest/assets/runtime-probe.js <<'PYCODE'
import sys,zipfile,pathlib
with zipfile.ZipFile(sys.argv[1]) as z:
    files=z.namelist()
    if len(files)!=len(set(files)) or any(n.startswith('lib/') and n.endswith('.so') for n in files):
        raise SystemExit('TEST_APK_ASSET_BLOCKED')
    if z.read('assets/runtime-probe.js') != pathlib.Path(sys.argv[2]).read_bytes():
        raise SystemExit('TEST_APK_ASSET_BLOCKED')
PYCODE
appsha=$(sha256sum "$app" | cut -d' ' -f1)
testsha=$(sha256sum "$testapk" | cut -d' ' -f1)
# No graph/lock values, hashes, raw logs or manifest printed or uploaded.
# Prevent arbitrary child-supplied receipt text in the parent. Last stage only.
(cd "$gate"; sha256sum -c CONTROL_SHA256SUMS)
printf '%s  %s\n' f5150ef55b1abdc093bd120bc894b305b77a509c03cb22768877cb17116bc5d5 "$legacy/CONTROL_SHA256SUMS" | sha256sum -c -
(cd "$legacy"; sha256sum -c CONTROL_SHA256SUMS)
printf '%s\n' "$appsha" "$(wc -c < "$app")" "$testsha" "$(wc -c < "$testapk")" "$app_cert" > "$work/package-receipt"
stage COMPLETE
) > "$work/private-bootstrap.log" 2>&1 3>&-
rc=$?
set -e
if (( rc != 0 )); then
  stopped=UNKNOWN
  if [[ -f $work/stage && ! -L $work/stage ]] && IFS= read -r -n 40 observed 2>/dev/null < "$work/stage"; then
    case "$observed" in
      CONTROL_SOURCE|SOURCE_INVENTORY|C16_IDENTITY|TOOLCHAIN_ENV|SDK_LAYOUT|SDK_SELECTED_BYTES|ANALYZER_PATH|RUNNER_PREFLIGHT|WEB_AND_HOST|WRAPPER|TOFU_COMPILE|DEPENDENCY_INSIGHT|PACKAGED_APP_TEST|TEST_MANIFEST|COMPLETE) stopped=$observed ;;
    esac
  fi
  printf 'BOOTSTRAP_BLOCKED_OR_FAILED stage=%s exit=%d\n' "$stopped" "$rc"
  exit "$rc"
fi
# The only variable public data: artifact identities as SHA256/size + ephemeral
# debug certificate fingerprint. Fixed grammar, no file paths or graph values.
receipt="$work/package-receipt"
[[ -f $receipt && ! -L $receipt ]] || { echo 'BOOTSTRAP_BLOCKED_RECEIPT'; exit 1; }
size=$(stat -c %s -- "$receipt" 2>/dev/null) || { echo 'BOOTSTRAP_BLOCKED_RECEIPT'; exit 1; }
[[ $size =~ ^[0-9]{1,3}$ && $size -le 256 ]] || { echo 'BOOTSTRAP_BLOCKED_RECEIPT'; exit 1; }
mapfile -t fields 2>/dev/null < "$receipt" || { echo 'BOOTSTRAP_BLOCKED_RECEIPT'; exit 1; }
[[ ${#fields[@]} = 5 && ${fields[0]} =~ ^[0-9a-f]{64}$ && ${fields[1]} =~ ^[1-9][0-9]{0,9}$ && ${fields[2]} =~ ^[0-9a-f]{64}$ && ${fields[3]} =~ ^[1-9][0-9]{0,9}$ && ${fields[4]} =~ ^[0-9a-f]{64}$ ]] || { echo 'BOOTSTRAP_BLOCKED_RECEIPT'; exit 1; }
echo 'SOURCE_TOOLCHAIN_PINNED_C16_WEB_HOST_WRAPPER_PASS'
echo 'TOFU_APP_LINT_AND_APP_TEST_COMPILE_PASS_NOT_TRUST_APPROVAL'
echo 'PROFILEINSTALLER_ABSENT_APP_AND_TEST_RUNTIME_CLASSPATH'
printf 'PACKAGED_APP_TEST_GATE_PASS app_sha256=%s app_bytes=%s test_sha256=%s test_bytes=%s debug_cert_sha256=%s\n' "${fields[@]}"
echo 'BOOTSTRAP_COMPILE_ONLY_PASS dependency_graph=NOT_EMITTED dependency_trust=NOT_APPROVED offline_replay=NOT_RUN install=NOT_RUN instrumentation_runtime=NOT_RUN physical_device=NOT_RUN'
