#!/usr/bin/env python3
"""Lay out one wedding album (Guilin set) with crop-aware, varied pagination.

Legacy sample: it still runs one photo per page. New projects follow the page rule in
SKILL.md (pages ≈ photos / 2) and the duo / grid recipes in references/spread-recipes.md.
"""

Rules
  * photos may bleed, may cross the gutter (SPREAD), and may be cropped;
  * a crop is only allowed when it keeps the subject box ("keep" from subjects.py) fully visible;
  * the layout mixes full-spread images, cropped heroes, cropped pairs and ratio-locked stacks.

Usage: python3 make_book.py <album-dir> --aspect square|landscape|portrait --size 254x254
"""
import argparse
import json
import os
import re

TITLE = "山水一程"
NAMES = "马树田 · 曹伟"
DATE = "2023.09"

CHAPTERS = [
    ("红妆", "RED", (1869, 1884), "盖头掀起来，光落在红上。"),
    ("白纱", "WHITE", (1889, 1922), "教堂的花，开在光里。"),
    ("礼服", "GOWN", (1955, 1969), "紫色背景，把礼服衬得更亮。"),
    ("漓江", "RIVER", (1994, 2033), "竹筏靠岸，山在水里。"),
    ("草坪", "MEADOW", (2052, 2065), "草地上走一段，再回头。"),
    ("竹筏", "RAFT", (2070, 2080), "他撑着筏，她坐在船头。"),
    ("夜航", "NIGHT", (2100, 2124), "灯灭之后，江面还在。"),
]
LINES = {
    "红妆": ["湖边木栈道上", "两个人正面站定", "他侧过脸看她"],
    "白纱": ["教堂里的长裙", "彩窗底下的两个人", "白墙窗前的合影"],
    "礼服": ["紫色背景前的合影", "礼服上的亮片", "两个人面对面站着"],
    "漓江": ["江边牵手走", "头纱被风吹起来", "坐在江边石阶上"],
    "草坪": ["草坪上的合影", "他靠在栏杆上", "捧花递到她手边"],
    "竹筏": ["他撑着长篙", "她坐在船头", "江心的竹筏"],
    "夜航": ["灯笼亮起来", "竹筏停在江心", "江面暗下去"],
}
PALETTE = {"paper": "#F4EFE5", "ink": "#211E19", "muted": "#6E6558", "body": "#5B5347",
           "line": "#C8BCA8", "accent": "#A23B2A", "deep": "#1F2A2A"}
TYPE = {
    "display": {"font": "Noto Serif SC", "size": 44, "leading": 1.18, "tracking": 0.2, "weight": 300},
    "chapter": {"font": "Noto Serif SC", "size": 34, "leading": 1.1, "tracking": 0.12, "weight": 300},
    "quote": {"font": "Noto Serif SC", "size": 12, "leading": 1.8, "tracking": 0.04, "weight": 400, "color": "body"},
    "subtitle": {"font": "Noto Serif SC", "size": 12, "leading": 1.5, "tracking": 0.14, "weight": 400},
    "label": {"font": "IBM Plex Sans SC", "size": 8, "leading": 1.3, "tracking": 0.3, "weight": 400, "color": "muted"},
    "micro": {"font": "IBM Plex Sans SC", "size": 6.5, "leading": 1, "tracking": 0.34, "weight": 400, "color": "muted"},
    "caption": {"font": "Noto Serif SC", "size": 8.5, "leading": 1.5, "tracking": 0.05, "weight": 400, "color": "muted"},
    "folio": {"font": "IBM Plex Sans SC", "size": 7.5, "leading": 1, "tracking": 0.18, "weight": 400, "color": "muted"},
    "latin": {"font": "Cormorant Garamond", "size": 40, "leading": 1.1, "tracking": 0.08, "weight": 300},
}
FONTS = [
    {"family": "Noto Serif SC", "file": "assets/fonts/NotoSerifSC-VF.ttf", "weight": "200 900"},
    {"family": "Cormorant Garamond", "file": "assets/fonts/CormorantGaramond-VF.ttf", "weight": "300 700"},
    {"family": "IBM Plex Sans SC", "file": "assets/fonts/IBMPlexSansSC-Regular.ttf", "weight": "400"},
]

PAGE = (1.0, 1.0)


def fit(ratio, max_w, max_h):
    pa = PAGE[0] / PAGE[1]
    if ratio >= pa:
        w = max_w
        h = w * pa / ratio
        if h > max_h:
            h = max_h
            w = h * ratio / pa
    else:
        h = max_h
        w = h * ratio / pa
        if w > max_w:
            w = max_w
            h = w * pa / ratio
    return w, h


def centre(ratio, max_w, max_h):
    w, h = fit(ratio, max_w, max_h)
    return ((1 - w) / 2, (1 - h) / 2, w, h)


TRIM = 0.12          # never shave more than 12% off any single edge


def crop_window(photo_ratio, box_ratio, keep):
    """Visible source window [x, y, w, h]: keeps the subject AND trims at most TRIM per edge.

    A bigger crop may look nicer, but an undetected person (back to camera, night scene) can
    disappear in it, so trimming stays conservative.
    """
    if keep is None:
        return None
    if photo_ratio >= box_ratio:
        f = box_ratio / photo_ratio
        if f >= 0.999:
            return (0.0, 0.0, 1.0, 1.0)
        lo = max(0.0, keep[0] + keep[2] - f, 1 - f - TRIM)
        hi = min(1.0 - f, keep[0], TRIM)
        if lo > hi + 1e-6:
            return None
        return (round((lo + hi) / 2, 4), 0.0, round(f, 4), 1.0)
    f = photo_ratio / box_ratio
    if f >= 0.999:
        return (0.0, 0.0, 1.0, 1.0)
    lo = max(0.0, keep[1] + keep[3] - f, 1 - f - TRIM)
    hi = min(1.0 - f, keep[1], TRIM)
    if lo > hi + 1e-6:
        return None
    return (0.0, round((lo + hi) / 2, 4), 1.0, round(f, 4))


def place(photos, page, name, box, ratio=None):
    """Photo element: box is (x,y,w,h) page fractions; crops only if the subject allows it."""
    x, y, w, h = box
    p = photos[name]
    el = {"type": "photo", "page": page, "x": round(x, 4), "y": round(y, 4),
          "w": round(w, 4), "h": round(h, 4), "src": "photos/sources/" + name, "fit": "cover"}
    box_ratio = ratio if ratio is not None else (w * PAGE[0]) / (h * PAGE[1])
    keep = p.get("keep") or (0.25, 0.2, 0.5, 0.6)
    el["focus"] = [round(min(0.95, max(0.05, keep[0] + keep[2] / 2)), 3),
                   round(min(0.95, max(0.05, keep[1] + keep[3] / 2)), 3)]
    win = crop_window(p["ratio"], box_ratio, keep)
    if win:
        el["crop"] = list(win)
    else:
        # cannot crop that far without touching the subject: keep the native ratio instead
        ww, hh = fit(p["ratio"], w, h)
        el["x"] = round(x + (w - ww) / 2, 4)
        el["y"] = round(y + (h - hh) / 2, 4)
        el["w"] = round(ww, 4)
        el["h"] = round(hh, 4)
    return el


def lit(text, page, x, y, w, h, style, **kw):
    e = {"type": "text", "text": text, "page": page, "x": x, "y": y, "w": w, "h": h, "style": style}
    e.update(kw)
    return e


def panel(page):
    return {"type": "panel", "page": page, "x": 0, "y": 0, "w": 1, "h": 1, "color": "paper"}


def rule(page, x, y, w, color="line"):
    return {"type": "rule", "page": page, "x": x, "y": y, "w": w, "h": 0.001, "color": color}


def footer(els, page, n):
    els.append(lit("SHANSHUI · 2023", page, 0.075, 0.955, 0.45, 0.02, "micro"))
    els.append(lit(str(n), page, 0.90, 0.955, 0.05, 0.02, "folio", align="right"))


def add_caption(els, page, box, text):
    if not text:
        return
    x, y, w, h = box
    below = y + h + 0.008
    if below + 0.028 <= 0.922:
        els.append(lit(text, page, x, round(below, 4), min(0.34, w), 0.026, "caption"))
    elif y - 0.034 >= 0.035:
        els.append(lit(text, page, x, round(y - 0.034, 4), min(0.34, w), 0.026, "caption"))
    else:
        # no margin anywhere: pin it inside the picture, halo keeps it readable
        els.append(lit(text, page, round(x + 0.02, 4), round(y + h - 0.07, 4), min(0.34, w), 0.026,
                       "caption", color="paper", onPhoto=True))


def area_luma(path, box, photo):
    try:
        from PIL import Image, ImageStat
        im = Image.open(path).convert("L")
        W, H = im.size
        px, py, pw, ph = photo
        x0 = max(0.0, min(1.0, (box[0] - px) / pw))
        x1 = max(0.0, min(1.0, (box[0] + box[2] - px) / pw))
        y0 = max(0.0, min(1.0, (box[1] - py) / ph))
        y1 = max(0.0, min(1.0, (box[1] + box[3] - py) / ph))
        crop = im.crop((int(x0 * W), int(y0 * H), max(int(x1 * W), int(x0 * W) + 2),
                        max(int(y1 * H), int(y0 * H) + 2)))
        return ImageStat.Stat(crop).mean[0] / 255.0
    except Exception:
        return 0.5


def load_photos(album):
    for cand in (os.path.join(album, "photos.json"),
                 os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(album))), "_shared", "photos.json")):
        if os.path.exists(cand):
            return {p["file"]: p for p in json.load(open(cand, encoding="utf-8"))["photos"]}
    raise SystemExit("photos.json not found")


def by_chapter(photos):
    out = []
    for cn, en, (lo, hi), quote in CHAPTERS:
        files = []
        for f in photos:
            m = re.search(r"A(\d{4})", f)
            if m and lo <= int(m.group(1)) <= hi:
                files.append(f)
        out.append((cn, en, sorted(files), quote))
    return out


def cover_elements(photos, front, back, aspect, album):
    bw, bh = fit(photos[back]["ratio"], 0.90, 0.70)
    fw, fh = fit(photos[front]["ratio"], 0.90, 0.70)
    fx, fy = (1 - fw) / 2, (1 - fh) / 2
    f_bottom = fy + fh
    left_gap = fx
    title_w = 0.14
    if left_gap >= 0.19:
        tx, ty, th, t_col, on_photo = 0.05, 0.115, 0.42, "ink", False
    else:
        tx = min(fx + 0.03, fx + fw - title_w - 0.02)
        ty = fy + 0.02
        th = min(0.42, fh - 0.04)
        t_col, on_photo = "paper", True
    gap = 0.032
    rule_y = min(f_bottom + gap, 0.90)
    name_y = rule_y + 0.012
    date_y = name_y + 0.040
    return [
        place(photos, 0, back, ((1 - bw) / 2, (1 - bh) / 2, bw, bh)),
        lit("THE END", 0, 0.08, 0.06, 0.40, 0.024, "label"),
        lit(NAMES, 0, 0.08, 0.90, 0.55, 0.024, "micro"),
        place(photos, 1, front, (fx, fy, fw, fh)),
        lit("A WEDDING ALBUM", 1, 0.05, 0.06, 0.50, 0.024, "label"),
        lit(TITLE, 1, tx, round(ty, 4), title_w, round(th, 4), "display", vertical=True, tracking=0.14,
            size=42, color=t_col, onPhoto=on_photo),
        rule(1, tx, round(rule_y, 4), 0.20),
        lit(NAMES, 1, tx, round(name_y, 4), 0.48, 0.030, "subtitle"),
        lit("GUILIN · 2023.09", 1, tx, round(date_y, 4), 0.50, 0.022, "micro"),
        lit("2023", 1, 0.66, round(name_y, 4), 0.26, 0.07, "latin", size=28, align="right"),
    ]


def chapter_elements(photos, chap_no, cn, en, hero, second, aspect, quote, page_no):
    photo_page, text_page = (0, 1) if aspect != "portrait" else (1, 0)
    bw, bh = fit(photos[hero]["ratio"], 0.88, 0.80)
    box = ((1 - bw) / 2, (1 - bh) / 2, bw, bh)
    els = []
    if bw < 0.8:
        els.append(panel(photo_page))
    els.append(place(photos, photo_page, hero, box))
    bank = LINES.get(cn, [])
    add_caption(els, photo_page, box, bank[0] if bank else "")
    if second:
        sw, sh = fit(photos[second]["ratio"], 0.92, 0.52)
        els.append(panel(text_page))
        els.append(place(photos, text_page, second, ((1 - sw) / 2, 0.04, sw, sh)))
        band_top = max(0.60, 0.04 + sh + 0.04)
    else:
        els.append(panel(text_page))
        band_top = 0.70
    band = 1 - band_top
    els.append({"type": "panel", "page": text_page, "x": 0, "y": band_top, "w": 1, "h": band, "color": "paper"})
    els.append(lit("CHAPTER %02d" % chap_no, text_page, 0.10, band_top + 0.05, 0.40, 0.026, "label"))
    els.append(lit(cn, text_page, 0.10, band_top + 0.09, 0.40, 0.11, "chapter"))
    els.append(lit(en, text_page, 0.56, band_top + 0.055, 0.34, 0.026, "label"))
    els.append(lit(quote, text_page, 0.56, band_top + 0.10, 0.36, 0.10, "quote", size=11, leading=1.6))
    footer(els, text_page, page_no)
    return els


def spread_elements(photos, name, caption, page_no):
    """Full-bleed image across both pages; the subject is kept off the spine."""
    p = photos[name]
    keep = p.get("keep") or (0.25, 0.2, 0.5, 0.6)
    box_ratio = 2 * PAGE[0] / PAGE[1]
    win = crop_window(p["ratio"], box_ratio, keep)
    if not win:
        return None
    x0, y0, ww, hh = win
    if ww < 0.999:
        # aim the subject at the left or right third, but never outside the safe window
        keep_cx = keep[0] + keep[2] / 2
        target = 0.34 if keep_cx < 0.5 else 0.66
        lo = max(0.0, keep[0] + keep[2] - ww)
        hi = min(1.0 - ww, keep[0])
        x0 = round(min(hi, max(lo, keep_cx - target * ww)), 4)
    els = [{"type": "photo", "page": "spread", "x": 0, "y": 0, "w": 1, "h": 1,
            "src": "photos/sources/" + name, "fit": "cover", "crop": [x0, y0, ww, hh]}]
    if caption:
        els.append(lit(caption, "spread", 0.045, 0.915, 0.30, 0.028, "caption", color="paper", onPhoto=True))
        els.append(lit("SHANSHUI · 2023", "spread", 0.045, 0.945, 0.40, 0.024, "micro", color="paper", onPhoto=True))
        els.append(lit(str(page_no), "spread", 0.93, 0.945, 0.04, 0.024, "folio", color="paper", align="right", onPhoto=True))
    return els


def bleed_elements(photos, name, page):
    return place(photos, page, name, (0, 0, 1, 1))


def stack_boxes(photos, files):
    n = len(files)
    out = []
    if n == 2:
        slots = [(0.06, 0.04, 0.88, 0.44), (0.06, 0.52, 0.88, 0.44)]
        for (sx, sy, sw, sh), f in zip(slots, files):
            w, h = fit(photos[f]["ratio"], sw, sh)
            out.append((sx + (sw - w) / 2, sy + (sh - h) / 2, w, h))
    return out


def pair_boxes(files, page_w=1.0):
    """Each page gets one full-bleed photograph."""
    return [(0, 0, page_w, 1.0), (0, 0, page_w, 1.0)]


def build(album, aspect, size, grainless=True):
    global PAGE
    PAGE = (size[0] / size[1], 1.0)
    photos = load_photos(album)
    chaps = by_chapter(photos)
    want = "portrait" if aspect == "portrait" else "landscape"
    cover = next((f for cn, en, fs, q in chaps for f in fs if photos[f]["orientation"] == want), None) \
        or next(iter(photos))
    allf = [f for cn, en, fs, q in chaps for f in fs]
    back = next((f for f in reversed(allf) if f != cover), cover)
    chaps = [(cn, en, [f for f in fs if f not in (cover, back)], q) for cn, en, fs, q in chaps]

    spreads = [{"id": "s01", "role": "cover", "chapter": "", "mode": "elements",
                "elements": cover_elements(photos, cover, back, aspect, album)}]
    idx, page_no = 1, 3
    for cn, en, files, quote in chaps:
        if not files:
            continue
        hero, rest = files[0], files[1:]
        sid = "s%02d" % (idx + 1)
        spreads.append({"id": sid, "role": "chapter", "chapter": cn, "mode": "elements",
                        "elements": chapter_elements(photos, idx, cn, en, hero,
                                                     rest[0] if rest else None, aspect, quote, page_no)})
        idx += 1
        page_no += 2
        pool = rest[1:] if rest else []
        # one full-spread image per chapter when the material allows it
        wide = next((f for f in pool if photos[f]["ratio"] >= 1.35 and photos[f].get("keep")
                     and photos[f]["keep"][2] <= 0.62), None)
        if wide:
            els = spread_elements(photos, wide, (LINES.get(cn) or [""])[0], page_no)
            if els:
                pool.remove(wide)
                spreads.append({"id": "s%02d" % (idx + 1), "role": "beat", "chapter": cn,
                                "mode": "elements", "elements": els})
                idx += 1
                page_no += 2
        # remaining photos: full-page pairs, full spreads for wide shots, calm text pages for tall ones
        i, cap = 0, 0
        bank = LINES.get(cn, [])
        while i < len(pool):
            take = pool[i:i + 2]
            sid = "s%02d" % (idx + 1)
            els = []
            cap_text = bank[cap % len(bank)] if bank else ""
            if len(take) == 2:
                placed = []
                for slot, f in enumerate(take):
                    el = place(photos, slot, f, (0, 0, 1, 1))
                    placed.append(el)
                    els.append(el)
                if cap_text:
                    el = placed[1]
                    if el.get("crop") or el["h"] >= 0.95:
                        # keep the caption inside the photo so the halo has something to sit on
                        cx = round(el["x"] + 0.02, 4)
                        cy = round(el["y"] + el["h"] - 0.07, 4)
                        els.append(lit(cap_text, 1, cx, cy, 0.30, 0.026, "caption",
                                       color="paper", onPhoto=True))
                    else:
                        add_caption(els, 1, (el["x"], el["y"], el["w"], el["h"]), cap_text)
                cap += 1
            else:
                f = take[0]
                spread_ok = photos[f]["ratio"] >= 1.2 and photos[f].get("keep") and photos[f]["keep"][2] <= 0.66
                els_s = spread_elements(photos, f, cap_text, page_no) if spread_ok else None
                if els_s:
                    els = els_s
                else:
                    # solo photo: full page + a detail crop of the same frame on the facing page
                    el_full = place(photos, 0, f, (0, 0, 1, 1))
                    if not el_full.get("crop"):
                        el_full["fit"] = "contain"
                        el_full["x"], el_full["y"], el_full["w"], el_full["h"] = 0, 0, 1, 1
                    els.append(el_full)
                    if cap_text:
                        # only paint a light caption when the photo really reaches that spot
                        if el_full.get("crop"):
                            els.append(lit(cap_text, 0, 0.06, 0.905, 0.30, 0.026, "caption",
                                           color="paper", onPhoto=True))
                        else:
                            els.append(lit(cap_text, 0, 0.06, 0.905, 0.30, 0.026, "caption"))
                    els.append(panel(1))
                    # facing page: a small plate of the same frame plus the quote
                    sw, sh = fit(photos[f]["ratio"], 0.68, 0.46)
                    els.append(place(photos, 1, f, ((1 - sw) / 2, 0.10, sw, sh)))
                    els.append(lit(en, 1, 0.14, 0.10 + sh + 0.06, 0.40, 0.026, "label"))
                    els.append(lit((bank[1] if len(bank) > 1 else cap_text) or "", 1, 0.14, 0.10 + sh + 0.10,
                                   0.62, 0.12, "quote", size=13, leading=1.9))
                    els.append(rule(1, 0.14, 0.86, 0.26))
                    els.append(lit("GUILIN · 2023.09", 1, 0.14, 0.88, 0.45, 0.022, "micro"))
                    footer(els, 1, page_no)
            layout = "plate" if len(take) == 1 else "full"
            spreads.append({"id": sid, "role": "beat", "chapter": cn, "mode": "elements",
                            "layout": layout, "elements": els})
            idx += 1
            page_no += 2
            i += 2

    meta = os.path.join(album, "meta")
    os.makedirs(meta, exist_ok=True)
    album_json = {
        "title": TITLE, "subtitle": NAMES, "date": DATE, "genre": "wedding",
        "size": {"width": size[0], "height": size[1], "unit": "mm"},
        "safe": 10, "gutter": 10, "pureTextMax": 2,
        "edition": {"screen": True, "print": True},
        "print": {"bleed": 3, "cropMarks": True, "dpi": 300},
        "calibration": {"reference_count": 30, "provisional": False,
                        "reference": {"coverage": 0.646, "side": 0.039, "tb": 0.077, "photos": 4,
                                      "count": 30, "measured": True, "tolerance": 0.55,
                                      "note": "允许裁切与跨页，主体由 keep 框保护"},
                        "rules": ["可跨页、可裁切", "裁切不得切到 keep 框", "每页一条图注"]},
        "palette": PALETTE, "fonts": FONTS, "type": TYPE,
        "folio": {"show": True, "start": 1, "position": "outer-bottom"},
        "crop": {"policy": "keep-box", "generated": True},
    }
    for name, obj in (("album.json", album_json), ("spreads.json", {"spreads": spreads}),
                      ("copy.json", {"items": []})):
        with open(os.path.join(meta, name), "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
    used = {e["src"].split("/")[-1] for s in spreads for e in s["elements"] if e.get("type") == "photo"}
    print(json.dumps({"album": album, "aspect": aspect, "spreads": len(spreads),
                      "photos": len(used), "of": len(photos)}, ensure_ascii=False))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("album")
    ap.add_argument("--aspect", required=True, choices=["square", "landscape", "portrait"])
    ap.add_argument("--size", required=True)
    a = ap.parse_args()
    w, h = a.size.split("x")
    build(a.album, a.aspect, (float(w), float(h)))
