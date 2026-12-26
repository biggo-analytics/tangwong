#!/bin/bash
# This script is only for an ephemeral GitHub-hosted worker. Do not attach to a developer's phone.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
if [[ -n "$PREVIEW_PR" ]]; then
  [[ "$PREVIEW_PR" =~ ^[0-9]+$ ]]
  curl --fail --silent --show-error --retry 14 --retry-delay 8 --retry-all-errors --max-time 10 \
    "https://pr-$PREVIEW_PR-tangwong.biggo-analytics-tech.workers.dev/api/health" | jq -e '.ok == true'
fi
test -c /dev/kvm
if [[ ! -w /dev/kvm ]]; then sudo chown "$(id -u)" /dev/kvm; fi
export ANDROID_SERIAL=emulator-5554
export ANDROID_USER_HOME="$RUNNER_TEMP/android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --name tangwong \
  --path "$ANDROID_AVD_HOME/tangwong.avd" \
  --package 'system-images;android-35;google_apis;x86_64' --device pixel_6
test -s "$ANDROID_AVD_HOME/tangwong.avd/config.ini"
# Some command-line tools place the AVD index under XDG_CONFIG_HOME, unlike the emulator.
if [[ ! -s "$ANDROID_AVD_HOME/tangwong.ini" ]]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$ANDROID_AVD_HOME/tangwong.avd" > "$ANDROID_AVD_HOME/tangwong.ini"
fi
emulator -list-avds | grep -Fx tangwong
adb start-server
emulator -avd tangwong -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
  -camera-back none -camera-front none -gpu swiftshader_indirect -cores 2 -memory 3072 \
  >"$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0;i<150;i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then tail -40 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
package=dev.biggoanalytics.tangwong
adb install --no-streaming "$RUNNER_TEMP/TangWong.apk"
adb shell am start -W -n "$package/.MainActivity" | tee "$RUNNER_TEMP/launch"
grep -Fq 'Status: ok' "$RUNNER_TEMP/launch"
# Allow time for the release WebView to initialize without touching mic or camera.
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
for ((attempt=0;attempt<8;attempt++)); do
  adb shell uiautomator dump /data/local/tmp/window.xml || true
  adb exec-out cat /data/local/tmp/window.xml > "$RUNNER_TEMP/window.xml" 2>/dev/null || true
  if grep -Eq 'ลองอีกครั้ง|บ้านพิกเซล|เริ่มใช้งานฟรี|Start for free|A pixel home' "$RUNNER_TEMP/window.xml"; then break; fi
  sleep 2
done
adb shell pidof "$package"
adb shell dumpsys activity top > "$RUNNER_TEMP/top"
adb shell dumpsys window | grep -E 'mCurrentFocus=|mFocusedApp=' | head -4 || true
adb logcat -d -s chromium WebViewFactory | grep -oE 'net::[A-Z_]+|Loading com[.a-z]+ version [0-9.]+' | sort -u | head || true
curl --silent --show-error -D "$RUNNER_TEMP/headers" --output /dev/null -w 'Public home from CI returned %{http_code}\n' https://tangwong.biggo-analytics.dev/
adb shell dumpsys package "$package" > "$RUNNER_TEMP/metadata.txt"
grep -F 'versionName=0.1.0' "$RUNNER_TEMP/metadata.txt"
for permission in CAMERA RECORD_AUDIO; do
  grep -F "android.permission.$permission: granted=false" "$RUNNER_TEMP/metadata.txt"
done
python3 - "$RUNNER_TEMP/window.xml" <<'PY'
from pathlib import Path
import sys
page = Path(sys.argv[1]).read_text()
import re
tree=Path(sys.argv[1]).with_name("top").read_text()
print('UI XML size', len(page), 'class names', sorted(set(re.findall('class="([a-zA-Z0-9.]+)"', page)))[:25])
print('Release WebView active in native layout', 'android.webkit.WebView{' in tree)
for marker in ('เปิดตั้งวงไม่ได้', 'โหลดใหม่', 'Try again', 'verify you are human', 'Just a moment', 'เปิดลิงก์', 'Welcome to Chrome'):
    if marker in page: print('UI marker', marker)
assert 'android.webkit.WebView' in page or 'android.webkit.WebView{' in tree, 'WebView was not mounted'
headers=Path(sys.argv[1]).with_name('headers').read_text().lower()
if 'เปิดตั้งวงไม่ได้' in page:
    assert re.search(r'^http/[^ ]+ 403', headers, re.M) and 'cf-mitigated: challenge' in headers, 'Unexpected production error'
    assert 'ลองอีกครั้ง' in page and 'เปิดลิงก์' in page
    print('::warning::Cloudflare challenge confirmed on the runner. Release has retry UI. Direct production home NOT verified in this APK.')
else:
    assert any(s in page for s in ['เริ่มใช้งานฟรี','Start for free','บ้านพิกเซล','A pixel home']), 'Public landing text missing'
    print('Release WebView mounted, public landing text visible')
PY
adb uninstall "$package"
if adb shell pm path "$package" | grep -Fq 'package:'; then exit 1; fi
