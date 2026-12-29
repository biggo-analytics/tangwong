"""Build the macOS bundle from the Xcode project's settings using the installed macOS SDK."""
import base64
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

from ds_store import DSStore

apple = Path("apps/apple")
source = apple / "TangWong"
project = json.loads(subprocess.check_output(["plutil", "-convert", "json", "-o", "-",
                                              apple / "TangWong.xcodeproj/project.pbxproj"]))
objects = project["objects"]
root = objects[project["rootObject"]]
target = next(objects[t] for t in root["targets"] if objects[t]["name"] == "TangWong")
work = Path(sys.argv[1])
volume = work / "volume"
bundle = volume / "TangWong.app/Contents"
resources = bundle / "Resources"
binary = bundle / "MacOS/TangWong"
sparkle = work / "sparkle"
updates = sparkle.is_dir()


def release_config(owner):
    configs = objects[owner["buildConfigurationList"]]["buildConfigurations"]
    return next(objects[c]["buildSettings"] for c in configs if objects[c]["name"] == "Release")


settings = {**release_config(root), **release_config(target)}


def setting(name):
    return settings[name]


def run(*args):
    subprocess.run(args, check=True)


def metadata():
    settings = {k: setting(k) for k in ("PRODUCT_BUNDLE_IDENTIFIER", "MARKETING_VERSION",
                                        "CURRENT_PROJECT_VERSION", "TANGWONG_HOST")}
    settings.update(PRODUCT_NAME="TangWong", EXECUTABLE_NAME="TangWong", DEVELOPMENT_LANGUAGE="th")
    if settings["TANGWONG_HOST"] != "tangwong.biggo-analytics.dev":
        raise ValueError("Unexpected production host")
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", settings["MARKETING_VERSION"]):
        raise ValueError("Invalid marketing version")
    if not re.fullmatch(r"[1-9][0-9]*", settings["CURRENT_PROJECT_VERSION"]):
        raise ValueError("Invalid build number")
    raw = (source / "Info.plist").read_text()
    info = plistlib.loads(re.sub(r"\$\((\w+)\)", lambda m: settings[m[1]], raw).encode())
    info = {k: v for k, v in info.items() if not k.startswith("UI")}
    info.update(LSMinimumSystemVersion=setting("MACOSX_DEPLOYMENT_TARGET"),
                CFBundleIconFile="AppIcon.icns", NSHighResolutionCapable=True,
                NSPrincipalClass="NSApplication", CFBundleSupportedPlatforms=["MacOSX"])
    entitlements = plistlib.loads((source / "TangWong.entitlements").read_bytes())
    if updates:
        key = os.environ["SPARKLE_PUBLIC_KEY"]
        if len(base64.b64decode(key, validate=True)) != 32:
            raise ValueError("Invalid Sparkle public key")
        info.update(SUFeedURL="https://github.com/biggo-analytics/tangwong/releases/latest/download/mac-appcast.xml",
                    SUPublicEDKey=key, SUEnableInstallerLauncherService=True,
                    SUEnableAutomaticChecks=True, SUAutomaticallyUpdate=True,
                    SURequireSignedFeed=True, SUVerifyUpdateBeforeExtraction=True)
        entitlements["com.apple.security.temporary-exception.mach-lookup.global-name"] = [
            info["CFBundleIdentifier"] + suffix for suffix in ("-spks", "-spki")
        ]
    else:
        info["TangWongInternalSmoke"] = True
    (bundle / "Info.plist").write_bytes(plistlib.dumps(info))
    (work / "mac.entitlements").write_bytes(plistlib.dumps(entitlements))


def compile_app():
    options = []
    sources = sorted(source.glob("*.swift"))
    if updates:
        options = ["-D", "MAC_UPDATER", "-F", sparkle, "-framework", "Sparkle",
                   "-Xlinker", "-rpath", "-Xlinker", "@executable_path/../Frameworks"]
        if sys.argv[2] == "rehearsal":
            options.extend(["-D", "MAC_UPDATER_REHEARSAL"])
        run("ditto", sparkle / "Sparkle.framework", bundle / "Frameworks/Sparkle.framework")
        shutil.copyfile(sparkle / "LICENSE", resources / "Sparkle-LICENSE.txt")
    else:
        # Only the ad-hoc build includes the read-only, silent smoke command.
        options = ["-D", "MAC_INTERNAL"]
    parts = []
    for arch in ("arm64", "x86_64"):
        parts.append(work / arch)
        run("xcrun", "swiftc", "-parse-as-library", "-swift-version", "5", "-O", "-whole-module-optimization",
            "-target", arch + "-apple-macosx" + setting("MACOSX_DEPLOYMENT_TARGET"),
            *options, *sources, "-o", parts[-1])
    run("xcrun", "lipo", "-create", *parts, "-output", binary)
    if set(subprocess.check_output(["xcrun", "lipo", "-archs", binary], text=True).split()) != {"arm64", "x86_64"}:
        raise ValueError("Expected a Universal 2 binary")


def icons():
    folder = source / "Assets.xcassets/AppIcon.appiconset"
    iconset = work / "AppIcon.iconset"
    iconset.mkdir()
    for slot in json.loads((folder / "Contents.json").read_text())["images"]:
        if slot["idiom"] == "mac":
            scale = "@2x" if slot["scale"] == "2x" else ""
            shutil.copyfile(folder / slot["filename"], iconset / ("icon_" + slot["size"] + scale + ".png"))
    run("iconutil", "-c", "icns", iconset, "-o", resources / "AppIcon.icns")


def layout():
    # Place the source and destination side by side without controlling the user's Finder.
    (volume / "Applications").symlink_to("/Applications")
    with DSStore.open(str(volume / ".DS_Store"), "w+") as store:
        store["."]["vSrn"] = ("long", 1)
        store["."]["icvl"] = ("type", b"icnv")
        store["."]["bwsp"] = dict(WindowBounds="{{200, 190}, {510, 265}}", ShowPathbar=False,
                                   ShowStatusBar=False, ShowSidebar=False, ShowToolbar=False, ShowTabView=False)
        store["."]["icvp"] = dict(viewOptionsVersion=1, arrangeBy="none", iconSize=108.0,
                                  textSize=14.0, labelOnBottom=True, showIconPreview=True,
                                  showItemInfo=False, backgroundType=0, gridSpacing=100.0)
        store["TangWong.app"]["Iloc"] = (128, 113)
        store["Applications"]["Iloc"] = (382, 113)


resources.mkdir(parents=True)
binary.parent.mkdir()
metadata()
icons()
layout()
compile_app()
