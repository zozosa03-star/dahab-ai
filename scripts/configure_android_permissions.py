#!/usr/bin/env python3
"""Add the least-privilege Android permissions used by Dahab AI's Capacitor app."""
from __future__ import annotations

import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)
ANDROID_NAME = f"{{{ANDROID_NS}}}name"
ANDROID_MAX_SDK = f"{{{ANDROID_NS}}}maxSdkVersion"

# Declare capabilities the app actually uses or is being prepared to use.
# Android still controls runtime grants; declarations do not silently grant access.
PERMISSIONS = (
    ("android.permission.INTERNET", None),
    ("android.permission.ACCESS_NETWORK_STATE", None),
    ("android.permission.CAMERA", None),
    ("android.permission.RECORD_AUDIO", None),
    ("android.permission.POST_NOTIFICATIONS", None),
    ("android.permission.READ_MEDIA_IMAGES", None),
    ("android.permission.READ_MEDIA_VIDEO", None),
    ("android.permission.READ_MEDIA_AUDIO", None),
    ("android.permission.READ_EXTERNAL_STORAGE", "32"),
)


def configure(path: Path) -> int:
    if not path.is_file():
        raise FileNotFoundError(f"Android manifest not found: {path}")
    tree = ET.parse(path)
    root = tree.getroot()
    if root.tag != "manifest":
        raise ValueError("Expected an Android <manifest> root element")

    existing = {}
    for element in root.findall("uses-permission"):
        name = element.get(ANDROID_NAME)
        if name:
            existing[name] = element

    changed = False
    # Android 11+ package visibility: expose the system text-to-speech service
    # so the native TTS plugin can initialize the device speech engine.
    queries = root.find("queries")
    if queries is None:
        queries = ET.Element("queries")
        application = root.find("application")
        if application is not None:
            root.insert(list(root).index(application), queries)
        else:
            root.append(queries)
        changed = True
    tts_intent = next(
        (
            item for item in queries.findall("intent")
            if any(
                action.get(ANDROID_NAME) == "android.intent.action.TTS_SERVICE"
                for action in item.findall("action")
            )
        ),
        None,
    )
    if tts_intent is None:
        tts_intent = ET.SubElement(queries, "intent")
        ET.SubElement(
            tts_intent,
            "action",
            {ANDROID_NAME: "android.intent.action.TTS_SERVICE"},
        )
        changed = True

    for name, max_sdk in PERMISSIONS:
        element = existing.get(name)
        if element is None:
            element = ET.Element("uses-permission", {ANDROID_NAME: name})
            root.insert(0, element)
            changed = True
        if max_sdk and element.get(ANDROID_MAX_SDK) != max_sdk:
            element.set(ANDROID_MAX_SDK, max_sdk)
            changed = True

    # Camera/microphone hardware is optional; the app can still install on devices
    # that do not provide either feature.
    for feature_name in ("android.hardware.camera", "android.hardware.microphone"):
        found = any(
            item.get(ANDROID_NAME) == feature_name
            for item in root.findall("uses-feature")
        )
        if not found:
            feature = ET.Element(
                "uses-feature",
                {ANDROID_NAME: feature_name, f"{{{ANDROID_NS}}}required": "false"},
            )
            root.insert(0, feature)
            changed = True

    if changed:
        tree.write(path, encoding="utf-8", xml_declaration=True)
    return len(PERMISSIONS)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    try:
        count = configure(args.manifest)
    except (OSError, ET.ParseError, ValueError) as error:
        print(f"Android permission configuration failed: {error}", file=sys.stderr)
        return 1
    print(f"Verified {count} Android permission declarations in {args.manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
