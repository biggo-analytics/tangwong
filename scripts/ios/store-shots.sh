#!/bin/bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
# Run after the untouched release archive is packaged. Only change the temporary Simulator checkout.
mkdir -p "$RUNNER_TEMP/store-shots"
python3 - <<'PY'
from pathlib import Path
import textwrap
p=Path('apps/apple/TangWong/AppleSmoke.swift')
s=p.read_text()
anchor='        result("passed")'
assert s.count(anchor)==1
s=s.replace(anchor, r"""
        for (name, selector) in [("01-welcome", ".welcome-hero"), ("02-features", "#features"), ("03-guide", ".welcome-guide"), ("04-avatar", ".welcome-join form")] {
            if name != "01-welcome" {
                let scrolled = try? await view.evaluateJavaScript("document.querySelector('\(selector)').scrollIntoView({block:'start'}); true") as? Bool
                check(scrolled == true, "scroll screenshot")
            }
            try? await Task.sleep(for: .seconds(3))
            result(name)
            let ack = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            for _ in 0..<120 {
                if FileManager.default.fileExists(atPath: ack.path) { break }
                try? await Task.sleep(for: .milliseconds(250))
            }
            check(FileManager.default.fileExists(atPath: ack.path), "screenshot handshake")
        }
"""+anchor)
p.write_text(s)
sh=Path('scripts/ios/simulator-smoke.sh').read_text()
sh=sh.replace('device["name"].startswith("iPhone")', 'device["name"] in ("iPhone 16 Pro", "iPhone 17 Pro", "iPhone 17", "iPhone 16", "iPhone 18 Pro")')
sh=sh[:sh.index('xcrun simctl launch "$device" "$bundle" --smoke-test')]
Path('scripts/ios/capture-simulator.sh').write_text(sh)
PY
echo "Building and booting medium-display iPhone"
source scripts/ios/capture-simulator.sh
echo "Simulator ready"
xcrun simctl status_bar "$device" override --time '9:41' --batteryState charged --batteryLevel 100 || echo "Status bar override unavailable"
xcrun simctl launch "$device" "$bundle" --smoke-test -AppleLanguages '(th)' -AppleLocale th_TH
for page in 01-welcome 02-features 03-guide 04-avatar; do
  for ((i=0;i<130;i++)); do
    if grep -qx "$page" "$data/tmp/apple-smoke" 2>/dev/null; then break; fi
    if grep -q "^Failed " "$data/tmp/apple-smoke" 2>/dev/null; then head -c120 "$data/tmp/apple-smoke"; exit 1; fi
    sleep 1
  done
  grep -qx "$page" "$data/tmp/apple-smoke"
  xcrun simctl io "$device" screenshot --type=png "$RUNNER_TEMP/store-shots/$page.png"
  sips -g pixelHeight -g pixelWidth "$RUNNER_TEMP/store-shots/$page.png"
  touch "$data/tmp/$page"
  echo "$page captured"
done
for ((i=0;i<60;i++)); do
  if grep -qx 'passed' "$data/tmp/apple-smoke"; then
    unique=$(shasum -a 256 "$RUNNER_TEMP"/store-shots/*.png | cut -d ' ' -f 1 | sort -u | wc -l)
    [[ "$unique" -eq 4 ]] || { echo "Expected four distinct screens"; exit 1; }
    exit 0
  fi
  sleep 1
done
exit 1
