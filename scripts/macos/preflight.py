"""Check the release against GitHub before the build and again just before publication."""
import os
import re
import subprocess
from xml.etree import ElementTree as ET

from project import release_settings


VERSION = r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}"
BUILD = r"[1-9][0-9]*"
SPARKLE = "{http://www.andymatuschak.org/xml-namespaces/sparkle}"


def require(condition, message):
    if not condition:
        raise SystemExit(f"::error title=Mac release::{message}")


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True, stderr=subprocess.DEVNULL).strip()


def check(settings, version, publish):
    require(re.fullmatch(VERSION, version) and version == settings["MARKETING_VERSION"],
            "Expected the Xcode Release marketing version in major.minor.patch format")
    build = settings["CURRENT_PROJECT_VERSION"]
    require(re.fullmatch(BUILD, build), "Expected a positive integer Release build number")
    require(settings["PRODUCT_BUNDLE_IDENTIFIER"] == "dev.biggo-analytics.tangwong",
            "Unexpected Release bundle identifier")

    tag = f"mac-v{version}"
    # Include orphan tags as well as draft releases without a tag. Fail closed on API errors.
    tags = gh("api", "--paginate", "repos/{owner}/{repo}/git/matching-refs/tags/mac-v",
              "--jq", ".[].ref").splitlines()
    releases = gh("api", "--paginate", "repos/{owner}/{repo}/releases",
                  "--jq", ".[].tag_name").splitlines()
    exists = f"refs/tags/{tag}" in tags or tag in releases
    if publish:
        require(not exists,
                "The requested Mac tag or release already exists")

    latest = gh("release", "view", "--json", "tagName", "--jq", ".tagName")
    require(re.fullmatch("mac-v" + VERSION, latest), "The Latest release must be a versioned Mac release")
    feed = ET.fromstring(gh("release", "download", latest, "-p", "mac-appcast.xml", "-O", "-"))
    previous = feed.findtext(f"./channel/item/{SPARKLE}shortVersionString", "")
    number = feed.findtext(f"./channel/item/{SPARKLE}version", "")
    require(latest == f"mac-v{previous}" and re.fullmatch(BUILD, number),
            "The Latest release and its Sparkle appcast are inconsistent")
    # Operators can check signing on the live version without creating a second release.
    if not publish and (version, build) == (previous, number):
        require(f"refs/tags/{tag}" in tags and tag in releases, "Missing tag or release for the current version")
        print("Checking the current version with publishing disabled")
        return
    require(not exists, "Unexpected tag or release for an unpublished build")
    require(tuple(map(int, version.split("."))) > tuple(map(int, previous.split("."))),
            "Increase MARKETING_VERSION above the latest Mac release")
    require(int(build) > int(number), "Increase CURRENT_PROJECT_VERSION above the latest Mac build")
    print(f"Checked Mac {version} (build {build}) against {previous} (build {number})")


if __name__ == "__main__":
    try:
        check(release_settings(), os.environ["VERSION"], os.environ["PUBLISH"] == "true")
    except (OSError, KeyError, StopIteration, ValueError, ET.ParseError, subprocess.CalledProcessError):
        require(False, "Unable to read Release settings, GitHub release history or the latest signed appcast")
