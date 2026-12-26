#!/bin/bash
# Validate the same Release archive structure before any distribution credentials are needed.
set -euo pipefail
root="${RUNNER_TEMP:?}/ios-archive"
sdk=$(xcrun --sdk iphoneos --show-sdk-version)
xcode=$(xcodebuild -version | awk '/^Xcode /{print $2}')
echo "Xcode $xcode, iPhoneOS SDK $sdk"
[[ "${xcode%%.*}" -ge 26 && "${sdk%%.*}" -ge 26 ]] || exit 1
archive="$root/TangWong.xcarchive"
xcodebuild -project apps/apple/TangWong.xcodeproj -scheme TangWong -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$root/derived" -archivePath "$archive" \
  CODE_SIGNING_ALLOWED=NO archive
python3 scripts/ios/check-archive.py "$archive"
