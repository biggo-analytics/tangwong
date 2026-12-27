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
adb shell wm size 1080x1920
adb shell settings put system screen_off_timeout 900000
for ((attempt=0;attempt<40;attempt++)); do
  if adb shell dumpsys connectivity | grep -F 'VALIDATED' >/dev/null && adb shell getprop init.svc.bootanim | grep -F 'stopped' >/dev/null; then break; fi
  sleep 2
done
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb install -t app/build/outputs/apk/debug/app-debug.apk
adb install -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w -e emulatorChecks true dev.biggoanalytics.tangwong.testing.test/androidx.test.runner.AndroidJUnitRunner | tee "$RUNNER_TEMP/result"
mkdir -p "$RUNNER_TEMP/screens"
adb logcat -d -s StoreViews:I | tail -12
for name in welcome features avatar return; do
  adb exec-out run-as dev.biggoanalytics.tangwong.testing cat "files/$name.png" > "$RUNNER_TEMP/screens/$name.png"
  if ! file "$RUNNER_TEMP/screens/$name.png" | grep -F 'PNG image data'; then
    rm -f "$RUNNER_TEMP/screens/$name.png"
  fi
done
ls -lh "$RUNNER_TEMP/screens/"
for png in "$RUNNER_TEMP/screens/"*.png; do test "$(stat --format=%s "$png")" -gt 28000; done
test "$(sha256sum "$RUNNER_TEMP"/screens/*.png | cut -d' ' -f1 | sort -u | wc -l)" = 4
grep -Eq 'OK \([1-9][0-9]* tests?\)' "$RUNNER_TEMP/result"
