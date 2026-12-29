#!/bin/bash
# Run at repository root. The internal build never reads or falls back from release credentials.
set -euo pipefail
mode=${1:-internal}
case "$mode" in
  internal|rehearsal) ;;
  release)
    : "${MAC_SIGN_ID:?Developer ID Application identity required}"
    : "${MAC_NOTARY_PROFILE:?notarytool Keychain profile required}"
    : "${SPARKLE_PUBLIC_KEY:?Sparkle public key required}"
    : "${SPARKLE_KEY_FILE:?Sparkle key path required}"
    [[ "$MAC_SIGN_ID" == "Developer ID Application: "* && -s "$SPARKLE_KEY_FILE" ]] || exit 2
    xcrun --find notarytool >/dev/null
    ;;
  *) echo "Expected internal, rehearsal or release" >&2; exit 2 ;;
esac
python3 scripts/check-apple.py
mkdir -p dist
work=$(mktemp -d "$PWD/dist/mac.XXXXXXXX")
mount="$work/mount"
cleanup() {
  if [[ -d "$mount/TangWong.app" ]]; then
    hdiutil detach -quiet "$mount" || return
  fi
  rm -rf "$work"
}
trap cleanup EXIT
python3 -m venv "$work/venv"
py="$work/venv/bin/python"
"$py" -m pip install -q --disable-pip-version-check --only-binary=:all: --require-hashes -r scripts/macos/requirements.txt
sign=(--force --sign - --options runtime)
if [[ "$mode" != internal ]]; then
  mkdir "$work/sparkle"
  curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 2 \
    https://github.com/sparkle-project/Sparkle/releases/download/2.11.1/Sparkle-2.11.1.tar.xz -o "$work/sparkle.tar.xz"
  echo "d1ab0b72bb04127d1bc3c530a65521a69399149c772d18937e4b5a18a73ade98  $work/sparkle.tar.xz" | shasum -a 256 -c -
  tar -xf "$work/sparkle.tar.xz" -C "$work/sparkle"
  if [[ "$mode" == rehearsal ]]; then
    # Throwaway keys, never published. This mode only exercises updating and signing on the build machine.
    SPARKLE_KEY_FILE="$work/temporary-key"
    SPARKLE_PUBLIC_KEY=$(swift scripts/macos/update-key.swift generate "$SPARKLE_KEY_FILE")
    export SPARKLE_PUBLIC_KEY
  else
    sign=(--force --sign "$MAC_SIGN_ID" --options runtime --timestamp)
  fi
  swift scripts/macos/update-key.swift verify "$SPARKLE_KEY_FILE"
fi
"$py" scripts/macos/bundle.py "$work" "$mode"
app="$work/volume/TangWong.app"
info="$app/Contents/Info.plist"
version=$(plutil -extract CFBundleShortVersionString raw "$info")
if [[ "$mode" != internal ]]; then
  framework="$app/Contents/Frameworks/Sparkle.framework"
  helpers="$framework/Versions/B"
  for child in XPCServices/Installer.xpc XPCServices/Downloader.xpc Autoupdate Updater.app; do
    codesign "${sign[@]}" "$helpers/$child"
  done
  codesign "${sign[@]}" "$framework"
fi
codesign "${sign[@]}" --entitlements "$work/mac.entitlements" "$app"
verify_app() {
  codesign --verify --strict --deep --all-architectures "$1"
  test -s "$1/Contents/Resources/AppIcon.icns"
  test ! -e "$1/Contents/Resources/LocalProbe.html"
  if [[ "$mode" == internal ]]; then
    test "$(plutil -extract TangWongInternalSmoke raw "$1/Contents/Info.plist")" = true
    test ! -e "$1/Contents/Frameworks/Sparkle.framework"
  else
    if plutil -extract TangWongInternalSmoke raw "$1/Contents/Info.plist" >/dev/null 2>&1; then
      echo "Internal smoke command must not ship in a release" >&2
      return 1
    fi
    test -s "$1/Contents/Frameworks/Sparkle.framework/Sparkle"
  fi
  test "$(plutil -extract TangWongHost raw "$1/Contents/Info.plist")" = tangwong.biggo-analytics.dev
  codesign -d --entitlements - --xml "$1" >"$work/signed.plist" 2>/dev/null
  "$py" - "$work/signed.plist" "$work/mac.entitlements" "$1/Contents/Info.plist" "$mode" <<'PY'
import plistlib, sys
from pathlib import Path
actual, expected, info = (plistlib.loads(Path(file).read_bytes()) for file in sys.argv[1:4])
if actual != expected:
    raise SystemExit("Unexpected signed entitlements")
if sys.argv[4] != "internal":
    # Sparkle refuses to start with a signed feed unless it also verifies the archive before extraction.
    for key in ("SURequireSignedFeed", "SUVerifyUpdateBeforeExtraction"):
        if info.get(key) is not True:
            raise SystemExit(f"Sparkle requires {key} = true in the packaged Info.plist")
PY
}
verify_app "$app"
if [[ "$mode" == rehearsal ]]; then
  "$py" - "$app/Contents/MacOS/TangWong" <<'PY'
import subprocess, sys
result = subprocess.run([sys.argv[1]], timeout=45, stdout=subprocess.PIPE, text=True)
if result.returncode or "TangWong Sparkle startup passed" not in result.stdout.splitlines():
    sys.exit("Sparkle failed to start in the signed rehearsal app")
print("TangWong Sparkle startup passed")
PY
fi
mkdir "$work/output"
name="TangWong-$version-$mode.dmg"
if [[ "$mode" == release ]]; then
  name=TangWong.dmg
  codesign -dvvv "$app" 2>&1 | grep -q '^Authority=Developer ID Application:'
fi
dmg="$work/output/$name"
hdiutil create -quiet -format UDZO -fs HFS+ -volname TangWong -srcfolder "$work/volume" "$dmg"
if [[ "$mode" == release ]]; then
  codesign --sign "$MAC_SIGN_ID" --timestamp --identifier dev.biggo-analytics.tangwong.dmg "$dmg"
  auth=(--keychain-profile "$MAC_NOTARY_PROFILE")
  if [[ -n "${MAC_NOTARY_KEYCHAIN:-}" ]]; then auth+=(--keychain "$MAC_NOTARY_KEYCHAIN"); fi
  xcrun notarytool submit "$dmg" "${auth[@]}" --wait --output-format plist >"$work/notary.plist"
  test "$(plutil -extract status raw "$work/notary.plist")" = Accepted
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  spctl -a -vv -t open --context context:primary-signature "$dmg"
fi
hdiutil verify -quiet "$dmg"
hdiutil attach -readonly -nobrowse -noautoopen -quiet -mountpoint "$mount" "$dmg"
test "$(readlink "$mount/Applications")" = /Applications
test -s "$mount/.DS_Store"
verify_app "$mount/TangWong.app"
if [[ "$mode" == release ]]; then
  spctl -a -vv -t execute "$mount/TangWong.app"
fi
hdiutil detach -quiet "$mount"
(cd "$work/output" && shasum -a 256 "$name" > "$name.sha256" && shasum -a 256 -c "$name.sha256")
if [[ "$mode" != internal ]]; then
  signer="$work/sparkle/bin/sign_update"
  signature=$("$signer" --ed-key-file "$SPARKLE_KEY_FILE" -p "$dmg")
  "$signer" --verify --ed-key-file "$SPARKLE_KEY_FILE" "$dmg" "$signature"
  feed="$work/output/mac-appcast.xml"
  "$py" scripts/macos/appcast.py "$info" "$dmg" "$signature" "$feed"
  "$signer" --ed-key-file "$SPARKLE_KEY_FILE" "$feed"
  "$signer" --verify --ed-key-file "$SPARKLE_KEY_FILE" "$feed"
fi
if [[ "$mode" == rehearsal ]]; then
  echo "Updater rehearsal passed. Discarding the test image and temporary key."
else
  output="dist/mac-$mode/$version"
  mkdir -p "$output"
  cp "$work/output/"* "$output/"
  echo "Verified $output/$name"
fi
