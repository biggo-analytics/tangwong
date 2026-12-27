#!/bin/bash
# This script is only for an ephemeral GitHub-hosted worker. Do not attach to a developer's phone.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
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
adb shell svc wifi disable
adb shell svc data disable
umask 077
work=$(mktemp -d "$RUNNER_TEMP/upgrade.XXXXXXXX")
trap 'kill "$pid" 2>/dev/null || true; rm -rf -- "$work"' EXIT
package=dev.biggoanalytics.tangwong
build_tools="$ANDROID_HOME/build-tools/35.0.0"
apk=app/build/outputs/apk/release/app-release-unsigned.apk
bundle="$RUNNER_TEMP/play/TangWong-0.1.1-2-unsigned.aab"
openssl rand -hex 24 > "$work/pwd"
keytool -genkeypair -alias ephemeral -keyalg RSA -keysize 2048 -validity 1 -dname 'CN=Emulator Only' \
  -keystore "$work/test.p12" -storepass:file "$work/pwd" -keypass:file "$work/pwd"
signing=("--ks=$work/test.p12" "--ks-key-alias=ephemeral" "--ks-pass=file:$work/pwd" "--key-pass=file:$work/pwd")
"$build_tools/apksigner" sign --ks "$work/test.p12" --ks-pass "file:$work/pwd" --ks-key-alias ephemeral \
  --out "$work/previous.apk" "$apk"
"$build_tools/apksigner" verify "$work/previous.apk"
adb install "$work/previous.apk"
check_install() {
  local code="$1" name="$2"
  adb shell dumpsys package "$package" | tr -d '\r' > "$work/$code.log"
  grep -E "versionCode=$code minSdk=26 targetSdk=36" "$work/$code.log"
  grep -F "versionName=$name" "$work/$code.log"
  grep -F 'firstInstallTime=' "$work/$code.log" > "$work/$code.origin"
  adb shell pm list packages -U "$package" | tr -d '\r' | grep -F "package:$package uid:" >> "$work/$code.origin"
  adb shell am start -W -n "$package/.MainActivity" | tr -d '\r' | grep -F 'Status: ok'
  sleep 3
  adb shell pidof "$package"
  adb shell am force-stop "$package"
}
check_install 1 0.1.0
java -jar "$RUNNER_TEMP/bundletool.jar" build-apks --bundle="$bundle" --output="$work/store.apks" \
  --connected-device --device-id="$ANDROID_SERIAL" "${signing[@]}"
java -jar "$RUNNER_TEMP/bundletool.jar" install-apks --apks="$work/store.apks" --device-id="$ANDROID_SERIAL"
check_install 2 0.1.1
diff -u "$work/1.origin" "$work/2.origin"
adb shell pm path "$package" | tr -d '\r' > "$work/paths"
grep -F '/base.apk' "$work/paths"
grep -F '/split_' "$work/paths"
echo "Upgraded in place. UID and original installation time unchanged."
