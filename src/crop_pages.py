#!/usr/bin/env python3
"""Split sheet images (two book pages side by side) into trimmed page images."""
import sys
import os
from PIL import Image

src, dst, w, h, bleed = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
os.makedirs(dst, exist_ok=True)
files = sorted(f for f in os.listdir(src) if f.endswith('.png'))
made = 0
for i, f in enumerate(files):
    im = Image.open(os.path.join(src, f)).convert('RGB')
    sw, sh = im.size
    for side in (0, 1):
        left = side * w + bleed
        top = bleed
        box = (left, top, left + w, top + h)
        box = (max(0, box[0]), max(0, box[1]), min(sw, box[2]), min(sh, box[3]))
        page = im.crop(box)
        if page.size != (w, h):
            canvas = Image.new('RGB', (w, h), (244, 239, 229))
            canvas.paste(page, (0, 0))
            page = canvas
        n = i * 2 + side + 1
        page.save(os.path.join(dst, 'page-%02d.png' % n), optimize=True)
        made += 1
print('{"pages": %d, "sheets": %d}' % (made, len(files)))
