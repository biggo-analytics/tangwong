#!/bin/bash
# Explicit opt-in: this test needs the public site. Only run on our own locally built internal app.
set -euo pipefail
app=$1
info="$app/Contents/Info.plist"
codesign --verify --strict --deep --all-architectures "$app"
test "$(plutil -extract TangWongInternalSmoke raw "$info")" = true
test "$(plutil -extract CFBundleIdentifier raw "$info")" = dev.biggo-analytics.tangwong
test "$(plutil -extract TangWongHost raw "$info")" = tangwong.biggo-analytics.dev
python3 - "$app/Contents/MacOS/TangWong" <<'PY'
import subprocess, sys
result = subprocess.run([sys.argv[1], "--smoke-test"], stdout=subprocess.PIPE, text=True, timeout=130)
print(result.stdout, end="")
if result.returncode or "TangWong Mac smoke passed" not in result.stdout.splitlines():
    raise SystemExit("Mac smoke failed")
PY
