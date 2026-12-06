#!/usr/bin/env python3
"""Safely unpack a Dahab AI BrowserPod project JSON bundle."""
import argparse
import base64
import json
import pathlib
import re
import sys

MAX_BUNDLE_BYTES = 24 * 1024 * 1024
MAX_FILES = 250
MAX_TEXT_BYTES = 1024 * 1024
MAX_ASSET_BYTES = 2 * 1024 * 1024
MAX_ASSET_TOTAL_BYTES = 8 * 1024 * 1024
SAFE_SEGMENT = re.compile(r"[A-Za-z0-9._@+-]+")


def _destination(root: pathlib.Path, relative: object, seen: set[str]) -> pathlib.Path:
    if (not isinstance(relative, str) or not relative or len(relative) > 240
            or relative.startswith("/") or "\\" in relative or "\0" in relative):
        raise ValueError("Unsafe project path.")
    parts = relative.split("/")
    if any(not part or part in (".", "..") or not SAFE_SEGMENT.fullmatch(part) for part in parts):
        raise ValueError("Unsafe project path.")
    if relative in seen:
        raise ValueError("Duplicate project path.")
    seen.add(relative)
    target = root.joinpath(*parts)
    target.parent.mkdir(parents=True, exist_ok=True)
    resolved = target.resolve()
    if not resolved.is_relative_to(root):
        raise ValueError("Project path escapes target directory.")
    return resolved


def _validate_relative_path(relative: object, seen: set[str]) -> None:
    if (not isinstance(relative, str) or not relative or len(relative) > 240
            or relative.startswith("/") or "\\" in relative or "\0" in relative):
        raise ValueError("Unsafe project path.")
    parts = relative.split("/")
    if any(not part or part in (".", "..") or not SAFE_SEGMENT.fullmatch(part) for part in parts):
        raise ValueError("Unsafe project path.")
    if relative in seen:
        raise ValueError("Duplicate project path.")
    seen.add(relative)


def import_bundle(bundle_path: pathlib.Path, target_path: pathlib.Path) -> tuple[int, int]:
    raw = bundle_path.read_bytes()
    if len(raw) > MAX_BUNDLE_BYTES:
        raise ValueError("Project bundle exceeds 24 MiB.")
    bundle = json.loads(raw.decode("utf-8"))
    if not isinstance(bundle, dict) or bundle.get("format") != "dahab-ai-project" or bundle.get("version") not in (1, 2):
        raise ValueError("Unsupported Dahab AI project bundle.")
    files = bundle.get("files")
    assets = bundle.get("assets", [])
    if not isinstance(files, list) or not isinstance(assets, list) or len(files) + len(assets) > MAX_FILES:
        raise ValueError("Invalid file list or file count.")
    root = target_path.resolve()
    seen: set[str] = set()
    staged: list[tuple[pathlib.Path, bytes]] = []
    for item in files:
        if not isinstance(item, dict) or not isinstance(item.get("content"), str):
            raise ValueError("Invalid text file entry.")
        data = item["content"].encode("utf-8")
        if len(data) > MAX_TEXT_BYTES:
            raise ValueError("Text file exceeds 1 MiB.")
        relative = item.get("path")
        _validate_relative_path(relative, seen)
        staged.append((root.joinpath(*relative.split("/")), data))
    asset_total = 0
    for item in assets:
        if not isinstance(item, dict) or not isinstance(item.get("contentBase64"), str):
            raise ValueError("Invalid binary asset entry.")
        try:
            data = base64.b64decode(item["contentBase64"], validate=True)
        except (ValueError, TypeError) as exc:
            raise ValueError("Invalid binary asset Base64.") from exc
        if not data or len(data) > MAX_ASSET_BYTES or len(data) != item.get("bytes"):
            raise ValueError("Invalid binary asset size.")
        asset_total += len(data)
        if asset_total > MAX_ASSET_TOTAL_BYTES:
            raise ValueError("Binary assets exceed 8 MiB total.")
        relative = item.get("path")
        _validate_relative_path(relative, seen)
        staged.append((root.joinpath(*relative.split("/")), data))

    # Validate the complete bundle before touching the destination directory.
    root.mkdir(parents=True, exist_ok=True)
    for target, data in staged:
        resolved = target.resolve()
        if not resolved.is_relative_to(root):
            raise ValueError("Project path escapes target directory.")
        target.parent.mkdir(parents=True, exist_ok=True)
        resolved = target.resolve()
        if not resolved.is_relative_to(root):
            raise ValueError("Project path escapes target directory.")
        resolved.write_bytes(data)
    return len(files), len(assets)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("bundle", type=pathlib.Path)
    parser.add_argument("target", type=pathlib.Path)
    args = parser.parse_args()
    try:
        text_count, asset_count = import_bundle(args.bundle, args.target)
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        print(f"Bundle import failed: {exc}", file=sys.stderr)
        return 1
    print(f"Imported {text_count} text files and {asset_count} binary assets.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
