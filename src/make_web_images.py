#!/usr/bin/env python3
"""Create screen-size image derivatives.

Usage:
  python3 src/make_web_images.py <album-dir> [--max 2000] [--quality 82] [--force]
"""
import argparse
import hashlib
import json
import os
import numpy as np
from PIL import Image, ImageOps

EXTS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def resolve_dirs(album, src_arg, dest_arg):
    """Work out src/dest for three calling styles.

    1. album dir with meta/        -> photos/sources -> photos/embed (album relative)
    2. shared source dir           -> . -> ../embed (sibling of the source dir)
    3. explicit --src / --dest     -> absolute or album relative, untouched
    """
    album = os.path.abspath(album)
    has_meta = os.path.exists(os.path.join(album, "meta", "album.json"))
    looks_like_sources = (not has_meta) and any(
        f.lower().endswith((".jpg", ".jpeg", ".png")) for f in os.listdir(album))

    if src_arg is None:
        src = album if looks_like_sources else os.path.join(album, "photos", "sources")
    else:
        src = src_arg if os.path.isabs(src_arg) else os.path.join(album, src_arg)

    if dest_arg is None:
        dest = os.path.join(os.path.dirname(src), "embed") if looks_like_sources \
            else os.path.join(album, "photos", "embed")
    else:
        dest = dest_arg if os.path.isabs(dest_arg) else os.path.join(album, dest_arg)

    src, dest = os.path.normpath(src), os.path.normpath(dest)
    if dest == src or dest.startswith(src + os.sep):
        raise SystemExit("dest must not be inside src: " + dest)
    if os.sep + "photos" + os.sep + "photos" + os.sep in dest + os.sep:
        raise SystemExit("refusing to nest photos/photos: " + dest + " (use --dest ../embed)")
    return src, dest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("album")
    ap.add_argument("--max", type=int, default=1400)
    ap.add_argument("--quality", type=int, default=74)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dest", default=None, help="output dir (absolute or album relative); default photos/embed")
    ap.add_argument("--src", default=None, help="source dir (absolute or album relative); default photos/sources")
    ap.add_argument("--grain", type=float, default=0.0, help="add grain after resizing (0 = off)")
    args = ap.parse_args()
    src, dst = resolve_dirs(args.album, args.src, args.dest)
    os.makedirs(dst, exist_ok=True)
    made, skipped = 0, 0
    for name in sorted(os.listdir(src)):
        ext = os.path.splitext(name)[1].lower()
        if ext not in EXTS or name.startswith("."):
            continue
        out = os.path.join(dst, os.path.splitext(name)[0] + ".jpg")
        if os.path.exists(out) and not args.force:
            skipped += 1
            continue
        with Image.open(os.path.join(src, name)) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((args.max, args.max), Image.Resampling.LANCZOS)
            if args.grain > 0:
                rng = np.random.default_rng(int(hashlib.sha256(name.encode('utf-8')).hexdigest()[:8], 16))
                arr = np.asarray(im).astype(np.float32) / 255.0
                noise = rng.normal(0, 1, arr.shape[:2]).astype(np.float32)
                lum = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
                weight = args.grain * (0.6 + 0.4 * (1 - lum))
                arr = np.clip(arr + noise[..., None] * weight[..., None], 0, 1)
                im = Image.fromarray((arr * 255 + 0.5).astype(np.uint8))
            im.save(out, "JPEG", quality=args.quality, optimize=True)
        made += 1
    manifest = {"source": src, "output": dst, "max": args.max, "quality": args.quality, "grain": args.grain,
                "count": made + skipped, "made": made}
    with open(os.path.join(dst, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    print(json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    main()