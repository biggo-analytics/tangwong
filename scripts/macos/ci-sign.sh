#!/bin/bash
# Only for an ephemeral, protected GitHub-hosted Mac. Delete signing material even on a failed build.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/heads/main && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
umask 077
temp=$(mktemp -d "$RUNNER_TEMP/tangwong.XXXXXXXX")
chain="$temp/mac.keychain-db"
cleanup() {
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -rf "$temp"
}
trap cleanup EXIT
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$chain"
security set-keychain-settings -lut 3300 "$chain"
security unlock-keychain -p "$password" "$chain"
security list-keychains -d user -s "$chain" "$HOME/Library/Keychains/login.keychain-db"
printf %s "$MAC_CERTIFICATE" | base64 -D >"$temp/identity.p12"
security import "$temp/identity.p12" -k "$chain" -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$chain" >/dev/null
printf %s "$NOTARY_KEY" | base64 -D >"$temp/key.p8"
export MAC_NOTARY_PROFILE=tangwong-build
xcrun notarytool store-credentials "$MAC_NOTARY_PROFILE" --key "$temp/key.p8" --key-id "$NOTARY_KEY_ID" \
  --issuer "$NOTARY_ISSUER" --keychain "$chain"
export MAC_NOTARY_KEYCHAIN="$chain"
export SPARKLE_KEY_FILE="$temp/update-key"
printf %s "$SPARKLE_PRIVATE_KEY" >"$SPARKLE_KEY_FILE"
unset MAC_CERTIFICATE MAC_CERTIFICATE_PASSWORD NOTARY_KEY NOTARY_KEY_ID NOTARY_ISSUER SPARKLE_PRIVATE_KEY
rm -f "$temp/identity.p12" "$temp/key.p8"
umask 022
bash scripts/macos/package.sh release
