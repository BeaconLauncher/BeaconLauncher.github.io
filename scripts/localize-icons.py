#!/usr/bin/env python3
"""Download the minecraft.wiki render icons referenced by the JSONs into
assets/images/wiki-icons/ with clean names (oak-sapling.png) and rewrite
the JSONs to point at the local copies.

Every icon referenced by a version ending in -wasm is also saved as
<name>-wasm.png so it can be tagged. Existing files are never
overwritten, so edited -wasm variants survive re-runs.
"""
import json
import os
import re
import shutil
import subprocess
import urllib.request

ICON_DIR = os.path.join("assets", "images", "wiki-icons")
TMP = "/tmp/wiki-icons-raw"
UA = "BeaconLauncher-icon-sync/1.0 (github.com/BeaconLauncher)"
JSONS = ["assets/json/base.json", "assets/json/base-downloads.json"]


def local_name(url):
    fn = url.rsplit("/", 1)[-1]
    fn = fn.replace("%28", "(").replace("%29", ")").replace("%27", "'")
    base = fn.rsplit(".", 1)[0]
    base = re.sub(r"\((?:[NESWUD]+|item|texture|inventory)\)", "", base)
    base = re.sub(r"_+", "_", base).strip("_")
    base = re.sub(r"(_JE\d+)*(_BE\d+)?$", "", base).strip("_")
    name = base.lower().replace("_", "-").replace(" ", "-").replace("'", "")
    return "pig" if name == "temperate-pig" else name


def ext_of(url):
    return ".gif" if url.endswith(".gif") else ".png"


def collect():
    pairs = {}
    for path in JSONS:
        for e in json.load(open(path)):
            ic = e.get("icon", "")
            if ic.startswith("https://minecraft.wiki/"):
                suffix = "-wasm" if e["version"].endswith("-wasm") else ""
                pairs.setdefault(ic, set()).add(local_name(ic) + suffix + ext_of(ic))
    return pairs


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    r = subprocess.run(["wget", "-q", "-U", UA, "-O", dest, url])
    if r.returncode != 0 or not os.path.exists(dest) or os.path.getsize(dest) == 0:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as resp, open(dest, "wb") as f:
            f.write(resp.read())


def main():
    os.makedirs(ICON_DIR, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    pairs = collect()
    raw = {}
    for url in sorted(pairs):
        dest = os.path.join(TMP, url.rsplit("/", 1)[-1])
        download(url, dest)
        raw[url] = dest
    new, skipped = 0, 0
    for url, names in sorted(pairs.items()):
        for n in sorted(names):
            target = os.path.join(ICON_DIR, n)
            if os.path.exists(target):
                skipped += 1
                continue
            shutil.copyfile(raw[url], target)
            new += 1
    for path in JSONS:
        data = json.load(open(path))
        changed = 0
        for e in data:
            ic = e.get("icon", "")
            if ic.startswith("https://minecraft.wiki/"):
                suffix = "-wasm" if e["version"].endswith("-wasm") else ""
                e["icon"] = "./" + ICON_DIR + "/" + local_name(ic) + suffix + ext_of(ic)
                changed += 1
        with open(path, "w") as f:
            json.dump(data, f, indent=1)
        print(f"{path}: {changed} icons localized")
    print(f"{new} new files saved, {skipped} already existed in {ICON_DIR}/")


if __name__ == "__main__":
    main()
