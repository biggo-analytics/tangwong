#!/bin/bash
# Build a separate disposable test app against the same Worker as CI's production smoke.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
root="${RUNNER_TEMP:?}/mac-probe"
host=pr-197-tangwong.biggo-analytics-tech.workers.dev
curl -fsS --retry 24 --retry-all-errors --retry-delay 10 --max-time 12 "https://$host/api/health" | jq -e '.ok == true'

xcodebuild -project apps/apple/TangWong.xcodeproj -scheme TangWong -configuration Debug \
  -destination 'platform=macOS' -derivedDataPath "$root" CODE_SIGN_IDENTITY=- \
  SWIFT_ACTIVE_COMPILATION_CONDITIONS=MAC_INTERNAL TANGWONG_HOST="$host" build
app="$root/Build/Products/Debug/TangWong.app"
test "$(plutil -extract TangWongHost raw "$app/Contents/Info.plist")" = "$host"
python3 - "$app/Contents/MacOS/TangWong" <<'PY'
import subprocess, sys, pathlib, shutil, os
result = subprocess.run([sys.argv[1], '--smoke-test'], timeout=180, stdout=subprocess.PIPE, text=True)
print(result.stdout, end='')
if result.returncode or 'TangWong Mac smoke passed' not in result.stdout.splitlines():
    sys.exit('Mac smoke failed')
root = pathlib.Path(os.environ['RUNNER_TEMP']) / 'native-proof'
root.mkdir(exist_ok=True)
for line in result.stdout.splitlines():
    if line.startswith('MAC_SCREEN '):
        src = pathlib.Path(line.removeprefix('MAC_SCREEN '))
        assert src.name in ('mac-welcome.png','mac-profile.png') and src.is_file()
        shutil.copyfile(src,root/src.name)
assert len(list(root.glob('mac-*.png'))) == 2
PY
