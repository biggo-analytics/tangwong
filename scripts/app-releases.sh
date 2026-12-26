#!/bin/bash
# Resolve public, complete releases at deploy time. User-supplied URLs are never embedded.
set -euo pipefail
repo=biggo-analytics/tangwong
catalog=$(gh api "repos/$repo/releases?per_page=100")
for app in android windows; do
  case "$app" in
    android) file=TangWong.apk; variable=VITE_ANDROID_VERSION ;;
    windows) file=TangWong-Setup.exe; variable=VITE_WINDOWS_VERSION ;;
  esac
  item=$(jq -c --arg prefix "$app-v" --arg file "$file" '
    [.[] | select(.draft == false and (.tag_name | startswith($prefix))) |
      select((.tag_name | ltrimstr($prefix)) | test("^[0-9]+\\.[0-9]+\\.[0-9]+$")) |
      select([.assets[] | select(.state=="uploaded" and .size>0) | .name] | contains([$file, ($file + ".sha256")]))] |
    sort_by(.published_at) | last // empty' <<< "$catalog")
  [[ -n "$item" ]] || continue
  tag=$(jq -r '.tag_name' <<< "$item")
  checksum=$(jq -r --arg file "$file" '.assets[] | select(.name==$file) | .digest' <<< "$item")
  [[ "$checksum" =~ ^sha256:[0-9a-f]{64}$ ]]
  # Only show files whose public SHA-256 sidecar matches GitHub's independently stored asset digest.
  sidecar=$(gh release download "$tag" --repo "$repo" --pattern "$file.sha256" --output - | tr -d '\r')
  [[ "$sidecar" == "${checksum#sha256:}  $file" ]]
  echo "$variable=${tag#*-v}" >> "$GITHUB_ENV"
done
