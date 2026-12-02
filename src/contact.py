#!/usr/bin/env python3
"""Build a contact sheet from review/shots/*.png.

This is a review-stage tool: it only reads review/shots, never export/.
The export stage (export.mjs) never reads review/shots either — the two are independent.

Usage:
  python3 src/contact.py <album-dir> [--cols 2] [--width 900] [--out review/contact.jpg]
"""
import argparse
import glob
import os

from PIL import Image, ImageDraw

LABEL_H = 22
PAD = 12


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("album")
    ap.add_argument("--cols", type=int, default=2)
    ap.add_argument("--width", type=int, default=900)
    ap.add_argument("--out", default="review/contact.jpg")
    ap.add_argument("--quality", type=int, default=86)
    args = ap.parse_args()

    album = os.path.abspath(args.album)
    shots_dir = os.path.join(album, "review", "shots")
    files = sorted(glob.glob(os.path.join(shots_dir, "*.png")))
    if not files:
        raise SystemExit("no screenshots in review/shots; run: node src/shoot.mjs <album> --out review/shots --scale 2")

    tiles = []
    for f in files:
        im = Image.open(f).convert("RGB")
        ratio = args.width / im.width
        tiles.append((os.path.basename(f),
                      im.resize((args.width, max(1, int(im.height * ratio))), Image.Resampling.LANCZOS)))

    cell_w = args.width
    cell_h = max(t[1].height for t in tiles)
    rows = (len(tiles) + args.cols - 1) // args.cols
    sheet = Image.new("RGB", (args.cols * (cell_w + PAD) + PAD, rows * (cell_h + LABEL_H + PAD) + PAD),
                      (238, 234, 226))
    draw = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(tiles):
        r, c = divmod(i, args.cols)
        x = PAD + c * (cell_w + PAD)
        y = PAD + r * (cell_h + LABEL_H + PAD)
        sheet.paste(im, (x, y))
        draw.text((x + 2, y + im.height + 4), name, fill=(90, 84, 74))

    out = os.path.join(album, args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out, "JPEG", quality=args.quality, optimize=True)
    print("%s %dx%d from %d shots" % (out, sheet.width, sheet.height, len(tiles)))


if __name__ == "__main__":
    main()
