#!/bin/bash
# A fresh simulator on the hosted runner. Only render the bundled diagnostic, never use a real account or device.
set -euo pipefail
root="${RUNNER_TEMP:?}/iphone-probe"
device=$(xcrun simctl list devices available --json | python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
phones = [(tuple(map(int, runtime.split(".iOS-")[-1].split("-"))), device["udid"])
          for runtime, items in devices.items() if ".iOS-" in runtime
          for device in items if device["name"].startswith("iPhone")]
if not phones:
    sys.exit("No iPhone Simulator available")
print(max(phones)[1])')
xcrun simctl boot "$device"
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcodebuild -project apps/apple/TangWong.xcodeproj -scheme TangWong -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$root" \
  TANGWONG_HOST=apple-ci.invalid build
app="$root/Build/Products/Debug-iphonesimulator/TangWong.app"
test -s "$app/LocalProbe.html"
test "$(plutil -extract TangWongHost raw "$app/Info.plist")" = apple-ci.invalid
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
data=$(xcrun simctl get_app_container "$device" "$bundle" data)
rm -f "$data/tmp/webkit-ready"
xcrun simctl launch "$device" "$bundle" --probe-webkit --verify-probe
for ((i=0;i<60;i++)); do
  if [[ -f "$data/tmp/webkit-ready" ]] && grep -qx ready "$data/tmp/webkit-ready"; then
    echo "iPhone Simulator loaded the offline WebKit probe with capture off."
    exit 0
  fi
  sleep 1
done
echo "The iPhone app did not report a successful WebKit launch." >&2
exit 1
