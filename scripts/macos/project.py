"""Read exactly the Release settings used for the distributed Mac application."""
import json
import subprocess


def release_settings():
    project = json.loads(subprocess.check_output([
        "plutil", "-convert", "json", "-o", "-", "apps/apple/TangWong.xcodeproj/project.pbxproj",
    ]))
    objects = project["objects"]
    root = objects[project["rootObject"]]
    target = next(objects[t] for t in root["targets"] if objects[t]["name"] == "TangWong")

    def settings(owner):
        configs = objects[owner["buildConfigurationList"]]["buildConfigurations"]
        return next(objects[c]["buildSettings"] for c in configs if objects[c]["name"] == "Release")

    return {**settings(root), **settings(target)}
