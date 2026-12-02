#!/usr/bin/env python3
"""Match white balance and exposure across a photo set so the album reads as one shoot.

Usage:
  python3 src/grade_photos.py <album-dir> [--src photos] [--dest photos/graded] [--strength 0.7] [--quality 92]
"""
import argparse
import hashlib
import json
import os

import numpy as np
from PIL import Image, ImageOps

EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def stats(path, box=256):
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        small = im.resize((box, box), Image.Resampling.BILINEAR)
    a = np.asarray(small).astype(np.float32) / 255.0
    return a.reshape(-1, 3).mean(axis=0)


def filmic(arr, saturation=0.92, contrast=0.10, lift=0.015):
    """Gentle film curve: lift blacks, soft S-curve, mild desaturation."""
    lum = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    arr = lum[..., None] + (arr - lum[..., None]) * saturation
    arr = lift + arr * (1 - lift)
    # smooth S-curve around 0.5
    arr = 0.5 + (arr - 0.5) * (1 + contrast) - (arr - 0.5) ** 3 * contrast * 1.2
    return np.clip(arr, 0, 1)


SHADOW_TONE = np.array([-0.024, 0.004, 0.040], dtype=np.float32)   # teal
HIGHLIGHT_TONE = np.array([0.034, 0.012, -0.018], dtype=np.float32)  # warm


def split_tone(arr, strength=0.7):
    """Cool shadows, warm highlights."""
    lum = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    sh = np.clip(1.0 - lum * 1.5, 0, 1) ** 1.4
    hi = np.clip((lum - 0.42) * 1.8, 0, 1) ** 1.2
    tint = sh[..., None] * SHADOW_TONE + hi[..., None] * HIGHLIGHT_TONE
    return np.clip(arr + tint * strength, 0, 1)


def add_grain(arr, rng, amount=0.018, size=1.6):
    """Coarse luminance grain, stronger in the shadows."""
    h, w, _ = arr.shape
    step = max(1, int(round(size)))
    gh, gw = max(1, h // step), max(1, w // step)
    noise = rng.normal(0.0, 1.0, (gh, gw)).astype(np.float32)
    small = np.clip(noise * 0.5 + 0.5, 0, 1)
    up = np.asarray(Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BILINEAR),
                    dtype=np.float32) / 255.0 * 2 - 1
    lum = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    weight = amount * (0.6 + 0.4 * (1.0 - lum))
    return np.clip(arr + up[..., None] * weight[..., None], 0, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("album")
    ap.add_argument("--src", default="photos/sources")
    ap.add_argument("--dest", default="photos/graded")
    ap.add_argument("--strength", type=float, default=0.7)
    ap.add_argument("--quality", type=int, default=92)
    ap.add_argument("--style", default="match", choices=["match", "filmic"])
    ap.add_argument("--saturation", type=float, default=0.92)
    ap.add_argument("--contrast", type=float, default=0.10)
    ap.add_argument("--lift", type=float, default=0.015)
    ap.add_argument("--grain", type=float, default=0.012, help="grain amplitude (0 = off)")
    ap.add_argument("--grain-size", type=float, default=1.6, help="grain coarseness in px")
    ap.add_argument("--split", type=float, default=0.85, help="split-tone strength (0 = off)")
    ap.add_argument("--scene-map", default=None, help="JSON: scene -> [file]; each scene keeps part of its own tone")
    ap.add_argument("--scene-pull", type=float, default=0.55, help="0 = keep scene tone, 1 = fully match book average")
    args = ap.parse_args()

    album = os.path.abspath(args.album)
    src_dir = os.path.join(album, args.src)
    dst_dir = os.path.join(album, args.dest)
    os.makedirs(dst_dir, exist_ok=True)

    files = sorted(f for f in os.listdir(src_dir)
                   if os.path.splitext(f)[1].lower() in EXTS and not f.startswith("."))
    means = {f: stats(os.path.join(src_dir, f)) for f in files}
    target = np.median(np.stack(list(means.values())), axis=0)

    scene_of = {}
    if args.scene_map:
        scene_map = json.load(open(args.scene_map, encoding="utf-8"))
        for scene, names in scene_map.items():
            for n in names:
                scene_of[n] = scene
        for scene in scene_map:
            group = [means[n] for n in scene_map[scene] if n in means]
            if not group:
                continue
            scene_target = np.median(np.stack(group), axis=0)
            blended = target * args.scene_pull + scene_target * (1 - args.scene_pull)
            for n in scene_map[scene]:
                if n in means:
                    means[n] = means[n] * 0 + blended
                    scene_of[n] = scene

    manifest = {"target": [round(float(x), 4) for x in target], "strength": args.strength,
                "style": args.style, "grain": args.grain, "split": args.split, "files": []}
    for f in files:
        with Image.open(os.path.join(src_dir, f)) as raw:
            im = ImageOps.exif_transpose(raw).convert("RGB")
            arr = np.asarray(im).astype(np.float32) / 255.0
        m = means[f]
        gain = np.clip(target / np.maximum(m, 1e-4), 0.8, 1.25)
        gain = 1.0 + (gain - 1.0) * args.strength
        out = np.clip(arr * gain.reshape(1, 1, 3), 0, 1)
        if args.style == "filmic":
            out = filmic(out, args.saturation, args.contrast, args.lift)
            if args.split > 0:
                out = split_tone(out, args.split)
            if args.grain > 0:
                rng = np.random.default_rng(int(hashlib.sha256(f.encode('utf-8')).hexdigest()[:8], 16))
                out = add_grain(out, rng, args.grain, args.grain_size)
        Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(
            os.path.join(dst_dir, os.path.splitext(f)[0] + '.jpg'), "JPEG", quality=args.quality, optimize=True)
        manifest["files"].append({"file": f, "scene": scene_of.get(f, ""), "gain": [round(float(g), 4) for g in gain]})

    with open(os.path.join(dst_dir, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    print(json.dumps({"count": len(files), "target": manifest["target"], "dest": dst_dir}, ensure_ascii=False))


if __name__ == "__main__":
    main()