#!/usr/bin/env python3
"""Subset album fonts to the characters actually used, for a single-file HTML.

Usage:
  PYTHONPATH=<dir with fonttools> python3 src/subset_fonts.py <album-dir> [--out assets/fonts-subset]

Writes WOFF files and prints a JSON block to drop into album.json fonts[].embed.
"""
import argparse
import json
import os
import shutil
import sys

from fontTools import subset


def used_chars(album_dir):
    """Characters that actually get rendered: album title lines, copy texts, inline texts."""
    chars = set()
    album = json.load(open(album_json_path(album_dir), encoding="utf-8"))
    for key in ("title", "subtitle", "date"):
        chars.update(str(album.get(key, "")))
    copy_path = os.path.join(album_dir, "meta", "copy.json")
    if not os.path.exists(copy_path):
        copy_path = os.path.join(album_dir, "copy.json")
    if os.path.exists(copy_path):
        for item in json.load(open(copy_path, encoding="utf-8")).get("items", []):
            chars.update(str(item.get("text", "")))
    book_path = os.path.join(album_dir, "meta", "spreads.json")
    if not os.path.exists(book_path):
        book_path = os.path.join(album_dir, "spreads.json")
    if os.path.exists(book_path):
        for sp in json.load(open(book_path, encoding="utf-8")).get("spreads", []):
            for el in sp.get("elements", []):
                if el.get("type") == "text" and isinstance(el.get("text"), str):
                    chars.update(el["text"])
    base = set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz")
    base.update(' .,:;!?/|()-—·…、。，；：！？「」『』（）《》【】%&+×÷=@#*' + chr(34) + "'")
    return "".join(sorted(chars | base))


SKILL_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def resolve_font(album_dir, rel):
    """Find a font file next to the album, beside it, or inside the Skill."""
    if os.path.isabs(rel):
        return rel if os.path.exists(rel) else None
    candidates = [
        os.path.join(album_dir, rel),
        os.path.join(os.path.dirname(album_dir), rel),
        os.path.join(SKILL_ROOT, rel),
        os.path.join(SKILL_ROOT, "assets", os.path.basename(os.path.dirname(rel)), os.path.basename(rel)),
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return None


def album_json_path(album_dir):
    for cand in (os.path.join(album_dir, "meta", "album.json"), os.path.join(album_dir, "album.json")):
        if os.path.exists(cand):
            return cand
    return os.path.join(album_dir, "album.json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("album")
    ap.add_argument("--out", default="assets/fonts-subset")
    args = ap.parse_args()
    album_dir = os.path.abspath(args.album)
    out_dir = os.path.join(album_dir, args.out)
    os.makedirs(out_dir, exist_ok=True)
    # a changed font profile must not leave old WOFFs behind
    for old in os.listdir(out_dir):
        if old.endswith(".woff") or (old.startswith("OFL-") and old.endswith(".txt")):
            os.remove(os.path.join(out_dir, old))
    text = used_chars(album_dir)
    album = json.load(open(album_json_path(album_dir), encoding="utf-8"))
    result = []
    for f in album.get("fonts", []):
        src = resolve_font(album_dir, f["file"])
        if not src:
            print("missing font", f["file"], file=sys.stderr)
            continue
        options = subset.Options()
        options.flavor = "woff"
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        options.notdef_outline = True
        font = subset.load_font(src, options)
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(text=text)
        subsetter.subset(font)
        name = os.path.splitext(os.path.basename(src))[0] + ".woff"
        dst = os.path.join(out_dir, name)
        subset.save_font(font, dst, options)
        entry = {"family": f["family"], "embed": os.path.relpath(dst, album_dir),
                 "weight": f.get("weight", "400"), "kb": round(os.path.getsize(dst) / 1024)}
        stem = os.path.splitext(os.path.basename(src))[0].split("-")[0]
        ofl = os.path.join(os.path.dirname(src), "OFL-" + stem + ".txt")
        if os.path.exists(ofl):
            shutil.copy2(ofl, os.path.join(out_dir, "OFL-" + stem + ".txt"))
            entry["license"] = "OFL-" + stem + ".txt"
        result.append(entry)
    import hashlib
    digest = hashlib.sha1(text.encode("utf-8")).hexdigest()
    manifest = {"chars": len(text), "hash": digest, "fonts": result, "text": text}
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    print(json.dumps({"chars": len(text), "hash": digest, "fonts": result}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
