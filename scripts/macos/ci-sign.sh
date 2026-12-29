#!/bin/bash
# Only for an ephemeral, protected GitHub-hosted Mac. Never retain credentials across test steps.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/heads/main && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
[[ "${1:-}" == check || "${1:-}" == release ]] || exit 2
missing=()
for name in MAC_CERTIFICATE MAC_CERTIFICATE_PASSWORD MAC_SIGN_ID NOTARY_KEY NOTARY_KEY_ID NOTARY_ISSUER \
            SPARKLE_PRIVATE_KEY SPARKLE_PUBLIC_KEY; do
  if [[ -z "${!name:-}" ]]; then missing+=("$name"); fi
done
if (( ${#missing[@]} )); then
  echo "::error title=Mac distribution::Missing mac-distribution settings: ${missing[*]}" >&2
  exit 1
fi

# Never forward raw credential-tool diagnostics or command lines to Actions.
exec 3>&2 2>/dev/null >/dev/null
trap 'echo "::error title=Mac distribution::$stage" >&3' ERR
stage="Unable to prepare a temporary signing keychain"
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

stage="Cannot import MAC_CERTIFICATE. Check the base64 PKCS#12 file and password"
printf %s "$MAC_CERTIFICATE" | base64 -D >"$temp/identity.p12"
security import "$temp/identity.p12" -k "$chain" -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
unset MAC_CERTIFICATE MAC_CERTIFICATE_PASSWORD
rm -f "$temp/identity.p12"
stage="Expected the TangWong Developer ID Application identity and team"
# Bash 3.2 does not reliably apply errexit to standalone [[ ... ]] conditions.
[[ "$MAC_SIGN_ID" == "Developer ID Application: "*" (Q39A3TVX32)" ]] || false
security find-certificate -c "$MAC_SIGN_ID" -p "$chain" >"$temp/cert.pem"
openssl x509 -in "$temp/cert.pem" -noout -subject -nameopt RFC2253 | grep -Eq '(^|,)OU=Q39A3TVX32(,|$)'
stage="The Developer ID certificate has expired or is unreadable"
openssl x509 -in "$temp/cert.pem" -noout -checkend 0
stage="Developer ID public key differs from the approved Mac signing key"
spki=$(openssl x509 -in "$temp/cert.pem" -pubkey -noout | openssl pkey -pubin -outform der | shasum -a 256)
test "${spki%% *}" = c335bb0d7d308c296af573e173586d2b75e548fe68a8ff66ca5df09770d54182
stage="Expected one valid, trusted Developer ID identity with its private key"
identities=$(security find-identity -v -p codesigning "$chain")
grep -Fq "\"$MAC_SIGN_ID\"" <<<"$identities"
grep -Eq '^[[:space:]]*1 valid identities found' <<<"$identities"
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$chain"

stage="Check SPARKLE_PUBLIC_KEY and the 32-byte base64 SPARKLE_PRIVATE_KEY seed against the installed app"
test "$SPARKLE_PUBLIC_KEY" = 'Bh+Ma3bLbax94YE+kgPEUft26JoT3cNpIjosJaYIxiY='
export SPARKLE_KEY_FILE="$temp/update-key"
printf %s "$SPARKLE_PRIVATE_KEY" >"$SPARKLE_KEY_FILE"
unset SPARKLE_PRIVATE_KEY
swift scripts/macos/update-key.swift verify "$SPARKLE_KEY_FILE"

stage="Apple notarization credential validation failed. Check the Team API key, key ID and issuer"
printf %s "$NOTARY_KEY" | base64 -D >"$temp/key.p8"
export MAC_NOTARY_PROFILE=tangwong-build
xcrun notarytool store-credentials "$MAC_NOTARY_PROFILE" --key "$temp/key.p8" --key-id "$NOTARY_KEY_ID" \
  --issuer "$NOTARY_ISSUER" --keychain "$chain"
export MAC_NOTARY_KEYCHAIN="$chain"
unset NOTARY_KEY NOTARY_KEY_ID NOTARY_ISSUER
rm -f "$temp/key.p8"
echo "Developer ID, certificate validity, team, Sparkle and Apple credentials verified" >&3
if [[ "$1" == check ]]; then exit 0; fi

stage="Cannot configure the signing keychain"
security list-keychains -d user -s "$chain" "$HOME/Library/Keychains/login.keychain-db"
trap - ERR
umask 022
bash scripts/macos/package.sh release 2>&3 3>&-
