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
echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --name tangwong \
  --package 'system-images;android-35;google_apis;x86_64' --device pixel_6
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
adb install -t app/build/outputs/apk/debug/app-debug.apk
adb install -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w -r dev.biggoanalytics.tangwong.testing.test/androidx.test.runner.AndroidJUnitRunner | tee "$RUNNER_TEMP/result"
grep -Eq 'OK \([1-9][0-9]* tests?\)' "$RUNNER_TEMP/result"
