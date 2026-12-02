#!/usr/bin/env bash
# Smoke test for photo-album-design-skill. No external photo fixtures; uses Pillow.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PY=python3

if [ -d "$ROOT/../.tooling/pylibs" ]; then
  export PYTHONPATH="$ROOT/../.tooling/pylibs"
fi

fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# 1. syntax ---------------------------------------------------------------
for f in "$ROOT"/src/*.mjs; do
  node --check "$f" >/dev/null || fail "node syntax: $f"
done
"$PY" -m py_compile "$ROOT"/src/*.py || fail "python compile"
ok "syntax"

# 2. fixtures -------------------------------------------------------------
mkdir -p "$TMP/photos"
"$PY" - "$TMP/photos" <<'PY'
import os, sys
from PIL import Image, ImageDraw
out = sys.argv[1]
for i, color in enumerate(((176, 116, 84), (80, 120, 150)), 1):
    im = Image.new("RGB", (900, 1200), color)
    d = ImageDraw.Draw(im)
    d.rectangle((120, 180, 780, 1020), outline=(245, 240, 230), width=12)
    im.save(os.path.join(out, "%03d.jpg" % i), quality=92)
PY

# 3. layout init + path traversal rejection ------------------------------
"$PY" "$ROOT/src/layout.py" init "$TMP/album" --photos "$TMP/photos" --sizes 10x08 >/dev/null
test -L "$TMP/album/build/10x08/photos" || fail "layout symlink"
if "$PY" "$ROOT/src/layout.py" init "$TMP/bad" --photos "$TMP/photos" --sizes '../escape' >/dev/null 2>&1; then
  fail "layout accepted a path-traversal size"
fi
ok "layout init + size guard"

# 4. analyze quick-start fallback ----------------------------------------
"$PY" "$ROOT/src/analyze_photos.py" "$TMP/album/_shared/photos" \
  -o "$TMP/album/_shared/photos.json" --sheet "$TMP/overview.jpg" >/dev/null
"$PY" - "$TMP/album/_shared/photos.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
assert d["count"] == 2, d["count"]
PY
ok "analyze photos/sources fallback"

BUILD="$TMP/album/build/10x08"
mkdir -p "$BUILD/meta"
"$PY" - "$BUILD" <<'PY'
import json, os, sys
build = sys.argv[1]
meta = os.path.join(build, "meta")
album = {
    "title": "测试相册", "subtitle": "smoke", "date": "2026.01",
    "size": {"width": 254, "height": 203.2, "unit": "mm"},
    "genre": "wedding", "fonts": [], "type": {},
    "palette": {"paper": "#F6F1E7", "ink": "#1F1C18", "muted": "#6D6458",
                "line": "#CBBFA9", "accent": "#9A3B2E", "deep": "#1E2A2B"}
}
copy = {"items": [{"id": "c1", "spread": "s01", "role": "caption", "source": "inline", "text": "这是一段用于测试的文案，长度足够让字体选择读到。", "status": "confirmed"}]}
spreads = {"spreads": [{"id": "s01", "role": "beat", "mode": "elements", "elements": [
    {"type": "photo", "page": 0, "x": 0.06, "y": 0.06, "w": 0.88, "h": 0.7,
     "src": "photos/sources/001.jpg", "fit": "contain"},
    {"type": "text", "page": 1, "x": 0.1, "y": 0.1, "w": 0.8, "h": 0.1,
     "text": "测试文案", "id": "c1", "style": "caption"}
]}]}
for name, data in (("album.json", album), ("copy.json", copy), ("spreads.json", spreads)):
    json.dump(data, open(os.path.join(meta, name), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
PY

# 5. copy-io canonical meta path -----------------------------------------
node "$ROOT/src/copy-io.mjs" "$BUILD" --export >/dev/null
test -f "$BUILD/copy-review.csv" || fail "copy-io csv"
"$PY" - "$BUILD/copy-review.csv" <<'PY'
import csv, sys
rows = list(csv.reader(open(sys.argv[1], encoding="utf-8")))
rows[1][4] = "confirmed"
csv.writer(open(sys.argv[1], "w", encoding="utf-8", newline="")).writerows(rows)
PY
node "$ROOT/src/copy-io.mjs" "$BUILD" --import >/dev/null
"$PY" - "$BUILD/meta/copy.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
assert d["items"][0]["status"] == "confirmed"
PY
ok "copy-io meta round trip"

# 6. fonts --auto sees copy text -----------------------------------------
"$PY" - "$BUILD/meta/album.json" <<'PY'
import json, sys
p = sys.argv[1]; d = json.load(open(p, encoding="utf-8"))
d["type"] = {"caption": {"font": "Noto Serif SC", "size": 9, "leading": 1.5, "tracking": 0}}
json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False)
PY
node "$ROOT/src/fonts.mjs" --auto "$BUILD" > "$TMP/fonts.json"
"$PY" - "$TMP/fonts.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
assert d["signals"]["copy_avg_len"] > 0, d["signals"]
PY
ok "font auto copy signal"

# 7. render rejects CSS injection ----------------------------------------
"$PY" - "$BUILD/meta/album.json" <<'PY'
import json, sys
p = sys.argv[1]; d = json.load(open(p, encoding="utf-8"))
d["palette"]["paper"] = "url(https://example.invalid/x)"
d["type"]["caption"]["font"] = 'x";color:red'
json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False)
PY
node "$ROOT/src/render.mjs" "$BUILD" --edition screen --out "$TMP/render.html" >/dev/null
test -f "$TMP/render.html" || fail "render output"
if grep -q 'example.invalid' "$TMP/render.html"; then fail "CSS injection reached output"; fi
ok "render CSS injection guard"

# 8. Chromium export (optional: only when a browser is available) --------
CHROME="$(printenv CHROME_PATH || true)"
if [ -z "$CHROME" ]; then
  for c in /usr/bin/google-chrome /usr/bin/chromium /usr/bin/chromium-browser \
           /Applications/Chromium.app/Contents/MacOS/Chromium \
           '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; do
    if [ -x "$c" ]; then CHROME="$c"; break; fi
  done
fi
if [ -z "$CHROME" ]; then
  for c in "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell \
           "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell; do
    if [ -x "$c" ]; then CHROME="$c"; break; fi
  done
fi
if [ -n "$CHROME" ]; then
  CHROME_PATH="$CHROME" node "$ROOT/src/export.mjs" "$BUILD" --images-only --dpi 72 >/dev/null
  test "$(find "$BUILD/output/pages" -name 'page-*.png' | wc -l | tr -d ' ')" = "2" || fail "export pages"
  test "$(find "$BUILD/output/spreads" -name 'spread-*.png' | wc -l | tr -d ' ')" = "1" || fail "export spreads"
  CHROME_PATH="$CHROME" node "$ROOT/src/export.mjs" "$BUILD" --pdf-only --dpi 72 >/dev/null
  test -s "$BUILD/output/album.pdf" || fail "album.pdf"
  test -s "$BUILD/output/print.pdf" || fail "print.pdf"
  ok "Chromium PNG + PDF export"
else
  echo "skip - Chromium PNG export (no browser found)"
fi

# 9. print creep never negative -----------------------------------------
PS="$TMP/print-spec"
mkdir -p "$PS/meta"
cp "$BUILD/meta/album.json" "$PS/meta/album.json"
"$PY" - "$PS/meta/spreads.json" <<'PY'
import json, sys
json.dump({"spreads": [{"id": "s%02d" % i} for i in range(1, 21)]}, open(sys.argv[1], "w", encoding="utf-8"))
PY
node "$ROOT/src/print_spec.mjs" "$PS" >/dev/null
"$PY" - "$PS/print-spec.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
assert min(c["shiftMm"] for c in d["creep"]) >= 0, d["creep"]
PY
ok "print creep"

echo "all smoke tests passed"
