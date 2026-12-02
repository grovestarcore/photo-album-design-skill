# photo-album-design-skill

An **AGPL-3.0 photo album design skill** for wedding, portrait and family photo
books. It generates **nine trim sizes**, screen/print HTML, customer/print PDF
and 300dpi PNG, with automated layout and QA checks.

> 9 sizes · HTML · PDF · 300dpi PNG · Chromium · automated QA · AGPL-3.0

[中文 README](README.md) · [Documentation site](https://grovestarcore.github.io/photo-album-design-skill/) ·
[SKILL.md](SKILL.md) · [Examples](https://github.com/grovestarcore/photo-album-design-skill)

## What it does

- Nine fixed trim sizes: `08x08` `10x10` `12x12` `10x08` `11x08` `08x10` `08x11` `11x14` `a4`
- Single-book and multi-size projects from one shared photo set
- `album.html`: one self-contained file with 1400px photos and font subsets
- `print.html`: full-resolution images, 3mm bleed and crop marks
- `album.pdf` / `print.pdf`: customer and print-ready PDF
- `pages/` and `spreads/`: 300dpi page and spread PNG
- Automated review: calibration, text overflow, missing images, crop protection,
  page balance and font-subset coverage

## Album types

The genre field in album.json selects the style pack; full palettes, type
scales and layout weights are in references/genre-packs.md.

| genre | Use case | Type direction |
| --- | --- | --- |
| wedding | Weddings and engagement | Noto Serif SC + Cormorant Garamond + IBM Plex Sans SC |
| growth | Family and childhood | LXGW WenKai GB + Lora + DM Sans |
| graduation | Graduation and campus | Chiron Hei HK + Montserrat + DM Sans |
| anniversary | Anniversary and family | LXGW Zhuque Fangsong + EB Garamond + IBM Plex Sans SC |
| pet | Pets | Noto Sans SC + Nunito + DM Sans |
| portrait | Portraits and personal work | Noto Serif SC + Playfair Display + IBM Plex Sans SC |

node src/fonts.mjs --suggest <genre> prints the suggested combination. A
project can override it with font_profile in book.json.

## Quick start

```bash
python3 src/layout.py init albums/demo --photos /path/to/photos
python3 src/analyze_photos.py albums/demo/_shared/photos/sources \
  -o albums/demo/_shared/photos.json \
  --sheet albums/demo/_shared/overview.jpg
```

Then write the project's `book.json` / `tools/make_book.py` following
[SKILL.md](SKILL.md), and build:

```bash
cd albums/demo
bash tools/build_all.sh
```

Pipeline:

```text
book.json
  -> meta/album.json + spreads.json + copy.json
  -> fonts + subset_fonts
  -> render screen / print
  -> review + pages + qa
  -> PDF / 300dpi PNG
```

## Project layout

```text
albums/demo/
├── _shared/
│   ├── photos/sources/      real copies of originals
│   └── photos.json          analysis output
├── build/10x08/
│   ├── album.html           screen edition
│   ├── print.html           print edition
│   ├── meta/                album / spreads / copy / review
│   ├── review/              pages.json, shots, contact sheets
│   ├── assets/fonts/        only the 3–4 selected fonts + OFL
│   └── assets/fonts-subset/ generated WOFF + OFL + manifest
└── index.html               optional size chooser
```

## Fonts

`assets/fonts/` is a shared library of **20 OFL-1.1 families** (~144MB).
Each album selects only 3–4 families. The build links those font files into
`build/<size>/assets/fonts/`; it does not link the whole library.

Font subsets are generated **inside each build**, from the characters actually
used in that album:

```text
build/10x08/assets/fonts-subset/
├── *.woff
├── OFL-*.txt
└── manifest.json
```

They are not part of the skill source and should not be committed.

Example font profiles used by the album builder:

| profile | Chinese display | Chinese body | Latin | Labels |
| --- | --- | --- | --- | --- |
| `quiet` | Noto Serif SC | Noto Serif SC | Cormorant Garamond | IBM Plex Sans SC |
| `classical` | LXGW WenKai GB | Noto Serif SC | EB Garamond | IBM Plex Sans SC |
| `editorial` | LXGW Zhuque Fangsong | Noto Serif SC | Cormorant Garamond | DM Sans |

## Commands

| Command | Purpose |
| --- | --- |
| `python3 src/layout.py init <album> --photos <dir>` | create the canonical layout |
| `python3 src/layout.py check <album> --strict` | validate layout and symlinks |
| `python3 src/analyze_photos.py ...` | analyze photos + overview sheet |
| `bash tools/build_facebox.sh` | build the macOS Vision detector locally |
| `python3 src/subjects.py ...` | face/body keep boxes |
| `node src/fonts.mjs --auto <album>` | suggest fonts |
| `python3 src/subset_fonts.py <album>` | generate font subsets |
| `node src/render.mjs <album> --edition screen --embed` | self-contained HTML |
| `node src/render.mjs <album> --edition print` | print HTML |
| `node src/review.mjs <album>` | calibration metrics |
| `node src/pages.mjs <album>` | page-by-page checks |
| `node src/qa.mjs <album> --deliver` | delivery gate |
| `node src/export.mjs <album> --dpi 300` | PDF + 300dpi PNG |
| `node src/export.mjs <album> --pdf-only` | PDF only |
| `node src/export.mjs <album> --images-only` | PNG only |
| `node src/shoot.mjs <album>` | screenshot preview |
| `node src/copy-io.mjs <album> --export/--import` | copy CSV/Markdown round-trip |
| `python3 src/crop_check.py <album>` | crop protection check |

## Requirements

- Node 20+
- Python 3.10+ with `pip install -r requirements.txt`
- Chrome/Chromium; `CHROME_PATH` is honored by `qa`, `shoot` and `export`
- PDF helper: `cd tools/pdf && npm install`
- macOS face detection: Xcode Command Line Tools; compile with
  `bash tools/build_facebox.sh` (the binary is not committed)

## Tests and CI

```bash
npm test          # bash tests/smoke.sh
```

The smoke suite covers syntax, layout, photo analysis, copy round-trip, font
selection, CSS injection protection, Chromium PNG/PDF export and print creep.

CI: `.github/workflows/smoke.yml` (Node 20, Python 3.12, npm audit, pip-audit,
Playwright Chromium). Dependency updates: `.github/dependabot.yml`.

## License

**AGPL-3.0-only**. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
Third-party components keep their own licenses; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Fonts are SIL OFL-1.1 and are not relicensed under AGPL.
Client photos and album outputs are not part of this repository.
