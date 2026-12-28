#!/usr/bin/env python3
"""Portable checks for the Apple project. Run with python3 scripts/check-apple.py."""

import json
import plistlib
import struct
import re
import xml.etree.ElementTree as ET
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1] / "apps" / "apple"
APP = ROOT / "TangWong"
PROJECT = ROOT / "TangWong.xcodeproj"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_metadata():
    info = plistlib.loads((APP / "Info.plist").read_bytes())
    require(info.get("TangWongHost") == "$(TANGWONG_HOST)", "App host must come from the build settings")
    for key in ("NSMicrophoneUsageDescription", "NSCameraUsageDescription"):
        require(info.get(key, "").strip(), f"Info.plist needs a purpose string for {key}")
    require(not info.get("NSAppTransportSecurity"), "Use HTTPS without App Transport Security exceptions")
    schemes = [s for item in info.get("CFBundleURLTypes", []) for s in item["CFBundleURLSchemes"]]
    site = (APP / "Site.swift").read_text(encoding="utf-8")
    callback = re.search(r'static let callbackScheme\s*=\s*"([^"]+)"', site)
    require(callback and callback[1] in schemes, "Register the sign-in callback scheme in Info.plist")

    entitlements = plistlib.loads((APP / "TangWong.entitlements").read_bytes())
    for key in ("app-sandbox", "network.client", "device.camera", "device.audio-input"):
        require(entitlements.get("com.apple.security." + key) is True, f"Missing macOS entitlement {key}")


def check_icons():
    folder = APP / "Assets.xcassets/AppIcon.appiconset"
    slots = json.loads((folder / "Contents.json").read_text(encoding="utf-8"))["images"]
    sizes = {(s, scale) for s in (16, 32, 128, 256, 512) for scale in (1, 2)}
    phone = 0
    for slot in slots:
        name = slot["filename"]
        require(Path(name).name == name, "Expected a local icon filename")
        header = (folder / name).read_bytes()[:26]
        require(header[:8] == b"\x89PNG\r\n\x1a\n", f"Not a PNG icon: {name}")
        width, height = struct.unpack(">II", header[16:24])
        require(width == height, f"Non-square icon: {name}")
        if slot["idiom"] == "mac":
            size = int(slot["size"].split("x")[0])
            scale = int(slot["scale"][0])
            require((size, scale) in sizes and width == size * scale, f"Wrong Mac size: {name}")
            sizes.remove((size, scale))
        else:
            require(slot["platform"] == "ios" and width == 1024 and header[25] == 2, "Expected RGB iOS icon")
            phone += 1
    require(not sizes and phone == 1, "Incomplete app icon catalog")


def check_project():
    scheme = ET.parse(PROJECT / "xcshareddata/xcschemes/TangWong.xcscheme")
    # Inspect only the source inventory and target IDs. Xcode validates the full OpenStep project.
    project = (PROJECT / "project.pbxproj").read_text(encoding="utf-8")
    project = re.sub(r"/\*.*?\*/", "", project, flags=re.S)
    # A plus sign ends an unquoted OpenStep string, even though it is valid in a Swift filename.
    require(
        not re.search(r'\bpath\s*=\s*[^";\n]*\+[^";\n]*\.swift\s*;', project),
        "Quote Swift paths containing '+' in the Xcode project",
    )
    paths = re.findall(r'\bpath\s*=\s*"?([^";\n]+\.swift)"?\s*;', project)
    sources = [file.name for folder in (APP, ROOT / "TangWongTests") for file in folder.rglob("*.swift")]
    require(
        sources and sorted(sources) == sorted(Path(p).name for p in paths),
        "Swift files on disk and in the Xcode project differ",
    )

    targets = set(re.findall(r"(\w{24})\s*=\s*\{\s*isa\s*=\s*PBXNativeTarget\s*;", project))
    references = scheme.findall(".//BuildableReference")
    for ref in references:
        require(ref.get("ReferencedContainer") == f"container:{PROJECT.name}", "Unexpected scheme container")
        require(ref.get("BlueprintIdentifier") in targets, f"Missing target for {ref.get('BlueprintName')}")
    app = scheme.find(".//LaunchAction//BuildableReference[@BlueprintName='TangWong']")
    tests = scheme.find(".//TestableReference[@skipped='NO']/BuildableReference[@BlueprintName='TangWongTests']")
    require(app is not None, "Shared scheme needs the TangWong application")
    require(tests is not None, "Shared scheme must run TangWongTests")
    print(f"Apple metadata and scheme verified, {len(sources)} Swift files referenced.")


if __name__ == "__main__":
    check_metadata()
    check_icons()
    check_project()
