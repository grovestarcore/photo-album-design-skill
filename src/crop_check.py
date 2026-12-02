#!/usr/bin/env python3
"""Verify that no crop cuts the protected subject box.

  python3 src/crop_check.py <album-dir>

Reads meta/spreads.json + the shared photos.json and prints JSON:
  { "photos": n, "cropped": n, "violations": [ {spread, page, file, keep, crop} ] }
Exit code 1 when a violation exists.
"""
import json
import os
import sys


def load_photos(album):
    for cand in (os.path.join(album, "photos.json"),
                 os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(album))), "_shared", "photos.json")):
        if os.path.exists(cand):
            return {p["file"]: p for p in json.load(open(cand, encoding="utf-8"))["photos"]}
    return {}


def inside(keep, win, tol=1e-6):
    kx, ky, kw, kh = keep
    wx, wy, ww, wh = win
    return (kx >= wx - tol and ky >= wy - tol
            and kx + kw <= wx + ww + tol and ky + kh <= wy + wh + tol)


def main():
    album = sys.argv[1]
    photos = load_photos(album)
    book = json.load(open(os.path.join(album, "meta", "spreads.json"), encoding="utf-8"))
    cropped = 0
    bad = []
    for sp in book["spreads"]:
        for el in sp["elements"]:
            if el.get("type") != "photo":
                continue
            name = os.path.basename(el["src"])
            keep = (photos.get(name) or {}).get("keep")
            if not keep:
                continue
            if el.get("crop"):
                cropped += 1
                win = el["crop"]
                if not inside(keep, win):
                    bad.append({"spread": sp["id"], "page": el["page"], "file": name,
                                "kind": "keep-cut", "keep": keep, "crop": win})
                # every detected face must survive the crop
                for f in (photos.get(name) or {}).get("faces", []):
                    if not inside(f, win):
                        bad.append({"spread": sp["id"], "page": el["page"], "file": name,
                                    "kind": "face-cut", "face": f, "crop": win})
                # and no edge may be shaved more than TRIM
                for side, amount in (("left", win[0]), ("right", 1 - (win[0] + win[2])),
                                     ("top", win[1]), ("bottom", 1 - (win[1] + win[3]))):
                    limit = 0.25 if el.get("page") == "spread" else 0.12
                    if amount > limit + 1e-6:
                        bad.append({"spread": sp["id"], "page": el["page"], "file": name,
                                    "kind": "deep-trim", "side": side, "amount": round(amount, 3)})
    # text with a halo must actually sit on a photograph
    onphoto_on_paper = []
    for sp in book["spreads"]:
        boxes = []
        for el in sp["elements"]:
            if el.get("type") == "photo":
                pages = [0, 1] if el.get("page") == "spread" else [el.get("page")]
                boxes.append((pages, el["x"], el["y"], el["w"], el["h"]))
        for el in sp["elements"]:
            if el.get("type") != "text" or not el.get("onPhoto"):
                continue
            pages = [0, 1] if el.get("page") == "spread" else [el.get("page")]
            cx = el["x"] + el["w"] / 2
            cy = el["y"] + el["h"] / 2
            hit = any(set(pages) & set(bp) and bx <= cx <= bx + bw and by <= cy <= by + bh
                      for bp, bx, by, bw, bh in boxes)
            if not hit:
                onphoto_on_paper.append({"spread": sp["id"], "page": el.get("page"),
                                        "text": str(el.get("text"))[:20]})
    out = {"album": album, "onphoto_on_paper": onphoto_on_paper, "photos": sum(1 for s in book["spreads"] for e in s["elements"] if e.get("type") == "photo"),
           "cropped": cropped, "violations": bad}
    print(json.dumps(out, ensure_ascii=False))
    sys.exit(1 if (bad or onphoto_on_paper) else 0)


if __name__ == "__main__":
    main()
