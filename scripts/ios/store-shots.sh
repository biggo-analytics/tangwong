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
        for (name, selector) in [("01-welcome", ".welcome-hero"), ("02-features", "#features"), ("03-guide", ".welcome-guide")] {
            if name != "01-welcome" {
                _ = try? await view.evaluateJavaScript("document.querySelector('\\(selector)').scrollIntoView({block:'start'}); true")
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
sh=sh.replace('device["name"].startswith("iPhone")', 'device["name"].startswith("iPhone") and "Pro Max" in device["name"] and any(gen in device["name"] for gen in ["16", "17", "18"])')
sh=sh[:sh.index('xcrun simctl launch "$device" "$bundle" --smoke-test')]
Path('scripts/ios/capture-simulator.sh').write_text(sh)
PY
source scripts/ios/capture-simulator.sh
xcrun simctl status_bar "$device" override --time '9:41' --batteryState charged --batteryLevel 100
xcrun simctl launch "$device" "$bundle" --smoke-test -AppleLanguages '(th)' -AppleLocale th_TH
for page in 01-welcome 02-features 03-guide; do
  for ((i=0;i<130;i++)); do
    if grep -qx "$page" "$data/tmp/apple-smoke" 2>/dev/null; then break; fi
    sleep 1
  done
  grep -qx "$page" "$data/tmp/apple-smoke"
  xcrun simctl io "$device" screenshot --type=png "$RUNNER_TEMP/store-shots/$page.png"
  sips -g pixelHeight -g pixelWidth "$RUNNER_TEMP/store-shots/$page.png"
  touch "$data/tmp/$page"
done
for ((i=0;i<60;i++)); do
  if grep -qx 'passed' "$data/tmp/apple-smoke"; then exit 0; fi
  sleep 1
done
exit 1
