#!/usr/bin/env python3
"""Subject boxes from Apple's Vision framework (faces + humans), and the resulting keep box.

  python3 src/subjects.py <photos-dir> --json <photos.json> [--pad 0.08]

Writes for every photo:
  faces:    [[x,y,w,h], ...]   normalised, origin top-left
  humans:   [[x,y,w,h], ...]
  keep:     union of faces (padded 20%) and humans (padded 8%)
"""
import argparse
import json
import os
import subprocess
import sys

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FACEBOX = os.path.join(SKILL, "tools", "facebox")


def detect(files):
    if not os.path.exists(FACEBOX):
        sys.exit("tools/facebox missing: run bash tools/build_facebox.sh (macOS + Xcode Command Line Tools)")
    try:
        out = subprocess.run([FACEBOX] + files, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        sys.exit("facebox timed out after 120s")
    if out.returncode != 0:
        sys.exit("facebox failed: " + out.stderr[-400:])
    return {r["file"]: r for r in json.loads(out.stdout)}


def pad(box, p):
    x, y, w, h = box
    x0 = max(0.0, x - w * p)
    y0 = max(0.0, y - h * p)
    x1 = min(1.0, x + w * (1 + p))
    y1 = min(1.0, y + h * (1 + p))
    return [x0, y0, x1 - x0, y1 - y0]


def merge(a, b):
    if a is None:
        return list(b)
    x0 = min(a[0], b[0])
    y0 = min(a[1], b[1])
    x1 = max(a[0] + a[2], b[0] + b[2])
    y1 = max(a[1] + a[3], b[1] + b[3])
    return [x0, y0, x1 - x0, y1 - y0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photos")
    ap.add_argument("--json", required=True)
    ap.add_argument("--pad", type=float, default=0.08)
    a = ap.parse_args()

    with open(a.json, encoding="utf-8") as fh:
        data = json.load(fh)
    paths = [os.path.abspath(os.path.join(a.photos, p["file"])) for p in data["photos"]]
    found = detect(paths)

    for p in data["photos"]:
        r = found.get(p["file"], {"faces": [], "humans": []})
        faces = [[round(float(v), 4) for v in [b["x"], b["y"], b["w"], b["h"]]] for b in r["faces"]]
        humans = [[round(float(v), 4) for v in [b["x"], b["y"], b["w"], b["h"]]] for b in r["humans"]]
        p["faces"] = faces
        p["humans"] = humans
        p.pop("subjects", None)

        keep = None
        for f in faces:
            keep = merge(keep, pad(f, 0.20))
        for h in humans:
            keep = merge(keep, pad(h, a.pad))
        if keep is None:
            keep = [0.0, 0.0, 1.0, 1.0]          # nothing detected: allow no crop at all
            p["keep_all"] = True
        p["keep"] = [round(float(v), 4) for v in keep]

    data["keep_source"] = "vision"
    with open(a.json, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    stats = {
        "photos": len(data["photos"]),
        "with_faces": sum(1 for p in data["photos"] if p.get("faces")),
        "no_subject": sum(1 for p in data["photos"] if p.get("keep_all")),
        "avg_keep_w": round(sum(p["keep"][2] for p in data["photos"]) / len(data["photos"]), 3) if data["photos"] else 0,
    }
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
