#!/usr/bin/env python3
"""Create or check the canonical album-project directory layout.

    python3 src/layout.py init <project> --photos <dir> [--sizes 08x08,10x10,...] [--force]
    python3 src/layout.py check <project> [--strict]

The layout is documented in references/directory-layout.md.  Two hard rules that keep
getting broken by hand: source photos are real copies (never symlinks), and an album
project has no root-level review/ or gallery/ directory.
"""
import argparse
import json
import os
import shutil
import sys

SKILL_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZES = ["08x08", "10x10", "12x12", "10x08", "11x08", "08x10", "08x11", "11x14", "a4"]
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"}


def fail(msg):
    print("layout: " + msg, file=sys.stderr)
    sys.exit(1)


def copy_sources(src, dst):
    os.makedirs(dst, exist_ok=True)
    copied = 0
    for name in sorted(os.listdir(src)):
        if name.startswith("."):
            continue
        path = os.path.join(src, name)
        if not os.path.isfile(path):
            continue
        if os.path.splitext(name)[1].lower() not in IMAGE_EXT:
            continue
        shutil.copy2(path, os.path.join(dst, name))   # follows a symlinked source
        copied += 1
    return copied


def link(path, target):
    if os.path.islink(path):
        os.unlink(path)
    elif os.path.exists(path):
        fail(path + " exists and is not a symlink")
    os.symlink(os.path.relpath(target, os.path.dirname(path)), path)


def cmd_init(args):
    project = os.path.abspath(args.project)
    photos = os.path.abspath(args.photos)
    if not os.path.isdir(photos):
        fail("photos dir not found: " + photos)
    if os.path.isdir(project) and os.listdir(project) and not args.force:
        fail(project + " is not empty; pass --force to add the layout anyway")

    sizes = [s for s in (args.sizes or ",".join(SIZES)).split(",") if s]
    allowed = set(SIZES)
    bad = [s for s in sizes if s not in allowed]
    if bad:
        fail("unknown size(s): " + ", ".join(bad) + "; allowed: " + ", ".join(SIZES))
    sizes = list(dict.fromkeys(sizes))
    shared = os.path.join(project, "_shared", "photos")
    sources = os.path.join(shared, "sources")
    copied = copy_sources(photos, sources)
    if not copied:
        fail("no photos found in " + photos)
    os.makedirs(os.path.join(shared, "embed"), exist_ok=True)

    print("copied %d photos -> %s" % (copied, os.path.relpath(sources, project)))
    print("sources are real files; no symlinks are created for originals")

    for size in sizes:
        build = os.path.join(project, "build", size)
        os.makedirs(os.path.join(build, "assets"), exist_ok=True)
        link(os.path.join(build, "photos"), shared)
        link(os.path.join(build, "photos.json"), os.path.join(project, "_shared", "photos.json"))
        link(os.path.join(build, "assets", "fonts"), os.path.join(SKILL_ROOT, "assets", "fonts"))
        print("  build/%s  photos + photos.json + assets/fonts" % size)

    print("next: analyze photos, then put the layout template in tools/ and run tools/build_all.sh")


def check_sources(project, sources, errors, warnings):
    if not os.path.isdir(sources):
        errors.append("missing photos/sources: " + os.path.relpath(sources, project))
        return 0
    names = []
    for name in sorted(os.listdir(sources)):
        path = os.path.join(sources, name)
        if os.path.islink(path):
            errors.append("source is a symlink, copy the file: " + name)
            continue
        if not os.path.isfile(path):
            continue
        if os.path.getsize(path) == 0:
            errors.append("empty source: " + name)
        names.append(name)
    if not names:
        errors.append("photos/sources is empty")
    return len(names)


def check_index(project, errors):
    index = os.path.join(project, "index.html")
    if not os.path.exists(index):
        return
    text = open(index, encoding="utf-8", errors="ignore").read()
    if "gallery/" in text or "gallery\\" in text:
        errors.append("index.html references gallery/; inline the covers as data URIs instead")


def check_tree(project, errors, warnings):
    allowed_links = set()
    allowed_font_prefix = set()
    shared = os.path.join(project, "_shared", "photos")
    builds = os.path.join(project, "build")
    sizes = []
    if os.path.isdir(builds):
        for size in sorted(os.listdir(builds)):
            path = os.path.join(builds, size)
            if not os.path.isdir(path):
                continue
            sizes.append(size)
            allowed_links.add(os.path.join(path, "photos"))
            allowed_links.add(os.path.join(path, "photos.json"))
            allowed_links.add(os.path.join(path, "assets", "fonts"))
            allowed_links.add(os.path.join(path, "assets"))   # legacy whole-assets link
            allowed_font_prefix.add(os.path.join(path, "assets", "fonts") + os.sep)
            if not os.path.islink(os.path.join(path, "photos")):
                errors.append("build/%s/photos is not a symlink to _shared/photos" % size)
            elif os.path.realpath(os.path.join(path, "photos")) != os.path.realpath(shared):
                errors.append("build/%s/photos points outside _shared/photos" % size)
            pjson = os.path.join(path, "photos.json")
            want_json = os.path.join(project, "_shared", "photos.json")
            if not os.path.islink(pjson):
                warnings.append("build/%s/photos.json missing; fonts.mjs will not see the photos" % size)
            elif not os.path.exists(pjson):
                warnings.append("build/%s/photos.json is a dangling link; run analyze_photos.py" % size)
            elif os.path.realpath(pjson) != os.path.realpath(want_json):
                errors.append("build/%s/photos.json points to %s" % (size, os.path.realpath(pjson)))
            fonts = os.path.join(path, "assets", "fonts")
            want_fonts = os.path.join(SKILL_ROOT, "assets", "fonts")
            if os.path.islink(fonts):
                if os.path.realpath(fonts) != os.path.realpath(want_fonts):
                    errors.append("build/%s/assets/fonts points to %s" % (size, os.path.realpath(fonts)))
            elif os.path.isdir(fonts):
                # selected-font layout: one symlink per chosen font/OFL file
                for name in os.listdir(fonts):
                    fp = os.path.join(fonts, name)
                    if not os.path.islink(fp):
                        errors.append("build/%s/assets/fonts/%s is not a symlink" % (size, name))
                    elif not os.path.realpath(fp).startswith(os.path.realpath(want_fonts) + os.sep):
                        errors.append("build/%s/assets/fonts/%s points outside the skill fonts" % (size, name))
            else:
                errors.append("build/%s/assets/fonts missing" % size)
    else:
        warnings.append("no build/ directory (single-album layout?)")

    for root, dirs, files in os.walk(project):
        for name in list(dirs) + list(files):
            path = os.path.join(root, name)
            if os.path.islink(path) and path not in allowed_links and not any(path.startswith(p) for p in allowed_font_prefix):
                errors.append("unexpected symlink: " + os.path.relpath(path, project))
    return sizes


def cmd_check(args):
    project = os.path.abspath(args.project)
    if not os.path.isdir(project):
        fail("project not found: " + project)
    errors, warnings = [], []
    multi = os.path.isdir(os.path.join(project, "_shared"))
    single = os.path.isdir(os.path.join(project, "photos", "sources"))
    if multi:
        sources = os.path.join(project, "_shared", "photos", "sources")
    elif single:
        sources = os.path.join(project, "photos", "sources")
    else:
        errors.append("not an album project: no _shared/photos/sources or photos/sources")
        sources = os.path.join(project, "_shared", "photos", "sources")

    count = check_sources(project, sources, errors, warnings)
    if os.path.isdir(os.path.join(project, "review")):
        errors.append("root review/ is not allowed; each album keeps build/<size>/review/")
    if os.path.isdir(os.path.join(project, "gallery")):
        errors.append("root gallery/ is not allowed; inline covers in index.html")
    check_index(project, errors)
    sizes = check_tree(project, errors, warnings)

    report = {"project": project, "layout": "multi" if multi else "single",
              "sources": count, "builds": len(sizes), "errors": errors, "warnings": warnings,
              "ok": not errors and not (args.strict and warnings)}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["ok"]:
        sys.exit(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init")
    p.add_argument("project")
    p.add_argument("--photos", required=True)
    p.add_argument("--sizes", default="")
    p.add_argument("--force", action="store_true")
    c = sub.add_parser("check")
    c.add_argument("project")
    c.add_argument("--strict", action="store_true")
    args = ap.parse_args()
    if args.cmd == "init":
        cmd_init(args)
    else:
        cmd_check(args)


if __name__ == "__main__":
    main()
