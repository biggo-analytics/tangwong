"""Offline Mac preflight tests. Never use the developer's login keychain or GitHub account."""
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import preflight
from project import release_settings


FEED = """<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
<channel><item><sparkle:version>4</sparkle:version>
<sparkle:shortVersionString>0.4.0</sparkle:shortVersionString></item></channel></rss>"""


class VersionTest(unittest.TestCase):
    def check(self, version="0.4.1", build="5", publish=True, tags="", releases="", feed=FEED):
        settings = {"MARKETING_VERSION": version, "CURRENT_PROJECT_VERSION": build,
                    "PRODUCT_BUNDLE_IDENTIFIER": "dev.biggo-analytics.tangwong"}
        with patch.object(preflight, "gh", side_effect=[tags, releases, "mac-v0.4.0", feed]):
            preflight.check(settings, version, publish)

    def test_next_version(self):
        self.check()
        self.check("0.10.0", "10")

    def test_current_release_can_only_be_rehearsed(self):
        self.check("0.4.0", "4", False, "refs/tags/mac-v0.4.0", "mac-v0.4.0")
        with self.assertRaisesRegex(SystemExit, "MARKETING_VERSION"):
            self.check("0.4.0", "4")

    def test_rehearsal_requires_the_original_tag_for_an_existing_release(self):
        with self.assertRaisesRegex(SystemExit, "Missing tag"):
            self.check("0.4.0", "4", False, "", "mac-v0.4.0")
        with self.assertRaisesRegex(SystemExit, "Unexpected tag"):
            self.check(publish=False, tags="refs/tags/mac-v0.4.1")

    def test_version_and_build_must_increase(self):
        for version, build in [("0.4.1", "4"), ("0.4.0", "6"), ("0.3.9", "6"), ("0.4.2", "05")]:
            with self.subTest(version=version, build=build), self.assertRaisesRegex(SystemExit, "::error"):
                self.check(version, build)

    def test_must_match_release_settings_before_calling_github(self):
        with patch.object(preflight, "gh") as github, self.assertRaisesRegex(SystemExit, "marketing version"):
            preflight.check(release_settings(), "9.9.9-rc", True)
        github.assert_not_called()

    def test_refuse_existing_tag_or_draft(self):
        with self.assertRaisesRegex(SystemExit, "already exists"):
            self.check(tags="refs/tags/mac-v0.4.1")
        with self.assertRaisesRegex(SystemExit, "already exists"):
            self.check(releases="mac-v0.4.1")

    def test_reject_stale_appcast(self):
        with self.assertRaisesRegex(SystemExit, "inconsistent"):
            self.check(feed=FEED.replace("0.4.0", "0.3.9"))


class SecretTest(unittest.TestCase):
    def test_missing_settings_are_named_without_values(self):
        result = subprocess.run(["/bin/bash", "scripts/macos/ci-sign.sh", "check"], env={
            "GITHUB_ACTIONS": "true", "GITHUB_REF": "refs/heads/main", "RUNNER_ENVIRONMENT": "github-hosted",
            "MAC_CERTIFICATE": "do-not-print-this",
        }, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("::error", result.stderr)
        self.assertIn("MAC_CERTIFICATE_PASSWORD", result.stderr)
        self.assertIn("SPARKLE_PRIVATE_KEY", result.stderr)
        self.assertNotIn("do-not-print-this", result.stdout + result.stderr)

    def test_tool_failure_is_redacted_and_temporary_files_removed(self):
        with tempfile.TemporaryDirectory() as folder:
            # Only this stub is on PATH for security. Simulate a bad import diagnostic.
            tools = Path(folder) / "tools"
            tools.mkdir()
            security = tools / "security"
            security.write_text('#!/bin/bash\nif [[ "$1" == import ]]; then echo "$@" >&2; exit 1; fi\n')
            security.chmod(0o700)
            result = subprocess.run(["/bin/bash", "scripts/macos/ci-sign.sh", "check"], env={
                "GITHUB_ACTIONS": "true", "GITHUB_REF": "refs/heads/main", "RUNNER_ENVIRONMENT": "github-hosted",
                "RUNNER_TEMP": folder, "PATH": f"{tools}:/usr/bin:/bin",
                "MAC_CERTIFICATE": "YWJj", "MAC_CERTIFICATE_PASSWORD": "do-not-print-this",
                "MAC_SIGN_ID": "placeholder", "NOTARY_KEY": "placeholder", "NOTARY_KEY_ID": "placeholder",
                "NOTARY_ISSUER": "placeholder", "SPARKLE_PRIVATE_KEY": "placeholder", "SPARKLE_PUBLIC_KEY": "placeholder",
            }, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Cannot import", result.stderr)
            self.assertNotIn("do-not-print-this", result.stdout + result.stderr)
            self.assertEqual(list(Path(folder).iterdir()), [tools])

    def test_guard_before_any_keychain_access(self):
        result = subprocess.run(["/bin/bash", "scripts/macos/ci-sign.sh", "check"], env={
            "GITHUB_ACTIONS": "true", "GITHUB_REF": "refs/tags/main", "RUNNER_ENVIRONMENT": "github-hosted",
        }, capture_output=True)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stderr, b"")

    def test_key_and_team_checks_fail_closed_on_macos_bash(self):
        with tempfile.TemporaryDirectory() as folder:
            tools = Path(folder) / "tools"
            tools.mkdir()
            stubs = {
                "security": """if [[ "$1" == find-identity ]]; then
  echo "  1) 0123456789 \\"$MAC_SIGN_ID\\""
  echo "  1 valid identities found"
fi""",
                "openssl": """case "$*" in
  *subject*) echo "subject=CN=App,OU=Q39A3TVX32,O=Company";;
  *checkend*) exit "$EXPIRED";;
esac""",
                "shasum": 'echo "$PUBLIC_HASH  -"',
                "swift": 'exit "$KEY_MISMATCH"',
                "xcrun": 'exit "$NOTARY_FAILED"',
            }
            for name, command in stubs.items():
                file = tools / name
                file.write_text(f"#!/bin/bash\n{command}\n")
                file.chmod(0o700)
            env = {
                "GITHUB_ACTIONS": "true", "GITHUB_REF": "refs/heads/main", "RUNNER_ENVIRONMENT": "github-hosted",
                "RUNNER_TEMP": folder, "PATH": f"{tools}:/usr/bin:/bin",
                "MAC_CERTIFICATE": "YWJj", "MAC_CERTIFICATE_PASSWORD": "placeholder",
                "MAC_SIGN_ID": "Developer ID Application: Example (Q39A3TVX32)", "NOTARY_KEY": "YWJj",
                "NOTARY_KEY_ID": "placeholder", "NOTARY_ISSUER": "placeholder",
                "SPARKLE_PRIVATE_KEY": "do-not-print-this",
                "SPARKLE_PUBLIC_KEY": "Bh+Ma3bLbax94YE+kgPEUft26JoT3cNpIjosJaYIxiY=",
                "PUBLIC_HASH": "c335bb0d7d308c296af573e173586d2b75e548fe68a8ff66ca5df09770d54182",
                "EXPIRED": "0", "KEY_MISMATCH": "0", "NOTARY_FAILED": "0",
            }
            for changes in [{}, {"MAC_SIGN_ID": "Developer ID Application: Example (wrong team)"},
                            {"EXPIRED": "1"}, {"PUBLIC_HASH": "bad"}, {"SPARKLE_PUBLIC_KEY": "bad"},
                            {"KEY_MISMATCH": "1"}, {"NOTARY_FAILED": "1"}]:
                with self.subTest(changes=changes):
                    result = subprocess.run(["/bin/bash", "scripts/macos/ci-sign.sh", "check"], env={**env, **changes},
                                            capture_output=True, text=True)
                    self.assertEqual(result.returncode, int(bool(changes)), result.stderr)
                    self.assertEqual("::error" in result.stderr, bool(changes))
                    self.assertNotIn("do-not-print-this", result.stdout + result.stderr)
                    self.assertEqual(list(Path(folder).iterdir()), [tools])
