#!/bin/bash
# Run only on a hosted Mac. The offline probe and the public landing pages never use account data.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
root="${RUNNER_TEMP:?}/iphone-probe"
host=pr-197-tangwong.biggo-analytics-tech.workers.dev
# Keep Xcode destination discovery independent from CoreSimulator startup.
xcodebuild -project apps/apple/TangWong.xcodeproj -scheme TangWong -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$root" \
  TANGWONG_HOST="$host" build
app="$root/Build/Products/Debug-iphonesimulator/TangWong.app"
test -s "$app/LocalProbe.html"
test "$(plutil -extract TangWongHost raw "$app/Info.plist")" = "$host"
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
device=$(xcrun simctl list devices available --json | python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
phones = [(tuple(map(int, runtime.split(".iOS-")[-1].split("-"))), device["udid"])
          for runtime, items in devices.items() if ".iOS-" in runtime
          for device in items if device["name"].startswith("iPhone") and device["state"] == "Shutdown"]
if not phones:
    sys.exit("No iPhone Simulator available")
print(max(phones)[1])')
xcrun simctl boot "$device"
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
data=$(xcrun simctl get_app_container "$device" "$bundle" data)
wait_for_result() {
  local file=$1 expected=$2 limit=$3
  for ((i=0;i<limit;i++)); do
    if [[ -s "$file" ]]; then
      if grep -qx "$expected" "$file"; then return 0; fi
      head -c 120 "$file" >&2
      exit 1
    fi
    sleep 1
  done
  echo "The app did not report $(basename "$file")" >&2
  exit 1
}
test ! -e "$data/tmp/webkit-ready"
xcrun simctl launch "$device" "$bundle" --probe-webkit --verify-probe
wait_for_result "$data/tmp/webkit-ready" ready 90
echo "iPhone Simulator loaded the offline WebKit probe with capture off."
xcrun simctl terminate "$device" "$bundle"
test ! -e "$data/tmp/apple-smoke"
xcrun simctl launch "$device" "$bundle" --smoke-test
collect_iphone() {
  mkdir -p "$RUNNER_TEMP/native-proof"
  for key in welcome debug profile keyboard; do
    if [[ -s "$data/tmp/iphone-$key.png" ]]; then cp "$data/tmp/iphone-$key.png" "$RUNNER_TEMP/native-proof/"; fi
  done
  if [[ -s "$data/tmp/tw-layout.txt" ]]; then head -c 1200 "$data/tmp/tw-layout.txt"; fi
  xcrun simctl shutdown "$device" || true
}
trap collect_iphone EXIT
wait_for_result "$data/tmp/apple-smoke" passed 180
echo "iPhone Simulator passed shared navigation, recovery and capture checks."
mkdir -p "$RUNNER_TEMP/native-proof"
cp "$data/tmp/iphone-welcome.png" "$data/tmp/iphone-profile.png" "$RUNNER_TEMP/native-proof/"
