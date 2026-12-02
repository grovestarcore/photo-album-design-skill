#!/usr/bin/env python3
"""Analyze a photo set for album layout.

Usage:
  python3 src/analyze_photos.py <photos-dir> [-o photos.json] [--sheet overview.jpg]
"""
import argparse
import csv
import json
import os
from datetime import datetime

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps


def hexcol(rgb):
    return "#%02X%02X%02X" % tuple(int(max(0, min(255, c))) for c in rgb)


def palette(im, k=5):
    small = im.convert("RGB").resize((160, 160))
    q = small.quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    cols = sorted(q.getcolors(), reverse=True)
    out = []
    pal = q.getpalette()
    for count, idx in cols:
        r, g, b = pal[idx * 3: idx * 3 + 3]
        if min(r, g, b) > 238:
            continue
        out.append({"hex": hexcol((r, g, b)), "share": round(count / 25600, 3)})
    return out[:4]


def subject_focus(im):
    small = im.convert("RGB").resize((240, 320))
    arr = np.asarray(small).astype(np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    y = 0.299 * r + 0.587 * g + 0.114 * b
    cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    mask = (cb >= 77) & (cb <= 127) & (cr >= 133) & (cr <= 173) & (y > 40) & (y < 250)
    skin = float(mask.mean())
    if skin < 0.004:
        return [0.5, 0.4], skin
    ys, xs = np.nonzero(mask)
    return [round(float(xs.mean() / mask.shape[1]), 3), round(float(ys.mean() / mask.shape[0]), 3)], skin


def dhash(im):
    g = np.asarray(im.convert("L").resize((9, 8), Image.Resampling.LANCZOS)).astype(np.int16)
    bits = (g[:, 1:] > g[:, :-1]).flatten()
    v = 0
    for bit in bits:
        v = (v << 1) | int(bit)
    return "%016x" % v


def blur_score(gray):
    g = np.asarray(gray.resize((256, 256), Image.Resampling.LANCZOS)).astype(np.float32) / 255.0
    lap = (-4 * g + np.roll(g, 1, 0) + np.roll(g, -1, 0) + np.roll(g, 1, 1) + np.roll(g, -1, 1))
    return float(lap[1:-1, 1:-1].var())


def analyze(path):
    with Image.open(path) as raw:
        im = ImageOps.exif_transpose(raw).convert("RGB")
        exif = raw.getexif()
        date = exif.get(36867) or exif.get(306) or ""
    w, h = im.size
    ratio = w / h
    arr = np.asarray(im.resize((256, 256))).astype(np.float32) / 255.0
    luma = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    mx, mn = arr.max(axis=2), arr.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-5), 0)
    warmth = float((arr[..., 0] - arr[..., 2]).mean())
    gray = im.convert("L")
    edges = np.asarray(gray.resize((320, 320)).filter(ImageFilter.FIND_EDGES)).astype(np.float32) / 255.0
    focus, skin = subject_focus(im)
    small = np.asarray(gray.resize((256, 256))).astype(np.float32) / 255.0
    return {
        "file": os.path.basename(path),
        "width": w,
        "height": h,
        "ratio": round(ratio, 4),
        "orientation": "landscape" if ratio > 1.05 else "portrait" if ratio < 0.95 else "square",
        "luma": round(float(luma.mean()), 3),
        "contrast": round(float(luma.std()), 3),
        "saturation": round(float(sat.mean()), 3),
        "warmth": round(warmth, 3),
        "detail": round(float(edges.std()), 3),
        "palette": palette(im),
        "subject": focus,
        "focus": [focus[0], round(min(0.62, max(0.28, focus[1] - 0.04)), 3)],
        "skin": round(skin, 4),
        "date": str(date),
        "dhash": dhash(im),
        "blur": round(blur_score(gray), 5),
        "clip_high": round(float((small > 0.98).mean()), 4),
        "clip_low": round(float((small < 0.02).mean()), 4),
        "bytes": os.path.getsize(path),
    }


def hamming(a, b):
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def make_sheet(files, out, cols=5, cell=320):
    rows = (len(files) + cols - 1) // cols
    label = 28
    canvas = Image.new("RGB", (cols * (cell + 14) + 14, rows * (cell + label + 14) + 14), (246, 243, 237))
    draw = ImageDraw.Draw(canvas)
    for i, f in enumerate(files):
        im = Image.open(f)
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((cell, cell), Image.Resampling.LANCZOS)
        x = 14 + (i % cols) * (cell + 14)
        y = 14 + (i // cols) * (cell + label + 14)
        canvas.paste(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
        draw.text((x, y + cell + 6), os.path.basename(f)[:34], fill=(40, 40, 40))
    canvas.save(out, quality=88)
    return canvas.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photos")
    ap.add_argument("-o", "--out", default=None)
    ap.add_argument("--sheet", default=None)
    args = ap.parse_args()
    exts = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}
    photos_dir = args.photos
    # quick-start puts originals in photos/sources; accept either the wrapper or the source dir
    if not any(os.path.splitext(f)[1].lower() in exts and not f.startswith(".")
               for f in os.listdir(photos_dir)):
        nested = os.path.join(photos_dir, "sources")
        if os.path.isdir(nested):
            photos_dir = nested
    files = sorted(os.path.join(photos_dir, f) for f in os.listdir(photos_dir)
                   if os.path.splitext(f)[1].lower() in exts and not f.startswith("."))
    photos = [analyze(f) for f in files]
    for p in photos:
        p["group"] = None
    group = 0
    for i, p in enumerate(photos):
        if p["group"] is not None:
            continue
        group += 1
        p["group"] = group
        for q in photos[i + 1:]:
            if q["group"] is None and hamming(p["dhash"], q["dhash"]) <= 6:
                q["group"] = group
    blurs = sorted(p["blur"] for p in photos)
    blur_cut = blurs[max(0, int(len(blurs) * 0.2) - 1)] if blurs else 0
    for p in photos:
        flags = []
        if p["blur"] <= blur_cut:
            flags.append("blurry")
        if p["clip_high"] > 0.06:
            flags.append("overexposed")
        if p["clip_low"] > 0.15:
            flags.append("underexposed")
        if sum(1 for q in photos if q["group"] == p["group"]) > 1:
            flags.append("duplicate")
        p["flags"] = flags
        p["score"] = round(max(0.0, min(1.0, (p["blur"] / max(blur_cut * 3, 1e-6)) * 0.6 + p["detail"] * 2.0 - p["clip_high"] * 0.5)), 3)

    out = args.out or os.path.join(args.photos, "..", "photos.json")
    data = {"count": len(photos), "generated": datetime.now().isoformat(timespec="seconds"), "photos": photos}
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)

    csv_path = os.path.join(os.path.dirname(os.path.abspath(out)), "select.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["file", "score", "flags", "group", "orientation", "ratio", "luma"])
        for p in photos:
            w.writerow([p["file"], p["score"], "|".join(p["flags"]), p["group"], p["orientation"], p["ratio"], p["luma"]])

    if args.sheet:
        os.makedirs(os.path.dirname(os.path.abspath(args.sheet)), exist_ok=True)
        print("sheet", make_sheet(files, args.sheet))
    print(json.dumps({"count": len(photos), "wrote": os.path.abspath(out), "select": csv_path,
                      "duplicates": sum(1 for p in photos if "duplicate" in p["flags"])}, ensure_ascii=False))


if __name__ == "__main__":
    main()